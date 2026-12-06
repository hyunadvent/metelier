import { describe, expect, it } from 'vitest';
import { buildFromColored, DEFAULT_COLOR_BUILD, deltaE, groupPaints, numberFits, toLab } from '../../src/editor/colorV2/buildFromColored';

type Rgb = [number, number, number];
const GREEN: Rgb = [70, 160, 80];
const PINK: Rgb = [240, 130, 160];
const BLUE: Rgb = [60, 110, 220];
const INK: Rgb = [20, 20, 22];

/** 색칠본: paint(x, y) 가 돌려주는 색으로 채운다 */
function image(width: number, height: number, paint: (x: number, y: number) => Rgb) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) data.set([...paint(x, y), 255], (y * width + x) * 4);
  return data;
}

/** 시험 그림은 작으므로 크기에 맞춰 줄이지 않은 값을 쓴다: 긴 쪽을 2048 로 본다 */
const settings = { ...DEFAULT_COLOR_BUILD };
const build = (data: Uint8ClampedArray, w: number, h: number) => buildFromColored(data, w, h, { ...settings, minArea: 60 * (2048 / Math.max(w, h)) ** 2, speckArea: 16 * (2048 / Math.max(w, h)) ** 2, minHalfWidth: 1.5 * (2048 / Math.max(w, h)), labelScreen: 360 * (Math.max(w, h) / 2048) });

