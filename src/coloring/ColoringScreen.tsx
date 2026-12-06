import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { AtelierLayout } from '../atelier/scene';
import { EaselBackdrop, type ScreenRect } from '../atelier3d/EaselBackdrop';
import { Brush, BrushPreview, type BrushHandle } from './Brush';
import { StardustOverlay } from './StardustOverlay';
import { AliveReference } from './AliveReference';
import { PaintingPicker } from '../photo/PaintingPicker';
import { BUILTIN_PAINTINGS, paintingTitle } from './builtinPaintings';
import { addEarned, breathBrushesHeld, breathBrushPainting, breatheIntoPainting, canUseBreathBrushIn, isPaintingAlive, loadDecor, saveDecor, startBreathBrush } from '../atelier3d/decor';
import { aliveRecipe } from '../atelier3d/alivePicture';
import { listStoredPaintings, loadGalleryItem, type StoredPaintingSummary } from '../storage/db';
import { pointsFor } from '../progress/points';

import { BRUSH_SIZES, BRUSHES, chooseBrush, loadBrushChoice, ownedBrushes, previousBrush, saveBrushChoice, SIZE_SCALE, type BrushId } from './brushes';
import { useHintsDone } from '../app/useHintsDone';
import { useAuth } from '../auth/AuthContext';
import { brushScale, onPaintBuff, paintBuffLeft } from '../app/paintBuff';
import { CompleteDialog, ConfirmDialog, GalleryDialog, PainterDialog, type BreathOutcome } from './dialogs';
import { clearHabits, HabitRecorder, judgePainter, loadHabits, saveHabits, savedPainter, type PainterResult } from './habits';
import { hexToRgb, isCustomTool, loadPainting, type LoadedPainting, type PaintingMeta, type Tool } from './painting';
import { onRemoteApplied } from '../storage/changes';
import { restoreSession, saveSession } from './persistence';
import { loadSettings, savePickedPainting, saveSettings, type Settings } from './settings';
import { sound } from './sound';
import { ColoringView } from './view/ColoringView';
import { useOutsideClose, usePopupClose } from '../app/popups';
import './coloring.css';

/** 개발할 때만: 주소에 ?alive 를 붙이면 크게 보기에서 움직이는 모습을 미리 본다 (움직임 설정을 확인하는 용도. 실제 앱에서는 멈춘 그림만 보인다) */
const ALIVE_PREVIEW = import.meta.env.DEV && new URLSearchParams(window.location.search).has('alive');

const WHEEL_SENSITIVITY = 0.0015;
/** 칠이 바뀐 뒤 이만큼 기다렸다가 저장한다. */
const SAVE_DELAY_MS = 1200;

/**
 * 숨결의 붓으로 이 그림을 칠하면: ready 끝까지 칠하면 숨결이 깃든다, already 이미 깃든 그림,
 * cannot 아직 숨결을 받을 수 없는 그림 (움직임을 정해 두지 않았다). 뒤의 둘은 붓을 쓰지 않는다.
 */
const breathFor = (id: string): Exclude<BreathOutcome, 'breathed'> =>
  !aliveRecipe(id) ? 'cannot' : isPaintingAlive(loadDecor(), id) ? 'already' : 'ready';

/**
 * 이 그림에서 쓸 수 있는 붓 (화실 꾸밈에서 읽는다: 산 붓, 남은 숨결의 붓).
 * 숨결의 붓은 다른 그림에 쓰기 시작했으면 이 그림에서는 쓸 수 없다
 */
const ownedIn = (paintingId: string): BrushId[] => {
  const decor = loadDecor();
  return ownedBrushes(decor.unlocks, canUseBreathBrushIn(decor, paintingId) ? 1 : 0);
};

/** 숨결의 붓을 가지고 있는데 다른 그림에 쓰는 중이면 그 그림 (붓 목록에 고를 수 없게 보인다) */
const breathElsewhere = (paintingId: string): string | null => {
  const painting = breathBrushPainting(loadDecor());
  return painting && painting !== paintingId ? painting : null;
};

type DialogKind = 'complete' | 'painter' | 'gallery' | 'reset' | null;

interface ColoringScreenProps {
  paintingId: string;
  /** 캔버스 뒤에 보일 화실: 3D 화실, 또는 예전 2D 화실. 없으면 단색 배경. */
  backdrop?: { kind: '3d' } | { kind: '2d'; layout: AtelierLayout };
  /** 주면 왼쪽 위에 화실로 돌아가는 버튼이 생긴다. */
  onExit?(): void;
  /** 주면 제목을 눌러 다른 그림으로 바꿀 수 있다 (지금 그림을 저장한 뒤 부른다). */
  onSwitchPainting?(paintingId: string): void;
  /**
   * 브라우저의 뒤로 가기를 누른 횟수 (누를 때마다 1씩 는다).
   * 처음 한 번은 실수일 수 있어 넘어가고, 두 번째부터 화실로 갈지 묻는다.
   */
  backPresses?: number;
  /** 그림이 다 열려 칠할 수 있게 됐을 때 (처음 들어올 때의 로딩 화면이 이것을 기다린다). */
  onReady?(): void;
}

