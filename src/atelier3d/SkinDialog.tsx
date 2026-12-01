import { useMemo, useState } from 'react';
import { Dialog } from '../coloring/dialogs';
import { UNLOCK_COST } from '../progress/points';
import { FLOOR_IDS, FLOORS, ownsSkin, WALLPAPER_IDS, WALLPAPERS, type FloorId, type WallpaperId } from './skins';
import { floorTexture, skinSwatch, wallpaperTexture } from './skinTextures';

type Kind = 'wallpaper' | 'floor';

interface SkinDialogProps {
  kind: Kind;
  /** 지금 쓰는 벽지(또는 바닥) */
  current: WallpaperId | FloorId;
  unlocks: readonly string[];
  points: number;
  /** 산 것을 고르면 바로 바꾼다 */
  onChoose(id: WallpaperId | FloorId): void;
  /** 사려 할 때: 받는 쪽이 로그인과 포인트를 확인하고 산다. 샀으면 true */
  onBuy(id: WallpaperId | FloorId): boolean;
  onClose(): void;
}

/** 화실 메뉴의 '벽지 변경' · '바닥 변경': 무늬를 보고 고르거나 색칠 포인트로 산다 */
export function SkinDialog({ kind, current, unlocks, points, onChoose, onBuy, onClose }: SkinDialogProps) {
  const ids: readonly (WallpaperId | FloorId)[] = kind === 'wallpaper' ? WALLPAPER_IDS : FLOOR_IDS;
  const infoOf = (id: WallpaperId | FloorId) => (kind === 'wallpaper' ? WALLPAPERS[id as WallpaperId] : FLOORS[id as FloorId]);
  /** 무늬 그림 (창을 열 때 한 번 그린다) */
  const swatches = useMemo(() => {
    const out: Record<string, string> = {};
    for (const id of ids) {
      const t = kind === 'wallpaper' ? wallpaperTexture(id as WallpaperId) : floorTexture(id as FloorId);
      out[id] = skinSwatch(t);
      t.dispose();
    }
    return out;
  }, [ids, kind]);
  /** 한 번 더 누르면 사는 것 (잘못 눌러 포인트를 쓰지 않게) */
  const [asking, setAsking] = useState<string | null>(null);

  const press = (id: WallpaperId | FloorId) => {
    const info = infoOf(id);
    if (ownsSkin(info, unlocks)) {
      onChoose(id);
      return;
    }
    if (asking !== id) {
      setAsking(id);
      return;
    }
    setAsking(null);
    if (onBuy(id)) onChoose(id);
  };

  return (
    <Dialog title={kind === 'wallpaper' ? '🧱 벽지 변경' : '🪵 바닥 변경'} onClose={onClose}>
      <p className="dialog__text">
        누르면 바로 바뀌어요. 새 {kind === 'wallpaper' ? '벽지' : '바닥'}는 색칠 포인트로 사요. (지금 {points}포인트)
      </p>
      <ul className="skin-list" data-testid={`skin-${kind}`}>
        {ids.map((id) => {
          const info = infoOf(id);
          const has = ownsSkin(info, unlocks);
          const cost = info.unlock ? UNLOCK_COST[info.unlock] : 0;
          return (
            <li key={id}>
              <button type="button" className="skin-list__item" aria-pressed={current === id} data-skin={id} onClick={() => press(id)}>
                <img className="skin-list__swatch" src={swatches[id]} alt="" />
                <strong>{info.label}</strong>
                <span className="skin-list__text">{info.description}</span>
                <span className={`skin-list__price${has ? ' skin-list__price--owned' : ''}`}>
                  {current === id ? '✓ 쓰는 중' : has ? '쓰기' : asking === id ? '한 번 더 누르면 사요' : `🎨 ${cost}포인트`}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </Dialog>
  );
}
