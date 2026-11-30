import { useEffect, useState } from 'react';
import { Dialog } from '../coloring/dialogs';
import { getSupabase } from '../auth/supabaseClient';
import { copyText, downloadImage, shareWithDevice } from '../share/shareActions';
import { siteBase } from '../share/shareLink';
import { buildShotUrl, SHOT_TEXT, shotImageUrl, uploadShot } from '../share/shotShare';

interface ScreenshotDialogProps {
  /** 찍은 사진 (JPEG) */
  image: Blob;
  onClose(): void;
  /** 로그인하지 않았으면 로그인 창을 열고 true (링크로 공유하려면 사진을 올려야 한다) */
  needLogin(reason: string): boolean;
  onToast(message: string): void;
}

/** 찍은 화실 사진을 가운데에 보여 주고, 저장하거나 링크로 공유한다 */
export function ScreenshotDialog({ image, onClose, needLogin, onToast }: ScreenshotDialogProps) {
  const [url, setUrl] = useState<string | null>(null);
  /** 올린 뒤의 공유 링크 (한 번만 올린다) */
  const [link, setLink] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const u = URL.createObjectURL(image);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [image]);

  const copyLink = async (to: string) => {
    if (await copyText(to)) onToast('링크를 복사했어요. 친구에게 붙여넣어 보내 주세요');
    else onToast('아래 링크를 길게 눌러 복사해 주세요');
  };

  const share = async () => {
    if (busy) return;
    if (needLogin('사진을 링크로 공유하려면 로그인해 주세요.')) return;
    const client = getSupabase();
    if (!client) {
      onToast('지금은 링크로 공유할 수 없어요. 저장해서 보내 주세요');
      return;
    }
    let to = link;
    if (!to) {
      setBusy(true);
      try {
        to = buildShotUrl(siteBase(), await uploadShot(client, image));
        setLink(to);
      } catch {
        onToast('사진을 올리지 못했어요. 잠시 뒤에 다시 해 보세요');
        return;
      } finally {
        setBusy(false);
      }
    }
    const result = await shareWithDevice(image, SHOT_TEXT, to, '내 화실', 'metelier-atelier.jpg');
    if (result === 'unsupported') await copyLink(to);
  };

  return (
    <Dialog title="📸 화실 사진" onClose={onClose}>
      <div className="screenshot" data-testid="screenshot-dialog">
        {url && <img className="screenshot__image" src={url} alt="찍은 화실 사진" />}
        {link && (
          <input
            className="screenshot__link"
            readOnly
            value={link}
            aria-label="공유 링크"
            onFocus={(e) => e.currentTarget.select()}
            data-testid="screenshot-link"
          />
        )}
      </div>
      <div className="dialog__actions">
        <button className="button" onClick={() => downloadImage(image, 'metelier-atelier.jpg')}>
          저장
        </button>
        <button className="button button--primary" data-testid="screenshot-share" disabled={busy} onClick={() => void share()}>
          {busy ? '올리는 중…' : '공유'}
        </button>
      </div>
    </Dialog>
  );
}

/** 공유 링크(?shot=...)로 들어온 친구에게 그 화실 사진을 보여 준다 */
export function SharedShotDialog({ id, onClose }: { id: string; onClose(): void }) {
  const client = getSupabase();
  const [failed, setFailed] = useState(!client);
  const src = client ? shotImageUrl(client, id) : null;
  return (
    <Dialog title="친구의 화실" onClose={onClose}>
      <div className="screenshot" data-testid="shared-shot">
        {src && !failed ? (
          <img className="screenshot__image" src={src} alt="친구가 찍은 화실 사진" onError={() => setFailed(true)} />
        ) : (
          <p className="screenshot__missing">사진을 찾을 수 없어요. 링크가 맞는지 확인해 주세요.</p>
        )}
      </div>
      <div className="dialog__actions">
        <button className="button button--primary" onClick={onClose}>
          내 화실 꾸미기
        </button>
      </div>
    </Dialog>
  );
}