describe('색칠본 한 장으로 그림 만들기', () => {
  it('테두리가 없어도 색이 다르면 칸을 나누고 그 경계에 얇은 선을 긋는다', () => {
    const w = 200;
    const h = 120;
    const r = build(image(w, h, (x) => (x < 100 ? GREEN : PINK)), w, h);
    expect(r.cells).toBe(2);
    expect(r.paints).toBe(2);
    const p = r.painting;
    expect(p.seg.ids[60 * w + 30]).not.toBe(p.seg.ids[60 * w + 170]);
    // 경계에는 선이 있고, 칸 안쪽에는 없다
    expect(Math.max(p.darkness[60 * w + 99], p.darkness[60 * w + 100])).toBeGreaterThanOrEqual(110);
    expect(p.darkness[60 * w + 30]).toBe(0);
    // 칸 색은 색칠본 그대로
    const colorAt = (x: number, y: number) => p.palette.find((e) => e.number === p.assignment[p.seg.ids[y * w + x] - 1])!.color;
    expect(colorAt(30, 60)).toBe('#46A050');
    expect(colorAt(170, 60)).toBe('#F082A0');
  });

  it('색칠본의 진한 테두리는 선이 되고, 테두리로 나뉜 같은 색은 따로 칸이 된다', () => {
    const w = 200;
    const h = 120;
    // 가운데 세로 테두리(4픽셀)로 나뉜 초록 두 칸
    const r = build(image(w, h, (x) => (x >= 98 && x < 102 ? INK : GREEN)), w, h);
    expect(r.cells).toBe(2);
    expect(r.paints).toBe(1);
    expect(r.painting.darkness[60 * w + 100]).toBeGreaterThanOrEqual(200);
  });

  it('아주 어둡지 않아도 양옆보다 뚜렷이 어두운 가는 줄은 테두리다', () => {
    const w = 200;
    const h = 120;
    // 초록 바탕을 가르는 회갈색 가는 줄 (밝기 80쯤)
    const r = build(image(w, h, (x) => (x === 100 ? [85, 80, 75] : GREEN)), w, h);
    expect(r.cells).toBe(2);
    expect(r.paints).toBe(1);
    expect(r.painting.darkness[60 * w + 100]).toBeGreaterThanOrEqual(110);
  });

  it('색 경계에 새로 긋는 선은 그 그림의 가장 가는 테두리 굵기로 긋는다', () => {
    const w = 300;
    const h = 200;
    // 굵은 테두리(9) 와 가는 테두리(5) 가 있고, 그 사이에 선 없이 맞닿은 두 색이 있다
    const picture = (x: number) => (x >= 40 && x < 49 ? INK : x >= 250 && x < 255 ? INK : x < 150 ? GREEN : PINK);
    const r = build(image(w, h, picture), w, h);
    expect(r.addedLineWidth).toBe(5);
    const dark = (x: number) => r.painting.darkness[100 * w + x] >= 110;
    let run = 0;
    for (let x = 140; x < 160; x++) if (dark(x)) run++;
    expect(run).toBeGreaterThanOrEqual(4);
    expect(run).toBeLessThanOrEqual(6);
    // 테두리가 없는 그림은 얇은 선 그대로
    expect(build(image(w, h, (x) => (x < 150 ? GREEN : PINK)), w, h).addedLineWidth).toBe(1);
  });

  it('넓게 칠한 검정은 칸이 되지 않고 선으로 채워진다 (선은 검정으로 그린다)', () => {
    const w = 200;
    const h = 120;
    const r = build(image(w, h, (x) => (x < 100 ? INK : PINK)), w, h);
    expect(r.cells).toBe(1);
    expect(r.paints).toBe(1);
    expect(r.painting.darkness[60 * w + 30]).toBeGreaterThanOrEqual(200);
    expect(r.painting.lineColor).toEqual([0, 0, 0]);
  });

  it('어둡더라도 검정이 아닌 색(짙은 남색)으로 칠한 곳은 칠하는 칸이다', () => {
    const w = 300;
    const h = 200;
    const NAVY: Rgb = [2, 28, 63];
    // 가운데가 짙은 남색. 검은 테두리(굵기 1)는 초록과 분홍을 셋씩으로 나눈다
    const r = build(image(w, h, (x) => (x === 25 || x === 50 || x === 250 || x === 275 ? INK : x < 100 ? GREEN : x < 200 ? NAVY : PINK)), w, h);
    expect(r.cells).toBe(7);
    const p = r.painting;
    expect(p.palette.find((e) => e.number === p.assignment[p.seg.ids[100 * w + 150] - 1])!.color).toBe('#021C3F');
  });

  it('테두리가 굵은 그림에서는 굵은 테두리도 선이다 (칠하는 칸이 되지 않는다)', () => {
    const w = 300;
    const h = 200;
    // 굵기 3(긴 쪽 2048 로 치면 20픽셀)의 테두리로 나뉜 세 칸
    const r = build(image(w, h, (x) => ((x >= 98 && x < 101) || (x >= 198 && x < 201) ? INK : x < 100 ? GREEN : x < 200 ? PINK : BLUE)), w, h);
    expect(r.cells).toBe(3);
    expect(r.paints).toBe(3);
    expect(r.painting.darkness[100 * w + 99]).toBeGreaterThanOrEqual(200);
  });

  it('굵은 테두리가 만나는 곳은 조금 넓어도 칸이 되지 않는다', () => {
    const w = 300;
    const h = 300;
    // 굵기 4 의 테두리 십자: 가로줄과 세로줄이 만나는 곳은 줄보다 넓다. 가는 선(굵기 1)도 여러 줄 섞여 있다
    const cross = (x: number, y: number): Rgb => {
      if ((x >= 148 && x < 152) || (y >= 148 && y < 152)) return INK;
      if (x === 40 || x === 80 || x === 220 || x === 260 || y === 40 || y === 80 || y === 220 || y === 260) return INK;
      return GREEN;
    };
    const r = build(image(w, h, cross), w, h);
    // 검은 칸은 없다: 물감은 초록 하나
    expect(r.paints).toBe(1);
  });

  it('번호가 들어가지 않는 칸은 붙어 있는 같은 색 칸에 합친다', () => {
    const w = 240;
    const h = 120;
    // 초록 바탕을 테두리로 나눈 좁은 띠(폭 6): 번호가 들어가지 않는다. 테두리 건너편도 초록이라 합쳐진다
    const r = build(image(w, h, (x) => (x >= 118 && x < 121 ? INK : x >= 127 && x < 130 ? INK : GREEN)), w, h);
    // 왼쪽 큰 칸, 오른쪽 큰 칸 (좁은 띠는 한쪽에 들어갔다)
    expect(r.cells).toBe(2);
    expect(r.smallCells).toBe(0);
  });

  it('번호가 들어가지 않아도 붙어 있는 같은 색 칸이 없으면 한 칸으로 남아 제 색을 가진다', () => {
    const w = 240;
    const h = 120;
    // 초록 바탕 한가운데의 작은 파란 점 (10x10)
    const r = build(image(w, h, (x, y) => (x >= 115 && x < 125 && y >= 55 && y < 65 ? BLUE : GREEN)), w, h);
    expect(r.cells).toBe(2);
    expect(r.smallCells).toBe(1);
    const p = r.painting;
    const dot = p.palette.find((e) => e.number === p.assignment[p.seg.ids[60 * w + 120] - 1])!.color;
    expect(dot).toBe('#3C6EDC');
  });

  it('테두리에 갇힌 작은 조각은 옆 칸에 딸려 가지 않고 제 색의 칸이 된다 (보이지 않는 점은 선이 된다)', () => {
    const w = 300;
    const h = 200;
    const YELLOW: Rgb = [240, 210, 120];
    const inBox = (x: number, y: number, x0: number, y0: number, size: number) => x >= x0 && x < x0 + size && y >= y0 && y < y0 + size;
    // 초록 바탕에 검은 틀(굵기 3)로 둘러싸인 노란 창유리(6x6), 그리고 검은 덩어리 속의 노란 점(3x3)
    const r = build(
      image(w, h, (x, y) => (inBox(x, y, 100, 100, 6) || inBox(x, y, 204, 44, 3) ? YELLOW : inBox(x, y, 97, 97, 12) || inBox(x, y, 200, 40, 11) ? INK : GREEN)),
      w,
      h,
    );
    const p = r.painting;
    expect(r.cells).toBe(2);
    expect(p.seg.ids[102 * w + 102]).not.toBe(p.seg.ids[20 * w + 20]);
    expect(p.palette.find((e) => e.number === p.assignment[p.seg.ids[102 * w + 102] - 1])!.color).toBe('#F0D278');
    expect(p.darkness[102 * w + 102]).toBe(0);
    expect(p.darkness[45 * w + 205]).toBeGreaterThanOrEqual(110);
  });

  it('번호가 들어가지 않는 작은 칸은 넓은 칸의 물감 가운데 가까운 색을 쓰고, 분명히 다른 색이면 제 색을 지킨다', () => {
    const w = 300;
    const h = 200;
    const OFF_GREEN: Rgb = [92, 150, 100];
    const d = deltaE(toLab(GREEN), toLab(OFF_GREEN));
    expect(d).toBeGreaterThan(5);
    expect(d).toBeLessThan(15);
    const inBox = (x: number, y: number, x0: number, y0: number, size: number) => x >= x0 && x < x0 + size && y >= y0 && y < y0 + size;
    // 초록과 분홍 바탕. 분홍 쪽에 검은 틀로 둘러싸인 작은 칸 둘: 초록에 가까운 색, 그리고 파랑
    const r = build(
      image(w, h, (x, y) => (inBox(x, y, 220, 100, 6) ? OFF_GREEN : inBox(x, y, 220, 40, 6) ? BLUE : inBox(x, y, 217, 97, 12) || inBox(x, y, 217, 37, 12) ? INK : x < 150 ? GREEN : PINK)),
      w,
      h,
    );
    const p = r.painting;
    const colorAt = (x: number, y: number) => p.palette.find((e) => e.number === p.assignment[p.seg.ids[y * w + x] - 1])!.color;
    expect(r.paints).toBe(3);
    expect(colorAt(222, 102)).toBe('#46A050');
    expect(colorAt(222, 42)).toBe('#3C6EDC');
  });

  it('잡티(아주 작은 점)는 칸이 되지 않는다', () => {
    const w = 240;
    const h = 120;
    const r = build(image(w, h, (x, y) => (x >= 119 && x < 121 && y >= 59 && y < 61 ? BLUE : GREEN)), w, h);
    expect(r.cells).toBe(1);
  });

  it('살짝 다른 같은 색은 한 칸이다', () => {
    const w = 200;
    const h = 120;
    const r = build(image(w, h, (x) => (x < 100 ? GREEN : [76, 165, 84])), w, h);
    expect(r.cells).toBe(1);
  });
});

