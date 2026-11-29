import { Dialog } from '../coloring/dialogs';
import { PROP_IDS, PROP_INFO, type AtelierDecor, type PropId } from './decor';

/** 가구 추가 창에 보이는 그림 */
const ICONS: Partial<Record<PropId, string>> = {
  boxes: '📦',
  'plant-big': '🪴',
  crate: '🗃️',
  basket: '🧺',
  cart: '🎨',
  rug: '🟪',
};

/** 가구 추가 창에 나오는 물건: 앉거나 누르는 쓰임이 없는 물건 */
export const FURNITURE_IDS = PROP_IDS.filter((id) => PROP_INFO[id].removable);

interface FurnitureDialogProps {
  decor: AtelierDecor;
  /** 물건을 골랐을 때: 캐릭터 가까이에 놓는다 */
  onPick(id: PropId): void;
  onClose(): void;
}

/** 가구 추가: 쓰임이 없는 물건을 골라 캐릭터 옆에 놓는다 (치운 것은 다시 꺼내고, 있는 것은 옆으로 가져온다) */
export function FurnitureDialog({ decor, onPick, onClose }: FurnitureDialogProps) {
  return (
    <Dialog title="가구 추가" onClose={onClose}>
      <p className="dialog__text">고른 가구를 캐릭터 옆에 놓아요.</p>
      <div className="furniture__list" data-testid="furniture-list">
        {FURNITURE_IDS.map((id) => {
          const gone = decor.props?.[id]?.gone === true;
          return (
            <button
              key={id}
              type="button"
              className={`furniture__item${gone ? ' furniture__item--gone' : ''}`}
              data-testid={`furniture-${id}`}
              onClick={() => onPick(id)}
            >
              <span className="furniture__icon" aria-hidden="true">
                {ICONS[id] ?? '🪑'}
              </span>
              {PROP_INFO[id].label}
              <span className="furniture__state">{gone ? '치워 둠' : '화실에 있음'}</span>
            </button>
          );
        })}
      </div>
      <div className="dialog__actions">
        <button className="button" onClick={onClose}>
          닫기
        </button>
      </div>
    </Dialog>
  );
}
