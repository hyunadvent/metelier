import { useState } from 'react';
import { AtelierScreen } from '../atelier/AtelierScreen';
import { PLACEHOLDER_ATELIER } from '../atelier/scene';
import { Atelier3DScreen } from '../atelier3d/Atelier3DScreen';
import { useAuth } from '../auth/AuthContext';
import { SaveLoginPrompt } from '../auth/SaveLoginPrompt';
import { useSync } from '../sync/SyncContext';
import { ColoringScreen } from '../coloring/ColoringScreen';
import { ConfirmDialog, SharedCardDialog } from '../coloring/dialogs';
import { parseShare } from '../share/shareLink';
import { parseShot } from '../share/shotShare';
import { SharedShotDialog } from '../atelier3d/ScreenshotDialog';
import { useBackGuard } from './useBackGuard';

const DEFAULT_PAINTING = 'swallows';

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
  const { retry: syncNow } = useSync();
  /** 로그인하지 않은 채 색칠을 마치려 할 때 띄우는 안내 */
  const [askLogin, setAskLogin] = useState(false);
  const [screen, setScreen] = useState<'atelier' | 'coloring'>(launch.painting ? 'coloring' : 'atelier');
  // 색칠을 하다가 돌아오면 의자에 앉은 채로 화실이 열린다.
  const [returning, setReturning] = useState(false);
  const [paintingId, setPaintingId] = useState(launch.painting ?? DEFAULT_PAINTING);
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
  /** 화실에서 뒤로 가기를 눌렀을 때 묻는 창 */
  const [confirmLeave, setConfirmLeave] = useState(false);
  // 뒤로 가기: 화실에서는 정말 나갈지 묻고, 색칠 중에는 무시한다 (실수로 그림을 그리다 나가지 않게)
  /** 색칠 중에 뒤로 가기를 누른 횟수 (색칠 화면이 두 번째에 화실로 갈지 묻는다) */
  const [coloringBacks, setColoringBacks] = useState(0);
  const { leave } = useBackGuard(() => {
    if (screen === 'atelier') setConfirmLeave(true);
    else setColoringBacks((n) => n + 1);
  }, screen === 'coloring');
  const leaveDialog = confirmLeave && screen === 'atelier' && (
    <ConfirmDialog
      title="정말 나가시겠어요?"
      text="메틀리에를 닫고 이전 페이지로 돌아가요."
      confirmLabel="나가기"
      onClose={() => setConfirmLeave(false)}
      onConfirm={() => {
        setConfirmLeave(false);
        leave();
      }}
    />
  );
  const startColoring = (id: string = launch.painting ?? DEFAULT_PAINTING) => {
    setPaintingId(id);
    setScreen('coloring');
  };

  const backToAtelier = () => {
    // 칠하던 것은 모아 두었다가 올리므로, 색칠을 마치면 바로 올린다
    syncNow();
    setAskLogin(false);
    setReturning(true);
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
      </>
    );
  }
  return (
    <>
      {launch.atelier === '2d' ? (
        <AtelierScreen layout={PLACEHOLDER_ATELIER} startSeated={returning} onStartColoring={() => startColoring()} />
      ) : (
        <Atelier3DScreen startSeated={returning} onStartColoring={startColoring} />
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
    </>
  );
}