describe('눈으로 보는 색 차이', () => {
  it('노랑은 파랑 값이 많이 달라도 거의 같은 색이고, 살색과 볼터치는 다른 색이다', () => {
    expect(deltaE(toLab([251, 236, 86]), toLab([248, 237, 138]))).toBeLessThan(7);
    expect(deltaE(toLab([255, 228, 203]), toLab([255, 171, 167]))).toBeGreaterThan(15);
    expect(deltaE(toLab([10, 20, 30]), toLab([10, 20, 30]))).toBe(0);
  });

  it('선 없이 맞닿은 거의 같은 색은 한 칸이고 그 사이에 선을 긋지 않는다 (넓은 쪽의 색으로)', () => {
    const w = 300;
    const h = 200;
    // 해의 노랑과 그 가장자리의 옅은 노랑
    const r = build(image(w, h, (x) => (x < 220 ? [251, 236, 86] : [248, 237, 138])), w, h);
    expect(r.cells).toBe(1);
    expect(r.painting.palette[0].color).toBe('#FBEC56');
    expect(Math.max(...r.painting.darkness)).toBe(0);
  });

  it('선 없이 맞닿아도 눈에 다른 색이면 칸을 나누고 선을 긋는다', () => {
    const w = 300;
    const h = 200;
    const r = build(image(w, h, (x) => (x < 150 ? [255, 228, 203] : [255, 171, 167])), w, h);
    expect(r.cells).toBe(2);
    expect(r.painting.darkness[100 * w + 149]).toBeGreaterThanOrEqual(200);
  });
});

