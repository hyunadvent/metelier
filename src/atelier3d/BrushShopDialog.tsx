import { useState } from 'react';
import { Dialog } from '../coloring/dialogs';
import { BrushPreview } from '../coloring/Brush';
import { BRUSH_IDS, BRUSHES, chooseBrush, loadBrushChoice, ownedBrushes, saveBrushChoice, type BrushId } from '../coloring/brushes';
import { BREATH_BRUSH_COST, UNLOCK_COST } from '../progress/points';

interface BrushShopDialogProps {
  /** 포인트로 연 것들 (산 붓이 들어 있다) */
  unlocks: readonly string[];
  /** 가진 숨결의 붓 개수 (한 번 쓰는 붓) */
  breathHeld: number;
  /** 지금 쓸 수 있는 색칠 포인트 */
  points: number;
  /** 붓을 사려 할 때: 받는 쪽이 로그인과 포인트를 확인하고 산다. 샀으면 true */
  onBuy(id: BrushId): boolean;
  onClose(): void;
}

/** 화실 메뉴의 '붓 교체': 붓을 색칠 포인트로 사고, 가진 붓 가운데 쓸 붓을 고른다 */
export function BrushShopDialog({ unlocks, breathHeld, points, onBuy, onClose }: BrushShopDialogProps) {
  const owned = ownedBrushes(unlocks, breathHeld);
  const [using, setUsing] = useState<BrushId>(() => loadBrushChoice(owned).brush);
  /** 한 번 더 누르면 사는 붓 (잘못 눌러 포인트를 쓰지 않게) */
  const [asking, setAsking] = useState<BrushId | null>(null);

  /** 쓸 붓으로 고른다. 막 산 붓도 고를 수 있게 가진 붓에 넣어 셈한다 (숨결의 붓으로 바꾸면 쓰던 붓을 기억해 둔다) */
  const equip = (id: BrushId) => {
    const unlock = BRUSHES[id].unlock;
    const current = loadBrushChoice(ownedBrushes([...unlocks, ...(unlock ? [unlock] : [])], id === 'breath' ? Math.max(1, breathHeld) : breathHeld));
    saveBrushChoice(chooseBrush(current, id));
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
          const cost = info.consumable ? BREATH_BRUSH_COST : info.unlock ? UNLOCK_COST[info.unlock] : 0;
          const useButton = (
            <button type="button" className={`button${using === id ? '' : ' button--primary'}`} disabled={using === id} onClick={() => equip(id)}>
              {using === id ? '쓰는 중' : '쓰기'}
            </button>
          );
          const buyButton = (
            <button type="button" className={`button${info.consumable && has ? '' : ' button--primary'}`} data-testid={`buy-${id}`} onClick={() => buy(id)}>
              {asking === id ? '한 번 더 누르면 사요' : `🎨 ${cost}포인트`}
            </button>
          );
          return (
            <li key={id} className="brush-shop__item" data-brush={id} data-owned={has || undefined}>
              <BrushPreview kind={id} />
              <div className="brush-shop__text">
                <strong>
                  {info.label}
                  {info.consumable && <em className="brush-shop__count" data-testid="breath-count">{breathHeld}개 있어요</em>}
                </strong>
                <span>{info.description}</span>
              </div>
              {info.consumable ? (
                // 한 번 쓰는 붓: 몇 개든 더 살 수 있고, 가진 것이 있으면 고를 수도 있다
                <div className="brush-shop__buttons">
                  {has && useButton}
                  {buyButton}
                </div>
              ) : has ? (
                useButton
              ) : (
                buyButton
              )}
            </li>
          );
        })}
      </ul>
    </Dialog>
  );
}
