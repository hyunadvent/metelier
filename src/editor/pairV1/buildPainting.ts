import { alignColored, type Alignment } from './alignColored';
import { addColorEdges } from './colorEdges';
import { hexToRgb, type EditorPainting } from '../exportPainting';
import { DEFAULT_PAIR_OPTIONS, isColoredOutline, paintingFromPair, type PairOptions } from './fromPair';
import { mergeSameColorSmall } from './mergeSameColor';
import { describeLabelRegions, distanceTo, toDarkness } from '../segment';

/**
 * 선화와 색칠본 한 쌍으로 색칠 그림을 만드는 전체 과정. 모든 그림이 이 과정을 거친다.
 *
 * 0. 색칠본을 선화에 맞춘다 (alignColored): 전체 배율·이동을 찾고, 구역마다 남은 어긋남을 편다.
 * 1. 색칠본에서 색이 확연히 바뀌는데 선화에 선이 없는 곳에 선을 더한다 (colorEdges).
 *    열린 선 때문에 다른 색이 한 칸이 되지 않게. 더한 선은 칸을 나누는 데만 쓰고 화면에는 그리지 않는다.
 * 2. 칸을 나누고 색칠본에서 칸 색을 뽑는다 (paintingFromPair). 색칠본 색을 지킨다:
 *    칸 색은 칸 안쪽에서 뽑고, 둘레와 색이 다른 작은 칸은 합치지 않는다.
 *    안쪽까지 검은 좁은 칸은 색칠본이 굵은 선으로 그린 곳이라 이웃에 합친다 (칠하는 칸이 아니라 선이다).
 * 3. 같은 번호의 작은 칸을 이웃 하나에 합친다 (mergeSameColorSmall): 돌담처럼 같은 색을 줄줄이 칠하지 않게.
 * 4. 번호 자리를 정한다 (describeLabelRegions): 안에 선이 촘촘한 큰 칸도 칸 크기에 맞는 번호.
 * 5. 색칠본과 얼마나 같은지 잰다 (colorMismatch): 합격 기준이다.
 *
 * 값은 모두 긴 쪽 2048 픽셀 그림 기준이다. 그림 크기에 맞춰 길이는 비례로, 넓이는 제곱으로 바꿔 쓴다 (scaledSettings).
 * DOM 과 무관하다.
 */
export interface BuildSettings {
  /** 선으로 보는 어두운 정도 (0~255). 크기와 무관 */
  threshold: number;
  /** 1단계: 색칠본 색을 몇 가지로 묶어 경계를 찾을지 */
  edgeColors: number;
  /** 1단계: 두 색 덩어리 색의 거리(RGB)가 이보다 가까우면 선을 긋지 않는다 */
  edgeMinDistance: number;
  /** 1단계: 이보다 작은 색 덩어리는 옆 덩어리에 흡수시킨다 (넓이, 픽셀) */
  edgeMinPixels: number;
  /** 1단계: 더하는 선의 굵기 (길이, 픽셀) */
  edgeLineWidth: number;
  /** 1단계: 색칠본의 잡티를 다듬을 때 보는 둘레의 반지름 (길이, 픽셀) */
  edgeSmoothRadius: number;
  /** 1단계: 선화의 선에서 이 거리 안의 색칠본 검은 픽셀은 굵게 덧그린 선으로 보고 색 경계를 찾지 않는다 (길이, 픽셀) */
  edgeOutlineReach: number;
  /** 2단계: 이보다 작은 덩어리는 칸이 되지 않는다 (넓이) */
  minArea: number;
  /** 2단계: 이보다 작은 칸은 (색이 비슷한) 이웃에 합친다 (넓이) */
  minPaintable: number;
  /** 2단계: 폭이 이보다 좁은 칸은 (색이 비슷한) 이웃에 합친다 (길이: 칸에 그릴 수 있는 가장 큰 원의 반지름) */
  minClearance: number;
  /** 2단계: 이 거리(RGB) 안의 색은 한 물감으로 묶는다 */
  mergeDistance: number;
  /** 2단계: 작은 칸을 합칠 때 색이 이보다 먼 이웃에는 합치지 않는다 (RGB 거리) */
  keepDistinctSmall: number;
  /** 2단계: 안쪽까지 검고 폭이 이 값 이하인 칸은 굵은 선으로 보고 이웃에 합친다 (길이: 칸에 그릴 수 있는 가장 큰 원의 반지름) */
  strokeClearance: number;
  /** 2단계: 칸 색을 뽑을 때 칸 가장자리에서 이만큼은 보지 않는다 (길이: 색칠본의 테두리와 어긋남이 들어오는 폭) */
  coreMargin: number;
  /** 2단계: 이보다 작고 흰 칸은 칠하지 않는 칸으로 비워 둔다 (넓이) */
  glintPixels: number;
  /** 3단계: 그림 넓이에 대한 이 비율보다 작은 칸을 같은 번호 이웃에 합친다 (비율이라 크기와 무관) */
  sameColorRatio: number;
}

