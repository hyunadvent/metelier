import { describe, expect, it } from 'vitest';
import { clusterColors, describeLabelRegions, describeRegions, halfWidths, meanColors, mergeSmallRegions, mergeThinBorders, segment, toDarkness } from '../src/editor/segment';

const W = 60;
const H = 30;

/** 흰 바탕에 테두리와 가운데 세로선(x = 29, 30)을 그린다. gap 을 주면 세로선의 그 y 범위를 비운다. */
function lineArt(gap?: [number, number]): Uint8Array {
  const d = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const border = x < 2 || y < 2 || x >= W - 2 || y >= H - 2;
      const divider = (x === 29 || x === 30) && !(gap && y >= gap[0] && y < gap[1]);
      if (border || divider) d[y * W + x] = 255;
    }
  }
  return d;
}

const OPTIONS = { threshold: 128, gapRadius: 0, minArea: 10 };

describe('segment', () => {
  it('선으로 나뉜 영역을 각각의 칸으로 만든다', () => {
    const seg = segment(lineArt(), W, H, OPTIONS);
    expect(seg.count).toBe(2);
    expect(seg.ids[10 * W + 10]).toBe(1);
    expect(seg.ids[10 * W + 50]).toBe(2);
  });

  it('선 아래를 포함해 모든 픽셀이 가까운 칸에 속한다', () => {
    const seg = segment(lineArt(), W, H, OPTIONS);
    expect(seg.ids.every((id) => id === 1 || id === 2)).toBe(true);
    expect(seg.ids[10 * W + 29]).toBe(1); // 가운데 선의 왼쪽 절반
    expect(seg.ids[10 * W + 30]).toBe(2); // 오른쪽 절반
    expect(seg.ids[0]).toBe(1); // 테두리 아래
  });

  it('선이 끊겨 있으면 칸이 합쳐지고, 틈 메우기를 켜면 다시 나뉜다', () => {
    const art = lineArt([14, 17]); // 3픽셀 틈
    expect(segment(art, W, H, OPTIONS).count).toBe(1);
    expect(segment(art, W, H, { ...OPTIONS, gapRadius: 2 }).count).toBe(2);
  });

  it('너무 작은 칸은 주변 칸에 합친다', () => {
    const art = lineArt();
    // 왼쪽 칸 안에 3 x 3 짜리 닫힌 작은 방을 만든다
    for (let y = 8; y < 13; y++) {
      for (let x = 8; x < 13; x++) {
        if (x === 8 || x === 12 || y === 8 || y === 12) art[y * W + x] = 255;
      }
    }
    expect(segment(art, W, H, { ...OPTIONS, minArea: 1 }).count).toBe(3);
    const seg = segment(art, W, H, OPTIONS);
    expect(seg.count).toBe(2);
    expect(seg.ids[10 * W + 10]).toBe(1);
  });

  it('선이 없으면 그림 전체가 한 칸이다', () => {
    const seg = segment(new Uint8Array(W * H), W, H, OPTIONS);
    expect(seg.count).toBe(1);
    expect(seg.ids.every((id) => id === 1)).toBe(true);
  });

  it('칸이 하나도 없으면 ID 가 모두 0 이다', () => {
    const seg = segment(new Uint8Array(W * H).fill(255), W, H, OPTIONS);
    expect(seg.count).toBe(0);
    expect(seg.ids.every((id) => id === 0)).toBe(true);
  });
});

describe('describeRegions', () => {
  it('번호 자리는 칸 안쪽, 선에서 떨어진 곳이다', () => {
    const art = lineArt();
    const seg = segment(art, W, H, OPTIONS);
    const regions = describeRegions(seg, W, H, art);
    expect(regions).toHaveLength(2);
    for (const r of regions) {
      expect(seg.ids[r.y * W + r.x]).toBe(r.id);
      expect(art[r.y * W + r.x]).toBe(0);
      expect(r.clearance).toBeGreaterThan(8);
    }
    expect(regions[0].pixels + regions[1].pixels).toBe(W * H);
  });
});

describe('toDarkness', () => {
  it('검정은 255, 흰색과 투명은 0', () => {
    const rgba = new Uint8Array([0, 0, 0, 255, 255, 255, 255, 255, 0, 0, 0, 0]);
    expect(Array.from(toDarkness(rgba))).toEqual([255, 0, 0]);
  });
});

describe('색 자동 지정', () => {
  it('완성 예시에서 칸의 평균 색을 구하고 비슷한 색끼리 묶는다', () => {
    const art = lineArt();
    const seg = segment(art, W, H, OPTIONS);
    const reference = new Uint8Array(W * H * 4);
    for (let i = 0; i < W * H; i++) {
      const left = i % W < 30;
      reference.set(left ? [200, 40, 40, 255] : [40, 60, 210, 255], i * 4);
    }
    const colors = meanColors(seg, reference, art, 128);
    expect(colors[0].map(Math.round)).toEqual([200, 40, 40]);
    expect(colors[1].map(Math.round)).toEqual([40, 60, 210]);
  });

  it('k-평균: 넓은 묶음이 앞 번호를 받는다', () => {
    const colors = [
      [250, 10, 10],
      [10, 10, 250],
      [240, 20, 20],
      [12, 8, 245],
      [10, 240, 10],
    ];
    const weights = [100, 500, 100, 500, 50];
    const { centers, assignment } = clusterColors(colors, weights, 3);
    expect(centers).toHaveLength(3);
    expect(assignment).toEqual([1, 0, 1, 0, 2]);
    expect(centers[0][2]).toBeGreaterThan(240); // 파랑이 가장 넓다
  });

  it('색 수가 칸 수보다 많으면 칸 수만큼만 만든다', () => {
    const { centers } = clusterColors([[1, 2, 3]], [1], 9);
    expect(centers).toHaveLength(1);
  });
});

