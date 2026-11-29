import { useRef, useState } from 'react';
import { copyImage, copyText, downloadImage, shareWithDevice } from './shareActions';

interface ShareButtonsProps {
  /** 카드 이미지를 만든다 (처음 한 번만 부른다) */
  makeCard(): Promise<Blob>;
  text: string;
  url: string;
  /** 휴대폰처럼 손가락으로 쓰는 기기인가: 기기의 공유 창을 먼저 쓴다 */
  touch: boolean;
}

/**
 * 카드 공유 버튼.
 * - 휴대폰: "공유하기" 를 누르면 기기의 공유 창(카톡, 문자 등 앱 목록)으로 카드 이미지와 링크를 보낸다.
 * - PC (또는 공유 창이 없을 때): 이미지 복사 · 링크 복사 · 이미지 저장.
 */
export function ShareButtons({ makeCard, text, url, touch }: ShareButtonsProps) {
  const card = useRef<Promise<Blob> | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  /** 공유 창을 쓸 수 없어 PC 방식으로 보여 주는 중 */
  const [fallback, setFallback] = useState(!touch);
  /** 복사를 못 하는 브라우저: 링크를 직접 고를 수 있게 보여 준다 */
  const [showLink, setShowLink] = useState(false);

  const getCard = () => (card.current ??= makeCard());

  const run = async (action: () => Promise<string | null>) => {
    if (busy) return;
    setBusy(true);
    try {
      setNote(await action());
    } catch {
      setNote('카드를 만들지 못했어요. 잠시 뒤에 다시 해 주세요.');
    } finally {
      setBusy(false);
    }
  };

  const share = () =>
    run(async () => {
      const result = await shareWithDevice(await getCard(), text, url);
      if (result === 'unsupported') {
        setFallback(true);
        return '이 브라우저에서는 바로 공유할 수 없어요. 아래 버튼으로 복사하거나 저장해 주세요.';
      }
      return result === 'shared' ? '공유했어요!' : null;
    });

  return (
    <div className="share" data-testid="share">
      {!fallback && (
        <button className="button button--primary share__main" disabled={busy} data-testid="share-device" onClick={() => void share()}>
          📤 공유하기
        </button>
      )}
      {fallback && (
        <>
          <div className="share__row">
            <button
              className="button"
              disabled={busy}
              data-testid="share-copy-image"
              onClick={() =>
                void run(async () =>
                  (await copyImage(await getCard())) ? '카드를 복사했어요. 카톡 채팅창에 붙여넣기(Ctrl+V) 해 보세요.' : '이 브라우저는 이미지 복사를 못 해요. 이미지 저장을 써 주세요.',
                )
              }
            >
              🖼️ 이미지 복사
            </button>
            <button
              className="button"
              disabled={busy}
              data-testid="share-copy-link"
              onClick={() =>
                void run(async () => {
                  if (await copyText(`${text}\n${url}`)) return '링크를 복사했어요. 원하는 곳에 붙여넣기 해 보세요.';
                  setShowLink(true);
                  return '자동으로 복사하지 못했어요. 아래 링크를 길게 눌러(또는 드래그해) 복사해 주세요.';
                })
              }
            >
              🔗 링크 복사
            </button>
            <button
              className="button"
              disabled={busy}
              data-testid="share-download"
              onClick={() =>
                void run(async () => {
                  downloadImage(await getCard());
                  return '카드 이미지를 저장했어요.';
                })
              }
            >
              💾 이미지 저장
            </button>
          </div>
          {!touch && <p className="share__hint">PC 카카오톡에 보내려면 이미지 복사 후 채팅창에 붙여넣기(Ctrl+V) 하세요.</p>}
        </>
      )}
      {showLink && <input className="share__link" readOnly value={url} onFocus={(e) => e.currentTarget.select()} aria-label="공유 링크" />}
      {note && (
        <p className="share__note" role="status">
          {note}
        </p>
      )}
    </div>
  );
}