/** 기준 그림의 긴 쪽 (픽셀) */
export const REFERENCE_SIZE = 2048;

/** 모든 그림의 기본값 (긴 쪽 2048 기준) */
export const DEFAULT_BUILD: BuildSettings = {
  threshold: 110,
  edgeColors: 16,
  edgeMinDistance: 35,
  edgeMinPixels: 80,
  edgeLineWidth: 3,
  edgeSmoothRadius: 2,
  edgeOutlineReach: 16,
  minArea: 40,
  minPaintable: 100,
  minClearance: 8,
  mergeDistance: 20,
  keepDistinctSmall: 40,
  strokeClearance: 6,
  coreMargin: 6,
  glintPixels: 150,
  sameColorRatio: 0.0006,
};

/** 색칠본 색과 이보다 먼(RGB 거리) 픽셀을 "다르다" 로 센다 */
export const MISMATCH_DISTANCE = 40;

/** 그림 크기에 맞춘 값: 길이는 비례, 넓이는 제곱 */
export function scaledSettings(settings: BuildSettings, width: number, height: number): BuildSettings {
  const k = Math.max(width, height) / REFERENCE_SIZE;
  const length = (v: number) => Math.max(1, Math.round(v * k));
  const area = (v: number) => Math.max(1, Math.round(v * k * k));
  return {
    ...settings,
    edgeMinPixels: area(settings.edgeMinPixels),
    edgeLineWidth: length(settings.edgeLineWidth),
    edgeSmoothRadius: length(settings.edgeSmoothRadius),
    edgeOutlineReach: settings.edgeOutlineReach * k,
    minArea: area(settings.minArea),
    minPaintable: area(settings.minPaintable),
    minClearance: settings.minClearance * k,
    strokeClearance: settings.strokeClearance * k,
    coreMargin: settings.coreMargin * k,
    glintPixels: area(settings.glintPixels),
  };
}

export interface BuildResult {
  /** 그림 패키지로 내보낼 내용 (id·title 은 부르는 쪽이 채운다) */
  painting: Omit<EditorPainting, 'id' | 'title'>;
  /** 칸 수 (칠하는 칸) */
  cells: number;
  /** 물감 수 */
  paints: number;
  /** 색칠본과 색이 다른 픽셀 비율 (%) */
  mismatch: number;
  /** 색칠본을 선화에 어떻게 맞췄는가 */
  alignment: Alignment;
}

/**
 * @param lines 선화 RGBA (어두운 곳이 선)
 * @param colored 색칠본 RGBA (선화와 같은 크기·자리로 맞춰 둔 것)
 * @param settings 그림 크기에 맞추기 전의 값 (긴 쪽 2048 기준)
 */