describe('작은 칸 합치기', () => {
  /** 가로로 세 칸: 왼쪽 넓은 칸, 가운데 가는 칸, 오른쪽 넓은 칸 (칸 ID 1, 2, 3) */
  const threeCells = (narrowWidth: number) => {
    const w = 30;
    const h = 10;
    const ids = new Uint16Array(w * h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const left = 12;
        ids[y * w + x] = x < left ? 1 : x < left + narrowWidth ? 2 : 3;
      }
    }
    return { seg: { ids, count: 3 }, width: w, height: h };
  };

  it('작은 칸을 이웃 칸에 통째로 합친다', () => {
    const { seg, width, height } = threeCells(2);
    const merged = mergeSmallRegions(seg, width, height, { minPixels: 40 });
    // 가는 칸(20픽셀)이 사라지고 두 칸만 남는다
    expect(merged.count).toBe(2);
    expect(new Set(merged.ids)).toEqual(new Set([1, 2]));
  });

  it('색을 주면 색이 비슷한 이웃에 합친다', () => {
    const { seg, width, height } = threeCells(2);
    const colors: Record<number, number[]> = { 1: [250, 10, 10], 2: [240, 20, 20], 3: [10, 10, 250] };
    const merged = mergeSmallRegions(seg, width, height, { minPixels: 40, colorOf: (id) => colors[id] });
    // 가는 칸은 빨강(1번)에 붙는다: 합쳐진 왼쪽 칸이 더 넓어진다
    const sizes = new Map<number, number>();
    for (const id of merged.ids) sizes.set(id, (sizes.get(id) ?? 0) + 1);
    expect(merged.count).toBe(2);
    expect(sizes.get(1)).toBe(12 * 10 + 2 * 10);
  });

  it('색 거리 한도를 주면 색이 다른 이웃에는 합치지 않고 남긴다 (색칠본 색 지키기)', () => {
    const { seg, width, height } = threeCells(2);
    // 가운데 작은 칸(노란 창문)은 양쪽(갈색 벽, 파란 하늘) 어느 쪽과도 색이 멀다
    const colors: Record<number, number[]> = { 1: [120, 80, 50], 2: [240, 220, 90], 3: [40, 60, 120] };
    const kept = mergeSmallRegions(seg, width, height, { minPixels: 40, colorOf: (id) => colors[id], maxColorDistance: 40 });
    expect(kept.count).toBe(3);
    // 한도 안의 비슷한 이웃이 있으면 거기에 합친다
    colors[1] = [235, 215, 95];
    expect(mergeSmallRegions(seg, width, height, { minPixels: 40, colorOf: (id) => colors[id], maxColorDistance: 40 }).count).toBe(2);
  });

  it('남기기로 한 칸(반짝이)은 합치지 않고, 거기에 합치지도 않는다', () => {
    const { seg, width, height } = threeCells(2);
    const merged = mergeSmallRegions(seg, width, height, { minPixels: 40, keep: (id) => id === 2 });
    expect(merged.count).toBe(3);
  });

  it('넓이는 되어도 폭이 좁으면 이웃에 합친다 (선 사이 실오라기)', () => {
    const w = 40;
    const h = 10;
    const ids = new Uint16Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) ids[y * w + x] = x < 10 ? 1 : x < 13 ? 2 : 3;
    // 2번 칸은 30픽셀로 넓이 기준(20)은 넘지만 폭이 1.5 라 합쳐진다
    const merged = mergeSmallRegions({ ids, count: 3 }, w, h, {
      minPixels: 20,
      minClearance: 2,
      clearanceOf: (id) => (id === 2 ? 1.5 : 10),
    });
    expect(merged.count).toBe(2);
  });

  it('큰 칸만 있으면 그대로 둔다', () => {
    const { seg, width, height } = threeCells(6);
    const merged = mergeSmallRegions(seg, width, height, { minPixels: 40 });
    expect(merged.count).toBe(3);
  });

  it('작은 칸끼리 붙어 있으면 서로 합쳐 기준 넓이를 넘긴다 (넘기면 더 합치지 않는다)', () => {
    const w = 24;
    const h = 10;
    const ids = new Uint16Array(w * h);
    // 가는 칸 넷(각 20픽셀)과 넓은 칸 하나
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) ids[y * w + x] = x < 8 ? Math.floor(x / 2) + 1 : 5;
    const merged = mergeSmallRegions({ ids, count: 5 }, w, h, { minPixels: 40 });
    // 가는 칸 넷이 하나로 합쳐지고(80픽셀), 넓은 칸은 그대로
    expect(merged.count).toBe(2);
    const sizes = new Map<number, number>();
    for (const id of merged.ids) sizes.set(id, (sizes.get(id) ?? 0) + 1);
    expect([...sizes.values()].sort((a, b) => a - b)).toEqual([80, 160]);
  });
});

