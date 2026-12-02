import { useEffect, useRef, useState } from 'react';
import { AtelierScreen } from '../atelier/AtelierScreen';
import { PLACEHOLDER_ATELIER } from '../atelier/scene';
import { Atelier3DScreen } from '../atelier3d/Atelier3DScreen';
import { useAuth } from '../auth/AuthContext';
import { SaveLoginPrompt } from '../auth/SaveLoginPrompt';
import { useSync } from '../sync/SyncContext';
import { ColoringScreen } from '../coloring/ColoringScreen';
import { BUILTIN_PAINTINGS } from '../coloring/builtinPaintings';
import { ConfirmDialog, NoticeDialog, SharedCardDialog } from '../coloring/dialogs';
import { parseShare } from '../share/shareLink';
import { parseShot } from '../share/shotShare';
import { SharedShotDialog } from '../atelier3d/ScreenshotDialog';
import { LoadingScreen } from './LoadingScreen';
import { closeTopPopup } from './popups';
import { BOOT_TIMEOUT_MS, preloadForStart, type BootProgress } from './preload';
import { useBackGuard } from './useBackGuard';

/** 화실이 다 지어지기를 기다리는 한도 (넘으면 그냥 보여 준다) */
const ATELIER_WAIT_MS = 8000;
/** 로그인한 뒤 저장한 화실을 받아 올 때까지 기다리는 한도 */
const LOGIN_WAIT_MS = 8000;
/** 받을 것을 다 받은 뒤 화실이 다시 꾸며질 때까지 주는 틈 */
const LOGIN_SETTLE_MS = 500;

/** 그림을 고르지 않고 색칠로 들어올 때의 그림 (목록의 첫 그림. 목록에서 뺀 그림을 가리키지 않게 여기서 끌어온다) */
const DEFAULT_PAINTING = BUILTIN_PAINTINGS[0].id;

interface Launch {
  /** ?painting=<id>: 그 그림의 색칠 화면으로 바로 들어간다 (그림 제작 도구에서 확인할 때 쓴다). */
  painting: string | null;
  /** ?atelier=2d: 예전 2D 화실을 연다. 기본은 3D 화실. */
  atelier: '2d' | '3d';
}

function readLaunch(): Launch {
  const params = new URLSearchParams(location.search);
  const id = params.get('painting');
  return {
    painting: id && /^[a-z0-9][a-z0-9-]{0,40}$/.test(id) ? id : null,
    atelier: params.get('atelier') === '2d' ? '2d' : '3d',
  };
}

