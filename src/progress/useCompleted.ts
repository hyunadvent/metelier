import { useEffect, useState } from 'react';
import { listGalleryIds } from '../storage/db';
import { onLocalChange, onRemoteApplied } from '../storage/changes';

/**
 * 완성한 그림의 ID 들. 작품집이 바뀌면(이 기기에서 완성하거나, 다른 기기의 것을 받으면) 다시 읽는다.
 * 처음 읽기 전에는 null.
 */
export function useCompleted(): ReadonlySet<string> | null {
  const [completed, setCompleted] = useState<ReadonlySet<string> | null>(null);
  useEffect(() => {
    let alive = true;
    const load = () =>
      void listGalleryIds()
        .then((ids) => alive && setCompleted(new Set(ids)))
        .catch(() => alive && setCompleted(new Set()));
    load();
    const offLocal = onLocalChange((kind) => kind === 'gallery' && load());
    const offRemote = onRemoteApplied((kinds) => kinds.has('gallery') && load());
    return () => {
      alive = false;
      offLocal();
      offRemote();
    };
  }, []);
  return completed;
}
