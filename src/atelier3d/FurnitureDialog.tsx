import { Dialog } from '../coloring/dialogs';
import { ALL_PROP_KINDS, PROP_IDS, PROP_INFO, propCopyKeys, propKind, type AtelierDecor, type PropKind } from './decor';

/** 그림을 그리는 동안 보여 줄 글자 그림 */
const ICONS: Partial<Record<PropKind, string>> = {
  boxes: '📦',
  'plant-big': '🪴',
  crate: '🗃️',
  basket: '🧺',
  cart: '🎨',
  rug: '🟪',
  stool: '🪑',
  pouf: '🟡',
  'tea-cushion': '🌸',
};

/** 가구 추가 창에 나오는 것: 하나 더 놓을 수 있는 가구와 화분 */
export const FURNITURE_IDS = ALL_PROP_KINDS.filter((id) => PROP_INFO[id].copyable);

const GROUPS: { id: NonNullable<(typeof PROP_INFO)[PropKind]['group']>; title: string }[] = [
  { id: 'furniture', title: '가구' },
  { id: 'plant', title: '화분' },
  { id: 'small', title: '소품' },
  { id: 'sculpture', title: '조각' },
];

interface FurnitureDialogProps {
  decor: AtelierDecor;
  /** 가구마다 실제 모형을 그린 그림 (아직 없으면 글자 그림으로 대신한다) */
  images?: Partial<Record<PropKind, string>>;
  /** 물건을 골랐을 때: 캐릭터 가까이에 놓는다 */
  onPick(id: PropKind): void;
  /** 지금 있는 방: 그 방의 가구만 보여 준다 (화실 가구, 전시관 가구) */
  area?: 'atelier' | 'exhibit';
  onClose(): void;
}

/** 화실에 그 가구가 몇 개 있는가 (처음부터 있던 것 + 복사본) */
export function furnitureCount(decor: AtelierDecor, kind: PropKind): number {
  const builtIn = (PROP_IDS as readonly string[]).includes(kind);
  const base = builtIn && decor.props?.[kind]?.gone !== true ? 1 : 0;
  return base + propCopyKeys(decor).filter((key) => propKind(key) === kind).length;
}

/** 가구 추가: 가구와 화분을 골라 캐릭터 옆에 하나 더 놓는다 */
export function FurnitureDialog({ decor, images = {}, onPick, onClose, area = 'atelier' }: FurnitureDialogProps) {
  const inArea = (id: PropKind) => (PROP_INFO[id].area ?? 'atelier') === area;
  return (
    <Dialog title="가구 추가" onClose={onClose}>
      <p className="dialog__text">고른 가구를 캐릭터 옆에 하나 더 놓아요.</p>
      <div className="furniture__scroll" data-testid="furniture-list">
        {GROUPS.filter((group) => FURNITURE_IDS.some((id) => inArea(id) && PROP_INFO[id].group === group.id)).map((group) => (
          <section key={group.id} className="furniture__group">
            <h3 className="furniture__group-title">{group.title}</h3>
            <div className="furniture__list">
              {FURNITURE_IDS.filter((id) => inArea(id) && PROP_INFO[id].group === group.id).map((id) => {
                const count = furnitureCount(decor, id);
                return (
                  <button
                    key={id}
                    type="button"
                    className={`furniture__item${count === 0 ? ' furniture__item--none' : ''}`}
                    data-testid={`furniture-${id}`}
                    onClick={() => onPick(id)}
                  >
                    {images[id] ? (
                      <img className="furniture__image" src={images[id]} alt="" aria-hidden="true" draggable={false} />
                    ) : (
                      <span className="furniture__icon" aria-hidden="true">
                        {ICONS[id] ?? '✨'}
                      </span>
                    )}
                    {PROP_INFO[id].label}
                    {count > 0 && <span className="furniture__state">화실에 {count}개</span>}
                  </button>
                );
              })}
            </div>
          </section>
        ))}
      </div>
      <div className="dialog__actions">
        <button className="button" onClick={onClose}>
          닫기
        </button>
      </div>
    </Dialog>
  );
}
