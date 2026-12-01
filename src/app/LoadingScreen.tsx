import type { BootProgress } from './preload';
import './loading.css';

interface LoadingScreenProps {
  progress: BootProgress;
}

/** 처음 들어올 때 미리 받는 동안 보여 주는 화면. 다 받으면 사라지고 화실이 열린다. */
export function LoadingScreen({ progress }: LoadingScreenProps) {
  const percent = Math.max(0, Math.min(100, Math.round(progress.ratio * 100)));
  return (
    <div className="boot" role="status" aria-live="polite" data-testid="boot-screen">
      <div className="boot__card">
        <p className="boot__art" aria-hidden="true">
          <span className="boot__palette">🎨</span>
          <span className="boot__brush">🖌️</span>
        </p>
        <h1 className="boot__title">메틀리에</h1>
        <p className="boot__label">{progress.label}</p>
        <div className="boot__bar">
          <span className="boot__fill" style={{ width: `${percent}%` }} />
        </div>
        <p className="boot__percent">{percent}%</p>
      </div>
    </div>
  );
}
