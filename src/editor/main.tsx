import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Editor } from './Editor';
import '../index.css';
import './editor.css';

// 개발 서버에서만 쓰는 그림 제작 도구. 배포 빌드에는 포함되지 않는다.
// 등록된 그림을 원본에서 다시 만드는 명령: 개발자 콘솔에서 await metelier.rebuild() (editor/rebuild.ts)
(window as unknown as { metelier: { rebuild: typeof import('./rebuild').rebuild; measure: typeof import('./rebuild').measure } }).metelier = {
  measure: async (...args) => (await import('./rebuild')).measure(...args),
  rebuild: async (...args) => (await import('./rebuild')).rebuild(...args),
};
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Editor />
  </StrictMode>,
);
