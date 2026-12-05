import { describe, expect, it } from 'vitest';
import { alignColored } from '../../src/editor/pairV1/alignColored';

/** 선화: 가는 검은 테두리의 네모 둘. 색칠본: 같은 그림을 (dx, dy) 만큼 옮기고 굵은 검은 테두리로 칠한 것 */
function scene(w: number, h: number, dx: number, dy: number) {
  const darkness = new Uint8Array(w * h);
  const colored = new Uint8ClampedArray(w * h * 4).fill(255);
  const boxes = [
    { x0: 30, y0: 30, x1: 110, y1: 100, color: [220, 60, 60] },
    { x0: 140, y0: 50, x1: 220, y1: 130, color: [60, 120, 220] },
  ];
  for (const b of boxes) {
    // 색칠본의 테두리는 선화의 선 위에 걸쳐 있고 더 굵다 (안팎으로 3픽셀)
    for (let y = b.y0 - 3; y <= b.y1 + 3; y++) {
      for (let x = b.x0 - 3; x <= b.x1 + 3; x++) {
        const edge = Math.min(x - b.x0, b.x1 - x, y - b.y0, b.y1 - y);
        if (edge >= 0 && edge < 2) darkness[y * w + x] = 255;
        const cx = x + dx;
        const cy = y + dy;
        if (cx < 0 || cy < 0 || cx >= w || cy >= h) continue;
        colored.set(edge < 4 ? [20, 20, 22, 255] : [...b.color, 255], (cy * w + cx) * 4);
      }
    }
  }
  return { darkness, colored };
}

describe('색칠본을 선화에 맞추기', () => {
  it('몇 픽셀 옮겨진 색칠본을 제자리로 돌린다', () => {
    const w = 256;
    const h = 160;
    const { darkness, colored } = scene(w, h, 7, -5);
    const r = alignColored(darkness, colored, w, h, 110);
    expect(r.alignment.applied).toBe(true);
    expect(r.alignment.after).toBeLessThan(r.alignment.before);
    // 빨간 네모 가운데(70, 65)는 빨강, 파란 네모 가운데(180, 90)는 파랑
    const at = (x: number, y: number) => Array.from(r.colored.subarray((y * w + x) * 4, (y * w + x) * 4 + 3));
    expect(at(70, 65)[0]).toBeGreaterThan(180);
    expect(at(180, 90)[2]).toBeGreaterThan(180);
    // 옮겨진 채였다면 빨강이었을 네모 가장자리(34, 34)는 이제 테두리 바로 안쪽의 색
    expect(at(40, 40)[0]).toBeGreaterThan(180);
  });

  it('이미 맞는 색칠본은 그대로 둔다', () => {
    const { darkness, colored } = scene(256, 160, 0, 0);
    const r = alignColored(darkness, colored, 256, 160, 110);
    expect(r.alignment.applied).toBe(false);
    expect(r.colored).toBe(colored);
  });

  it('검은 테두리가 없는 색칠본은 맞출 실마리가 없어 그대로 둔다', () => {
    const w = 64;
    const h = 64;
    const darkness = new Uint8Array(w * h);
    for (let x = 10; x < 50; x++) darkness[20 * w + x] = 255;
    const colored = new Uint8ClampedArray(w * h * 4).fill(200);
    expect(alignColored(darkness, colored, w, h, 110).alignment.applied).toBe(false);
  });
});
