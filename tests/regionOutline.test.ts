import { describe, expect, it } from 'vitest';
import { PaintEngine } from '../src/coloring/engine/PaintEngine';

describe('칸 테두리', () => {
  it('선 밑(숨긴 픽셀)에 있는 테두리도 잘리지 않는다', () => {
    // 10x6: 왼쪽 칸 1, 오른쪽 칸 2. 둘 사이(x=4,5)는 선이라 숨긴 픽셀이다
    const W = 10;
    const H = 6;
    const ids = new Uint16Array(W * H);
    const hidden = new Uint8Array(W * H);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        ids[y * W + x] = x < 5 ? 1 : 2;
        if (x === 4 || x === 5) hidden[y * W + x] = 1;
      }
    }
    const e = new PaintEngine(W, H, ids, hidden);
    const o = e.regionOutline(1)!;
    const at = (x: number, y: number) => o.mask[(y - o.y) * o.w + (x - o.x)];
    // 칸 1 의 오른쪽 테두리는 선 밑 x=4 에 있다 (상자를 숨긴 픽셀까지 넓혀 본다)
    for (let y = 0; y < H; y++) expect([y, at(4, y)]).toEqual([y, 1]);
    expect(at(2, 2)).toBe(0);
  });
});