describe('번호가 들어가는 칸', () => {
  it('긴 쪽 2048 그림에서 두 자리 번호는 반지름 10픽셀쯤부터 들어간다', () => {
    expect(numberFits(11, 2, 2048, 1600)).toBe(true);
    expect(numberFits(8, 2, 2048, 1600)).toBe(false);
    // 한 자리 번호는 더 좁은 칸에도 들어간다
    expect(numberFits(8, 1, 2048, 1600)).toBe(true);
  });
});

describe('물감 묶기', () => {
  it('비슷한 색은 묶고, 넓게 쓰인 색이 앞 번호가 된다', () => {
    const { palette, groupOf } = groupPaints([[250, 250, 250], [255, 255, 255], [90, 110, 180]], [10, 500, 900], 5);
    expect(palette).toEqual([[90, 110, 180], [255, 255, 255]]);
    expect(groupOf).toEqual([1, 1, 0]);
  });

  it('눈으로 보는 색 차이가 5 안이면 한 물감이고, 넘으면 다른 물감이다', () => {
    const base = [200, 200, 200];
    const close = [208, 208, 208];
    const apart = [228, 228, 228];
    expect(deltaE(toLab(base), toLab(close))).toBeLessThan(5);
    expect(deltaE(toLab(base), toLab(apart))).toBeGreaterThan(5);
    const { palette, groupOf } = groupPaints([base, close, apart], [900, 100, 500], 5);
    expect(palette.length).toBe(2);
    expect(groupOf[0]).toBe(groupOf[1]);
    expect(groupOf[2]).not.toBe(groupOf[0]);
  });

  it('묶고 나서 두 물감의 색이 5 안으로 가까워지면 한 물감으로 합친다', () => {
    const dark = [100, 100, 100];
    const light = [116, 116, 116];
    const between = [108, 108, 108];
    expect(deltaE(toLab(dark), toLab(light))).toBeGreaterThan(5);
    const { palette, groupOf } = groupPaints([dark, light, between], [1000, 900, 800], 5);
    for (let a = 0; a < palette.length; a++) for (let b = a + 1; b < palette.length; b++) expect(deltaE(toLab(palette[a]), toLab(palette[b]))).toBeGreaterThan(5);
    expect(palette.length).toBe(1);
    expect(groupOf).toEqual([0, 0, 0]);
  });
});
