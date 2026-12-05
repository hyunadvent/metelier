import type { PaletteEntry } from '../../coloring/painting';
import { EXCLUDED, rgbToHex, type Assignment } from '../exportPainting';
import { describeLabelRegions, describeRegions, distanceTo, halfWidths, mergeSmallRegions, mergeThinBorders, segment, toDarkness, type RegionInfo, type Segmentation, type ThinBorderMerge } from '../segment';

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
   * 이 값을 주면 칸 색도 칸 안쪽에서 뽑는다 (coreColors).
   */
  keepDistinctSmall?: number;
  /**
   * 안쪽까지 색칠본의 검은 테두리 색이고 폭(가장 넓은 곳의 반지름, 픽셀)이 이 값 이하인 칸은
   * 굵은 선으로 보고 이웃에 합친다 (keepDistinctSmall 과 함께 쓴다). 꽃 수술이나 줄기를 가는 선 두 줄로 그린 선화에서,
   * 색칠본이 그 사이를 검게 칠해 굵은 선으로 그린 곳이다. 이보다 넓은 검은 칸은 검게 칠하는 칸으로 남는다.
   */
  strokeClearance?: number;
  /** 칸 색을 뽑을 때 칸 가장자리에서 이만큼(픽셀)은 보지 않는다: 색칠본의 테두리와 어긋남이 들어오는 폭. 없으면 칸 폭의 절반 */
  coreMargin?: number;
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

export function regionColors(seg: Segmentation, colored: Uint8ClampedArray | Uint8Array, darkness: Uint8Array, clear = 24): number[][] {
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
    counts[k]++;
    hist[k * 768 + colored[o]]++;
    hist[k * 768 + 256 + colored[o + 1]]++;
    hist[k * 768 + 512 + colored[o + 2]]++;
  }
  return Array.from({ length: seg.count }, (_, k) => {
    const n = counts[k];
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

/** 칸 색 후보를 견줄 때, 색칠본 색과 이보다 먼(RGB 거리) 픽셀을 "안 맞는다" 로 센다 (측정 기준과 같은 값) */
const FIT_DISTANCE = 40;

export interface CoreColors {
  /** 칸마다 칠할 색: 안쪽 픽셀의 색과 칸 전체의 색 가운데 색칠본과 더 많이 맞는 쪽 */
  colors: number[][];
  /** 칸마다 폭: 칸 경계와 선에서 가장 먼 픽셀까지의 거리 */
  clearance: Float32Array;
  /** 칸마다 안쪽 픽셀 가운데 굵은 선의 검정(isStrokeBlack)인 비율 (0~1) */
  blackShare: Float32Array;
  /**
   * 색을 뽑을 픽셀이 없는 칸: 선의 흐린 가장자리뿐이다 (선과 선 사이, 선과 더한 선 사이의 실금).
   * 칠할 색이 없으니 색과 상관없이 이웃에 합쳐야 한다. colors 에는 칸 전체의 평균이 들어 있다.
   */
  empty: boolean[];
}

/**
 * 칸마다 "안쪽" 의 색. 안쪽은 칸 경계와 선화의 선에서 margin 넘게 떨어진 픽셀이다
 * (칸이 그만큼 넓지 않으면 가장 먼 거리의 절반 이상). 넓은 칸은 거의 전체를 보므로 칸 안의 색 변화가 고루 담긴다.
 *
 * 칸 전체에서 색을 뽑으면 칸 가장자리의 것이 섞인다: 색칠본의 테두리는 선화의 선보다 굵어 칸 안으로 들어와 있고,
 * 색칠본이 선화와 몇 픽셀 어긋나 있으면 옆 칸의 색도 들어온다. 작은 칸일수록 그 몫이 커서 탁한 색이 된다.
 * 안쪽만 보면 그 칸에 칠해진 색이 남는다. 안쪽까지 검으면 그 칸은 정말 검게 칠해진 것이다 (blackShare).
 */
export function coreColors(seg: Segmentation, colored: Uint8ClampedArray | Uint8Array, darkness: Uint8Array, width: number, height: number, threshold: number, margin = Infinity, clear = 24): CoreColors {
  const { ids, count } = seg;
  const edge = new Uint8Array(ids.length);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const id = ids[i];
      if (
        darkness[i] >= threshold ||
        x === 0 || y === 0 || x === width - 1 || y === height - 1 ||
        ids[i - 1] !== id || ids[i + 1] !== id || ids[i - width] !== id || ids[i + width] !== id
      ) {
        edge[i] = 1;
      }
    }
  }
  const dist = distanceTo(edge, width, height);
  const clearance = new Float32Array(count);
  for (let i = 0; i < ids.length; i++) {
    const id = ids[i];
    if (id && dist[i] > clearance[id - 1]) clearance[id - 1] = dist[i];
  }
  // 두 가지 후보를 뽑는다: 안쪽 픽셀의 색(core)과 칸 전체의 색(whole). 채널마다 가운데 값.
  const core = new Uint32Array(count * 768);
  const whole = new Uint32Array(count * 768);
  const coreCount = new Uint32Array(count);
  const wholeCount = new Uint32Array(count);
  const black = new Uint32Array(count);
  const fallback = new Float64Array(count * 4);
  const inCore = new Uint8Array(ids.length);
  for (let i = 0; i < ids.length; i++) {
    const id = ids[i];
    if (!id) continue;
    const k = id - 1;
    const o = i * 4;
    fallback[k * 4] += colored[o];
    fallback[k * 4 + 1] += colored[o + 1];
    fallback[k * 4 + 2] += colored[o + 2];
    fallback[k * 4 + 3]++;
    // 선의 흐린 가장자리는 색이 아니다
    if (darkness[i] > clear) continue;
    // 칸 전체의 색에는 색칠본의 검은 테두리 픽셀을 넣지 않는다 (검게 칠한 칸은 안쪽 색이 검정으로 잡는다)
    if (!isColoredOutline(colored[o], colored[o + 1], colored[o + 2])) {
      wholeCount[k]++;
      whole[k * 768 + colored[o]]++;
      whole[k * 768 + 256 + colored[o + 1]]++;
      whole[k * 768 + 512 + colored[o + 2]]++;
    }
    // 안쪽: 가장자리에서 margin 넘게 들어온 곳. 그만큼 넓지 않은 칸은 가장 먼 거리의 절반 이상. 아주 좁은 칸(폭 1.5 미만)은 모두
    if (clearance[k] >= 1.5 && dist[i] < Math.min(margin, clearance[k] * 0.5)) continue;
    inCore[i] = 1;
    coreCount[k]++;
    core[k * 768 + colored[o]]++;
    core[k * 768 + 256 + colored[o + 1]]++;
    core[k * 768 + 512 + colored[o + 2]]++;
    if (isStrokeBlack(colored[o], colored[o + 1], colored[o + 2])) black[k]++;
  }
  const median = (hist: Uint32Array, k: number, n: number) =>
    [0, 1, 2].map((c) => {
      let seen = 0;
      let v = 0;
      while (v < 255 && seen + hist[k * 768 + c * 256 + v] <= n / 2) seen += hist[k * 768 + c * 256 + v++];
      return v;
    });
  const blackShare = new Float32Array(count);
  const empty: boolean[] = new Array(count).fill(false);
  const coreColor: number[][] = [];
  const wholeColor: number[][] = [];
  for (let k = 0; k < count; k++) {
    if (coreCount[k] === 0) {
      empty[k] = true;
      const m = fallback[k * 4 + 3] || 1;
      coreColor.push([fallback[k * 4] / m, fallback[k * 4 + 1] / m, fallback[k * 4 + 2] / m]);
      wholeColor.push(coreColor[k]);
      continue;
    }
    blackShare[k] = black[k] / coreCount[k];
    coreColor.push(median(core, k, coreCount[k]));
    wholeColor.push(wholeCount[k] ? median(whole, k, wholeCount[k]) : coreColor[k]);
  }
  // 두 후보 가운데 색칠본과 맞는 픽셀이 많은 쪽을 칸 색으로 한다 (가장자리의 검은 테두리 픽셀은 세지 않는다).
  // 가장자리에 테두리·옆 칸 색이 들어온 칸은 안쪽 색이, 칸 안에서 색이 변하는 넓은 칸은 전체 색이 더 맞는다.
  const coreBad = new Uint32Array(count);
  const wholeBad = new Uint32Array(count);
  const limit = FIT_DISTANCE * FIT_DISTANCE;
  for (let i = 0; i < ids.length; i++) {
    const id = ids[i];
    if (!id || darkness[i] > clear) continue;
    const k = id - 1;
    const o = i * 4;
    const r = colored[o];
    const g = colored[o + 1];
    const b = colored[o + 2];
    if (!inCore[i] && isColoredOutline(r, g, b)) continue;
    const c = coreColor[k];
    const w = wholeColor[k];
    if ((r - c[0]) ** 2 + (g - c[1]) ** 2 + (b - c[2]) ** 2 > limit) coreBad[k]++;
    if ((r - w[0]) ** 2 + (g - w[1]) ** 2 + (b - w[2]) ** 2 > limit) wholeBad[k]++;
  }
  const colors = coreColor.map((c, k) => (wholeBad[k] < coreBad[k] ? wholeColor[k] : c));
  return { colors, clearance, blackShare, empty };
}

