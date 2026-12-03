import type { PaletteEntry } from '../coloring/painting';
import { EXCLUDED, rgbToHex, type Assignment } from './exportPainting';
import { describeLabelRegions, describeRegions, halfWidths, mergeSmallRegions, mergeThinBorders, segment, toDarkness, type RegionInfo, type Segmentation, type ThinBorderMerge } from './segment';

/**
 * 선화와 그것을 칠한 완성본 한 쌍으로 색칠 그림을 만든다.
 * - 칸은 선화에서 나눈다 (선이 닫힌 곳마다 한 칸).
 * - 칸의 물감 색은 완성본에서 그 칸의 가운데 값으로 정한다. 선 가까이는 보지 않는다 (번진 선 색이 섞이지 않게).
 * - 거의 같은 색은 한 물감 번호로 묶는다. 넓게 쓰인 색이 앞 번호다.
 * - 작은 칸은 이웃 칸에 합친다 (손가락으로 칠하기 어렵고, 비워 두면 칠할 수 없는 구멍이 된다).
 *   다만 아주 작고 완성본이 흰 칸은 눈의 반짝이로 보고 비워 둔다.
 * DOM 과 무관하다.
 */
export interface PairOptions {
  /** 선으로 보는 어두운 정도 (0~255) */
  threshold: number;
  /** 이보다 작은 덩어리는 칸이 되지 않고 이웃 칸에 붙는다 (픽셀 수) */
  minArea: number;
  /**
   * 이보다 작은 칸은 이웃 칸에 합친다 (픽셀 수).
   * 칸은 선화가 나눈 대로 두는 것이 원칙이라, 붓 끝을 올려놓기 어려운 조각만 걸러낼 만큼만 잡는다.
   */
  minPaintable: number;
  /**
   * 폭이 이보다 좁은 칸도 이웃에 합친다 (가장 넓은 곳의 반지름, 픽셀).
   * 선 사이에 낀 실오라기 같은 칸은 넓이가 되어도 붓 끝을 올려놓을 수 없다.
   */
  minClearance?: number;
  /**
   * 칸을 나누지 않을 가는 선의 굵기 (픽셀). 이 굵기 이하의 선으로만 나뉜 이웃은 한 칸으로 묶는다.
   * 테두리는 굵게, 잎맥 같은 속 무늬는 가늘게 그린 선화에서 잎 하나를 한 칸으로 잡는 데 쓴다.
   * 그림마다 다르므로 그림을 만들 때 경계 굵기(ThinBorderMerge 의 thin·thick)와 칸 지도를 보고 정한다.
   * 0 (기본) 이면 선이 있는 곳마다 칸을 나눈다 (예전 방식).
   */
  thinLineWidth?: number;
  /** 이 거리(RGB) 안의 색은 한 물감으로 묶는다 */
  mergeDistance: number;
  /**
   * 작은 칸·좁은 칸을 이웃에 합칠 때, 색이 이보다 먼(RGB 거리) 이웃에는 합치지 않고 칸으로 남긴다.
   * 색칠본 색을 그대로 지켜야 하는 그림에 쓴다. 없으면 색과 상관없이 합친다 (예전 방식).
   */
  keepDistinctSmall?: number;
  /** 이보다 작고 완성본 색이 흰 칸은 합치지 않고 비워 둔다 (반짝이). 0 이면 모두 합친다 */
  glintPixels?: number;
}

/**
 * 1200 픽셀(긴 쪽) 그림 기준의 값. 그림이 크면 넓이는 제곱으로, 폭은 비례로 키워서 쓴다.
 * minClearance 는 긴 쪽의 1% 쯤이다: 이보다 좁은 칸은 붓 끝을 올려놓을 수 없어 이웃에 합친다.
 */
export const DEFAULT_PAIR_OPTIONS: PairOptions = {
  threshold: 110,
  minArea: 40,
  minPaintable: 100,
  minClearance: 12,
  mergeDistance: 22,
  glintPixels: 150,
  thinLineWidth: 0,
};

