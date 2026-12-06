import { describe, expect, it } from 'vitest';
import { seededRandom } from '../src/photo/imageOps';
import { photoToColorPainting, upscaleRgba } from '../src/photo/photoToColorPainting';

const W = 240;
const H = 160;
const RED = [205, 60, 55];
const BLUE = [60, 90, 200];
const GREEN = [80, 170, 90];

/** 왼쪽 빨강, 오른쪽 파랑, 가운데 위에 초록 네모. 사진처럼 픽셀마다 조금씩 색이 흔들린다. */
function testPhoto(noise = 12): Uint8ClampedArray {
  const random = seededRandom(3);
  const rgba = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let color = x < 120 ? RED : BLUE;
      if (x >= 80 && x < 160 && y >= 20 && y < 90) color = GREEN;
      const o = (y * W + x) * 4;
      for (let c = 0; c < 3; c++) rgba[o + c] = color[c] + (random() - 0.5) * 2 * noise;
      rgba[o + 3] = 255;
    }
  }
  return rgba;
}

const hexToRgb = (hex: string) => [1, 3, 5].map((o) => parseInt(hex.slice(o, o + 2), 16));

describe('사진으로 색칠 그림 만들기 (기본 그림과 같은 로직)', () => {
  it('다듬은 그림을 결과 크기로 키운다', () => {
    const src = new Uint8ClampedArray([0, 0, 0, 255, 200, 100, 50, 255]);
    const out = upscaleRgba(src, 2, 1, 4, 1);
    expect(out).toHaveLength(16);
    expect([...out.slice(0, 3)]).toEqual([0, 0, 0]);
    expect([...out.slice(12, 15)]).toEqual([200, 100, 50]);
    // 사이는 두 색이 섞인다
    expect(out[4]).toBeGreaterThan(0);
    expect(out[4]).toBeLessThan(200);
  });

  it('색이 다른 면마다 칸과 물감을 만들고, 잡티는 칸이 되지 않는다', async () => {
    const stages: string[] = [];
    const result = await photoToColorPainting(testPhoto(), W, H, { outputSize: 480, smoothing: 3, settings: {} }, (stage) => {
      if (stages[stages.length - 1] !== stage) stages.push(stage);
    });
    const p = result.painting;
    expect([p.width, p.height]).toEqual([480, 320]);
    expect(stages).toEqual(['smooth', 'colors', 'regions', 'lines']);
    expect(p.regions).toHaveLength(3);
    expect(p.palette).toHaveLength(3);
    // 물감 색은 사진의 세 가지 색에 가깝다
    for (const color of [RED, BLUE, GREEN]) {
      const nearest = Math.min(...p.palette.map((entry) => Math.hypot(...hexToRgb(entry.color).map((v, i) => v - color[i]))));
      expect(nearest).toBeLessThan(25);
    }
    // 칸마다 물감 번호가 있다
    expect(p.assignment).toHaveLength(3);
    for (const number of p.assignment) expect(number).toBeGreaterThan(0);
  });
});
