import { useState } from 'react';
import { builtinThumbnail, PAINTING_LEVELS, type BuiltinPainting } from '../coloring/builtinPaintings';
import { deleteStoredPainting, type StoredPaintingSummary } from '../storage/db';
import './photoDialog.css';

interface PaintingPickerProps {
  /** 처음부터 들어 있는 그림들 */
  builtins: BuiltinPainting[];
  /** 사진으로 만든 그림들 */
  photos: StoredPaintingSummary[];
  /** 그림 벽에 걸린 그림. 벽에서 치우기 전에는 칠할 수 없다. */
  hung: ReadonlySet<string>;
  onPick(paintingId: string): void;
  onClose(): void;
  /** 그림을 지운 뒤 남은 목록을 알려 준다 */
  onChange(photos: StoredPaintingSummary[]): void;
  /** 참이면 벽에 걸린 그림은 아예 보여 주지 않는다 (고를 수 있는 그림만) */
  hideHung?: boolean;
}

const HUNG_HINT = '그림 벽에 걸린 그림이에요. 다시 칠하려면 벽에서 치워 주세요.';

/** 이젤을 눌렀을 때, 칠할 수 있는 그림이 여러 장이면 열리는 창. */
export function PaintingPicker({ builtins, photos: allPhotos, hung, onPick, onClose, onChange, hideHung = false }: PaintingPickerProps) {
  const shown = (id: string) => !hideHung || !hung.has(id);
  const photos = allPhotos.filter((p) => shown(p.id));
  /** 지울지 한 번 더 묻는 중인 그림 */
  const [asking, setAsking] = useState<string | null>(null);

  const remove = async (id: string) => {
    if (asking !== id) {
      setAsking(id);
      return;
    }
    await deleteStoredPainting(id);
    setAsking(null);
    onChange(allPhotos.filter((p) => p.id !== id));
  };

  return (
    <div className="photo-dialog__backdrop" role="presentation">
      <div className="photo-dialog photo-dialog--scroll" role="dialog" aria-modal="true" aria-label="칠할 그림 고르기" data-testid="painting-picker">
        <button className="photo-dialog__close" aria-label="닫기" onClick={onClose}>
          ×
        </button>
        {/* 창 안쪽만 스크롤한다 (창 전체가 스크롤되면 스크롤 막대가 둥근 모서리 밖으로 삐져나온다) */}
        <div className="photo-dialog__scroll">
        <h2 className="photo-dialog__title">🎨 어떤 그림을 칠할까요?</h2>
        {/* 처음부터 들어 있는 그림: 초급 · 중급 · 고급으로 나눠 보여 준다 */}
        {PAINTING_LEVELS.map((level) => {
          const list = builtins.filter((b) => b.level === level.id && shown(b.id));
          if (list.length === 0) return null;
          return (
            <section key={level.id} className="painting-picker__group" data-level={level.id}>
              <h3 className="painting-picker__group-title">{level.label}</h3>
              <ul className="painting-picker__list">
                {list.map((b) => (
                  <li key={b.id} className="painting-picker__item">
                    <button
                      className="painting-picker__open"
                      data-painting={b.id}
                      disabled={hung.has(b.id)}
                      title={hung.has(b.id) ? HUNG_HINT : undefined}
                      onClick={() => onPick(b.id)}
                    >
                      <img src={builtinThumbnail(b.id)} alt="" loading="lazy" />
                      <span>{hung.has(b.id) ? '🖼️ 벽에 걸려 있어요' : b.title}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
        {photos.length > 0 && (
          <section className="painting-picker__group" data-level="photo">
            <h3 className="painting-picker__group-title">내 사진 그림</h3>
            <ul className="painting-picker__list">
          {photos.map((p) => (
            <li key={p.id} className="painting-picker__item">
              <button
                className="painting-picker__open"
                data-painting={p.id}
                disabled={hung.has(p.id)}
                title={hung.has(p.id) ? HUNG_HINT : undefined}
                onClick={() => onPick(p.id)}
              >
                <img src={p.thumbnail} alt="" />
                <span>{asking === p.id ? '한 번 더 누르면 지워요' : hung.has(p.id) ? '🖼️ 벽에 걸려 있어요' : p.title}</span>
              </button>
              <button className="painting-picker__delete" aria-label={`${p.title} 지우기`} onClick={() => void remove(p.id)}>
                {asking === p.id ? '✓' : '×'}
              </button>
            </li>
          ))}
            </ul>
          </section>
        )}
        {hung.size > 0 && !hideHung && <p className="photo-dialog__count">벽에 걸린 그림은 벽에서 치우면 다시 칠할 수 있어요</p>}
        <p className="photo-dialog__count">문 옆의 카메라를 누르면 사진으로 새 그림을 만들 수 있어요</p>
        </div>
      </div>
    </div>
  );
}
