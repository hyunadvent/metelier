import { useState } from 'react';
import { Dialog } from '../coloring/dialogs';
import { BrushPreview } from '../coloring/Brush';
import { BRUSH_IDS, BRUSHES, fitSize, loadBrushChoice, ownedBrushes, saveBrushChoice, type BrushId } from '../coloring/brushes';
import { UNLOCK_COST } from '../progress/points';

interface BrushShopDialogProps {
  /** 포인트로 연 것들 (산 붓이 들어 있다) */
  unlocks: readonly string[];
  /** 지금 쓸 수 있는 색칠 포인트 */
  points: number;
  /** 붓을 사려 할 때: 받는 쪽이 로그인과 포인트를 확인하고 산다. 샀으면 true */
  onBuy(id: BrushId): boolean;
  onClose(): void;
}

/** 화실 메뉴의 '붓 교체': 붓을 색칠 포인트로 사고, 가진 붓 가운데 쓸 붓을 고른다 */
export function BrushShopDialog({ unlocks, points, onBuy, onClose }: BrushShopDialogProps) {
  const owned = ownedBrushes(unlocks);
  const [using, setUsing] = useState<BrushId>(() => loadBrushChoice(owned).brush);
  /** 한 번 더 누르면 사는 붓 (잘못 눌러 포인트를 쓰지 않게) */
  const [asking, setAsking] = useState<BrushId | null>(null);

  const equip = (id: BrushId) => {
    const current = loadBrushChoice(ownedBrushes([...unlocks, ...(BRUSHES[id].unlock ? [BRUSHES[id].unlock!] : [])]));
    saveBrushChoice({ brush: id, size: fitSize(id, current.size) });
    setUsing(id);
  };

  const buy = (id: BrushId) => {
    if (asking !== id) {
      setAsking(id);
      return;
    }
    setAsking(null);
    if (onBuy(id)) equip(id);
  };

  return (
    <Dialog title="🖌️ 붓 교체" onClose={onClose}>
      <p className="dialog__text">색칠 포인트로 새 붓을 사요. 산 붓은 색칠할 때 써요. (지금 {points}포인트)</p>
      <ul className="brush-shop" data-testid="brush-shop">
        {BRUSH_IDS.map((id) => {
          const info = BRUSHES[id];
          const has = owned.includes(id);
          const cost = info.unlock ? UNLOCK_COST[info.unlock] : 0;
          return (
            <li key={id} className="brush-shop__item" data-brush={id} data-owned={has || undefined}>
              <BrushPreview kind={id} />
              <div className="brush-shop__text">
                <strong>{info.label}</strong>
                <span>{info.description}</span>
              </div>
              {has ? (
                <button type="button" className={`button${using === id ? '' : ' button--primary'}`} disabled={using === id} onClick={() => equip(id)}>
                  {using === id ? '쓰는 중' : '쓰기'}
                </button>
              ) : (
                <button type="button" className="button button--primary" data-testid={`buy-${id}`} onClick={() => buy(id)}>
                  {asking === id ? '한 번 더 누르면 사요' : `🎨 ${cost}포인트`}
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </Dialog>
  );
}
