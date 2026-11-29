import type { PainterType } from '../coloring/painterTypes';

/** 카드 크기 (휴대폰 화면과 카톡 미리보기에 알맞은 세로형) */
const W = 1080;
const H = 1500;
const FONT = "'Pretendard', 'Apple SD Gothic Neo', 'Malgun Gothic', system-ui, sans-serif";

/** 글자 단위로 줄을 나눈다 (한글은 띄어쓰기 없이도 줄을 바꿀 수 있지만, 되도록 낱말 사이에서 바꾼다) */
function wrap(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(/(\s+)/)) {
    const next = line + word;
    if (ctx.measureText(next).width <= maxWidth || line.trim() === '') {
      line = next;
      // 한 낱말이 너무 길면 글자 단위로 자른다
      while (ctx.measureText(line).width > maxWidth) {
        let cut = line.length - 1;
        while (cut > 1 && ctx.measureText(line.slice(0, cut)).width > maxWidth) cut--;
        lines.push(line.slice(0, cut));
        line = line.slice(cut);
      }
    } else {
      lines.push(line.trim());
      line = word.trimStart();
    }
  }
  if (line.trim()) lines.push(line.trim());
  return lines;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/**
 * 공유할 카드 이미지를 만든다: 완성한 그림, 그림 제목, 화가 유형, 설명, 누가 있나?, 메틀리에 주소.
 * 브라우저 안에서만 만들며 어디에도 올리지 않는다.
 */
export async function renderPainterCard(options: { artwork: Blob | null; title: string; type: PainterType; site: string }): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('카드를 그릴 수 없습니다.');

  // 바탕
  ctx.fillStyle = '#fbe3c0';
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#fffaf2';
  roundRect(ctx, 40, 40, W - 80, H - 80, 48);
  ctx.fill();

  // 그림
  const art = { x: 90, y: 90, w: W - 180, h: 690 };
  ctx.fillStyle = '#fffdf8';
  roundRect(ctx, art.x, art.y, art.w, art.h, 28);
  ctx.fill();
  if (options.artwork) {
    const image = await createImageBitmap(options.artwork);
    const scale = Math.min(art.w / image.width, art.h / image.height);
    const iw = image.width * scale;
    const ih = image.height * scale;
    ctx.save();
    roundRect(ctx, art.x, art.y, art.w, art.h, 28);
    ctx.clip();
    ctx.drawImage(image, art.x + (art.w - iw) / 2, art.y + (art.h - ih) / 2, iw, ih);
    ctx.restore();
    image.close();
  }
  ctx.strokeStyle = '#ecd9c2';
  ctx.lineWidth = 4;
  roundRect(ctx, art.x, art.y, art.w, art.h, 28);
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  let y = art.y + art.h + 70;

  // 그림 제목
  ctx.fillStyle = '#9a8573';
  ctx.font = `600 34px ${FONT}`;
  ctx.fillText(`「${options.title}」`, W / 2, y);
  y += 60;

  // 나는 어떤 화가?
  ctx.fillStyle = '#7a5c45';
  ctx.font = `700 34px ${FONT}`;
  ctx.fillText('나는 어떤 화가?', W / 2, y);
  y += 80;

  // 유형: 네 글자 꼬리표 + 이름
  ctx.font = `800 58px ${FONT}`;
  const name = options.type.name;
  const nameWidth = ctx.measureText(name).width;
  ctx.font = `800 34px ${FONT}`;
  const code = options.type.code;
  const codeWidth = ctx.measureText(code).width + 36;
  const total = codeWidth + 18 + nameWidth;
  const left = (W - total) / 2;
  ctx.fillStyle = '#b388eb';
  roundRect(ctx, left, y - 46, codeWidth, 56, 28);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'left';
  ctx.fillText(code, left + 18, y - 6);
  ctx.fillStyle = '#4a382b';
  ctx.font = `800 58px ${FONT}`;
  ctx.fillText(name, left + codeWidth + 18, y);
  ctx.textAlign = 'center';
  y += 76;

  // 설명
  ctx.fillStyle = '#5b4636';
  ctx.font = `500 36px ${FONT}`;
  for (const line of wrap(ctx, options.type.description, W - 220).slice(0, 4)) {
    ctx.fillText(line, W / 2, y);
    y += 54;
  }
  y += 16;

  // 누가 있나?
  ctx.fillStyle = '#8a6420';
  ctx.font = `700 34px ${FONT}`;
  for (const line of wrap(ctx, `누가 있나? : ${options.type.who}`, W - 220).slice(0, 2)) {
    ctx.fillText(line, W / 2, y);
    y += 48;
  }

  // 아래: 메틀리에
  ctx.fillStyle = '#d9a56c';
  ctx.font = `800 40px ${FONT}`;
  ctx.fillText('Metelier', W / 2, H - 130);
  ctx.fillStyle = '#9a8573';
  ctx.font = `500 28px ${FONT}`;
  ctx.fillText(`나도 칠해 보기 · ${options.site.replace(/^https?:\/\//, '').replace(/\/$/, '')}`, W / 2, H - 84);

  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('카드를 만들지 못했습니다.'))), 'image/png'));
}
