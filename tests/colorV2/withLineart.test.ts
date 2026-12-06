import { describe, expect, it } from 'vitest';
import { buildFromColored, DEFAULT_COLOR_BUILD } from '../../src/editor/colorV2/buildFromColored';
import { inkOverColored } from '../../src/editor/colorV2/withLineart';

describe('선화를 따로 받은 그림', () => {
  it('선화의 선은 검정이 되고, 옅은 가장자리는 진한 만큼 어두워지며, 잡티는 그대로 둔다', () => {
    const colored = new Uint8ClampedArray([200, 100, 50, 255, 200, 100, 50, 255, 200, 100, 50, 255, 200, 100, 50, 255]);
    const out = inkOverColored(colored, new Uint8Array([255, 110, 55, 10]));
    expect([...out.slice(0, 3)]).toEqual([0, 0, 0]);
    expect([...out.slice(4, 7)]).toEqual([0, 0, 0]);
    expect([...out.slice(8, 11)]).toEqual([100, 50, 25]);
    expect([...out.slice(12, 15)]).toEqual([200, 100, 50]);
    // 받은 색칠본은 바꾸지 않는다
    expect(colored[0]).toBe(200);
  });

  it('색칠본에 선이 없어 한 칸이 되던 같은 색 면이, 선화의 선으로 두 칸이 된다', () => {
    const w = 200;
    const h = 120;
    const colored = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < w * h; i++) colored.set([240, 130, 160, 255], i * 4);
    const lines = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 98; x < 102; x++) lines[y * w + x] = 255;
    const k = 2048 / Math.max(w, h);
    const settings = { ...DEFAULT_COLOR_BUILD, minArea: 60 * k ** 2, speckArea: 16 * k ** 2, minHalfWidth: 1.5 * k, labelScreen: 360 / k };
    expect(buildFromColored(colored, w, h, settings).cells).toBe(1);
    const withLines = buildFromColored(inkOverColored(colored, lines), w, h, settings);
    expect(withLines.cells).toBe(2);
    expect(withLines.paints).toBe(1);
  });
});
