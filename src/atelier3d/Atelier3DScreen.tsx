import { useEffect, useRef, useState } from 'react';
import { usePopupClose } from '../app/popups';
import { Atelier3DView, type RoomArea } from './Atelier3DView';
import { WALL_SIZE_INFO, WALL_SIZE_KINDS, type WallPictureSizeKind, ATELIER_FRAMES, EXHIBIT_FRAMES, FRAME_INFO, FRAME_KINDS, loadDecor, MAX_WALL_PICTURES, PLANT_INFO, PLANT_KINDS, saveDecor, type PlantKind, type PlantSlot } from './decor';
import { WallPicker } from './WallPicker';
import { LoginNudge, UserButton } from '../auth/UserButton';
import { onRemoteApplied } from '../storage/changes';
import { useSync } from '../sync/SyncContext';
import { isTouchDevice } from '../app/device';
import { useAtelierBgm } from '../app/bgm';
import type { Activity } from './room';
import { hintItems } from './hints';
import { useHintsDone } from '../app/useHintsDone';
import { useAuth } from '../auth/AuthContext';
import { PaintingPicker } from '../photo/PaintingPicker';
import { PaletteDialog } from './PaletteDialog';
import { PhotoDialog } from '../photo/PhotoDialog';
import { listStoredPaintings, type StoredPaintingSummary } from '../storage/db';
import { BUILTIN_PAINTINGS, paintingTitle } from '../coloring/builtinPaintings';
import { ConfirmDialog, NoticeDialog } from '../coloring/dialogs';
import { AtelierMenu } from './AtelierMenu';
import { ScreenshotDialog } from './ScreenshotDialog';
import { BrushShopDialog } from './BrushShopDialog';
import { SkinDialog } from './SkinDialog';
import { OutfitDialog } from './OutfitDialog';
import { outfitUnlockId, type Outfit } from './outfits';
import { expandExhibitSpot, shrinkExhibitProps } from './exhibitWall';
import { FLOORS, WALL_PATTERNS, WALLPAPERS, type FloorId, type WallPattern, type WallPatternId, type WallpaperId } from './skins';
import { breathBrushesHeld, breathBrushPainting, buyBreathBrush, canBuyBreathBrush, exhibitExpandedOf, type UnlockId } from './decor';
import { BRUSHES, type BrushId } from '../coloring/brushes';
import { useCompleted } from '../progress/useCompleted';
import { BREATH_BRUSH_COST, CELLS_PER_POINT, earnedTimes, summarizePoints, UNLOCK_COST } from '../progress/points';
import { FURNITURE_IDS, FurnitureDialog } from './FurnitureDialog';
import type { PropKind } from './decor';
import '../atelier/atelier.css';
import './atelier3d.css';

/** 화실이 뜬 뒤 이만큼 지나서 가구 미리보기를 그리기 시작한다 (들어오자마자 끊기지 않게) */
const PREWARM_DELAY_MS = 1500;
/** 로딩 화면이 그려지지 않는 경우(창이 뒤에 있을 때)에도 이만큼 뒤에는 화실을 짓기 시작한다 */
const BUILD_DELAY_MS = 150;

interface Atelier3DScreenProps {
  /** 색칠을 마치고 돌아왔을 때는 의자에 앉은 채로 시작한다. */
  startSeated: boolean;
  /** @param paintingId 칠할 그림. 주지 않으면 기본 그림 */
  onStartColoring(paintingId?: string): void;
  /** 화실이 다 준비됐을 때 (로딩 화면이 이것을 기다렸다가 비켜 준다) */
  onReady?(): void;
}



