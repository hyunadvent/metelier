import { Dialog } from '../coloring/dialogs';
import { PROP_IDS, PROP_INFO, propCopyKeys, propKind, type AtelierDecor, type PropId } from './decor';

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
  /** 가구마다 실제 모형을 그린 그림 (없으면 글자 그림으로 대신한다) */
  images?: Partial<Record<PropId, string>>;
  /** 물건을 골랐을 때: 캐릭터 가까이에 놓는다 */
  onPick(id: PropId): void;
  onClose(): void;
}

/** 화실에 그 가구가 몇 개 있는가 (처음부터 있던 것 + 복사본) */
export function furnitureCount(decor: AtelierDecor, kind: PropId): number {
  const base = decor.props?.[kind]?.gone === true ? 0 : 1;
  return base + propCopyKeys(decor).filter((key) => propKind(key) === kind).length;
}

/** 가구 추가: 쓰임이 없는 물건을 골라 캐릭터 옆에 하나 더 놓는다 */
export function FurnitureDialog({ decor, images = {}, onPick, onClose }: FurnitureDialogProps) {
  return (
    <Dialog title="가구 추가" onClose={onClose}>
      <p className="dialog__text">고른 가구를 캐릭터 옆에 하나 더 놓아요.</p>
      <div className="furniture__list" data-testid="furniture-list">
        {FURNITURE_IDS.map((id) => {
          const count = furnitureCount(decor, id);
          const gone = count === 0;
          return (
            <button
              key={id}
              type="button"
              className={`furniture__item${gone ? ' furniture__item--gone' : ''}`}
              data-testid={`furniture-${id}`}
              onClick={() => onPick(id)}
            >
              {images[id] ? (
                <img className="furniture__image" src={images[id]} alt="" aria-hidden="true" draggable={false} />
              ) : (
                <span className="furniture__icon" aria-hidden="true">
                  {ICONS[id] ?? '🪑'}
                </span>
              )}
              {PROP_INFO[id].label}
              <span className="furniture__state">{gone ? '화실에 없음' : `화실에 ${count}개`}</span>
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
