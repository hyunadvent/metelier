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
  // 이미지와 함께 글(링크 포함)을 보낸다. url 칸을 따로 넣으면 안드로이드가 글 뒤에 링크를 한 번 더 붙여 두 번 나온다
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

/** 파일 이름으로 쓸 수 없는 글자를 빼고, 비면 대신할 이름을 쓴다 */
export function safeFileName(title: string, fallback = 'metelier'): string {
  // 파일 이름에 쓸 수 없는 글자(\ / : * ? " < > |)와 보이지 않는 글자를 뺀다
  const banned = '\\/:*?"<>|';
  const name = [...title]
    .filter((c) => c >= ' ' && !banned.includes(c))
    .join('')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60);
  return name || fallback;
}

/**
 * 그림을 PNG 파일로 내려받는다. 저장된 그림이 PNG 가 아니어도(서버에서 받은 그림 등) 캔버스에 다시 그려 PNG 로 만든다.
 * @returns 내려받기를 시작했으면 true
 */
export async function downloadAsPng(image: Blob, title: string): Promise<boolean> {
  try {
    const bitmap = await createImageBitmap(image);
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return false;
    ctx.drawImage(bitmap, 0, 0);
    bitmap.close?.();
    const png = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!png) return false;
    downloadImage(png, `${safeFileName(title)}.png`);
    return true;
  } catch {
    return false;
  }
}