export function App() {
  const [launch] = useState(readLaunch);
  const { user, loading, openLogin } = useAuth();
  const { status: syncStatus, retry: syncNow } = useSync();
  /** 로그인하지 않은 채 색칠을 마치려 할 때 띄우는 안내 */
  const [askLogin, setAskLogin] = useState(false);
  const [screen, setScreen] = useState<'atelier' | 'coloring'>(launch.painting ? 'coloring' : 'atelier');
  // 색칠을 하다가 돌아오면 의자에 앉은 채로 화실이 열린다.
  const [returning, setReturning] = useState(false);
  const [paintingId, setPaintingId] = useState(launch.painting ?? DEFAULT_PAINTING);
  /**
   * 처음 들어올 때 미리 받는 동안의 진행 상황. 다 받으면 null 이 되고 로딩 화면이 사라진다.
   * 화실은 로딩 화면 뒤에서 함께 준비되므로, 사라지는 순간 바로 보인다.
   */
  const [boot, setBoot] = useState<BootProgress | null>({ ratio: 0, label: '화실을 준비하고 있어요' });
  /** 주소로 색칠 화면을 바로 연 경우(?painting=...): 그림이 다 펼쳐질 때까지 로딩 화면을 둔다 */
  const [coloringReady, setColoringReady] = useState(launch.painting === null);
  /**
   * 화실이 다 준비됐는가. 색칠하기에서 돌아올 때마다 화실을 다시 짓느라 버벅이므로,
   * 다 지어질 때까지 로딩 화면으로 덮어 둔다.
   */
  const [atelierReady, setAtelierReady] = useState(false);
  /** 로그인한 뒤 저장한 화실을 받아 오는 동안에도 덮어 둔다 */
  const [loginWait, setLoginWait] = useState(false);
  useEffect(() => {
    let alive = true;
    const done = () => {
      if (alive) setBoot(null);
    };
    // 네트워크가 느리거나 막혀 있어도 들어갈 수 있게 한다
    const timer = window.setTimeout(() => {
      done();
      if (alive) {
        setColoringReady(true);
        setAtelierReady(true);
      }
    }, BOOT_TIMEOUT_MS);
    void preloadForStart(launch.painting, (progress) => {
      if (alive) setBoot(progress);
    }).finally(() => {
      window.clearTimeout(timer);
      done();
    });
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [launch.painting]);
  // 로그인하면 저장한 화실을 받아 와 다시 꾸미느라 버벅인다: 받아 올 동안 로딩 화면으로 덮는다
  const userId = user?.id ?? null;
  const lastUserId = useRef(userId);
  useEffect(() => {
    if (userId && userId !== lastUserId.current) setLoginWait(true);
    lastUserId.current = userId;
  }, [userId]);
  useEffect(() => {
    if (!loginWait) return;
    // 받을 것을 다 받았으면(또는 받을 것이 없으면) 화실이 다시 꾸며질 틈을 조금 주고 보여 준다
    const settled = !syncStatus || syncStatus.state !== 'syncing';
    const timer = window.setTimeout(() => setLoginWait(false), settled ? LOGIN_SETTLE_MS : LOGIN_WAIT_MS);
    return () => window.clearTimeout(timer);
  }, [loginWait, syncStatus]);

  /**
   * 지금 덮어 둘 로딩 화면. 처음 들어올 때의 미리 받기, 화실 짓기, 그림 펼치기, 로그인 뒤 받아 오기를
   * 한 화면으로 보여 준다 (다 끝나야 화실이나 그림이 보인다).
   */
  // 화실이 끝내 준비됐다고 알리지 못해도(3D 를 못 열었거나 창이 뒤에 있어도) 갇히지 않게 한다
  useEffect(() => {
    if (atelierReady || screen !== 'atelier') return;
    const timer = window.setTimeout(() => setAtelierReady(true), ATELIER_WAIT_MS);
    return () => window.clearTimeout(timer);
  }, [atelierReady, screen]);

  /** 화실이 다 준비됐다 (다시 꾸민 뒤에도 부른다: 로그인 뒤 받아 온 꾸밈을 입히고 나면 보여 준다) */
  const onAtelierReady = () => {
    setAtelierReady(true);
    setLoginWait(false);
  };
  const waiting: BootProgress | null =
    boot !== null
      ? boot
      : screen === 'coloring'
        ? coloringReady
          ? null
          : { ratio: 1, label: '그림을 펼치고 있어요' }
        : !atelierReady && launch.atelier !== '2d'
          ? { ratio: 1, label: '화실을 준비하고 있어요' }
          : loginWait
            ? { ratio: 1, label: '저장한 화실을 불러오고 있어요' }
            : null;
  const bootScreen = waiting && <LoadingScreen progress={waiting} />;
  /** 공유 링크(?card=...)로 들어왔으면 친구의 화가 카드 */
  const [shared, setShared] = useState(() => parseShare(location.search));
  const closeShared = () => {
    setShared(null);
    // 새로 고침해도 다시 뜨지 않게 주소에서 지운다
    const url = new URL(location.href);
    url.searchParams.delete('card');
    url.searchParams.delete('p');
    history.replaceState(history.state, '', url.toString());
  };
  /** 스크린샷 공유 링크(?shot=...)로 들어왔으면 친구의 화실 사진 이름 */
  const [sharedShot, setSharedShot] = useState(() => parseShot(location.search));
  const closeSharedShot = () => {
    setSharedShot(null);
    const url = new URL(location.href);
    url.searchParams.delete('shot');
    history.replaceState(history.state, '', url.toString());
  };
  /** 화실에서 뒤로 가기를 눌렀을 때의 창: 나갈지 묻거나(confirm), 나갈 수 없다고 알린다(cannot) */
  const [leavePrompt, setLeavePrompt] = useState<'confirm' | 'cannot' | null>(null);
  // 뒤로 가기: 떠 있는 팝업이 있으면 그것부터 닫고, 화실에서는 정말 나갈지 묻고,
  // 색칠 중에는 한 번은 넘어간다 (실수로 그림을 그리다 나가지 않게)
  /** 색칠 중에 뒤로 가기를 누른 횟수 (색칠 화면이 두 번째에 화실로 갈지 묻는다) */
  const [coloringBacks, setColoringBacks] = useState(0);
  const { leave } = useBackGuard(() => {
    // 어떤 팝업이든 떠 있으면 닫기만 한다
    if (closeTopPopup()) return;
    if (screen === 'atelier') setLeavePrompt('confirm');
    else setColoringBacks((n) => n + 1);
  }, screen === 'coloring');
  const closeLeavePrompt = () => setLeavePrompt(null);
  const leaveDialog =
    screen === 'atelier' &&
    (leavePrompt === 'confirm' ? (
      <ConfirmDialog
        title="정말 나가시겠어요?"
        text="메틀리에를 닫고 이전 페이지로 돌아가요."
        confirmLabel="나가기"
        onClose={closeLeavePrompt}
        onConfirm={() => {
          setLeavePrompt(null);
          // 나갔으면 이 화면은 사라진다. 못 나갔으면 왜 그런지 알려 준다.
          leave(() => setLeavePrompt('cannot'));
        }}
      />
    ) : leavePrompt === 'cannot' ? (
      <NoticeDialog
        title="창을 닫아 주세요"
        text="메틀리에를 바로 열어서 돌아갈 이전 페이지가 없어요. 브라우저의 닫기(✕) 버튼으로 닫아 주세요."
        onClose={closeLeavePrompt}
      />
    ) : null);
  const startColoring = (id: string = launch.painting ?? DEFAULT_PAINTING) => {
    setPaintingId(id);
    setScreen('coloring');
  };

  const backToAtelier = () => {
    // 칠하던 것은 모아 두었다가 올리므로, 색칠을 마치면 바로 올린다
    syncNow();
    setAskLogin(false);
    setReturning(true);
    // 화실을 처음부터 다시 짓는다: 다 지어질 때까지 로딩 화면으로 덮어 둔다
    setAtelierReady(false);
    setScreen('atelier');
  };

  if (screen === 'coloring') {
    return (
      <>
        <ColoringScreen
          paintingId={paintingId}
          backdrop={launch.atelier === '2d' ? { kind: '2d', layout: PLACEHOLDER_ATELIER } : { kind: '3d' }}
          onSwitchPainting={setPaintingId}
          backPresses={coloringBacks}
          onReady={() => setColoringReady(true)}
          onExit={() => {
            // 칠한 것은 이미 이 브라우저에 저장했다. 로그인하지 않았으면 로그인을 권한다.
            if (user || loading) backToAtelier();
            else setAskLogin(true);
          }}
        />
        {askLogin && (
          <SaveLoginPrompt
            onLogin={() => {
              setAskLogin(false);
              openLogin('로그인하면 칠하던 그림이 저장돼 다른 기기에서도 이어서 칠할 수 있어요.');
            }}
            onSkip={backToAtelier}
            onClose={() => setAskLogin(false)}
          />
        )}
        {bootScreen}
      </>
    );
  }
  return (
    <>
      {launch.atelier === '2d' ? (
        <AtelierScreen layout={PLACEHOLDER_ATELIER} startSeated={returning} onStartColoring={() => startColoring()} />
      ) : (
        <Atelier3DScreen startSeated={returning} onStartColoring={startColoring} onReady={onAtelierReady} />
      )}
      {leaveDialog}
      {sharedShot && !shared && <SharedShotDialog id={sharedShot} onClose={closeSharedShot} />}
      {shared && (
        <SharedCardDialog
          shared={shared}
          onClose={closeShared}
          onPlay={(id) => {
            closeShared();
            startColoring(id ?? DEFAULT_PAINTING);
          }}
        />
      )}
      {bootScreen}
    </>
  );
}