/**
 * 색칠본에서 굵은 선으로 그린 색인가: 거의 검정이다.
 * isColoredOutline 보다 좁게 본다. 짙은 녹색·남색처럼 어두운 칠을 선으로 잘못 보면 그 칸이 통째로 이웃에 합쳐진다.
 */
export function isStrokeBlack(r: number, g: number, b: number): boolean {
  return 0.299 * r + 0.587 * g + 0.114 * b < 50 && Math.max(r, g, b) - Math.min(r, g, b) < 24;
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
  // 색칠본 색을 지킬 때는 칸 색을 칸 안쪽에서 뽑고, 안쪽까지 검은 좁은 칸은 굵은 선으로 보아 이웃에 합친다
  const strict = options.keepDistinctSmall !== undefined;
  const core = strict ? coreColors(first, colored, darkness, width, height, options.threshold, options.coreMargin) : null;
  const firstColors = core ? core.colors : regionColors(first, colored, darkness);
  const strokeClearance = options.strokeClearance ?? 0;
  const isStroke = (id: number) => !!core && core.blackShare[id - 1] > 0.5 && core.clearance[id - 1] <= strokeClearance;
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
    colorOf: (id) => firstColors[id - 1],
    maxColorDistance: options.keepDistinctSmall,
    // 굵은 선 칸과 색이 없는 칸(선의 흐린 가장자리뿐)은 먼저 이웃에 넣는다. 다른 칸이 이런 칸으로 들어가는 일은 없다:
    // 색 없는 칸을 아무 색과도 맞는 칸으로 두면, 색이 다른 작은 칸들이 그 칸을 다리 삼아 엉뚱한 칸에 합쳐진다
    mergeAlways: (id) => isStroke(id) || !!core?.empty[id - 1],
  });

  const regions = describeLabelRegions(seg, width, height, darkness, options.threshold);
  const colors = strict ? coreColors(seg, colored, darkness, width, height, options.threshold, options.coreMargin).colors : regionColors(seg, colored, darkness);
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
