import { describe, expect, it } from 'vitest';
import { EXCLUDED, labelFit } from '../../src/editor/exportPainting';
import { coreColors, groupColors, isColoredOutline, isStrokeBlack, paintingFromPair } from '../../src/editor/pairV1/fromPair';

/** 흰 종이에 검은 선으로 테두리를 그린 사각형들, 그리고 그 안을 칠한 완성본 */
function pair(width: number, height: number, boxes: { x: number; y: number; w: number; h: number; color: number[] }[]) {
  const lines = new Uint8ClampedArray(width * height * 4).fill(255);
  const colored = new Uint8ClampedArray(width * height * 4).fill(255);
  for (const b of boxes) {
    for (let y = b.y; y < b.y + b.h; y++) {
      for (let x = b.x; x < b.x + b.w; x++) {
        const o = (y * width + x) * 4;
        const edge = x < b.x + 2 || x >= b.x + b.w - 2 || y < b.y + 2 || y >= b.y + b.h - 2;
        const c = edge ? [40, 30, 30] : b.color;
        if (edge) lines.set([40, 30, 30], o);
        colored.set(c, o);
      }
    }
  }
  return { lines, colored };
}

describe('선화와 완성본으로 그림 만들기', () => {
  it('칸마다 완성본의 색을 물감으로 쓰고, 같은 색은 한 번호로 묶는다', () => {
    const { lines, colored } = pair(120, 60, [
      { x: 5, y: 5, w: 40, h: 40, color: [255, 216, 102] },
      { x: 60, y: 5, w: 40, h: 40, color: [255, 216, 102] },
    ]);
    const p = paintingFromPair(lines, colored, 120, 60, { threshold: 110, minArea: 10, minPaintable: 50, mergeDistance: 22 });
    // 바탕 + 사각형 둘. 두 사각형은 같은 물감
    expect(p.regions).toHaveLength(3);
    const at = (x: number, y: number) => p.assignment[p.seg.ids[y * 120 + x] - 1];
    expect(at(25, 25)).toBe(at(80, 25));
    expect(p.palette.map((e) => e.color)).toEqual(['#FFFFFF', '#FFD866']);
  });

  it('작은 칸은 이웃 칸에 합쳐 칠할 수 있게 한다', () => {
    // 가운데 작은 칸(색이 있는 칸)은 바탕에 합쳐져 사라진다
    const { lines, colored } = pair(80, 80, [{ x: 30, y: 30, w: 9, h: 9, color: [240, 90, 90] }]);
    const p = paintingFromPair(lines, colored, 80, 80, { threshold: 110, minArea: 10, minPaintable: 60, mergeDistance: 22, glintPixels: 0 });
    const at = p.seg.ids[34 * 80 + 34];
    expect(p.assignment[at - 1]).toBeGreaterThan(0);
    // 바탕과 한 칸이 되었다
    expect(at).toBe(p.seg.ids[5 * 80 + 5]);
  });

  it('아주 작고 흰 칸은 반짝이로 보고 비워 둔다', () => {
    const { lines, colored } = pair(80, 80, [{ x: 30, y: 30, w: 9, h: 9, color: [255, 255, 255] }]);
    const p = paintingFromPair(lines, colored, 80, 80, { threshold: 110, minArea: 10, minPaintable: 60, mergeDistance: 22, glintPixels: 60 });
    const tiny = p.seg.ids[34 * 80 + 34];
    expect(p.assignment[tiny - 1]).toBe(EXCLUDED);
    // 바탕과는 다른 칸으로 남는다
    expect(tiny).not.toBe(p.seg.ids[5 * 80 + 5]);
  });

  it('비슷한 색은 묶고, 넓게 쓰인 색이 앞 번호가 된다', () => {
    const { palette, groupOf } = groupColors(
      [
        [250, 250, 250],
        [255, 255, 255],
        [90, 110, 180],
      ],
      [100, 50, 900],
      22,
    );
    expect(palette).toEqual([
      [90, 110, 180],
      [250, 250, 250],
    ]);
    expect(groupOf).toEqual([1, 1, 0]);
  });
});