export function buildFromPair(
  lines: Uint8ClampedArray | Uint8Array,
  colored: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
  settings: BuildSettings = DEFAULT_BUILD,
): BuildResult {
  const s = scaledSettings(settings, width, height);
  const n = width * height;
  const original = toDarkness(lines);

  // 0. 색칠본을 선화에 맞춘다
  const aligned = alignColored(original, colored, width, height, s.threshold);
  colored = aligned.colored;

  // 1. 색 경계에 선을 더한다
  const edges = addColorEdges(original, colored, width, height, {
    threshold: s.threshold,
    colors: s.edgeColors,
    minPixels: s.edgeMinPixels,
    minDistance: s.edgeMinDistance,
    lineWidth: s.edgeLineWidth,
    smoothRadius: s.edgeSmoothRadius,
    outlineReach: s.edgeOutlineReach,
  });
  const augmented = new Uint8ClampedArray(n * 4);
  for (let i = 0; i < n; i++) {
    const v = 255 - edges.darkness[i];
    augmented[i * 4] = v;
    augmented[i * 4 + 1] = v;
    augmented[i * 4 + 2] = v;
    augmented[i * 4 + 3] = 255;
  }

  // 2. 칸 나누기와 칸 색
  const pair: PairOptions = {
    ...DEFAULT_PAIR_OPTIONS,
    threshold: s.threshold,
    minArea: s.minArea,
    minPaintable: s.minPaintable,
    minClearance: s.minClearance,
    mergeDistance: s.mergeDistance,
    keepDistinctSmall: s.keepDistinctSmall,
    strokeClearance: s.strokeClearance,
    coreMargin: s.coreMargin,
    glintPixels: s.glintPixels,
    thinLineWidth: 0,
  };
  const p = paintingFromPair(augmented, colored, width, height, pair);

  // 칠하는 칸만 1 부터 다시 번호를 매긴다 (칠하지 않는 칸은 0)
  const keepId = new Uint16Array(p.seg.count + 1);
  const numbers: number[] = [];
  const pixels: number[] = [];
  for (const r of p.regions) {
    if (p.assignment[r.id - 1] <= 0) continue;
    numbers.push(p.assignment[r.id - 1]);
    pixels.push(r.pixels);
    keepId[r.id] = numbers.length;
  }
  const kept = new Uint16Array(n);
  for (let i = 0; i < n; i++) kept[i] = keepId[p.seg.ids[i]];

  // 3. 같은 번호 작은 칸 합치기
  const merged = mergeSameColorSmall(kept, width, height, numbers, pixels, { minPixels: Math.round(n * s.sameColorRatio), maxGap: 2 });
  const seg = { ids: merged.ids, count: merged.count };

  // 4. 번호 자리 (더한 선까지 보고 정한다: 화면에 안 보이는 경계에도 번호가 걸치지 않게)
  const regions = describeLabelRegions(seg, width, height, p.darkness, s.threshold);

  // 화면에는 받은 선화만 그린다
  const painting = { width, height, darkness: original, seg, regions, assignment: merged.numbers, palette: p.palette };
  const colorOfNumber = new Map(p.palette.map((e) => [e.number, hexToRgb(e.color)]));
  const mismatch = colorMismatch(seg.ids, (id) => colorOfNumber.get(merged.numbers[id - 1]), original, colored, width, height, s.threshold);
  return { painting, cells: merged.count, paints: new Set(merged.numbers).size, mismatch, alignment: aligned.alignment };
}

/** 칠하지 않는 칸(0)에 보이는 종이 색 */
const PAPER: readonly number[] = [255, 253, 248];

/**
 * 완성 모습이 색칠본과 얼마나 다른가: 색이 MISMATCH_DISTANCE 넘게 다른 픽셀의 비율 (%).
 * 세지 않는 것: 선과 그 둘레(긴 쪽 2048 기준 1픽셀), 그리고 선화의 선 가까이(6픽셀 안)에 있는 색칠본의 검은 테두리 픽셀
 * (색칠본의 테두리가 선화의 선보다 굵어 생기는 차이는 칠하는 색과 상관없다).
 * 선화의 선에서 먼 곳의 검은 픽셀은 센다: 색칠본에만 있는 검은 선이나 검게 칠한 면이다.
 * @param colorOf 칸 ID 의 칠할 색
 */
export function colorMismatch(
  ids: Uint16Array,
  colorOf: (id: number) => readonly number[] | undefined,
  darkness: Uint8Array,
  colored: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
  threshold = DEFAULT_BUILD.threshold,
): number {
  const n = width * height;
  const k = Math.max(width, height) / REFERENCE_SIZE;
  const near = Math.max(1, Math.round(k)) + 0.5;
  const band = 6 * k;
  const lineMask = new Uint8Array(n);
  for (let i = 0; i < n; i++) if (darkness[i] >= threshold) lineMask[i] = 1;
  const toLine = distanceTo(lineMask, width, height);
  let bad = 0;
  let total = 0;
  const limit = MISMATCH_DISTANCE * MISMATCH_DISTANCE;
  for (let i = 0; i < n; i++) {
    const c0 = colored[i * 4];
    const c1 = colored[i * 4 + 1];
    const c2 = colored[i * 4 + 2];
    if (toLine[i] <= near || (toLine[i] <= band && isColoredOutline(c0, c1, c2))) continue;
    const f = (ids[i] && colorOf(ids[i])) || PAPER;
    total++;
    if ((c0 - f[0]) ** 2 + (c1 - f[1]) ** 2 + (c2 - f[2]) ** 2 > limit) bad++;
  }
  return total === 0 ? 0 : Math.round((bad * 10000) / total) / 100;
}