/** 반짝이로 볼 밝기: 세 색이 모두 이보다 밝으면 종이에 가까운 흰 칸으로 본다 */
const GLINT_CHANNEL = 228;

export interface PairPainting {
  width: number;
  height: number;
  darkness: Uint8Array;
  seg: Segmentation;
  regions: RegionInfo[];
  assignment: Assignment[];
  palette: PaletteEntry[];
  /** 가는 선으로만 나뉜 이웃을 어떻게 묶었는지 (그림 만들 때 확인용) */
  thin: Omit<ThinBorderMerge, 'seg'>;
}

/** 칸마다 완성본의 색 (채널마다 가운데 값). 선과 그 둘레는 뺀다. */
/** 색칠본에 그려진 검은 테두리 픽셀인가: 어둡고 색기가 없다 (칠한 색이 아니다) */
export function isColoredOutline(r: number, g: number, b: number): boolean {
  return 0.299 * r + 0.587 * g + 0.114 * b < 70 && Math.max(r, g, b) - Math.min(r, g, b) < 28;
}

/**
 * @param skipOutline 색칠본의 검은 테두리 픽셀은 칸 색에서 뺀다. 그런 픽셀뿐인 칸은 outlineOnly 에 표시한다
 *   (선화의 선과 색칠본의 테두리가 살짝 어긋난 틈에 생긴 칸: 칠할 색이 없으니 이웃에 합쳐야 한다).
 */
export function regionColors(seg: Segmentation, colored: Uint8ClampedArray | Uint8Array, darkness: Uint8Array, clear = 24, skipOutline = false, outlineOnly?: boolean[]): number[][] {
  const hist = new Uint32Array(seg.count * 768);
  const counts = new Uint32Array(seg.count);
  const fallback = new Float64Array(seg.count * 4);
  for (let i = 0; i < seg.ids.length; i++) {
    const id = seg.ids[i];
    if (!id) continue;
    const k = id - 1;
    const o = i * 4;
    fallback[k * 4] += colored[o];
    fallback[k * 4 + 1] += colored[o + 1];
    fallback[k * 4 + 2] += colored[o + 2];
    fallback[k * 4 + 3]++;
    if (darkness[i] > clear) continue;
    if (skipOutline && isColoredOutline(colored[o], colored[o + 1], colored[o + 2])) continue;
    counts[k]++;
    hist[k * 768 + colored[o]]++;
    hist[k * 768 + 256 + colored[o + 1]]++;
    hist[k * 768 + 512 + colored[o + 2]]++;
  }
  return Array.from({ length: seg.count }, (_, k) => {
    const n = counts[k];
    if (outlineOnly) outlineOnly[k] = skipOutline && n === 0;
    if (n === 0) {
      const m = fallback[k * 4 + 3] || 1;
      return [fallback[k * 4] / m, fallback[k * 4 + 1] / m, fallback[k * 4 + 2] / m];
    }
    return [0, 1, 2].map((c) => {
      let seen = 0;
      let v = 0;
      while (v < 255 && seen + hist[k * 768 + c * 256 + v] <= n / 2) seen += hist[k * 768 + c * 256 + v++];
      return v;
    });
  });
}

/** 비슷한 색을 묶어 물감을 정한다. 넓은 칸의 색이 그 물감의 색이 된다. */
export function groupColors(colors: number[][], areas: number[], mergeDistance: number): { palette: number[][]; groupOf: number[] } {
  const order = colors.map((_, i) => i).sort((a, b) => areas[b] - areas[a]);
  const palette: number[][] = [];
  const area: number[] = [];
  const groupOf = new Array<number>(colors.length).fill(-1);
  for (const i of order) {
    const c = colors[i];
    let best = -1;
    let bestDistance = mergeDistance;
    palette.forEach((p, g) => {
      const d = Math.hypot(p[0] - c[0], p[1] - c[1], p[2] - c[2]);
      if (d <= bestDistance) {
        best = g;
        bestDistance = d;
      }
    });
    if (best < 0) {
      best = palette.length;
      palette.push(c.map(Math.round));
      area.push(0);
    }
    area[best] += areas[i];
    groupOf[i] = best;
  }
  // 넓게 쓰인 물감이 앞 번호
  const rank = palette.map((_, g) => g).sort((a, b) => area[b] - area[a]);
  const newIndex = new Array<number>(palette.length);
  rank.forEach((g, r) => (newIndex[g] = r));
  return { palette: rank.map((g) => palette[g]), groupOf: groupOf.map((g) => newIndex[g]) };
}