export function ColoringScreen({ paintingId, backdrop, onExit, onSwitchPainting, backPresses = 0, onReady }: ColoringScreenProps) {
  const atelier = backdrop?.kind === '2d' ? backdrop.layout : undefined;
  const use3d = backdrop?.kind === '3d';
  const backdropHostRef = useRef<HTMLDivElement>(null);
  const backdrop3dRef = useRef<EaselBackdrop | null>(null);
  const paperRef = useRef<{ paper: ScreenRect; width: number; height: number } | null>(null);
  /** 이젤을 종이에 다시 맞추려고 잡아 둔 다음 프레임 */
  const followFrame = useRef(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const paletteRef = useRef<HTMLElement>(null);
  const completedRef = useRef(false);
  /** 붓으로 칠하는 중 (손가락·마우스를 누르고 있다). 다 칠했어도 뗄 때까지 완성을 미룬다 */
  const pressingRef = useRef(false);
  /** 붓을 뗄 때마다 는다: 미뤄 둔 완성을 다시 살핀다 */
  const [released, setReleased] = useState(0);
  const onBrushPress = useCallback((pressing: boolean) => {
    pressingRef.current = pressing;
    if (!pressing) setReleased((n) => n + 1);
  }, []);
  /**
   * 이 그림이 열 때 이미 작품집에 있었는가.
   * 받은 횟수를 적기 전에 완성한 그림은 작품집에 있으면 한 번 받은 것으로 치므로, 다시 완성하면 그 위에 더한다.
   */
  const hadGalleryRef = useRef(false);
  /** 다 칠한 그림인가 (위쪽의 공유 버튼을 보일지 정한다) */
  const [isComplete, setIsComplete] = useState(false);
  /** 이미 받은 "나는 어떤 화가?" 결과 */
  const [painterResult, setPainterResult] = useState<PainterResult | null>(null);
  const filledRef = useRef(0);
  const saveTimer = useRef<number | null>(null);
  const onChangeRef = useRef<() => void>(() => {});
  const readyRef = useRef<(() => void) | undefined>(undefined);
  readyRef.current = onReady;
  /** 연 뒤로 칠하거나 지운 것이 있는가. 없으면 저장하지 않는다: 아무것도 안 하고 나갈 때 빈 그림이
   *  "새로 저장한 것" 이 되어, 다른 기기에서 칠한 것을 덮어쓰지 않게 한다. */
  const dirtyRef = useRef(false);

  const [view, setView] = useState<ColoringView | null>(null);
  /** 붓이 걸어 두는 손잡이 (캔버스를 눌러 칠할 때 쓴다) */
  const brushHandle = useRef<BrushHandle | null>(null);
  const [painting, setPainting] = useState<LoadedPainting | null>(null);
  const [tool, setTool] = useState<Tool | null>(null);
  /** 쓰는 붓과 색칠 범위 (화실 메뉴의 '붓 교체' 에서 산 붓을 고른다). 범위는 붓마다 고를 수 있는 것이 다르다. */
  // 숨결의 붓을 다른 그림에 쓰는 중이면 이 그림에서는 그 전에 쓰던 붓으로 칠한다 (저장해 둔 선택은 그대로 두어, 그 그림에 가면 다시 숨결의 붓)
  const [brushChoice, setBrushChoice] = useState(() => loadBrushChoice(ownedIn(paintingId)));
  const brushInfo = BRUSHES[brushChoice.brush];
  const brushChoiceRef = useRef(brushChoice);
  brushChoiceRef.current = brushChoice;
  /** 이번 완성에서 숨결의 붓이 한 일 (완성 창에 보인다) */
  const [breathOutcome, setBreathOutcome] = useState<BreathOutcome | null>(null);
  /** 숨결의 붓으로 이 그림을 다 칠하면 어떻게 되는지 (붓 바꾸기 목록과 위쪽 붓 표시) */
  // 그릴 때마다 꾸밈에서 읽는다: 숨결의 붓으로 완성하면 이미 숨결이 깃든 그림이 되고, 다른 기기에서 바뀌기도 한다
  const breathState = breathFor(paintingId);
  /** 위쪽 붓 표시를 눌러 연 붓 바꾸기 목록 */
  const [brushPickerOpen, setBrushPickerOpen] = useState(false);
  usePopupClose(() => setBrushPickerOpen(false), brushPickerOpen);
  // 떠 있는 패널(붓 목록, 설정, 완성 예시, 내 물감)은 밖을 누르면 닫는다. 여닫는 버튼과 패널 자체는 안으로 친다
  const brushPillRef = useRef<HTMLButtonElement>(null);
  const brushPickerRef = useRef<HTMLDivElement>(null);
  const settingsButtonRef = useRef<HTMLButtonElement>(null);
  const settingsRef = useRef<HTMLDivElement>(null);
  const referenceButtonRef = useRef<HTMLButtonElement>(null);
  const referenceRef = useRef<HTMLDivElement>(null);
  /** 크게 본 완성 예시: 누르면 크게 보기만 닫고 작은 완성 예시는 남긴다 */
  const bigReferenceRef = useRef<HTMLButtonElement>(null);
  const customButtonRef = useRef<HTMLButtonElement>(null);
  const customRef = useRef<HTMLDivElement>(null);
  useOutsideClose(brushPickerOpen, () => setBrushPickerOpen(false), brushPillRef, brushPickerRef);
  /** 붓 바꾸기 목록에 보일 가진 붓 (열 때마다 다시 읽는다) */
  const [owned, setOwned] = useState(() => ownedIn(paintingId));
  /** 숨결의 붓을 쓰는 다른 그림 (목록에 고를 수 없는 숨결의 붓으로 보인다. 열 때마다 다시 읽는다) */
  const [breathLockedTo, setBreathLockedTo] = useState(() => breathElsewhere(paintingId));
  /**
   * 그림 바꾸기로 다른 그림을 열면 이 화면은 그대로 두고 그림만 바뀐다: 붓을 그 그림에 맞게 다시 고른다.
   * 숨결의 붓을 다른 그림에 쓰는 중이면 그 전에 쓰던 붓으로 (없으면 기본 붓)
   */
  const [brushPainting, setBrushPainting] = useState(paintingId);
  if (brushPainting !== paintingId) {
    setBrushPainting(paintingId);
    setBrushChoice(loadBrushChoice(ownedIn(paintingId)));
    setOwned(ownedIn(paintingId));
    setBreathLockedTo(breathElsewhere(paintingId));
    setBrushPickerOpen(false);
  }
  /**
   * 가진 붓 가운데 다른 붓으로 바꾼다. 숨결의 붓으로 바꾸면 쓰던 붓을 기억해 두고,
   * 숨결의 붓에서 다른 붓으로 바꿔도 붓은 그대로 이 그림에 남는다 (이 그림을 완성하면 숨결이 깃든다)
   */
  const pickBrush = (id: BrushId) => {
    setBrushPickerOpen(false);
    if (id === brushChoice.brush || !ownedIn(paintingId).includes(id)) return;
    const next = chooseBrush(brushChoice, id);
    setBrushChoice(next);
    saveBrushChoice(next);
  };
  const chooseSize = (size: number) => {
    if (!brushInfo.sizes.includes(size)) return;
    const next = { ...brushChoice, size };
    setBrushChoice(next);
    saveBrushChoice(next);
  };
  const [progress, setProgress] = useState({ filled: 0, total: 0 });
  const [history, setHistory] = useState({ undo: false, redo: false });
  const [settings, setSettings] = useState<Settings>(loadSettings);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [showReference, setShowReference] = useState(false);
  /** 완성 예시를 화면 가득 크게 보는 중 */
  const [bigReference, setBigReference] = useState(false);
  const [dialog, setDialog] = useState<DialogKind>(null);
  const [artworkUrl, setArtworkUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** 나만의 물감 (화실 책상의 팔레트에서 만든다) */
  const [customColors, setCustomColors] = useState(() => loadDecor().colors ?? []);
  /** 물감 줄 오른쪽의 "내 물감" 이 펼쳐져 있는가 */
  const [customOpen, setCustomOpen] = useState(false);
  // 설정·내 물감 패널도 뒤로 가기로 닫는다 (창들은 Dialog 가 스스로 등록한다)
  usePopupClose(() => setSettingsOpen(false), settingsOpen);
  usePopupClose(() => setCustomOpen(false), customOpen);
  useOutsideClose(settingsOpen, () => setSettingsOpen(false), settingsButtonRef, settingsRef);
  useOutsideClose(customOpen, () => setCustomOpen(false), customButtonRef, customRef);
  // 완성 예시도 뒤로 가기로 닫는다
  usePopupClose(() => setShowReference(false), showReference);
  usePopupClose(() => setBigReference(false), bigReference);
  useOutsideClose(showReference, () => setShowReference(false), referenceButtonRef, referenceRef, bigReferenceRef);
  useEffect(
    () =>
      // 다른 기기에서 만든 물감을 받아 오면 바로 보여 준다
      onRemoteApplied((kinds) => {
        if (kinds.has('decor')) setCustomColors(loadDecor().colors ?? []);
      }),
    [],
  );
  const loggedIn = useAuth().user !== null;
  /** 이번에 완성해서 얻은 색칠 포인트 (처음 완성한 그림만) */
  const [earned, setEarned] = useState(0);
  /** 뒤로 가기를 두 번째 눌렀을 때 화실로 갈지 묻는 창 */
  const [askExit, setAskExit] = useState(false);
  const firstBack = useRef<number | null>(null);
  /**
   * 마지막으로 본 뒤로 가기 횟수. 처음 값은 이 화면을 열 때의 횟수라, 그 전에 누른 것(화실에서 등)은 세지 않는다.
   * 횟수가 실제로 늘었을 때만 반응한다: onExit 처럼 다시 그릴 때마다 새로 만들어지는 값 때문에 이 효과가 다시 돌아도
   * 창이 뜨지 않게 (색을 바꿔 저장하면 화면이 다시 그려지면서 이 창이 뜨던 문제).
   */
  const lastBack = useRef(backPresses);
  useEffect(() => {
    if (backPresses === lastBack.current || !onExit) return;
    lastBack.current = backPresses;
    if (firstBack.current === null) {
      // 처음 한 번은 넘어간다
      firstBack.current = backPresses;
      return;
    }
    setAskExit(true);
  }, [backPresses, onExit]);
  /** 제목을 눌러 그림을 바꾸는 중이면 사진으로 만든 그림의 목록 */
  const [choices, setChoices] = useState<StoredPaintingSummary[] | null>(null);
  const meta: PaintingMeta | null = painting?.meta ?? null;
  /** 붓 다루는 법을 해 봤는가. 로그인하지 않았으면 접속할 때마다 다시 알려 준다. */
  const [hintsDone, markHint] = useHintsDone();
  /** 색칠 버프가 남은 시간 (초). 걸려 있지 않으면 0 */
  const [buffLeft, setBuffLeft] = useState(() => Math.ceil(paintBuffLeft() / 1000));
  /** 필요한 곳을 모두 칠한 물감 번호 (칠한 칸 수가 바뀔 때마다 다시 센다) */
  const filledCount = progress.filled;
  const done = useMemo(() => (view && filledCount >= 0 ? view.finishedColors() : new Set<number>()), [view, filledCount]);
  /** 색칠 습관 ("나는 어떤 화가?"). 그림마다 이 브라우저에 저장한다. */
  const habitsRef = useRef<HabitRecorder | null>(null);
  /** 이번에 열었을 때 이미 다 칠해져 있던 물감 (다 칠한 순서에 넣지 않는다) */
  const doneAtOpen = useRef<Set<number> | null>(null);
  useEffect(() => {
    if (!view) return;
    const recorder = new HabitRecorder(loadHabits(paintingId));
    habitsRef.current = recorder;
    view.habits = recorder;
    setPainterResult(savedPainter(recorder.stats));
    doneAtOpen.current = null;
    return () => {
      saveHabits(paintingId, recorder.stats);
      view.habits = null;
      if (habitsRef.current === recorder) habitsRef.current = null;
    };
  }, [view, paintingId]);
  useEffect(() => {
    const recorder = habitsRef.current;
    if (!recorder || !view) return;
    if (doneAtOpen.current === null) {
      doneAtOpen.current = new Set(done);
      return;
    }
    for (const n of done) if (!doneAtOpen.current.has(n)) recorder.colorDone(n);
  }, [done, view]);

  // ── 3D 화실 배경 (이젤 앞 시점) ────────────────────
  useEffect(() => {
    const host = backdropHostRef.current;
    if (!use3d || !host) return;
    let created: EaselBackdrop | null = null;
    try {
      created = new EaselBackdrop(host);
      backdrop3dRef.current = created;
      const last = paperRef.current;
      if (last) created.place(last.paper, last.width, last.height);
    } catch (e) {
      console.warn('3D 화실 배경을 그릴 수 없습니다.', e);
    }
    return () => {
      created?.destroy();
      backdrop3dRef.current = null;
    };
  }, [use3d]);

  // 이젤에는 마지막으로 고른 그림을 올린다 (아직 한 번도 칠하지 않았어도)
  useEffect(() => savePickedPainting(paintingId), [paintingId]);

  // ── 그림 불러오기, 이어 칠하기 ─────────────────────
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let cancelled = false;
    let created: ColoringView | null = null;

    (async () => {
      try {
        dirtyRef.current = false;
        const loaded = await loadPainting(paintingId);
        if (cancelled) return;
        const v = await ColoringView.create(host, loaded, {
          onProgress: (filled, total) => setProgress({ filled, total }),
          // 확대·축소 버튼을 없앴으므로 배율은 보여 주지 않는다 (휠·두 손가락으로 확대)
          onZoom: () => {},
          onHistory: (undo, redo) => setHistory({ undo, redo }),
          onChange: () => onChangeRef.current(),
          // 캔버스를 누르고 끌면 그림을 옮기고, 끌지 않고 톡 누르면 아직 칠하지 않은 칸으로 붓끝만 옮긴다
          onCanvasPointer: (phase, x, y) => brushHandle.current?.canvasPointer(phase, x, y) ?? false,
          onCanvasTap: (x, y) => brushHandle.current?.canvasTap(x, y) ?? false,
          onLayout: (paper, width, height) => {
            paperRef.current = { paper, width, height };
            backdrop3dRef.current?.place(paper, width, height);
          },
          // 확대·축소, 옮기기: 이젤도 함께 따라와 종이가 늘 이젤 위에 있다 (한 프레임에 한 번만 다시 그린다)
          onPaperMove: (paper, width, height) => {
            paperRef.current = { paper, width, height };
            if (followFrame.current) return;
            followFrame.current = requestAnimationFrame(() => {
              followFrame.current = 0;
              const last = paperRef.current;
              if (last) backdrop3dRef.current?.place(last.paper, last.width, last.height);
            });
          },
        }, { atelier });
        created = v;
        let completed = false;
        try {
          completed = await restoreSession(v, loaded.meta);
        } catch (e) {
          console.warn('저장된 그림을 불러오지 못했습니다.', e);
        }
        if (cancelled) {
          v.destroy();
          return;
        }
        completedRef.current = completed;
        setIsComplete(completed);
        filledRef.current = v.engine.filledCount();
        setView(v);
        setPainting(loaded);
        readyRef.current?.();
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : String(e));
        // 못 열었어도 알린다 (로딩 화면이 이것을 기다리고 있을 수 있다)
        readyRef.current?.();
      }
    })();

    return () => {
      cancelled = true;
      cancelAnimationFrame(followFrame.current);
      followFrame.current = 0;
      created?.destroy();
      setView(null);
      setPainting(null);
    };
  }, [paintingId, atelier]);

  // ── 자동 저장 ──────────────────────────────────────
  const saveNow = useCallback((): Promise<void> => {
    if (saveTimer.current !== null) {
      window.clearTimeout(saveTimer.current);
      saveTimer.current = null;
    }
    if (habitsRef.current) saveHabits(paintingId, habitsRef.current.stats);
    if (!view || !meta || !dirtyRef.current) return Promise.resolve();
    dirtyRef.current = false;
    return saveSession(view, meta, completedRef.current).catch((e) => console.warn('그림을 저장하지 못했습니다.', e));
  }, [view, meta, paintingId]);

  useEffect(() => {
    onChangeRef.current = () => {
      dirtyRef.current = true;
      if (saveTimer.current !== null) window.clearTimeout(saveTimer.current);
      saveTimer.current = window.setTimeout(() => void saveNow(), SAVE_DELAY_MS);
    };
    // 화면을 떠날 때는 기다리지 않고 바로 저장한다.
    const onHide = () => {
      if (document.visibilityState === 'hidden' && saveTimer.current !== null) void saveNow();
    };
    document.addEventListener('visibilitychange', onHide);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      if (saveTimer.current !== null) void saveNow();
    };
  }, [saveNow]);

  // 열 때 이미 작품집에 있던 그림인가 (포인트를 받은 횟수를 셀 때 쓴다)
  useEffect(() => {
    let off = false;
    hadGalleryRef.current = false;
    void loadGalleryItem(paintingId)
      .then((item) => {
        if (!off) hadGalleryRef.current = !!item;
      })
      .catch(() => {});
    return () => {
      off = true;
    };
  }, [paintingId]);

  // ── 진행도: 칸을 다 칠했을 때, 그림을 완성했을 때 ──
  useEffect(() => {
    if (!view || progress.total === 0) return;
    if (progress.filled > filledRef.current) sound.fill();
    filledRef.current = progress.filled;
    // 붓을 누른 채 칠하는 중에는 완성하지 않는다: 마지막 칸을 칠하고 손을 뗄 때 완성한다
    if (pressingRef.current) return;
    // 모든 칸을 다 칠해야 완성이다 (남은 칸을 저절로 채우지 않는다)
    if (progress.filled === progress.total && !completedRef.current) {
      completedRef.current = true;
      setIsComplete(true);
      sound.complete();
      setDialog('complete');
      // 완성할 때마다 색칠 포인트를 얻는다 (같은 그림을 다시 칠해 완성해도 또 받는다).
      // 작품집은 그림마다 한 장만 남으므로, 받은 횟수는 화실 꾸밈에 적어 둔다 (계정에 동기화된다).
      const id = paintingId;
      const points = pointsFor(id);
      if (points > 0) saveDecor(addEarned(loadDecor(), id, hadGalleryRef.current ? 1 : 0));
      hadGalleryRef.current = true;
      setEarned(points);
      // 숨결의 붓을 쓴 그림을 끝까지 칠했다 (마지막을 다른 붓으로 칠했어도): 붓 하나를 쓰고 이 그림에 숨결을 불어넣는다.
      // 숨결의 붓을 쥐고 있었으면 그 전에 쓰던 붓으로 돌아간다.
      // 숨결을 받을 수 없거나 이미 깃든 그림이면 붓을 쓰지 않는다 (숨결의 붓은 그대로 남는다)
      const choice = brushChoiceRef.current;
      const before = loadDecor();
      let outcome: BreathOutcome | null = null;
      if (choice.brush === 'breath' || breathBrushPainting(before) === id) {
        outcome = breathFor(id);
        const after = breatheIntoPainting(before, id);
        if (after !== before) saveDecor(after);
        if (outcome === 'ready') {
          if (breathBrushesHeld(after) < breathBrushesHeld(before)) {
            outcome = 'breathed';
            if (choice.brush === 'breath') {
              const back = previousBrush(choice, ownedBrushes(after.unlocks, 0));
              setBrushChoice(back);
              saveBrushChoice(back);
            }
          } else {
            outcome = null;
          }
        }
      }
      setBreathOutcome(outcome);
      void saveNow();
    }
  }, [progress, view, saveNow, paintingId, released]);

  // 완성 화면에 보여 줄 작품 이미지
  const showArtwork = dialog === 'complete' || dialog === 'painter';
  useEffect(() => {
    if (!showArtwork || !view) return;
    let cancelled = false;
    let url: string | null = null;
    view
      .renderArtwork()
      .then((blob) => {
        if (cancelled) return;
        url = URL.createObjectURL(blob);
        setArtworkUrl(url);
      })
      .catch((e) => console.warn(e));
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
      setArtworkUrl(null);
    };
  }, [showArtwork, view]);

  const paperRect = useCallback(() => paperRef.current?.paper ?? null, []);

  const brushSizeRef = useRef(brushChoice.size);
  brushSizeRef.current = brushChoice.size;
  useEffect(() => {
    view?.setBrushScale(brushScale() * (SIZE_SCALE[brushChoice.size] ?? 1));
  }, [view, brushChoice.size]);

  // ── 색칠 버프: 걸려 있는 동안 붓 범위 2배, 남은 시간 표시 ──
  useEffect(() => {
    const tick = () => {
      setBuffLeft(Math.ceil(paintBuffLeft() / 1000));
      // 고른 색칠 범위에 색칠 버프(2배)를 곱한다
      view?.setBrushScale(brushScale() * (SIZE_SCALE[brushSizeRef.current] ?? 1));
    };
    tick();
    const timer = window.setInterval(tick, 500);
    const stop = onPaintBuff(tick);
    return () => {
      window.clearInterval(timer);
      stop();
    };
  }, [view]);

  // ── 붓, 설정 ───────────────────────────────────────
  useEffect(() => {
    if (!view || !meta) return;
    if (tool === null) {
      view.setBrush(null);
    } else if (tool === 'eraser') {
      view.setBrush({ kind: 'erase' });
    } else {
      // 고흐의 붓은 같은 색이어도 붓자국 무늬로 칠한다
      const style = brushChoice.brush === 'gogh' ? ('gogh' as const) : undefined;
      const hex = isCustomTool(tool) ? tool : meta.palette.find((p) => p.number === tool)?.color;
      view.setBrush(hex ? { kind: 'paint', color: hexToRgb(hex), ...(style ? { style } : {}) } : null);
    }
  }, [tool, meta, view, brushChoice.brush]);

  useEffect(() => {
    sound.setEnabled(settings.sound);
    view?.setLabelsVisible(settings.numbers);
    saveSettings(settings);
  }, [settings, view]);

  const pickTool = useCallback(
    (next: Tool, how: 'tap' | 'dip' = 'tap') => {
      habitsRef.current?.pick(how, next);
      setTool(next);
      sound.dip();
      if (next !== 'eraser') markHint('dip');
    },
    [markHint],
  );
  /** 이 화면에서 숨결의 붓을 이 그림에 묶었다 (칠할 때마다 꾸밈을 읽지 않게) */
  const breathStartedRef = useRef(false);
  // 다른 그림을 열면 그 그림에서 다시 셈한다
  useEffect(() => {
    breathStartedRef.current = false;
  }, [paintingId]);
  const onPaint = useCallback(() => {
    if (tool !== 'eraser') markHint('paint');
    // 숨결의 붓으로 칠하기 시작한 순간 이 그림에 묶는다: 이제 이 그림에만 쓸 수 있다.
    // 숨결을 받을 수 없거나 이미 깃든 그림, 다 칠한 그림에서는 묶지 않는다 (붓을 헛되이 묶어 두지 않게)
    if (tool === 'eraser' || breathStartedRef.current || completedRef.current || brushChoiceRef.current.brush !== 'breath') return;
    breathStartedRef.current = true;
    if (breathFor(paintingId) !== 'ready') return;
    const before = loadDecor();
    const after = startBreathBrush(before, paintingId);
    if (after !== before) saveDecor(after);
  }, [tool, markHint, paintingId]);

  /** 붓 안내: 먼저 손잡이를 잡아 물감에 담그고, 그다음 붓 끝으로 칠한다 */
  const brushCue: 'handle' | 'tip' | null =
    tool === null ? (hintsDone.has('dip') ? null : 'handle') : tool !== 'eraser' && !hintsDone.has('paint') ? 'tip' : null;

  const shakePalette = useCallback(() => {
    paletteRef.current?.animate(
      [{ translate: '0 0' }, { translate: '-8px 0' }, { translate: '8px 0' }, { translate: '-5px 0' }, { translate: '0 0' }],
      { duration: 360 },
    );
  }, []);

  // ── 휠 확대·축소, 단축키 ───────────────────────────
  useEffect(() => {
    const root = rootRef.current;
    if (!root || !view) return;
    // 붓이나 HUD 위에서 휠을 돌려도 확대·축소되도록 화면 전체에서 받는다.
    const onWheel = (e: WheelEvent) => {
      if ((e.target as Element).closest('.dialog')) return;
      e.preventDefault();
      view.zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * WHEEL_SENSITIVITY));
    };
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      const key = e.key.toLowerCase();
      if (key === 'z' && !e.shiftKey) view.undo();
      else if (key === 'y' || (key === 'z' && e.shiftKey)) view.redo();
      else return;
      e.preventDefault();
    };
    root.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('keydown', onKey);
    return () => {
      root.removeEventListener('wheel', onWheel);
      window.removeEventListener('keydown', onKey);
    };
  }, [view]);

  const closeDialog = useCallback(() => setDialog(null), []);

  /** "나는 어떤 화가?" 를 연다. 처음 열 때 결과를 정해 저장하고, 그 뒤로는 같은 결과를 보여 준다. */
  const openPainter = () => {
    if (!painterResult && meta) {
      const stats = habitsRef.current?.stats ?? loadHabits(paintingId);
      const result = judgePainter(stats, { regions: progress.total, colors: meta.palette.length, id: paintingId });
      stats.result = { code: result.type.code, axes: result.axes };
      saveHabits(paintingId, stats);
      setPainterResult(result);
    }
    setDialog('painter');
  };

  const toggle = (key: keyof Settings) => (
    <label className="settings__row">
      <span>{{ sound: '효과음', numbers: '번호 표시' }[key]}</span>
      <input
        type="checkbox"
        checked={settings[key]}
        onChange={(e) => setSettings((s) => ({ ...s, [key]: e.target.checked }))}
      />
    </label>
  );

  return (
    <div className="coloring" ref={rootRef}>
      {/* 화실 배경 자리: 3D 화실이면 여기에 이젤 앞 시점이 그려진다. */}
      <div className="coloring__backdrop" ref={backdropHostRef} />
      <div className="coloring__canvas" ref={hostRef} />
      {/* 색칠 버프가 걸려 있는 동안 캔버스 위로 떨어지는 별가루 */}
      <StardustOverlay active={buffLeft > 0} paperRect={paperRect} />

      {error && <p className="coloring__message">{error}</p>}
      {!error && !meta && <p className="coloring__message">그림을 불러오는 중…</p>}

      {meta && view && painting && (
        <>
          <header className="coloring__top">
            {onExit && (
              <button
                className="icon-button icon-button--labeled"
                aria-label="화실로 돌아가기"
                title="화실로 돌아가기"
                onClick={() => {
                  void saveNow().then(onExit);
                }}
              >
                <span aria-hidden="true">🏠</span>
                <span className="icon-button__label">화실</span>
              </button>
            )}
            <button
              type="button"
              className={`pill pill--button pill--brush${brushChoice.brush === 'breath' ? ' pill--breath' : ''}`}
              data-brush={brushChoice.brush}
              data-state={brushChoice.brush === 'breath' ? breathState : undefined}
              ref={brushPillRef}
              data-testid="brush-pill"
              aria-expanded={brushPickerOpen}
              aria-haspopup="menu"
              aria-label={`${brushInfo.label} · 붓 바꾸기`}
              title={brushChoice.brush === 'breath' ? BREATH_NOTE[breathState] : '눌러서 가진 붓 가운데 다른 붓으로 바꿔요'}
              onClick={() => {
                setOwned(ownedIn(paintingId));
                setBreathLockedTo(breathElsewhere(paintingId));
                setSettingsOpen(false);
                setBrushPickerOpen((v) => !v);
              }}
            >
              {brushChoice.brush === 'breath' ? '🌙' : '🖌️'} {brushInfo.label} <span className="pill__caret" aria-hidden="true">▾</span>
            </button>
            {buffLeft > 0 && (
              <div className="pill pill--buff" aria-label={`색칠 버프: 붓 범위 2배, ${buffLeft}초 남음`} title="차를 마셔서 붓이 2배로 넓게 칠해져요">
                ✨ ×2 · {buffLeft}초
              </div>
            )}
            <div className="pill" aria-label="칠한 칸 수">
              🎨 {progress.filled} / {progress.total}
            </div>
            {onSwitchPainting ? (
              <button
                className="pill pill--title pill--button"
                aria-label={`${meta.title} · 다른 그림 고르기`}
                title="눌러서 다른 그림 고르기"
                onClick={() => {
                  void listStoredPaintings()
                    .catch(() => [])
                    .then(setChoices);
                }}
              >
                {meta.title} <span aria-hidden="true">▾</span>
              </button>
            ) : (
              <div className="pill pill--title">{meta.title}</div>
            )}
            <span className="coloring__spacer" />
            {/* 휴대폰 세로 화면에서 되돌리기·확대를 아랫줄로 내리는 줄바꿈 */}
            <span className="coloring__break" />
            <div className="segmented" role="group" aria-label="되돌리기">
              <button aria-label="되돌리기" disabled={!history.undo} onClick={() => view.undo()}>
                ↶
              </button>
              <button aria-label="다시 하기" disabled={!history.redo} onClick={() => view.redo()}>
                ↷
              </button>
            </div>
            <button
              className="icon-button"
              ref={referenceButtonRef}
              aria-label="완성 예시 보기"
              aria-pressed={showReference}
              onClick={() => setShowReference((v) => !v)}
            >
              👁
            </button>
            {isComplete && painterResult && (
              <button
                className="icon-button icon-button--labeled icon-button--share"
                aria-label="나는 어떤 화가? 공유하기"
                title="나는 어떤 화가? 공유하기"
                data-testid="top-share"
                onClick={() => setDialog('painter')}
              >
                <span aria-hidden="true">📤</span>
                <span className="icon-button__label">공유</span>
              </button>
            )}
            <button className="icon-button" aria-label="내 갤러리" onClick={() => setDialog('gallery')}>
              🖼
            </button>
            <button
              className="icon-button"
              aria-label="설정"
              ref={settingsButtonRef}
              aria-expanded={settingsOpen}
              onClick={() => {
                setBrushPickerOpen(false);
                setSettingsOpen((v) => !v);
              }}
            >
              ⚙
            </button>
          </header>

          {showReference && (
            <div ref={referenceRef} className="reference" data-testid="reference">
              <button className="reference__image" aria-label="완성 예시 크게 보기" onClick={() => setBigReference(true)}>
                <img src={painting.referenceUrl} alt="완성 예시" />
              </button>
              <div className="reference__bar">
                <span>완성 예시</span>
                <button className="reference__action" data-testid="reference-big" onClick={() => setBigReference(true)}>
                  🔍 크게 보기
                </button>
                <button className="reference__action" aria-label="완성 예시 닫기" onClick={() => setShowReference(false)}>
                  ✕
                </button>
              </div>
            </div>
          )}
          {bigReference && (
            // 화면 가득 크게: 아무 데나 누르거나 뒤로 가기로 닫는다. 멈춘 완성 예시만 보여 준다 (움직임은 전시관에서 숨결을 불어넣어야 볼 수 있다)
            <button ref={bigReferenceRef} className="reference-big" data-testid="reference-big-view" aria-label="크게 본 완성 예시 닫기" onClick={() => setBigReference(false)}>
              {ALIVE_PREVIEW ? (
                <AliveReference paintingId={paintingId} src={painting.referenceUrl} alt="완성 예시 크게 보기" />
              ) : (
                <img src={painting.referenceUrl} alt="완성 예시 크게 보기" />
              )}
              <span className="reference-big__hint">누르면 닫혀요</span>
            </button>
          )}

          {brushPickerOpen && (
            <div ref={brushPickerRef} className="brush-picker" role="menu" aria-label="붓 바꾸기" data-testid="brush-picker">
              {owned.map((id) => {
                const info = BRUSHES[id];
                const range = `색칠 범위 ${Math.min(...info.sizes)}~${Math.max(...info.sizes)}`;
                return (
                  <button
                    key={id}
                    type="button"
                    role="menuitemradio"
                    aria-checked={brushChoice.brush === id}
                    className="brush-picker__item"
                    data-brush={id}
                    onClick={() => pickBrush(id)}
                  >
                    <BrushPreview kind={id} />
                    <span className="brush-picker__text">
                      <strong>
                        {info.label}
                        {brushChoice.brush === id && <em className="brush-picker__using">쓰는 중</em>}
                      </strong>
                      <span>{info.consumable ? `${BREATH_NOTE[breathState]} · ${range}` : range}</span>
                    </span>
                  </button>
                );
              })}
              {breathLockedTo && (
                // 다른 그림에 쓰기 시작한 숨결의 붓: 보이기만 하고 고를 수 없다
                <button type="button" role="menuitemradio" aria-checked={false} aria-disabled="true" disabled className="brush-picker__item" data-brush="breath" data-testid="breath-locked">
                  <BrushPreview kind="breath" />
                  <span className="brush-picker__text">
                    <strong>{BRUSHES.breath.label}</strong>
                    <span>'{paintingTitle(breathLockedTo) ?? '다른 그림'}' 그림에 쓰는 중이라 그 그림에서만 쓸 수 있어요</span>
                  </span>
                </button>
              )}
              <p className="brush-picker__more">새 붓은 화실 메뉴의 '붓 교체'에서 색칠 포인트로 사요</p>
            </div>
          )}

          {settingsOpen && (
            <div ref={settingsRef} className="settings" role="group" aria-label="설정">
              {toggle('sound')}
              {toggle('numbers')}
              <button
                className="button button--danger"
                onClick={() => {
                  setSettingsOpen(false);
                  setDialog('reset');
                }}
              >
                처음부터 다시 칠하기
              </button>
            </div>
          )}

          {brushCue === 'handle' && <p className="coloring__hint">반짝이는 붓 손잡이를 잡고 물감에 붓끝을 담그거나, 물감을 눌러 골라요</p>}
          {brushCue === 'tip' && <p className="coloring__hint">그림을 누르면 붓이 가요 · 붓끝을 끌어서 칠해요</p>}

          {/* 색칠 범위: 1~5, 붓마다 고를 수 있는 범위가 다르다 */}
          <div className="brush-sizes" role="group" aria-label="색칠 범위" data-brush={brushChoice.brush}>
            {BRUSH_SIZES.map((size) => {
              const can = brushInfo.sizes.includes(size);
              return (
                <button
                  key={size}
                  type="button"
                  className="brush-sizes__button"
                  aria-pressed={brushChoice.size === size}
                  disabled={!can}
                  title={can ? `색칠 범위 ${size}` : `${brushInfo.label}로는 고를 수 없어요`}
                  data-size={size}
                  onClick={() => chooseSize(size)}
                >
                  <span className="brush-sizes__dot" style={{ width: 6 + size * 4, height: 6 + size * 4 }} aria-hidden="true" />
                </button>
              );
            })}
          </div>

          <footer className="palette" ref={paletteRef} aria-label="물감">
            {meta.palette.map((p) => (
              <div
                key={p.number}
                className={`pot${tool === p.number ? ' pot--selected' : ''} pot--tappable${done.has(p.number) ? ' pot--done' : ''}`}
                style={{ background: p.color }}
                data-pot={p.number}
                aria-label={`${p.number}번 물감${done.has(p.number) ? ' (다 칠했어요)' : ''}`}
                title={done.has(p.number) ? '이 색은 다 칠했어요' : undefined}
                onClick={() => pickTool(p.number)}
              >
                {p.number}
              </div>
            ))}
            <span className="palette__divider" />
            <div
              className={`pot pot--eraser${tool === 'eraser' ? ' pot--selected' : ''} pot--tappable`}
              data-pot="eraser"
              aria-label="지우개"
              title="지우개"
              onClick={() => pickTool('eraser')}
            >
              {/* 비스듬히 놓인 지우개: 분홍 고무에 파란 종이 띠, 아래로 지운 자국 */}
              <svg className="pot__eraser" viewBox="0 0 40 40" aria-hidden="true">
                <path d="M6 33 H22" stroke="#c9b6a4" strokeWidth="2.5" strokeLinecap="round" strokeDasharray="1 4" />
                <g transform="rotate(-38 20 20)">
                  <rect x="5" y="14" width="30" height="13" rx="3.5" fill="#f6a5b8" stroke="#8a5a4a" strokeWidth="2" />
                  <rect x="18" y="14" width="10" height="13" fill="#7fb2e5" stroke="#8a5a4a" strokeWidth="2" />
                  <path d="M8 17.5 H15" stroke="#fff" strokeOpacity="0.7" strokeWidth="2" strokeLinecap="round" />
                </g>
              </svg>
            </div>
            {/* 나만의 물감: 화실 책상의 팔레트에서 만든 색 */}
            <button
              className={`pot pot--custom${isCustomTool(tool) ? ' pot--selected' : ''}`}
              style={isCustomTool(tool) ? { background: tool } : undefined}
              aria-label="내 물감"
              ref={customButtonRef}
              aria-expanded={customOpen}
              title="내 물감"
              data-testid="custom-colors-button"
              onClick={() => setCustomOpen((v) => !v)}
            >
              {!isCustomTool(tool) && <span aria-hidden="true">🎨</span>}
            </button>
          </footer>

          {customOpen && (
            <div ref={customRef} className="custom-colors" role="group" aria-label="내 물감" data-testid="custom-colors">
              <p className="custom-colors__title">내 물감</p>
              {customColors.length === 0 ? (
                <p className="custom-colors__empty">화실 책상 위의 팔레트를 눌러 나만의 물감을 만들어 보세요</p>
              ) : (
                <div className="custom-colors__pots">
                  {customColors.map((c) => (
                    <div
                      key={c}
                      className={`pot pot--small pot--tappable${tool === c ? ' pot--selected' : ''}`}
                      style={{ background: c }}
                      data-pot={c}
                      aria-label={`내 물감 ${c}`}
                      onClick={() => pickTool(c as Tool)}
                    />
                  ))}
                </div>
              )}
            </div>
          )}

          <Brush view={view} kind={brushChoice.brush} palette={meta.palette} tool={tool} onDip={(t) => pickTool(t, 'dip')} onEmptyStroke={shakePalette} onPaint={onPaint} onPress={onBrushPress} cue={brushCue} handleRef={brushHandle} />

          {dialog === 'complete' && (
            <CompleteDialog artworkUrl={artworkUrl} points={loggedIn ? earned : 0} breath={breathOutcome} onClose={closeDialog} onGallery={() => setDialog('gallery')} onPainter={openPainter} />
          )}
          {dialog === 'painter' && painterResult && (
            <PainterDialog
              artworkUrl={artworkUrl}
              title={meta.title}
              paintingId={paintingId}
              result={painterResult}
              onClose={closeDialog}
              onGallery={() => setDialog('gallery')}
            />
          )}
          {dialog === 'gallery' && <GalleryDialog onClose={closeDialog} />}
          {askExit && onExit && (
            <ConfirmDialog
              title="색칠을 마치고 화실로 갈까요?"
              text="지금까지 칠한 것은 저장돼요. 화실에서 이젤을 누르면 이어서 칠할 수 있어요."
              confirmLabel="화실로 나가기"
              onClose={() => {
                setAskExit(false);
                // 다시 처음 한 번은 넘어가도록
                firstBack.current = null;
              }}
              onConfirm={() => {
                setAskExit(false);
                firstBack.current = null;
                void saveNow().then(onExit);
              }}
            />
          )}
          {choices && onSwitchPainting && (
            <PaintingPicker
              builtins={BUILTIN_PAINTINGS}
              current={paintingId}
              hung={new Set([...loadDecor().wall, ...(loadDecor().exhibit ?? [])].map((p) => p.paintingId).filter((id) => id !== paintingId))}
              photos={choices}
              onPick={(id) => {
                setChoices(null);
                if (id === paintingId) return;
                // 지금 그림을 저장한 뒤 바꾼다
                void saveNow().then(() => onSwitchPainting(id));
              }}
              onClose={() => setChoices(null)}
              onChange={setChoices}
              // 로그인하지 않았으면 고를 수 있는 그림만, 로그인했으면 벽에 걸린 그림도 (고를 수는 없게) 보여 준다
              hideHung={!loggedIn}
            />
          )}
          {dialog === 'reset' && (
            <ConfirmDialog
              title="처음부터 다시 칠할까요?"
              text="지금까지 칠한 것이 모두 지워지고 되돌릴 수 없어요. 갤러리에 걸린 작품은 그대로 남아요."
              confirmLabel="모두 지우기"
              onClose={closeDialog}
              onConfirm={() => {
                completedRef.current = false;
                setIsComplete(false);
                setPainterResult(null);
                view.clear();
                // 처음부터 다시 칠하면 습관도 처음부터 센다
                clearHabits(paintingId);
                const fresh = new HabitRecorder(loadHabits(paintingId));
                habitsRef.current = fresh;
                view.habits = fresh;
                setDialog(null);
              }}
            />
          )}
        </>
      )}
    </div>
  );
}

/** 숨결의 붓으로 이 그림을 다 칠하면 어떻게 되는지 */
const BREATH_NOTE: Record<Exclude<BreathOutcome, 'breathed'>, string> = {
  ready: '칠하기 시작하면 이 그림에만 쓸 수 있어요. 끝까지 칠하면 (다른 붓으로 마무리해도) 숨결이 깃들어 전시관에서 움직이고, 숨결의 붓은 사라져요',
  already: '이미 숨결이 깃든 그림이라, 다 칠해도 숨결의 붓은 그대로 남아요',
  cannot: '이 그림은 아직 숨결을 받을 수 없어요. 다 칠해도 숨결의 붓은 그대로 남아요',
};