describe('가는 선으로만 나뉜 칸 묶기', () => {
  /** 가는 선(1px)과 굵은 선(5px)으로 셋으로 나뉜 그림 */
  const threeParts = () => {
    const w = 40;
    const h = 20;
    const darkness = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) {
      darkness[y * w + 13] = 255; // 가는 선
      for (let x = 24; x < 29; x++) darkness[y * w + x] = 255; // 굵은 선
    }
    const seg = segment(darkness, w, h, { threshold: 110, gapRadius: 0, minArea: 1 });
    return { seg, w, h, half: halfWidths(darkness, w, h, 110) };
  };

  it('기준이 0 이면 그대로 둔다 (선이 있는 곳마다 칸)', () => {
    const { seg, w, h, half } = threeParts();
    expect(seg.count).toBe(3);
    expect(mergeThinBorders(seg, w, h, half, 0).seg.count).toBe(3);
  });

  it('가는 선으로 나뉜 이웃만 묶고 굵은 선은 그대로 가른다', () => {
    const { seg, w, h, half } = threeParts();
    const merged = mergeThinBorders(seg, w, h, half, 2);
    expect(merged.width).toBe(2);
    expect(merged.before).toBe(3);
    expect(merged.seg.count).toBe(2);
    // 묶인 쪽은 가는 선 양옆, 굵은 선 너머는 따로
    expect(merged.seg.ids[5 * w + 2]).toBe(merged.seg.ids[5 * w + 20]);
    expect(merged.seg.ids[5 * w + 2]).not.toBe(merged.seg.ids[5 * w + 35]);
  });

  it('기준을 굵은 선까지 올리면 모두 한 칸이 된다', () => {
    const { seg, w, h, half } = threeParts();
    expect(mergeThinBorders(seg, w, h, half, 6).seg.count).toBe(1);
  });

  it('경계 굵기를 두 무리로 나눠 본 평균을 알려 준다 (기준을 정하는 데 쓴다)', () => {
    const { seg, w, h, half } = threeParts();
    const report = mergeThinBorders(seg, w, h, half, 0);
    expect(report.thin).toBeLessThan(report.thick);
    expect(report.thick).toBeGreaterThanOrEqual(5);
  });
});

describe('번호 자리', () => {
  it('칸 안에 선이 촘촘하면 칸 경계만 보고 번호 자리와 폭을 정한다 (큰 칸에 큰 번호)', () => {
    // 40x40 한 칸 안에 가로 선이 4픽셀마다 지나간다 (판자)
    const w = 40;
    const h = 40;
    const ids = new Uint16Array(w * h).fill(1);
    const darkness = new Uint8Array(w * h);
    for (let y = 0; y < h; y += 4) for (let x = 2; x < w - 2; x++) darkness[y * w + x] = 255;
    const seg = { ids, count: 1 };
    const withLines = describeRegions(seg, w, h, darkness, 128)[0];
    const label = describeLabelRegions(seg, w, h, darkness, 128)[0];
    expect(withLines.clearance).toBeLessThan(4);
    expect(label.clearance).toBeGreaterThan(withLines.clearance * 2);
  });

  it('안쪽 선이 없는 칸은 그대로', () => {
    const w = 20;
    const h = 20;
    const seg = { ids: new Uint16Array(w * h).fill(1), count: 1 };
    const darkness = new Uint8Array(w * h);
    expect(describeLabelRegions(seg, w, h, darkness, 128)).toEqual(describeRegions(seg, w, h, darkness, 128));
  });
});

describe('꼭 합칠 칸 (굵은 선)', () => {
  it('크기와 색에 상관없이 가장 길게 맞닿은 이웃에 먼저 들어가고, 다른 칸은 그 칸으로 합쳐지지 않는다', () => {
    // 가로로 세 칸: 1(넓다) | 2(굵은 선, 좁다) | 3(작다)
    const w = 30;
    const h = 10;
    const ids = new Uint16Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) ids[y * w + x] = x < 20 ? 1 : x < 24 ? 2 : 3;
    const colors: Record<number, number[]> = { 1: [240, 200, 60], 2: [20, 20, 20], 3: [60, 120, 220] };
    const merged = mergeSmallRegions({ ids, count: 3 }, w, h, { minPixels: 10, colorOf: (id) => colors[id], maxColorDistance: 40, mergeAlways: (id) => id === 2 });
    // 굵은 선 칸만 사라지고 (노란 칸에 들어간다), 파란 칸은 남는다
    expect(merged.count).toBe(2);
    expect(merged.ids[5 * w + 22]).toBe(merged.ids[5 * w + 5]);
    expect(merged.ids[5 * w + 27]).not.toBe(merged.ids[5 * w + 5]);
  });
});
