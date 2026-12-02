import { describe, expect, it } from 'vitest';
import { BRUSHES, fitSize, ownedBrushes } from '../src/coloring/brushes';
import { PaintEngine } from '../src/coloring/engine/PaintEngine';
import { summarizePoints } from '../src/progress/points';

describe('붓', () => {
  it('기본 붓은 2~3, 고급 붓은 1~4, 고흐의 붓은 1~5', () => {
    expect(BRUSHES.basic.sizes).toEqual([2, 3]);
    expect(BRUSHES.good.sizes).toEqual([1, 2, 3, 4]);
    expect(BRUSHES.gogh.sizes).toEqual([1, 2, 3, 4, 5]);
  });

  it('가진 붓은 기본 붓과 산 붓', () => {
    expect(ownedBrushes([])).toEqual(['basic']);
    expect(ownedBrushes(['brush-gogh'])).toEqual(['basic', 'gogh']);
  });

  it('붓을 바꾸면 그 붓이 지원하는 가장 가까운 범위로', () => {
    expect(fitSize('basic', 5)).toBe(3);
    expect(fitSize('basic', 1)).toBe(2);
    expect(fitSize('gogh', 5)).toBe(5);
  });

  it('붓을 사면 포인트를 쓴다', () => {
    const done = { 'sunny-kitten': 1, 'cloud-mountain': 1, 'cypress-wheat': 1 };
    expect(summarizePoints(done, ['brush-good']).spent).toBe(50);
    // 고흐의 붓은 200
    expect(summarizePoints(done, ['brush-good', 'brush-gogh']).spent).toBe(250);
  });
});

describe('고흐의 붓으로 칠하기', () => {
  const W = 60;
  const H = 60;
  const engine = () => new PaintEngine(W, H, new Uint16Array(W * H).fill(1));
  const colors = (e: PaintEngine) => {
    const set = new Set<string>();
    for (let i = 0; i < W * H; i++) {
      if (e.pixels[i * 4 + 3] === 255) set.add([e.pixels[i * 4], e.pixels[i * 4 + 1], e.pixels[i * 4 + 2]].join(','));
    }
    return set;
  };

  it('같은 색이어도 붓자국 무늬로 여러 밝기가 칠해진다 (기본 붓은 한 색)', () => {
    const plain = engine();
    plain.setBrush({ kind: 'paint', color: [60, 110, 180] });
    plain.setRadius(10);
    plain.beginStroke(30, 30);
    plain.endStroke();
    expect(colors(plain).size).toBe(1);

    const gogh = engine();
    gogh.setBrush({ kind: 'paint', color: [60, 110, 180], style: 'gogh' });
    gogh.setRadius(10);
    gogh.beginStroke(30, 30);
    gogh.endStroke();
    expect(colors(gogh).size).toBeGreaterThan(3);
  });
});