describe('번호 크기 한도', () => {
  it('칸이 넓을수록 큰 번호가 들어간다', () => {
    expect(labelFit(10)).toBeGreaterThan(labelFit(5));
  });

  it('두 자리 번호는 가로로 넓어 더 작게 잡는다', () => {
    expect(labelFit(10, 2)).toBeLessThan(labelFit(10, 1));
  });

  it('아주 좁은 칸도 0 이 되지는 않는다', () => {
    expect(labelFit(0)).toBeGreaterThan(0);
  });
});

describe('색칠본의 검은 테두리', () => {
  it('어둡고 색기가 없는 픽셀만 테두리로 본다 (남색 밤하늘·짙은 갈색은 칠한 색)', () => {
    expect(isColoredOutline(30, 32, 35)).toBe(true);
    expect(isColoredOutline(29, 49, 83)).toBe(false);
    expect(isColoredOutline(90, 60, 40)).toBe(false);
    expect(isColoredOutline(200, 200, 200)).toBe(false);
  });
});

describe('칸 안쪽의 색', () => {
  it('굵은 검은 테두리가 칸 안으로 들어와 있어도 안쪽의 칠한 색을 뽑는다', () => {
    // 20x20 한 칸: 가장자리 6픽셀은 색칠본의 검은 테두리, 안쪽은 노랑
    const w = 20;
    const h = 20;
    const seg = { ids: new Uint16Array(w * h).fill(1), count: 1 };
    const darkness = new Uint8Array(w * h);
    const colored = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const edge = Math.min(x, y, w - 1 - x, h - 1 - y);
        colored.set(edge < 6 ? [20, 20, 22, 255] : [240, 200, 60, 255], (y * w + x) * 4);
      }
    }
    const core = coreColors(seg, colored, darkness, w, h, 110);
    expect(core.colors[0]).toEqual([240, 200, 60]);
    expect(core.blackShare[0]).toBeLessThan(0.5);
  });

  it('안쪽까지 검으면 검은 비율이 높다 (굵은 선으로 그린 칸)', () => {
    const w = 30;
    const h = 8;
    const seg = { ids: new Uint16Array(w * h).fill(1), count: 1 };
    const colored = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < w * h; i++) colored.set([18, 18, 20, 255], i * 4);
    const core = coreColors(seg, colored, new Uint8Array(w * h), w, h, 110);
    expect(core.blackShare[0]).toBeGreaterThan(0.9);
    // 짙은 녹색은 굵은 선의 검정이 아니다
    expect(isStrokeBlack(40, 70, 60)).toBe(false);
    expect(isStrokeBlack(25, 25, 28)).toBe(true);
  });

  it('안쪽과 바깥의 색이 다른 넓은 칸은 색칠본과 더 많이 맞는 색을 고른다', () => {
    // 40x40 한 칸: 가운데 10x10 만 분홍, 나머지는 초록. 안쪽(가운데)만 보면 분홍이지만 칸의 대부분은 초록이다
    const w = 40;
    const h = 40;
    const seg = { ids: new Uint16Array(w * h).fill(1), count: 1 };
    const colored = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const middle = x >= 15 && x < 25 && y >= 15 && y < 25;
        colored.set(middle ? [240, 120, 160, 255] : [90, 170, 90, 255], (y * w + x) * 4);
      }
    }
    const core = coreColors(seg, colored, new Uint8Array(w * h), w, h, 110);
    expect(core.colors[0]).toEqual([90, 170, 90]);
  });

  it('선의 흐린 가장자리뿐인 칸은 색이 없다고 알린다', () => {
    const w = 12;
    const h = 4;
    const seg = { ids: new Uint16Array(w * h).fill(1), count: 1 };
    const colored = new Uint8ClampedArray(w * h * 4).fill(150);
    const core = coreColors(seg, colored, new Uint8Array(w * h).fill(60), w, h, 110);
    expect(core.empty[0]).toBe(true);
  });
});