export function paintingFromPair(
  lines: Uint8ClampedArray | Uint8Array,
  colored: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
  options: PairOptions = DEFAULT_PAIR_OPTIONS,
): PairPainting {
  const darkness = toDarkness(lines);
  // 선이 있는 곳마다 나눈 뒤, 가는 선으로만 나뉜 이웃을 다시 묶는다 (잎맥으로 쪼개진 잎을 한 칸으로).
  const raw = segment(darkness, width, height, { threshold: options.threshold, gapRadius: 0, minArea: options.minArea });
  const thin = mergeThinBorders(raw, width, height, halfWidths(darkness, width, height, options.threshold), options.thinLineWidth ?? 0);
  const first = thin.seg;
  // 작은 칸은 이웃에 합친다. 합칠 이웃은 색이 비슷한 쪽을 먼저 보므로, 합치기 전 색과 폭을 미리 구한다.
  // 색칠본 색을 지킬 때는 색칠본의 검은 테두리 픽셀을 칸 색에서 빼고, 테두리뿐인 칸은 색이 없는 것으로 보아 이웃에 합친다
  const strict = options.keepDistinctSmall !== undefined;
  const outlineOnly: boolean[] = [];
  const firstColors = regionColors(first, colored, darkness, 24, strict, outlineOnly);
  const firstSizes = regionSizes(first);
  // 칸이 좁은지는 칸의 테두리만 놓고 잰다. 안을 지나는 가는 선까지 세면 잎맥이 지나는 잎이 통째로 좁은 칸이 된다.
  const firstRegions = describeRegions(first, width, height);
  const glintPixels = options.glintPixels ?? 0;
  const isGlint = (id: number) => {
    const color = firstColors[id - 1];
    return glintPixels > 0 && firstSizes[id] < glintPixels && !!color && Math.min(...color) > GLINT_CHANNEL;
  };
  const seg = mergeSmallRegions(first, width, height, {
    minPixels: options.minPaintable,
    minClearance: options.minClearance ?? 0,
    clearanceOf: (id) => firstRegions[id - 1]?.clearance ?? Infinity,
    keep: isGlint,
    colorOf: (id) => (outlineOnly[id - 1] ? undefined : firstColors[id - 1]),
    maxColorDistance: options.keepDistinctSmall,
  });

  const regions = describeLabelRegions(seg, width, height, darkness, options.threshold);
  const colors = regionColors(seg, colored, darkness, 24, strict);
  // 합친 뒤에도 작고 흰 칸은 반짝이로 보고 비워 둔다. 나머지는 모두 칠할 수 있다.
  const kept = regions
    .map((_, i) => i)
    .filter((i) => !(glintPixels > 0 && regions[i].pixels < glintPixels && Math.min(...colors[i]) > GLINT_CHANNEL));
  const { palette, groupOf } = groupColors(
    kept.map((i) => colors[i]),
    kept.map((i) => regions[i].pixels),
    options.mergeDistance,
  );
  const assignment: Assignment[] = regions.map(() => EXCLUDED);
  kept.forEach((i, k) => (assignment[i] = groupOf[k] + 1));
  return {
    width,
    height,
    darkness,
    seg,
    regions,
    assignment,
    palette: palette.map((c, g) => ({ number: g + 1, color: rgbToHex(c) })),
    thin: { width: thin.width, thin: thin.thin, thick: thin.thick, before: thin.before },
  };
}

/** 칸마다 픽셀 수 (칸 ID 로 찾는다) */
function regionSizes(seg: Segmentation): Int32Array {
  const size = new Int32Array(seg.count + 1);
  for (let i = 0; i < seg.ids.length; i++) size[seg.ids[i]]++;
  return size;
}
