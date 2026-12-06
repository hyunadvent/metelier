import { useState } from 'react';
import { usePopupClose } from '../app/popups';
import { builtinThumbnail, PAINTING_LEVELS, type BuiltinPainting, type PaintingLevel } from '../coloring/builtinPaintings';
import { CELLS_PER_POINT, levelLocks, LEVELS_OPEN_FOR_TESTING } from '../progress/points';
import { useCompleted } from '../progress/useCompleted';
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
  /** 지금 그리고 있는 그림: 창을 열면 그 그림이 있는 탭이 먼저 보인다 */
  current?: string | null;
}

const HUNG_HINT = '그림 벽에 걸린 그림이에요. 다시 칠하려면 벽에서 치워 주세요.';

/** 고르는 창의 탭: 난이도마다 하나, 사진 그림이 있으면 하나 더 */
type PickerTab = PaintingLevel | 'photo';

/** 이젤을 눌렀을 때, 칠할 수 있는 그림이 여러 장이면 열리는 창. */
export function PaintingPicker({ builtins, photos: allPhotos, hung, onPick, onClose, onChange, hideHung = false, current = null }: PaintingPickerProps) {
  // 뒤로 가기로도 닫는다
  usePopupClose(onClose);
  const shown = (id: string) => !hideHung || !hung.has(id);
  const photos = allPhotos.filter((p) => shown(p.id));
  /** 지울지 한 번 더 묻는 중인 그림 */
  const [asking, setAsking] = useState<string | null>(null);
  // 초급 그림을 2개 완성하면 중급이, 중급을 2개 완성하면 고급이 열린다
  const completed = useCompleted();
  const locks = levelLocks(completed ?? []).map((l) => (LEVELS_OPEN_FOR_TESTING ? { ...l, unlocked: true } : l));
  /** 고른 탭. 처음에는 열린 난이도 가운데 가장 높은 것 */
  const [picked, setPicked] = useState<PickerTab | null>(null);
  const highest = [...locks].reverse().find((l) => l.unlocked)!.level;
  // 처음 탭: 지금 그리는 그림이 있는 탭 (사진 그림이면 내 사진), 없으면 열린 난이도 가운데 가장 높은 것
  const currentLevel = builtins.find((b) => b.id === current)?.level;
  const currentTab: PickerTab | null =
    currentLevel && locks.find((l) => l.level === currentLevel)?.unlocked ? currentLevel : current && photos.some((p) => p.id === current) ? 'photo' : null;
  const start = currentTab ?? highest;
  const tab: PickerTab = picked === 'photo' && photos.length === 0 ? start : (picked ?? start);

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
    // 창 밖(어두운 바탕)을 누르면 닫는다
    <div className="photo-dialog__backdrop" role="presentation" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="photo-dialog photo-dialog--scroll" role="dialog" aria-modal="true" aria-label="칠할 그림 고르기" data-testid="painting-picker">
        <button className="photo-dialog__close" aria-label="닫기" onClick={onClose}>
          ×
        </button>
        {/* 창 안쪽만 스크롤한다 (창 전체가 스크롤되면 스크롤 막대가 둥근 모서리 밖으로 삐져나온다) */}
        <div className="photo-dialog__scroll">
        <h2 className="photo-dialog__title">🎨 어떤 그림을 칠할까요?</h2>
        {/* 처음부터 들어 있는 그림은 난이도마다 탭으로 나눈다. 잠긴 난이도도 눌러서 그림을 볼 수는 있다 */}
        <div className="painting-picker__tabs" role="tablist" aria-label="난이도">
          {PAINTING_LEVELS.map((level, i) => (
            <button
              key={level.id}
              type="button"
              role="tab"
              className="painting-picker__tab"
              aria-selected={tab === level.id}
              data-level={level.id}
              data-locked={!locks[i].unlocked || undefined}
              onClick={() => setPicked(level.id)}
            >
              {!locks[i].unlocked && <span aria-hidden="true">🔒 </span>}
              {level.label}
            </button>
          ))}
          {photos.length > 0 && (
            <button type="button" role="tab" className="painting-picker__tab" aria-selected={tab === 'photo'} data-level="photo" onClick={() => setPicked('photo')}>
              내 사진
            </button>
          )}
        </div>
        {PAINTING_LEVELS.map((level, i) => {
          if (tab !== level.id) return null;
          const lock = locks[i];
          const list = builtins.filter((b) => b.level === level.id && shown(b.id));
          return (
            <section key={level.id} className="painting-picker__group" data-level={level.id} data-locked={!lock.unlocked || undefined} role="tabpanel">
              <p className="painting-picker__note">
                {list.length === 0
                  ? '이 난이도의 그림은 곧 넣을게요'
                  : lock.unlocked
                    ? `완성하면 칸 ${CELLS_PER_POINT}개마다 색칠 포인트 1점`
                    : `🔒 ${lock.previousLabel} 그림을 ${lock.remaining}개 더 완성하면 열려요`}
              </p>
              <ul className="painting-picker__list">
                {list.map((b) => {
                  const done = completed?.has(b.id) ?? false;
                  return (
                    <li key={b.id} className="painting-picker__item">
                      <button
                        className="painting-picker__open"
                        data-painting={b.id}
                        data-locked={!lock.unlocked || undefined}
                        disabled={!lock.unlocked || hung.has(b.id)}
                        title={!lock.unlocked ? '아직 잠겨 있어요' : hung.has(b.id) ? HUNG_HINT : undefined}
                        onClick={() => onPick(b.id)}
                      >
                        <img src={builtinThumbnail(b.id)} alt="" loading="lazy" />
                        <span>{!lock.unlocked ? `🔒 ${b.title}` : hung.has(b.id) ? '🖼️ 벽에 걸려 있어요' : done ? `✓ ${b.title}` : b.title}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
        {tab === 'photo' && photos.length > 0 && (
          <section className="painting-picker__group" data-level="photo" role="tabpanel">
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
