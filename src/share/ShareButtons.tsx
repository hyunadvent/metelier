import { useEffect, useRef, useState } from 'react';
import { usePopupClose } from '../app/popups';
import { copyImage, copyText, downloadImage, shareWithDevice } from './shareActions';

interface ShareButtonsProps {
  /** 카드 이미지를 만든다 (처음 한 번만 부른다) */
  makeCard(): Promise<Blob>;
  text: string;
  url: string;
  /** 휴대폰처럼 손가락으로 쓰는 기기인가: 기기의 공유 창을 먼저 쓴다 */
  touch: boolean;
}

/** 카카오톡 같은 앱 안의 브라우저인가. 이런 곳은 기기의 공유 창과 파일 내려받기가 막혀 있다. */
export function isInAppBrowser(userAgent = navigator.userAgent): boolean {
  return /KAKAOTALK|NAVER\(inapp|Instagram|FBAN|FBAV|Line\//i.test(userAgent);
}

/**
 * 카드 공유 버튼.
 * - 휴대폰: "공유하기" 를 누르면 기기의 공유 창(카톡, 문자 등 앱 목록)으로 카드 이미지와 링크를 보낸다.
 *   공유 창이 없는 곳(카카오톡 안의 브라우저 등)은 링크 복사와, 카드를 꾹 눌러 저장하기.
 * - PC: 이미지 복사 · 링크 복사 · 이미지 저장.
 */
export function ShareButtons({ makeCard, text, url, touch }: ShareButtonsProps) {
  const inApp = touch && isInAppBrowser();
  const card = useRef<Promise<Blob> | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(
    inApp ? '카카오톡 안에서는 바로 공유가 안 돼요. 링크를 복사해 보내거나, 카드를 꾹 눌러 저장한 뒤 보내 주세요.' : null,
  );
  /** 공유 창을 쓸 수 없어 복사·저장 버튼을 보여 주는 중 */
  const [fallback, setFallback] = useState(!touch || inApp);
  /** 복사를 못 하는 브라우저: 링크를 직접 고를 수 있게 보여 준다 */
  const [showLink, setShowLink] = useState(false);
  /** 휴대폰: 꾹 눌러 저장할 수 있게 보여 주는 카드 이미지 */
  const [preview, setPreview] = useState<string | null>(null);

  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview);
  }, [preview]);

  const getCard = () => (card.current ??= makeCard());

  // 카드는 창이 뜨자마자 미리 만들어 둔다: 누른 뒤에 만들면 시간이 걸려 기기의 공유 창이
  // "사람이 누른 것" 으로 보지 않아 이미지 없이 링크만 가거나 아예 열리지 않는다
  useEffect(() => {
    void getCard().catch(() => {
      card.current = null;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 꾹 눌러 저장하는 카드가 떠 있으면 뒤로 가기로 그것부터 닫는다
  usePopupClose(() => setPreview(null), preview !== null);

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
      const cardImage = await getCard();
      // 카톡처럼 이미지와 글을 함께 받으면 글(링크)을 버리는 앱이 있어, 링크를 먼저 복사해 둔다
      const copied = await copyText(`${text}\n${url}`);
      const result = await shareWithDevice(cardImage, text, url);
      if (result === 'unsupported') {
        setFallback(true);
        return '이 브라우저에서는 바로 공유할 수 없어요. 링크를 복사하거나 카드를 저장해 보내 주세요.';
      }
      if (result !== 'shared') return null;
      return copied ? '공유했어요! 링크가 안 보이면, 복사해 둔 링크를 채팅창에 붙여넣기 해 주세요.' : '공유했어요!';
    });

  const copyLink = () =>
    run(async () => {
      if (await copyText(`${text}\n${url}`)) return '링크를 복사했어요. 카톡 채팅창에 붙여넣기 해 보세요.';
      setShowLink(true);
      return '자동으로 복사하지 못했어요. 아래 링크를 길게 눌러 복사해 주세요.';
    });

  const saveCard = () =>
    run(async () => {
      const blob = await getCard();
      if (touch) {
        // 휴대폰: 카드를 화면에 띄워 꾹 눌러 저장하게 한다 (앱 안의 브라우저는 내려받기가 막혀 있다)
        setPreview((old) => {
          if (old) URL.revokeObjectURL(old);
          return URL.createObjectURL(blob);
        });
        if (!inApp) downloadImage(blob);
        return inApp ? '아래 카드를 꾹 눌러 "이미지 저장" 을 고르세요.' : '카드를 저장했어요. 저장이 안 됐다면 아래 카드를 꾹 눌러 저장하세요.';
      }
      downloadImage(blob);
      return '카드 이미지를 저장했어요.';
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
          <div className={`share__row${touch ? ' share__row--two' : ''}`}>
            {!touch && (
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
            )}
            <button className="button" disabled={busy} data-testid="share-copy-link" onClick={() => void copyLink()}>
              🔗 링크 복사
            </button>
            <button className="button" disabled={busy} data-testid="share-download" onClick={() => void saveCard()}>
              💾 {touch ? '카드 저장' : '이미지 저장'}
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
      {preview && <img className="share__preview" src={preview} alt="공유할 카드 (꾹 눌러 저장)" data-testid="share-preview" />}
    </div>
  );
}
