import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Editor } from './Editor';
import '../index.css';
import './editor.css';

// 개발 서버에서만 쓰는 그림 제작 도구. 배포 빌드에는 포함되지 않는다.
// 그림을 만드는 명령 (개발자 콘솔에서):
//   await metelier.buildV2()   색칠본 한 장으로 만들기 (editor/colorV2/rebuild.ts)
//   await metelier.rebuild()   선화+색칠본으로 만들기, 첫 번째 방식 (editor/pairV1/rebuild.ts)
(window as unknown as {
  metelier: {
    buildV2: typeof import('./colorV2/rebuild').buildV2;
    rebuild: typeof import('./pairV1/rebuild').rebuild;
    measure: typeof import('./pairV1/rebuild').measure;
  };
}).metelier = {
  buildV2: async (...args) => (await import('./colorV2/rebuild')).buildV2(...args),
  measure: async (...args) => (await import('./pairV1/rebuild')).measure(...args),
  rebuild: async (...args) => (await import('./pairV1/rebuild')).rebuild(...args),
};
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Editor />
  </StrictMode>,
);
