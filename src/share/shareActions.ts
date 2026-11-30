/**
 * 공유 방법들. 휴대폰은 기기의 공유 창(앱 목록), PC 는 이미지 복사·링크 복사·이미지 저장.
 */

/** 기기의 공유 창으로 카드 이미지와 링크를 보낸다. 공유 창을 쓸 수 없으면 'unsupported' */
export async function shareWithDevice(
  card: Blob,
  text: string,
  url: string,
  title = '나는 어떤 화가?',
  fileName = 'metelier-card.png',
): Promise<'shared' | 'cancelled' | 'unsupported'> {
  const file = new File([card], fileName, { type: card.type || 'image/png' });
  const withFile = { files: [file], title, text: `${text}\n${url}` };
  try {
    if (navigator.canShare?.(withFile)) {
      await navigator.share(withFile);
      return 'shared';
    }
    if (navigator.share) {
      // 파일을 못 보내는 곳: 링크와 문구만
      await navigator.share({ title, text, url });
      return 'shared';
    }
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') return 'cancelled';
    return 'unsupported';
  }
  return 'unsupported';
}

/** 카드 이미지를 클립보드에 넣는다 (PC 카톡 채팅창에 붙여넣기) */
export async function copyImage(card: Blob): Promise<boolean> {
  try {
    if (typeof ClipboardItem === 'undefined' || !navigator.clipboard?.write) return false;
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': card })]);
    return true;
  } catch {
    return false;
  }
}

/** 글을 클립보드에 넣는다 */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // 오래된 브라우저: 숨긴 입력칸으로 복사
    try {
      const area = document.createElement('textarea');
      area.value = text;
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      const ok = document.execCommand('copy');
      area.remove();
      return ok;
    } catch {
      return false;
    }
  }
}

/** 카드 이미지를 파일로 내려받는다 */
export function downloadImage(card: Blob, name = 'metelier-card.png'): void {
  const url = URL.createObjectURL(card);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 2000);
}
