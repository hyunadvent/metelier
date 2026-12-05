import { describe, expect, it } from 'vitest';
import { buildFromPair, colorMismatch, DEFAULT_BUILD, scaledSettings } from '../../src/editor/pairV1/buildPainting';

/** 흰 종이에 네모 둘을 그린 선화와, 두 네모를 칠한 색칠본. 오른쪽 네모는 선이 한 군데 열려 있다 */
function pair(w: number, h: number) {
  const lines = new Uint8ClampedArray(w * h * 4).fill(255);
  const colored = new Uint8ClampedArray(w * h * 4).fill(255);
  const box = (x0: number, x1: number, color: number[], open = false) => {
    for (let y = 10; y < 70; y++) {
      for (let x = x0; x < x1; x++) {
        const o = (y * w + x) * 4;
        const edge = x < x0 + 3 || x >= x1 - 3 || y < 13 || y >= 67;
        // 열린 네모: 아래 테두리 가운데가 비었다
        const gap = open && y >= 67 && x > x0 + 20 && x < x0 + 30;
        if (edge && !gap) lines.set([20, 20, 20], o);
        if (!edge || gap) colored.set(color, o);
      }
    }
  };
  box(10, 70, [220, 60, 60]);
  box(90, 150, [60, 120, 220], true);
  return { lines, colored };
}

describe('그림 만들기 (모든 그림이 거치는 과정)', () => {
  it('값은 그림 크기에 비례한다: 길이는 비례, 넓이는 제곱', () => {
    const half = scaledSettings(DEFAULT_BUILD, 1024, 512);
    expect(half.edgeLineWidth).toBe(Math.round(DEFAULT_BUILD.edgeLineWidth / 2));
    expect(half.minPaintable).toBe(Math.round(DEFAULT_BUILD.minPaintable / 4));
    expect(half.minClearance).toBe(DEFAULT_BUILD.minClearance / 2);
    // 비율과 색 거리는 크기와 무관
    expect(half.sameColorRatio).toBe(DEFAULT_BUILD.sameColorRatio);
    expect(half.edgeMinDistance).toBe(DEFAULT_BUILD.edgeMinDistance);
  });

  it('선이 열린 곳도 색칠본 색 경계로 칸을 나눠, 색칠본과 같은 색이 된다', () => {
    const w = 160;
    const h = 90;
    const { lines, colored } = pair(w, h);
    const r = buildFromPair(lines, colored, w, h, { ...DEFAULT_BUILD, minClearance: 2 });
    // 빨강, 파랑, 바깥 흰 종이 (열린 파란 네모가 바깥과 한 칸이 되지 않는다)
    const colors = r.painting.palette.map((p) => p.color);
    expect(colors).toContain('#DC3C3C');
    expect(colors).toContain('#3C78DC');
    expect(r.mismatch).toBeLessThan(1);
    // 화면에 그리는 선은 받은 선화 그대로다 (더한 선은 칸 나누기에만 쓴다)
    const gapPixel = 68 * w + 115;
    expect(r.painting.darkness[gapPixel]).toBe(0);
  });

  it('색칠본과 다른 픽셀 비율을 잰다 (선과 색칠본의 검은 테두리는 세지 않는다)', () => {
    const w = 10;
    const h = 10;
    const ids = new Uint16Array(w * h).fill(1);
    const darkness = new Uint8Array(w * h);
    const colored = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < w * h; i++) colored.set(i < 50 ? [200, 50, 50, 255] : [50, 50, 200, 255], i * 4);
    // 칸 하나를 빨강으로 칠하면 아래 절반(파랑)이 다르다
    expect(colorMismatch(ids, () => [200, 50, 50], darkness, colored, w, h)).toBe(50);
  });
});