export function Atelier3DScreen({ startSeated, onStartColoring, onReady }: Atelier3DScreenProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const startRef = useRef(onStartColoring);
  const readyRef = useRef(onReady);
  readyRef.current = onReady;
  /** 화실이 다 지어졌는가 (미리 그려 두기를 시작할 때 쓴다) */
  const [viewReady, setViewReady] = useState(false);
  const [activity, setActivity] = useState<Activity | null>(startSeated ? 'paint' : null);
  /** 쉬는 동안 소파에 누워 있는가 (안내 문구가 달라진다) */
  const [lying, setLying] = useState(false);
  const viewRef = useRef<Atelier3DView | null>(null);
  const [decor, setDecor] = useState(loadDecor);
  /** 화분을 고르는 중인 자리. 고르는 창이 닫혀 있으면 null. */
  const [plantSlot, setPlantSlot] = useState<PlantSlot | null>(null);
  // 화분 고르기 창도 뒤로 가기로 닫는다 (다른 팝업은 저마다 등록한다)
  usePopupClose(() => setPlantSlot(null), plantSlot !== null);
  /** 책상 위의 팔레트를 눌러 나만의 물감을 만드는 창이 열려 있는지 */
  const [paletteOpen, setPaletteOpen] = useState(false);
  /** 카메라를 눌러 사진을 올리는 창이 열려 있는지 */
  const [photoOpen, setPhotoOpen] = useState(false);
  /** 이젤에서 그림을 고르는 중이면 사진으로 만든 그림의 목록 */
  const [choices, setChoices] = useState<StoredPaintingSummary[] | null>(null);
  /** 그림 벽에 걸 그림을 고르는 창이 열려 있는지 */
  const [wallPickerOpen, setWallPickerOpen] = useState(false);
  /** 그림 벽에서 고른 그림 (옮기거나 치우는 중) */
  const [wallSelected, setWallSelected] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  /** 손가락으로 쓰는 기기인가 (휴대폰, 태블릿): 안내 문구와 조작이 다르다 */
  const [touch] = useState(isTouchDevice);
  /** 이젤 캔버스에 올라 있는 그림 (누르면 이어서 칠한다) */
  const [easelPainting, setEaselPainting] = useState<string | null>(null);
  const { status: syncStatus } = useSync();
  /** 다른 기기에서 꾸민 것과 작품을 받아 오는 중 */
  const loadingSaved = syncStatus?.state === 'syncing' && (syncStatus.downloading ?? 0) > 0;
  const [error, setError] = useState<string | null>(null);
  /**
   * 그림 걸기, 사진으로 그림 만들기는 로그인해야 쓸 수 있다 (만든 것을 계정에 저장하므로).
   * 로그인 기능이 꺼진 곳(설정이 없는 개발 환경)에서는 막지 않는다.
   */
  const auth = useAuth();
  const needLoginRef = useRef<(reason: string) => boolean>(() => false);
  /** 물건 돌리기·옮기기 안내를 보였는가 (화실에 들어올 때마다 한 번) */
  const propTipShown = useRef(false);
  needLoginRef.current = (reason: string) => {
    if (auth.mode === 'off' || auth.user) return false;
    if (auth.loading) setToast('로그인을 확인하는 중이에요. 잠시 뒤에 다시 눌러 주세요');
    else auth.openLogin(reason);
    return true;
  };
  /** 지금 있는 방 (화실, 전시관) */
  const [area, setArea] = useState<RoomArea>('atelier');
  // 배경 음악: 왼쪽 위 메뉴와 서랍장 위의 스피커가 같은 스위치를 쓴다 (화실·전시관에 있는 동안 튼다)
  const bgm = useAtelierBgm();
  // 색칠 포인트: 완성한 그림에서 얻고, 전시관을 열 때 쓴다 (progress/points.ts)
  const completed = useCompleted();
  const points = summarizePoints(earnedTimes(decor.earned, completed ?? []), decor.unlocks, decor.bonusPoints, decor.breathBrushes?.bought).points;
  /** 붓 교체 창이 열려 있다 */
  const [brushShopOpen, setBrushShopOpen] = useState(false);
  /** 색칠 포인트로 연다 (붓, 벽지, 바닥): 로그인하고 포인트가 넉넉해야 한다. 열었으면 true */
  const buyUnlock = (key: UnlockId, what: string, done: string): boolean => {
    if (needLoginRef.current(`${what}을(를) 사려면 로그인해 주세요. 색칠 포인트는 계정에 쌓여요.`)) return false;
    if (points < UNLOCK_COST[key]) {
      setToast(`🔒 색칠 포인트가 ${UNLOCK_COST[key] - points}점 모자라요 (지금 ${points}점)`);
      return false;
    }
    setDecor((previous) => {
      const next = { ...previous, unlocks: [...new Set([...(previous.unlocks ?? []), key])] };
      saveDecor(next);
      return next;
    });
    setToast(done);
    return true;
  };
  /** 숨결의 붓(한 번 쓰는 붓)을 산다: 로그인하고 포인트가 넉넉해야 하며, 가진 것을 다 써야 또 산다. 샀으면 true */
  const buyBreath = (): boolean => {
    const label = BRUSHES.breath.label;
    if (needLoginRef.current(`${label}을(를) 사려면 로그인해 주세요. 색칠 포인트는 계정에 쌓여요.`)) return false;
    if (!canBuyBreathBrush(decor)) {
      setToast(`🌙 ${label}은 한 번에 하나만 가질 수 있어요. 가진 붓을 다 쓰면 또 살 수 있어요`);
      return false;
    }
    if (points < BREATH_BRUSH_COST) {
      setToast(`🔒 색칠 포인트가 ${BREATH_BRUSH_COST - points}점 모자라요 (지금 ${points}점)`);
      return false;
    }
    setDecor((previous) => {
      const next = buyBreathBrush(previous);
      saveDecor(next);
      return next;
    });
    setToast(`✨ ${label}을 샀어요! 이 붓으로 그림을 끝까지 칠하면 그림에 숨결이 깃들어요`);
    return true;
  };
  /** 붓을 산다. 샀으면 true */
  const buyBrush = (id: BrushId): boolean => {
    if (BRUSHES[id].consumable) return buyBreath();
    const key = BRUSHES[id].unlock;
    if (!key) return false;
    return buyUnlock(key, BRUSHES[id].label, `🖌️ ${BRUSHES[id].label}를 샀어요! 색칠할 때 이 붓으로 칠해요`);
  };
  /** 의상 교체 창이 열려 있다 */
  const [outfitOpen, setOutfitOpen] = useState(false);
  /** 의상을 바꾼다: 화실의 캐릭터에 바로 입히고 저장한다 */
  const changeOutfit = (outfit: Outfit) => {
    setDecor((previous) => {
      const next = { ...previous };
      if (Object.keys(outfit).length) next.outfit = outfit;
      else delete next.outfit;
      saveDecor(next);
      return next;
    });
    viewRef.current?.setOutfit(outfit);
  };
  /** 전시관을 넓힐지 묻는 중 */
  const [askExpand, setAskExpand] = useState(false);
  /** 확장을 샀는가, 지금 넓혀져 있는가 */
  const expandOwned = decor.unlocks?.includes('exhibit-expand') ?? false;
  const exhibitExpanded = exhibitExpandedOf(decor);
  /** 줄이려 했는데 그림이 겹쳐서 줄이지 못했다 */
  const [shrinkBlocked, setShrinkBlocked] = useState(false);
  /** 전시관 확장: 벽마다 2배로 넓히고, 걸린 그림은 같은 벽의 같은 상대 위치로 옮겨 그대로 둔다 (이미 샀으면 포인트 없이) */
  const expandExhibit = () => {
    setAskExpand(false);
    if (expandOwned) setToast('🏛️ 전시관을 다시 넓혔어요');
    else if (!buyUnlock('exhibit-expand', '전시관 확장', '🏛️ 전시관이 두 배로 넓어졌어요!')) return;
    setDecor((previous) => {
      const next = { ...previous };
      delete next.exhibitSmall;
      if (previous.exhibit) next.exhibit = previous.exhibit.map((pic) => ({ ...pic, z: expandExhibitSpot(pic.z) }));
      saveDecor(next);
      viewRef.current?.applyDecor(next);
      return next;
    });
  };
  /** 전시관 축소: 처음 크기로 되돌린다. 그림은 같은 벽의 같은 상대 위치로(겹치면 빈자리로) 옮기고, 다 걸 수 없으면 떼어 달라고 한다 */
  const shrinkExhibit = () => {
    const plan = viewRef.current?.planExhibitShrink();
    if (!plan) {
      setShrinkBlocked(true);
      return;
    }
    setDecor((previous) => {
      const next = { ...previous, exhibitSmall: true as const };
      if (previous.exhibit) next.exhibit = plan;
      const props = shrinkExhibitProps(previous.props);
      if (props) next.props = props;
      saveDecor(next);
      viewRef.current?.applyDecor(next);
      return next;
    });
    setToast('↙️ 전시관을 처음 크기로 줄였어요. 그림 자리도 맞춰 두었어요');
  };
  /** 벽지·바닥 변경 창 */
  const [skinOpen, setSkinOpen] = useState<'wallpaper' | 'floor' | null>(null);
  const chooseSkin = (kind: 'wallpaper' | 'floor', id: WallpaperId | FloorId) => {
    setDecor((previous) => {
      const next = { ...previous };
      if (kind === 'wallpaper') {
        if (id === 'plaster') delete next.wallpaper;
        else next.wallpaper = id as WallpaperId;
      } else if (id === 'wood') delete next.floor;
      else next.floor = id as FloorId;
      saveDecor(next);
      viewRef.current?.setSkins(next);
      return next;
    });
  };
  /** 벽지 무늬를 바꾼다 (null 이면 무늬 없음). 색만 바꿀 때도 부른다 */
  const chooseWallPattern = (pattern: WallPattern | null) => {
    setDecor((previous) => {
      const next = { ...previous };
      if (pattern) next.wallPattern = pattern;
      else delete next.wallPattern;
      saveDecor(next);
      viewRef.current?.setSkins(next);
      return next;
    });
  };
  const buyWallPattern = (id: WallPatternId): boolean => {
    const info = WALL_PATTERNS[id];
    if (!info.unlock) return true;
    return buyUnlock(info.unlock, `${info.label} 무늬`, `✨ ${info.label} 무늬를 얹었어요`);
  };
  const buySkin = (kind: 'wallpaper' | 'floor', id: WallpaperId | FloorId): boolean => {
    const info = kind === 'wallpaper' ? WALLPAPERS[id as WallpaperId] : FLOORS[id as FloorId];
    if (!info.unlock) return true;
    return buyUnlock(info.unlock, info.label, `✨ ${info.label}(으)로 바꿨어요`);
  };
  /** 포인트로 전시관을 열지 묻는 중 */
  const [askUnlock, setAskUnlock] = useState(false);
  const exhibitOpen = decor.unlocks?.includes('exhibition') ?? false;
  /** 화실의 전시관 문을 눌렀을 때: 열려 있으면 들어가고, 아니면 포인트로 열지 묻는다 */
  const exhibitDoorRef = useRef<() => void>(() => {});
  exhibitDoorRef.current = () => {
    const view = viewRef.current;
    if (!view) return;
    if (exhibitOpen) {
      view.enterExhibit();
      return;
    }
    if (needLoginRef.current(`전시관은 로그인한 뒤 색칠 포인트 ${UNLOCK_COST.exhibition}점으로 열 수 있어요.`)) return;
    if (points >= UNLOCK_COST.exhibition) setAskUnlock(true);
    else setToast(`🔒 색칠 포인트 ${UNLOCK_COST.exhibition}점을 모아 전시관을 열어 보세요 (지금 ${points}점)`);
  };
  const unlockExhibit = () => {
    setAskUnlock(false);
    setDecor((previous) => {
      const next = { ...previous, unlocks: [...new Set([...(previous.unlocks ?? []), 'exhibition' as const])] };
      saveDecor(next);
      return next;
    });
    viewRef.current?.setExhibitOpen(true);
    viewRef.current?.enterExhibit();
    setToast('🏛️ 전시관이 열렸어요!');
  };
  /** 안내 문구에서 이미 해 본 조작. 로그인하지 않았으면 접속할 때마다 처음부터 보여 준다. */
  const [hintsDone, markHint] = useHintsDone();
  const markRef = useRef(markHint);
  /** 스피커를 누르면 부를 것 (3D 화실은 한 번만 만들므로 늘 지금 것을 가리키게 둔다) */
  const bgmRef = useRef(bgm.toggle);
  bgmRef.current = () => {
    bgm.toggle();
    // 음악은 천천히 커지고 작아지므로, 눌렀다는 것을 글로도 알려 준다
    setToast(bgm.on ? '🔇 배경 음악을 껐어요' : '🎵 배경 음악을 켰어요');
  };
  // 스피커 표시의 아이콘·이름을 지금 상태에 맞춘다 (🎵 켜짐, 🔇 꺼짐)
  useEffect(() => viewRef.current?.setBgmOn(bgm.on), [bgm.on, viewReady]);
  /** 바로 전의 활동 (차 마시기나 책 읽기에서 일어났는지 알려고) */
  const lastActivity = useRef(activity);

  useEffect(() => {
    startRef.current = onStartColoring;
  }, [onStartColoring]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let view: Atelier3DView | null = null;
    let cancelled = false;
    // 화실을 짓는 동안에는 화면이 멈춘다. 로딩 화면이 먼저 그려지도록 한 번 그린 뒤에 짓는다.
    const build = () => {
      if (cancelled) return;
      try {
        view = new Atelier3DView(
          host,
          {
            onActivityChange: (next, lying) => {
              if (next === null && (lastActivity.current === 'tea' || lastActivity.current === 'read' || lastActivity.current === 'rest')) markRef.current('standUp');
              lastActivity.current = next;
              setActivity(next);
              setLying(lying === true);
            },
            onControl: (kind) => markRef.current(kind),
            onPaintBuff: () => setToast('✨ 색칠 버프! 1분 동안 칸을 반만 칠해도 나머지가 채워져요'),
            onEasel: () => {
              markRef.current('pick');
              // 사진으로 만든 그림이 있으면 고르게 하고, 없으면 기본 그림을 바로 연다
              // 처음부터 들어 있는 그림과 사진으로 만든 그림 가운데 고른다
              listStoredPaintings()
                .catch(() => [])
                .then(setChoices);
            },
            onContinuePainting: (id) => {
              markRef.current('continue');
              startRef.current(id);
            },
            onEaselPicture: setEaselPainting,
            onCamera: () => {
              if (needLoginRef.current('사진으로 색칠 그림을 만들려면 로그인해 주세요. 만든 그림은 계정에 저장돼요.')) return;
              setPhotoOpen(true);
            },
            canUseGalleryWall: () => !needLoginRef.current('완성한 그림을 벽에 걸려면 로그인해 주세요. 꾸민 화실은 계정에 저장돼요.'),
            // 화실의 물건 옮기기: 로그인해야 배치가 저장된다
            // 원래 있던 가구는 로그인하지 않아도 옮기고 돌린다 (이 기기에만 저장). 치우기와 가구 추가는 로그인해야 한다.
            canRemoveProps: () => !needLoginRef.current('가구를 치우려면 로그인해 주세요. 바꾼 배치는 계정에 저장돼요.'),
            onPropsChange: (props) =>
              setDecor((previous) => {
                const next = { ...previous, props };
                saveDecor(next);
                return next;
              }),
            onPropBlocked: (message) => setToast(message),
            onPropRemoved: () => setToast("치웠어요. 메뉴의 '방 배치 초기화'로 되돌릴 수 있어요"),
            onPropSelect: (id) => {
              // 처음 고를 때 한 번만 알려 준다
              if (!id || propTipShown.current) return;
              propTipShown.current = true;
              setToast('누른 채 끌면 옮기고, 위의 ⟳ 를 누르면 돌아가요');
            },
            onPaletteSpot: () => setPaletteOpen(true),
            // 서랍장 위의 스피커: 배경 음악을 켜고 끈다 (메뉴의 "배경 음악" 과 같은 스위치)
            onSpeaker: () => bgmRef.current(),
            onGalleryWall: () => {
              markRef.current('hang');
              setWallPickerOpen(true);
            },
            onWallPictureSelect: setWallSelected,
            // 걷기 시작하면 그림 벽 꾸미기를 마친다 ("다 했어요" 와 같다)
            onCharacterMove: () => {
              setWallPickerOpen(false);
              setPaletteOpen(false);
            },
            onWallChange: (wall, where) =>
              setDecor((previous) => {
                const next = where === 'exhibit' ? { ...previous, exhibit: wall } : { ...previous, wall };
                if (where === 'exhibit' && wall.length === 0) delete next.exhibit;
                saveDecor(next);
                return next;
              }),
            onExhibitDoor: () => exhibitDoorRef.current(),
            onAreaChange: (next) => {
              setArea(next);
              setWallPickerOpen(false);
              setWallSelected(null);
            },
            onPlantSpot: setPlantSlot,
            onOutfit: () => setOutfitOpen(true),
            onUnavailable: (hotspot) => setToast(`"${hotspot.label}"는 곧 만나요`),
          },
          { startSeated },
        );
      } catch (e) {
        console.warn(e);
        setError('이 브라우저에서는 3D 화실을 열 수 없습니다 (WebGL 필요).');
      }
      if (cancelled) {
        view?.destroy();
        view = null;
        return;
      }
      viewRef.current = view;
      view?.setActionIconsHidden(iconsHiddenRef.current);
      if (firstPersonRef.current) view?.setFirstPerson(true);
      // 화실이 다 준비되면 알린다 (못 열었으면 바로 알려 로딩 화면에 갇히지 않게)
      if (view) {
        void view.ready.then(() => {
          if (cancelled) return;
          setViewReady(true);
          readyRef.current?.();
        });
      } else readyRef.current?.();
    };
    // 한 번 그린 뒤에 짓는다. 창이 뒤에 있어 그리지 않으면 잠깐 기다렸다가 짓는다.
    let started = false;
    const start = () => {
      if (started || cancelled) return;
      started = true;
      build();
    };
    const raf = requestAnimationFrame(() => requestAnimationFrame(start));
    const timer = window.setTimeout(start, BUILD_DELAY_MS);
    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      window.clearTimeout(timer);
      view?.destroy();
      viewRef.current = null;
    };
  }, [startSeated]);

  /** 액션 아이콘을 숨겨 두었다 (스크린샷용. 화실에 다시 들어오면 보인다) */
  const [iconsHidden, setIconsHidden] = useState(false);
  const iconsHiddenRef = useRef(iconsHidden);
  iconsHiddenRef.current = iconsHidden;
  useEffect(() => viewRef.current?.setActionIconsHidden(iconsHidden), [iconsHidden]);
  /** 1인칭으로 보는 중 (화실에 다시 들어오면 3인칭) */
  const [firstPerson, setFirstPerson] = useState(false);
  const firstPersonRef = useRef(firstPerson);
  firstPersonRef.current = firstPerson;
  useEffect(() => viewRef.current?.setFirstPerson(firstPerson), [firstPerson]);
  /** 가구 추가 창이 열려 있다 */
  const [furnitureOpen, setFurnitureOpen] = useState(false);
  /** 메뉴의 스크린샷으로 찍은 사진 (가운데 창에 보여 준다) */
  const [screenshot, setScreenshot] = useState<Blob | null>(null);
  const takeScreenshot = async () => {
    const shot = await viewRef.current?.capture();
    if (shot) setScreenshot(shot);
    else setToast('사진을 찍지 못했어요');
  };
  /** 가구 추가 창의 가구 그림 (창을 열면 그리기 시작한다) */
  const [furnitureImages, setFurnitureImages] = useState<Partial<Record<PropKind, string>>>({});
  useEffect(() => {
    if (!furnitureOpen) return;
    return viewRef.current?.drawFurnitureImages(FURNITURE_IDS, (kind, url) => setFurnitureImages((prev) => (prev[kind] === url ? prev : { ...prev, [kind]: url })));
  }, [furnitureOpen]);
  /**
   * 화실이 준비되면 가구 미리보기를 미리 그려 둔다: 가구 추가를 열 때 기다리지 않게.
   * 놀고 있는 동안 조금씩(한 프레임에 하나씩) 그리고, 창이 열리면 그쪽에 맡긴다.
   */
  useEffect(() => {
    if (!viewReady || furnitureOpen) return;
    let stop: (() => void) | null = null;
    const timer = window.setTimeout(() => {
      stop = viewRef.current?.drawFurnitureImages(FURNITURE_IDS, () => {}, 1) ?? null;
    }, PREWARM_DELAY_MS);
    return () => {
      window.clearTimeout(timer);
      stop?.();
    };
  }, [viewReady, furnitureOpen]);
  const addFurniture = (id: PropKind) => {
    setFurnitureOpen(false);
    const result = viewRef.current?.addFurnitureNearCharacter(id);
    if (result === 'placed') setToast('옆에 놓았어요. 끌어서 옮기거나 ⟳ 로 돌려 보세요');
    else if (result === 'full') setToast('가구가 너무 많아요. 몇 개 치운 뒤에 다시 해 보세요');
    else if (result === 'no-room') setToast('가까이에 놓을 자리가 없어요. 조금 넓은 곳으로 가서 다시 해 보세요');
  };
  /** 방 배치 초기화를 물어보는 중 */
  const [askResetLayout, setAskResetLayout] = useState(false);
  /** 옮기고 돌린 물건을 모두 처음 자리로 돌린다 (그림·화분·물감은 그대로) */
  const resetLayout = () => {
    setAskResetLayout(false);
    setDecor((previous) => {
      const next = { ...previous };
      delete next.props;
      saveDecor(next);
      viewRef.current?.applyDecor(next);
      return next;
    });
    setToast('방 배치를 처음으로 돌렸어요');
  };

  /** 화분을 바꾸고 저장한다. 색칠 화면 배경도 같은 저장값을 읽는다. */
  const choosePlant = (slot: PlantSlot, kind: PlantKind) => {
    const next = { ...decor, plants: { ...decor.plants, [slot]: kind } };
    setDecor(next);
    saveDecor(next);
    viewRef.current?.setPlant(slot, kind);
    setPlantSlot(null);
  };

  /** 고른 완성작을 벽에 건다. 이미 걸려 있으면 그 그림을 고른다. */
  const hangPicture = async (paintingId: string) => {
    setWallPickerOpen(false);
    const view = viewRef.current;
    if (!view) return;
    const id = await view.addWallPicture(paintingId);
    if (!id) {
      setToast('그림을 걸지 못했어요');
      return;
    }
    view.selectWallPicture(id);
    setWallSelected(id);
  };

  const finishWall = () => {
    viewRef.current?.selectWallPicture(null);
    setWallSelected(null);
  };

  /** 지금 방의 벽 그림 (화실 그림 벽, 전시관 벽) */
  const activeWall = area === 'exhibit' ? (decor.exhibit ?? []) : decor.wall;
  /** 화실과 전시관에 건 모든 그림 (같은 작품은 한 곳에만 건다) */
  const hungAll = new Set([...decor.wall, ...(decor.exhibit ?? [])].map((p) => p.paintingId));
  /** 고른 벽 그림의 액자 */
  const selectedFrame = activeWall.find((p) => p.id === wallSelected)?.frame ?? (area === 'exhibit' ? 'gallery-white' : 'wood');
  const frameChoices = area === 'exhibit' ? EXHIBIT_FRAMES : ATELIER_FRAMES;

  const selectedSize = activeWall.find((p) => p.id === wallSelected)?.size ?? 'medium';
  const chooseSize = (size: WallPictureSizeKind) => {
    if (wallSelected) void viewRef.current?.setWallPictureSize(wallSelected, size);
  };

  const chooseFrame = (frame: (typeof FRAME_KINDS)[number]) => {
    if (wallSelected) void viewRef.current?.setWallPictureFrame(wallSelected, frame);
  };

  const removeWallPicture = () => {
    if (!wallSelected) return;
    viewRef.current?.removeWallPicture(wallSelected);
    setWallSelected(null);
  };

  // 다른 기기에서 꾸민 것을 받아 오면 바로 바꿔 보여 준다
  useEffect(
    () =>
      onRemoteApplied((kinds) => {
        // 다른 기기에서 칠한 것을 받으면 이젤의 그림도 바꾼다
        if (kinds.has('progress') || kinds.has('painting')) void viewRef.current?.refreshEasel();
        // 작품만 새로 받았어도 벽에 걸린 그림이 보이도록 다시 건다
        if (!kinds.has('decor') && !kinds.has('gallery')) return;
        const next = loadDecor();
        setDecor(next);
        // 받아 온 꾸밈을 다 입히면 알린다 (로그인 뒤 로딩 화면이 이것을 기다린다)
        void viewRef.current?.applyDecor(next).then(() => readyRef.current?.());
        setWallSelected((id) => (id && [...next.wall, ...(next.exhibit ?? [])].some((p) => p.id === id) ? id : null));
      }),
    [],
  );

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), toast.length > 24 ? 3200 : 1800);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const hints = hintItems({ activity, lying, touch, easelPainting: easelPainting !== null && area === 'atelier', firstPerson }, hintsDone);

  return (
    <div className="atelier atelier3d" data-seated={activity === 'paint'} data-activity={activity ?? 'none'} data-touch={touch} data-area={area}>
      <div className="atelier__canvas" ref={hostRef} />
      <header className="atelier__top">
        <AtelierMenu
          onAddFurniture={() => {
            if (!needLoginRef.current('가구를 놓으려면 로그인해 주세요. 바꾼 배치는 계정에 저장돼요.')) setFurnitureOpen(true);
          }}
          onResetLayout={() => setAskResetLayout(true)}
          iconsHidden={iconsHidden}
          onToggleIcons={() => setIconsHidden((v) => !v)}
          firstPerson={firstPerson}
          onTogglePerson={() => setFirstPerson((v) => !v)}
          onScreenshot={() => void takeScreenshot()}
          onBrushShop={() => setBrushShopOpen(true)}
          onWallpaper={area === 'atelier' ? () => setSkinOpen('wallpaper') : undefined}
          onFloor={area === 'atelier' ? () => setSkinOpen('floor') : undefined}
          bgm={bgm}
          onExpandExhibit={area === 'exhibit' ? () => (exhibitExpanded ? shrinkExhibit() : expandOwned ? expandExhibit() : setAskExpand(true)) : undefined}
          exhibitSize={exhibitExpanded ? 'shrink' : 'expand'}
        />
      </header>
      {outfitOpen && (
        <OutfitDialog
          outfit={decor.outfit ?? {}}
          onChange={changeOutfit}
          unlocks={decor.unlocks ?? []}
          points={points}
          onBuy={(item) => buyUnlock(outfitUnlockId(item.id), item.label, `${item.icon} ${item.label}을(를) 샀어요!`)}
          onClose={() => setOutfitOpen(false)}
        />
      )}
      {askExpand && (
        <ConfirmDialog
          title="전시관을 넓힐까요?"
          text={`색칠 포인트 ${UNLOCK_COST['exhibit-expand']}점으로 전시관의 벽을 모두 두 배로 넓혀요. 걸어 둔 그림과 조각은 그대로예요. 넓힌 뒤에는 메뉴에서 언제든 줄이고 다시 넓힐 수 있어요. (지금 ${points}점)`}
          confirmLabel={`${UNLOCK_COST['exhibit-expand']}점으로 넓히기`}
          onClose={() => setAskExpand(false)}
          onConfirm={expandExhibit}
        />
      )}
      {shrinkBlocked && (
        <NoticeDialog
          title="그림이 겹쳐요"
          text="걸어 둔 그림이 많아서 전시관을 줄이면 그림끼리 겹쳐요. 그림을 몇 점 떼어 낸 뒤 다시 줄여 주세요."
          closeLabel="알겠어요"
          onClose={() => setShrinkBlocked(false)}
        />
      )}
      {skinOpen && (
        <SkinDialog
          kind={skinOpen}
          current={skinOpen === 'wallpaper' ? (decor.wallpaper ?? 'plaster') : (decor.floor ?? 'wood')}
          unlocks={decor.unlocks ?? []}
          points={points}
          onChoose={(id) => chooseSkin(skinOpen, id)}
          onBuy={(id) => buySkin(skinOpen, id)}
          wallPattern={decor.wallPattern ?? null}
          onChooseWallPattern={chooseWallPattern}
          onBuyWallPattern={buyWallPattern}
          onClose={() => setSkinOpen(null)}
        />
      )}
      {brushShopOpen && <BrushShopDialog unlocks={decor.unlocks ?? []} breathHeld={breathBrushesHeld(decor)} breathPainting={paintingTitle(breathBrushPainting(decor))} points={points} onBuy={buyBrush} onClose={() => setBrushShopOpen(false)} />}
      {screenshot && (
        <ScreenshotDialog image={screenshot} onClose={() => setScreenshot(null)} needLogin={(reason) => needLoginRef.current(reason)} onToast={setToast} />
      )}
      {furnitureOpen && (
        <FurnitureDialog
          decor={decor}
          area={area}
          images={furnitureImages}
          onPick={addFurniture}
          onClose={() => setFurnitureOpen(false)}
        />
      )}
      {askResetLayout && (
        <ConfirmDialog
          title="방 배치를 초기화하시겠습니까?"
          text="옮기거나 돌리거나 치운 물건이 모두 처음 자리로 돌아가요."
          confirmLabel="확인"
          onClose={() => setAskResetLayout(false)}
          onConfirm={resetLayout}
        />
      )}
      <div className="atelier3d__account">
        {/* 로그인하면 색칠 포인트가 보인다 */}
        {auth.user && (
          <span className="atelier3d__points" data-testid="coloring-points" title={`색칠 포인트: 그림을 완성하면 칸 ${CELLS_PER_POINT}개마다 1점씩 쌓여요`}>
            <span aria-hidden="true">🎨</span> {points}
            <span className="atelier3d__points-unit">포인트</span>
          </span>
        )}
        <UserButton />
      </div>
      {askUnlock && (
        <ConfirmDialog
          title="전시관을 열까요?"
          text={`색칠 포인트 ${UNLOCK_COST.exhibition}점을 써서 전시관을 열어요. 지금 ${points}점이 있어요. 한 번 열면 계속 쓸 수 있어요.`}
          confirmLabel={`${UNLOCK_COST.exhibition}점으로 열기`}
          onClose={() => setAskUnlock(false)}
          onConfirm={unlockExhibit}
        />
      )}
      {loadingSaved && (
        <p className="atelier3d__loading" role="status" data-testid="sync-loading">
          <span className="atelier3d__loading-dot" aria-hidden="true" />
          저장된 화실을 불러오는 중…
        </p>
      )}
      {error && <p className="atelier__message">{error}</p>}
      {!error && !wallSelected && !paletteOpen && !skinOpen && !brushShopOpen && !furnitureOpen && !outfitOpen && hints.length > 0 && (
        <p className="atelier__hint" data-testid="atelier-hint">
          {hints.map((h) => (
            <span key={h.action} className="atelier__hint-item">
              {h.text}
            </span>
          ))}
        </p>
      )}
      {wallSelected && (
        <div className="atelier3d__wallbar" role="toolbar" aria-label="벽 그림 옮기기" data-testid="wall-bar">
          <span className="atelier3d__wallbar-text">끌어서 옮겨요 · {FRAME_INFO[selectedFrame].label}</span>
          <div className="atelier3d__frames" role="group" aria-label="액자 고르기">
            {frameChoices.map((kind) => (
              <button
                key={kind}
                className="atelier3d__frame"
                style={{ background: FRAME_INFO[kind].swatch }}
                aria-label={FRAME_INFO[kind].label}
                aria-pressed={selectedFrame === kind}
                title={FRAME_INFO[kind].label}
                data-frame={kind}
                onClick={() => chooseFrame(kind)}
              />
            ))}
          </div>
          <div className="atelier3d__sizes" role="group" aria-label="액자 크기">
            {WALL_SIZE_KINDS.map((kind) => (
              <button
                key={kind}
                className="atelier3d__size"
                aria-label={`액자 ${WALL_SIZE_INFO[kind].label}`}
                aria-pressed={selectedSize === kind}
                title={`액자 ${WALL_SIZE_INFO[kind].label}`}
                data-size={kind}
                onClick={() => chooseSize(kind)}
              >
                <span className="atelier3d__size-box" aria-hidden="true" />
              </button>
            ))}
          </div>
          <button className="atelier3d__wallbar-button" data-testid="wall-remove" onClick={removeWallPicture}>
            치우기
          </button>
          <button className="atelier3d__wallbar-button atelier3d__wallbar-button--primary" data-testid="wall-done" onClick={finishWall}>
            다 했어요
          </button>
        </div>
      )}
      {wallPickerOpen && (
        <WallPicker
          hung={new Set(activeWall.map((p) => p.paintingId))}
          hungElsewhere={new Set((area === 'exhibit' ? decor.wall : (decor.exhibit ?? [])).map((p) => p.paintingId))}
          elsewhereLabel={area === 'exhibit' ? '화실 벽' : '전시관'}
          frameNote={area === 'exhibit' ? '전시 흰 액자에 넣어 걸어요' : '나무 액자에 넣어 걸어요'}
          full={activeWall.length >= MAX_WALL_PICTURES}
          onPick={(id) => void hangPicture(id)}
          onClose={() => setWallPickerOpen(false)}
        />
      )}
      {plantSlot && (
        <div className="atelier3d__picker" role="dialog" aria-label="화분 고르기">
          <p className="atelier3d__picker-title">어떤 화분을 놓을까요?</p>
          <LoginNudge text="로그인하면 꾸민 화실이 저장돼요" reason="로그인하면 꾸민 화실이 저장돼 다른 기기에서도 그대로 볼 수 있어요." />
          <div className="atelier3d__picker-options">
            {PLANT_KINDS.map((kind) => (
              <button
                key={kind}
                className="atelier3d__picker-option"
                aria-pressed={decor.plants[plantSlot] === kind}
                data-plant={kind}
                onClick={() => choosePlant(plantSlot, kind)}
              >
                <span aria-hidden="true">{PLANT_INFO[kind].icon}</span>
                {PLANT_INFO[kind].label}
              </button>
            ))}
          </div>
          <button className="atelier3d__picker-close" aria-label="닫기" onClick={() => setPlantSlot(null)}>
            ×
          </button>
        </div>
      )}
      {paletteOpen && (
        <PaletteDialog
          colors={decor.colors ?? []}
          onChange={(colors) =>
            setDecor((previous) => {
              const { colors: _old, ...rest } = previous;
              void _old;
              const next = colors.length ? { ...rest, colors } : rest;
              saveDecor(next);
              return next;
            })
          }
          onClose={() => setPaletteOpen(false)}
        />
      )}
      {photoOpen && (
        <PhotoDialog
          onClose={() => setPhotoOpen(false)}
          onSaved={(title) => {
            setPhotoOpen(false);
            setToast(`"${title}" 그림을 등록했어요 · 이젤에서 골라 칠해 보세요`);
          }}
        />
      )}
      {choices && (
        <PaintingPicker
          builtins={BUILTIN_PAINTINGS}
          hung={hungAll}
          current={easelPainting}
          photos={choices}
          onPick={(id) => onStartColoring(id)}
          onClose={() => setChoices(null)}
          onChange={setChoices}
        />
      )}
      {/* 전시관 안내: 그림을 하나라도 걸 때까지 띄워 둔다 */}
      {area === 'exhibit' && (decor.exhibit?.length ?? 0) === 0 && !toast && !wallPickerOpen && (
        <p className="atelier__toast" data-testid="exhibit-guide">
          🖼️ 벽을 눌러 그 자리에 완성한 그림을 걸어 보세요
        </p>
      )}
      {toast && <p className="atelier__toast">{toast}</p>}
    </div>
  );
}
