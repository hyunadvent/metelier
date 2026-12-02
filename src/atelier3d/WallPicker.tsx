import { useEffect, useState } from 'react';
import { usePopupClose } from '../app/popups';
import { listGallery } from '../storage/db';
import { LoginNudge } from '../auth/UserButton';
import '../photo/photoDialog.css';

interface Entry {
  paintingId: string;
  title: string;
  url: string;
}

interface WallPickerProps {
  /** 이미 이 방 벽에 걸려 있는 완성작 (누르면 그 그림을 고른다) */
  hung: Set<string>;
  /** 다른 방(화실 벽, 전시관)에 걸려 있는 완성작 (누르면 이 방으로 옮겨 온다) */
  hungElsewhere?: Set<string>;
  /** 다른 방의 이름 */
  elsewhereLabel?: string;
  /** 새로 걸 때의 액자 안내 */
  frameNote?: string;
  /** 벽이 가득 찼는지 */
  full: boolean;
  onPick(paintingId: string): void;
  onClose(): void;
}

/** 그림 벽의 표시를 눌렀을 때 열리는 창: 완성한 그림 가운데 벽에 걸 것을 고른다. */
export function WallPicker({ hung, hungElsewhere, elsewhereLabel = '다른 벽', frameNote = '나무 액자에 넣어 걸어요', full, onPick, onClose }: WallPickerProps) {
  // 뒤로 가기로도 닫는다
  usePopupClose(onClose);
  const [items, setItems] = useState<Entry[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    let urls: string[] = [];
    listGallery()
      .then((list) => {
        if (cancelled) return;
        const entries = list.map((item) => ({ paintingId: item.paintingId, title: item.title, url: URL.createObjectURL(item.image) }));
        urls = entries.map((e) => e.url);
        setItems(entries);
      })
      .catch(() => !cancelled && setItems([]));
    return () => {
      cancelled = true;
      urls.forEach((u) => URL.revokeObjectURL(u));
    };
  }, []);

  return (
    // 창 밖(방)을 누르면 닫는다: 그 누름은 방으로 가지 않는다 (다른 벽 자리에 다시 창이 뜨거나 걷지 않게)
    <div className="photo-dialog__backdrop photo-dialog__backdrop--clear wall-picker__backdrop" role="presentation" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="photo-dialog photo-dialog--scroll" role="dialog" aria-modal="true" aria-label="벽에 걸 그림 고르기" data-testid="wall-picker">
        <button className="photo-dialog__close" aria-label="닫기" onClick={onClose}>
          ×
        </button>
        <div className="photo-dialog__scroll">
        <h2 className="photo-dialog__title">🖼️ 어떤 그림을 걸까요?</h2>
        <LoginNudge text="로그인하면 꾸민 그림 벽이 저장돼요" reason="로그인하면 꾸민 화실이 저장돼 다른 기기에서도 그대로 볼 수 있어요." />
        {items === null && <p className="photo-dialog__count">불러오는 중…</p>}
        {items?.length === 0 && (
          <p className="photo-dialog__count">아직 완성한 그림이 없어요. 이젤에서 그림을 끝까지 칠하면 여기에 걸 수 있어요.</p>
        )}
        {items && items.length > 0 && (
          <ul className="painting-picker__list">
            {items.map((item) => {
              const isHung = hung.has(item.paintingId);
              return (
                <li key={item.paintingId} className="painting-picker__item">
                  <button
                    className="painting-picker__open"
                    data-painting={item.paintingId}
                    disabled={full && !isHung}
                    onClick={() => onPick(item.paintingId)}
                  >
                    <img src={item.url} alt="" />
                    <span>
                      {isHung ? `${item.title} · 걸려 있음` : hungElsewhere?.has(item.paintingId) ? `${item.title} · ${elsewhereLabel}에서 옮겨요` : item.title}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        <p className="photo-dialog__count">
          {full ? '벽이 가득 찼어요. 걸린 그림을 눌러 치우면 새로 걸 수 있어요.' : `${frameNote} · 걸린 그림은 끌어서 옮길 수 있어요`}
        </p>
        </div>
      </div>
    </div>
  );
}
