// 선화를 칸으로 나누는 알고리즘. DOM 과 무관하다.

export interface SegmentOptions {
  /** 이 값 이상으로 어두운 픽셀을 선으로 본다 (0~255). */
  threshold: number;
  /** 이 거리(픽셀) 이하로 끊긴 선은 이어진 것으로 본다. 0 이면 끄기. */
  gapRadius: number;
  /** 이보다 작은 칸은 버리고 주변 칸에 합친다 (픽셀 수). */
  minArea: number;
}

export interface Segmentation {
  /** 픽셀마다 칸 ID (1..count). 선 아래 픽셀도 가장 가까운 칸에 속한다. 칸이 하나도 없으면 모두 0. */
  ids: Uint16Array;
  count: number;
}

export interface RegionInfo {
  id: number;
  /** 번호를 놓을 자리: 칸 경계와 선에서 가장 먼 점. */
  x: number;
  y: number;
  /** 그 점에서 경계까지의 거리. 번호 글자 크기를 정하는 데 쓴다. */
  clearance: number;
  pixels: number;
}

const MAX_REGIONS = 65535;

/** RGBA 이미지를 어두운 정도(0=흰색, 255=검정)로 바꾼다. 투명한 곳은 흰색으로 본다. */
export function toDarkness(rgba: Uint8ClampedArray | Uint8Array): Uint8Array {
  const out = new Uint8Array(rgba.length / 4);
  for (let i = 0; i < out.length; i++) {
    const o = i * 4;
    const lum = 0.299 * rgba[o] + 0.587 * rgba[o + 1] + 0.114 * rgba[o + 2];
    out[i] = Math.round(((255 - lum) * rgba[o + 3]) / 255);
  }
  return out;
}

/** 선 굵기 분포 (픽셀). 그림마다 테두리 굵기가 다르므로 그림 자신에게서 기준을 뽑는다. */
export interface LineWidths {
  /** 선 픽셀 수 */
  pixels: number;
  /** 흔한 굵기 (속 무늬가 많으면 이쪽이 가는 선의 굵기다) */
  middle: number;
  /** 굵은 쪽 (테두리의 굵기로 본다) */
  outline: number;
}

/**
 * 선의 굵기를 잰다. 선 픽셀마다 "바깥까지의 거리 × 2" 가 그 자리의 굵기다.
 * 테두리는 굵게, 잎맥 같은 속 무늬는 가늘게 그린 선화라면 middle 과 outline 이 벌어진다.
 */
export function lineWidths(darkness: Uint8Array, width: number, height: number, threshold: number): LineWidths {
  const count = width * height;
  const clear = new Uint8Array(count);
  for (let i = 0; i < count; i++) clear[i] = darkness[i] >= threshold ? 0 : 1;
  const half = distanceTo(clear, width, height);
  const widths: number[] = [];
  for (let i = 0; i < count; i++) if (darkness[i] >= threshold) widths.push(half[i] * 2);
  if (widths.length === 0) return { pixels: 0, middle: 0, outline: 0 };
  widths.sort((a, b) => a - b);
  const at = (p: number) => widths[Math.min(widths.length - 1, Math.floor(widths.length * p))];
  return { pixels: widths.length, middle: at(0.5), outline: at(0.95) };
}


/** 굵기 재기에 쓰는 칸: 이보다 굵은 곳은 한 칸으로 몰아 센다 */
const WIDTH_BINS = 48;
/** 테두리가 속 무늬보다 이만큼은 굵어야 둘을 가른다 (비슷하면 한 가지 굵기로만 그린 선화다) */
const OUTLINE_RATIO = 1.6;
/** 가는 쪽·굵은 쪽이 각각 이만큼은 되어야 두 무리로 본다 (경계 길이의 몫) */
const GROUP_SHARE = 0.08;

/** 가는 선으로만 나뉜 이웃을 묶은 결과 */
export interface ThinBorderMerge {
  seg: Segmentation;
  /** 묶은 기준: 이 굵기 이하의 선으로 나뉜 이웃을 한 칸으로 묶었다 (0 = 묶지 않음) */
  width: number;
  /** 가는 쪽 선의 평균 굵기 (속 무늬) */
  thin: number;
  /** 굵은 쪽 선의 평균 굵기 (테두리) */
  thick: number;
  /** 묶기 전 칸 수 */
  before: number;
}

/**
 * 가는 선으로만 나뉜 이웃 칸을 한 칸으로 묶는다.
 *
 * 색칠 그림의 선화는 테두리를 굵게, 잎맥이나 꽃잎의 결 같은 속 무늬를 가늘게 그린다.
 * 선이 있는 곳마다 칸을 나누면 잎 하나가 잎맥마다 쪼개져, 같은 색을 여러 번 칠해야 한다.
 * 그래서 나눈 뒤에 맞닿은 경계가 가는 선뿐인 이웃끼리 다시 묶는다.
 *
 * 선을 지우지 않고 칸만 묶으므로 테두리가 끊겨 색이 새어 나갈 일이 없다
 * (선을 지우는 방식은 선이 가늘어지는 길목에서 테두리를 끊어 그림을 망친다).
 * 가는 선은 그림에 그대로 그려지므로(lines.png 는 원본 그대로) 그 위에 같은 색이 칠해져
 * 잎맥이 비치는 것처럼 자연스럽게 보인다.
 *
 * 기준(maxWidth)은 그림마다 다르므로 고정값을 쓰지 않는다. 함께 돌려주는 thin·thick 은 이 그림의
 * **칸과 칸을 가르는 경계** 굵기를 두 무리로 나눠 본 평균이다 (선 전체를 재면 굵은 선의 가장자리
 * 픽셀까지 섞여 가는 선처럼 보이므로, 경계만 모아 잰다). 그림을 만들 때 이 값과 칸 지도를 보고 기준을 정한다.
 * 굵기만으로는 어느 선이 칸을 갈라야 하는지 정할 수 없어(같은 굵기라도 테두리일 수도, 속 무늬일 수도 있다)
 * 스스로 정하지 않는다. 0 이면 선이 있는 곳마다 칸을 나눈다 (예전 방식).
 *
 * @param half 선 픽셀마다 굵기의 절반 (halfWidths)
 * @param maxWidth 'auto' 면 위와 같이 스스로 정한다. 숫자면 그 굵기 이하를 가는 선으로 본다 (0 = 묶지 않음).
 */
export function mergeThinBorders(
  seg: Segmentation,
  width: number,
  height: number,
  half: Float32Array,
  maxWidth = 0,
): ThinBorderMerge {
  const { ids, count } = seg;
  const none: ThinBorderMerge = { seg, width: 0, thin: 0, thick: 0, before: count };
  if (count === 0) return none;

  // 이웃 쌍마다 맞닿은 경계의 굵기 분포 (칸은 선 아래까지 넓혀져 있어 두 칸은 선 한가운데서 맞닿는다)
  const borders = new Map<number, Uint32Array>();
  const touch = (a: number, b: number, i: number) => {
    if (a === b || a === 0 || b === 0) return;
    const key = a < b ? a * 65536 + b : b * 65536 + a;
    let bins = borders.get(key);
    if (!bins) borders.set(key, (bins = new Uint32Array(WIDTH_BINS)));
    bins[Math.min(WIDTH_BINS - 1, Math.round(half[i] * 2))]++;
  };
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      if (x < width - 1) touch(ids[i], ids[i + 1], i);
      if (y < height - 1) touch(ids[i], ids[i + width], i);
    }
  }

  // 쌍마다 경계의 가운데 굵기와 길이
  const pairs: { key: number; median: number; length: number }[] = [];
  for (const [key, bins] of borders) {
    let length = 0;
    for (const n of bins) length += n;
    let seen = 0;
    let median = 0;
    for (let k = 0; k < WIDTH_BINS; k++) {
      seen += bins[k];
      if (seen >= length / 2) {
        median = k;
        break;
      }
    }
    pairs.push({ key, median, length });
  }

  // 두 무리로 나눠 본 평균은 늘 알려 준다 (기준을 정하는 데 쓴다)
  const groups = splitWidths(pairs);
  const split = { width: Math.max(0, maxWidth), thin: groups.thin, thick: groups.thick };
  if (split.width <= 0) return { ...none, thin: split.thin, thick: split.thick };

  const parent = new Int32Array(count + 1);
  for (let id = 1; id <= count; id++) parent[id] = id;
  const find = (id: number): number => {
    let root = id;
    while (parent[root] !== root) root = parent[root];
    for (let at = id; parent[at] !== root; ) {
      const next = parent[at];
      parent[at] = root;
      at = next;
    }
    return root;
  };
  for (const { key, median } of pairs) {
    if (median > split.width) continue; // 테두리로 나뉜 이웃은 그대로 둔다
    const a = find(Math.floor(key / 65536));
    const b = find(key % 65536);
    if (a !== b) parent[Math.max(a, b)] = Math.min(a, b);
  }

  // 남은 칸에 1부터 번호를 다시 매긴다 (처음 번호 차례를 지킨다)
  const newId = new Int32Array(count + 1);
  let kept = 0;
  for (let id = 1; id <= count; id++) if (find(id) === id) newId[id] = ++kept;
  const out = new Uint16Array(ids.length);
  for (let i = 0; i < ids.length; i++) out[i] = ids[i] === 0 ? 0 : newId[find(ids[i])];
  return { seg: { ids: out, count: kept }, width: split.width, thin: split.thin, thick: split.thick, before: count };
}

/**
 * 경계 굵기를 두 무리로 가르는 자리를 찾는다 (Otsu).
 * 긴 경계일수록 무겁게 센다. 두 무리의 평균이 충분히 벌어지지 않으면 가르지 않는다(0).
 */
function splitWidths(pairs: { median: number; length: number }[]): { width: number; thin: number; thick: number } {
  const hist = new Float64Array(WIDTH_BINS);
  for (const p of pairs) hist[Math.min(WIDTH_BINS - 1, p.median)] += p.length;
  let total = 0;
  let all = 0;
  for (let k = 0; k < WIDTH_BINS; k++) {
    total += hist[k];
    all += k * hist[k];
  }
  if (total === 0) return { width: 0, thin: 0, thick: 0 };

  let low = 0;
  let lowSum = 0;
  let best = { score: -1, width: 0, thin: 0, thick: 0 };
  for (let t = 0; t < WIDTH_BINS - 1; t++) {
    low += hist[t];
    lowSum += t * hist[t];
    const high = total - low;
    if (low === 0 || high === 0) continue;
    const thin = lowSum / low;
    const thick = (all - lowSum) / high;
    const score = low * high * (thick - thin) * (thick - thin);
    if (score > best.score) best = { score, width: t, thin, thick };
  }
  if (best.score < 0) return { width: 0, thin: 0, thick: 0 };

  // 두 무리로 볼 수 있는가: 굵은 쪽이 충분히 굵고, 양쪽 모두 어느 정도 있어야 한다
  let low2 = 0;
  for (let k = 0; k <= best.width; k++) low2 += hist[k];
  const share = low2 / total;
  const parted = best.thick >= best.thin * OUTLINE_RATIO + 1 && share >= GROUP_SHARE && share <= 1 - GROUP_SHARE;
  return { width: parted ? best.width : 0, thin: best.thin, thick: best.thick };
}

/** 선 픽셀마다 굵기의 절반 (mergeThinBorders 에 넘긴다) */
export function halfWidths(darkness: Uint8Array, width: number, height: number, threshold: number): Float32Array {
  const clear = new Uint8Array(width * height);
  for (let i = 0; i < clear.length; i++) clear[i] = darkness[i] >= threshold ? 0 : 1;
  return distanceTo(clear, width, height);
}

/** 표시된 픽셀까지의 거리 (3-4 챔퍼 근사, 픽셀 단위). */
export function distanceTo(mask: Uint8Array, width: number, height: number): Float32Array {
  const dist = new Float32Array(mask.length);
  for (let i = 0; i < mask.length; i++) dist[i] = mask[i] ? 0 : 1e9;
  const D = Math.SQRT2;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      let d = dist[i];
      if (x > 0) d = Math.min(d, dist[i - 1] + 1);
      if (y > 0) {
        d = Math.min(d, dist[i - width] + 1);
        if (x > 0) d = Math.min(d, dist[i - width - 1] + D);
        if (x < width - 1) d = Math.min(d, dist[i - width + 1] + D);
      }
      dist[i] = d;
    }
  }
  for (let y = height - 1; y >= 0; y--) {
    for (let x = width - 1; x >= 0; x--) {
      const i = y * width + x;
      let d = dist[i];
      if (x < width - 1) d = Math.min(d, dist[i + 1] + 1);
      if (y < height - 1) {
        d = Math.min(d, dist[i + width] + 1);
        if (x < width - 1) d = Math.min(d, dist[i + width + 1] + D);
        if (x > 0) d = Math.min(d, dist[i + width - 1] + D);
      }
      dist[i] = d;
    }
  }
  return dist;
}

/**
 * 선으로 둘러싸인 영역을 칸으로 나눈다.
 * 1) 선(과 끊긴 틈)을 막힌 곳으로 표시 → 2) 막히지 않은 곳을 연결된 덩어리로 묶음
 * → 3) 너무 작은 덩어리는 버림 → 4) 남은 칸을 선 아래까지 넓혀 모든 픽셀을 채움.
 */
export function segment(darkness: Uint8Array, width: number, height: number, options: SegmentOptions): Segmentation {
  const count = width * height;
  let blocked = new Uint8Array(count);
  for (let i = 0; i < count; i++) blocked[i] = darkness[i] >= options.threshold ? 1 : 0;
  if (options.gapRadius > 0) {
    const dist = distanceTo(blocked, width, height);
    const grown = new Uint8Array(count);
    for (let i = 0; i < count; i++) grown[i] = dist[i] <= options.gapRadius ? 1 : 0;
    blocked = grown;
  }

  // 연결된 덩어리 찾기 (상하좌우 연결)
  const labels = new Int32Array(count);
  const stack = new Int32Array(count);
  const sizes: number[] = [0];
  for (let start = 0; start < count; start++) {
    if (blocked[start] || labels[start]) continue;
    const label = sizes.length;
    let size = 0;
    let top = 0;
    stack[top++] = start;
    labels[start] = label;
    while (top > 0) {
      const i = stack[--top];
      size++;
      const x = i % width;
      if (x > 0 && !blocked[i - 1] && !labels[i - 1]) {
        labels[i - 1] = label;
        stack[top++] = i - 1;
      }
      if (x < width - 1 && !blocked[i + 1] && !labels[i + 1]) {
        labels[i + 1] = label;
        stack[top++] = i + 1;
      }
      if (i >= width && !blocked[i - width] && !labels[i - width]) {
        labels[i - width] = label;
        stack[top++] = i - width;
      }
      if (i < count - width && !blocked[i + width] && !labels[i + width]) {
        labels[i + width] = label;
        stack[top++] = i + width;
      }
    }
    sizes.push(size);
  }

  // 작은 덩어리를 버리고 번호를 다시 매긴다
  const remap = new Int32Array(sizes.length);
  let kept = 0;
  for (let label = 1; label < sizes.length; label++) {
    if (sizes[label] >= options.minArea && kept < MAX_REGIONS) remap[label] = ++kept;
  }

  // 남은 칸을 비어 있는 픽셀(선 아래, 버린 덩어리)로 넓힌다: 가까운 칸이 먼저 차지한다
  const ids = new Uint16Array(count);
  const queue = stack; // 재사용
  let head = 0;
  let tail = 0;
  for (let i = 0; i < count; i++) {
    const id = remap[labels[i]];
    if (id) {
      ids[i] = id;
      queue[tail++] = i;
    }
  }
  while (head < tail) {
    const i = queue[head++];
    const id = ids[i];
    const x = i % width;
    if (x > 0 && !ids[i - 1]) {
      ids[i - 1] = id;
      queue[tail++] = i - 1;
    }
    if (x < width - 1 && !ids[i + 1]) {
      ids[i + 1] = id;
      queue[tail++] = i + 1;
    }
    if (i >= width && !ids[i - width]) {
      ids[i - width] = id;
      queue[tail++] = i - width;
    }
    if (i < count - width && !ids[i + width]) {
      ids[i + width] = id;
      queue[tail++] = i + width;
    }
  }
  return { ids, count: kept };
}

export interface MergeOptions {
  /** 이보다 작은 칸은 이웃 칸에 합친다 (픽셀 수) */
  minPixels: number;
  /**
   * 폭이 이보다 좁은 칸도 합친다 (clearanceOf 와 함께 준다).
   * 선 사이에 남은 실오라기 같은 칸은 넓이가 되어도 붓 끝을 올려놓을 수 없다.
   */
  minClearance?: number;
  /** 칸의 폭 (테두리에서 가장 먼 점까지의 거리). minClearance 와 함께 쓴다 */
  clearanceOf?(id: number): number;
  /** 합치지 않고 그대로 둘 칸 (눈의 반짝이처럼 비워 두는 곳): 칸 ID 를 받아 참이면 남긴다 */
  keep?(id: number): boolean;
  /** 칸의 색. 주면 맞닿은 길이가 비슷할 때 색이 가까운 이웃을 고른다 */
  colorOf?(id: number): readonly number[] | undefined;
  /**
   * 색이 이보다 먼(RGB 거리) 이웃에는 합치지 않는다 (colorOf 와 함께 준다).
   * 색칠본 색을 그대로 지켜야 할 때 쓴다: 작은 창문·나무처럼 둘레와 색이 다른 칸은 작아도 남긴다.
   * 없으면 색과 상관없이 합친다.
   */
  maxColorDistance?: number;
  /**
   * 크기와 상관없이 꼭 이웃에 합칠 칸 (색칠본에서 굵은 검은 선으로 그려진 좁은 칸: 칠하는 칸이 아니라 선이다).
   * 다른 칸보다 먼저, 색과 상관없이 가장 길게 맞닿은 (굵은 선이 아닌) 이웃에 들어간다.
   */
  mergeAlways?(id: number): boolean;
}

/**
 * 작은 칸을 이웃 칸에 통째로 합친다.
 * 꽃잎 사이처럼 가는 칸은 손가락으로 칠하기도 어렵고, 비워 두면 칠할 수 없는 구멍이 된다.
 * 선은 그대로 그려져 있으므로, 합친 칸을 한 색으로 칠하면 선 위로 같은 색이 이어져 자연스럽다.
 *
 * 합칠 이웃은 맞닿은 길이가 가장 긴 칸으로 고르고, 색을 주면 비슷한 색을 먼저 본다.
 * 작은 칸끼리 맞닿아 있으면 합친 뒤에도 작을 수 있으므로, 작은 것부터 차례로 합친다.
 */
export function mergeSmallRegions(seg: Segmentation, width: number, height: number, options: MergeOptions): Segmentation {
  const { ids, count } = seg;
  if (count === 0) return seg;
  const keep = options.keep ?? (() => false);

  // 칸마다 픽셀 수
  const size = new Int32Array(count + 1);
  for (let i = 0; i < ids.length; i++) size[ids[i]]++;

  // 칸끼리 맞닿은 길이 (오른쪽·아래쪽만 보면 모든 맞닿음을 한 번씩 센다)
  const border = new Map<number, Map<number, number>>();
  const touch = (a: number, b: number) => {
    if (a === b || a === 0 || b === 0) return;
    for (const [from, to] of [
      [a, b],
      [b, a],
    ]) {
      let row = border.get(from);
      if (!row) border.set(from, (row = new Map()));
      row.set(to, (row.get(to) ?? 0) + 1);
    }
  };
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      if (x < width - 1) touch(ids[i], ids[i + 1]);
      if (y < height - 1) touch(ids[i], ids[i + width]);
    }
  }

  // 합치기: 작은 칸을 이웃에 붙인다 (큰 칸이 남는다)
  const parent = new Int32Array(count + 1);
  for (let id = 1; id <= count; id++) parent[id] = id;
  const find = (id: number): number => {
    let root = id;
    while (parent[root] !== root) root = parent[root];
    for (let at = id; parent[at] !== root; ) {
      const next = parent[at];
      parent[at] = root;
      at = next;
    }
    return root;
  };
  const distance = (a: number, b: number): number => {
    const ca = options.colorOf?.(a);
    const cb = options.colorOf?.(b);
    if (!ca || !cb) return 0;
    return Math.hypot(ca[0] - cb[0], ca[1] - cb[1], ca[2] - cb[2]);
  };

  const minClearance = options.minClearance ?? 0;
  /** 가는 칸인가 (넓이는 되어도 붓 끝을 올려놓을 수 없는 칸) */
  const thin = (id: number) => minClearance > 0 && (options.clearanceOf?.(id) ?? Infinity) < minClearance;

  /** from 을 to 에 넣는다 (to 가 남는다) */
  const mergeInto = (from: number, to: number) => {
    parent[from] = to;
    size[to] += size[from];
    size[from] = 0;
    const merged = border.get(to) ?? new Map<number, number>();
    for (const [other, length] of border.get(from) ?? []) {
      if (find(other) === to) continue;
      merged.set(other, (merged.get(other) ?? 0) + length);
    }
    merged.delete(from);
    border.set(to, merged);
    border.delete(from);
  };

  // 꼭 합칠 칸(굵은 선)을 가장 먼저 이웃에 넣는다: 가장 길게 맞닿은, 선이 아닌 칸에.
  // 다른 칸을 합치는 것보다 먼저 해야, 좁은 칸이 굵은 선 칸 안으로 들어갔다가 함께 엉뚱한 칸에 쓸려 가지 않는다.
  // 둘레가 모두 굵은 선이면 선끼리 묶어 두고 다음 바퀴에 다시 본다.
  const stroke = new Uint8Array(count + 1);
  if (options.mergeAlways) for (let id = 1; id <= count; id++) if (options.mergeAlways(id)) stroke[id] = 1;
  for (let changed = options.mergeAlways !== undefined; changed; ) {
    changed = false;
    for (let id = 1; id <= count; id++) {
      if (!stroke[id] || find(id) !== id) continue;
      let best = 0;
      let bestLength = 0;
      let bestStroke = 0;
      let bestStrokeLength = 0;
      for (const [other, length] of border.get(id) ?? []) {
        const root = find(other);
        if (root === id || keep(root)) continue;
        if (stroke[root]) {
          if (length > bestStrokeLength) {
            bestStroke = root;
            bestStrokeLength = length;
          }
        } else if (length > bestLength) {
          best = root;
          bestLength = length;
        }
      }
      const to = best || bestStroke;
      if (!to) continue;
      mergeInto(id, to);
      changed = true;
    }
  }

  const order = [...Array(count).keys()].map((k) => k + 1).sort((a, b) => size[a] - size[b]);
  for (const id of order) {
    const small = find(id);
    if ((size[small] >= options.minPixels && !thin(small)) || keep(small)) continue;
    // 이웃에 넣지 못한 굵은 선 칸(둘레에 다른 칸이 없다)은 그대로 둔다
    if (stroke[small]) continue;
    const neighbours = border.get(small);
    if (!neighbours) continue;
    let best = 0;
    let bestBorder = 0;
    let bestDistance = Infinity;
    for (const [other, length] of neighbours) {
      const root = find(other);
      if (root === small || keep(root) || stroke[root]) continue;
      const far = distance(small, root);
      if (options.maxColorDistance !== undefined && far > options.maxColorDistance) continue;
      // 맞닿은 길이가 10% 안쪽으로 비슷하면 색이 가까운 쪽을 고른다
      const similar = length >= bestBorder * 0.9 && length <= bestBorder * 1.1;
      if (length > bestBorder * 1.1 || (similar && far < bestDistance)) {
        best = root;
        bestBorder = Math.max(bestBorder, length);
        bestDistance = far;
      }
    }
    if (!best) continue;
    // 큰 칸이 부모가 된다 (번호 자리와 색은 큰 쪽을 따른다).
    // 가는 칸은 넓이가 커도 이웃에 들어간다: 부모로 남으면 합치고 또 합쳐 그림이 뭉개진다.
    const [from, to] = thin(small) || size[small] <= size[best] ? [small, best] : [best, small];
    mergeInto(from, to);
  }

  // 남은 칸에 1부터 번호를 다시 매긴다 (처음 번호 차례를 지킨다)
  const newId = new Int32Array(count + 1);
  let kept = 0;
  for (let id = 1; id <= count; id++) if (find(id) === id) newId[id] = ++kept;
  const out = new Uint16Array(ids.length);
  for (let i = 0; i < ids.length; i++) out[i] = ids[i] === 0 ? 0 : newId[find(ids[i])];
  return { ids: out, count: kept };
}

/** 칸마다 픽셀 수와 번호를 놓을 자리를 구한다. */
export function describeRegions(
  seg: Segmentation,
  width: number,
  height: number,
  darkness?: Uint8Array,
  threshold = 128,
): RegionInfo[] {
  const { ids, count } = seg;
  // 경계: 그림 가장자리, 다른 칸과 맞닿은 곳, 선
  const edge = new Uint8Array(ids.length);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const id = ids[i];
      if (
        x === 0 || y === 0 || x === width - 1 || y === height - 1 ||
        ids[i - 1] !== id || ids[i + 1] !== id || ids[i - width] !== id || ids[i + width] !== id ||
        (darkness !== undefined && darkness[i] >= threshold)
      ) {
        edge[i] = 1;
      }
    }
  }
  const dist = distanceTo(edge, width, height);
  const regions: RegionInfo[] = Array.from({ length: count }, (_, k) => ({ id: k + 1, x: 0, y: 0, clearance: -1, pixels: 0 }));
  for (let i = 0; i < ids.length; i++) {
    const id = ids[i];
    if (!id) continue;
    const r = regions[id - 1];
    r.pixels++;
    if (dist[i] > r.clearance) {
      r.clearance = dist[i];
      r.x = i % width;
      r.y = (i - r.x) / width;
    }
  }
  return regions;
}

/**
 * 번호를 놓을 자리 (칸 안의 선까지 보고 고른다). 다만 칸 안에 선이 촘촘해(판자·나뭇결·돌담 무늬)
 * 선 사이 틈이 칸 크기보다 훨씬 좁으면, 칸 경계만 보고 고른 자리와 폭을 쓴다.
 * 번호가 안쪽 선 위에 조금 걸치더라도, 큰 칸에는 칸 크기에 맞는 번호가 보이게 한다 (확대하지 않아도 보이게).
 */
export function describeLabelRegions(seg: Segmentation, width: number, height: number, darkness: Uint8Array, threshold = 128): RegionInfo[] {
  const withLines = describeRegions(seg, width, height, darkness, threshold);
  const plain = describeRegions(seg, width, height);
  return withLines.map((r, k) => {
    const p = plain[k];
    // 칸 경계만 보면 두 배 넘게 넓은 칸: 그 자리에, 칸 경계에 닿지 않게 폭의 60% 로 쓴다
    if (p.clearance > r.clearance * 2 && p.clearance * 0.6 > r.clearance) return { ...r, x: p.x, y: p.y, clearance: p.clearance * 0.6 };
    return r;
  });
}

/** 완성 예시 이미지에서 칸마다 평균 색을 구한다. 선 위의 픽셀은 빼고 계산한다. */
export function meanColors(
  seg: Segmentation,
  referenceRgba: Uint8ClampedArray | Uint8Array,
  darkness: Uint8Array,
  threshold: number,
): number[][] {
  const sums = new Float64Array(seg.count * 4);
  for (let i = 0; i < seg.ids.length; i++) {
    const id = seg.ids[i];
    if (!id || darkness[i] >= threshold / 2) continue;
    const s = (id - 1) * 4;
    sums[s] += referenceRgba[i * 4];
    sums[s + 1] += referenceRgba[i * 4 + 1];
    sums[s + 2] += referenceRgba[i * 4 + 2];
    sums[s + 3]++;
  }
  return Array.from({ length: seg.count }, (_, k) => {
    const n = sums[k * 4 + 3] || 1;
    return [sums[k * 4] / n, sums[k * 4 + 1] / n, sums[k * 4 + 2] / n];
  });
}

const sqDist = (a: number[], b: number[]) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;

/**
 * 색들을 k 개의 묶음으로 나눈다 (k-평균). 결과는 넓이가 큰 묶음부터.
 * @returns centers: 묶음의 대표 색, assignment: 색마다 속한 묶음 번호 (0..k-1)
 */
export function clusterColors(colors: number[][], weights: number[], k: number): { centers: number[][]; assignment: number[] } {
  const n = colors.length;
  k = Math.max(1, Math.min(k, n));
  // 시작점: 가장 넓은 칸의 색에서 출발해, 이미 고른 색들과 가장 먼 색을 차례로 고른다
  const centers: number[][] = [];
  let first = 0;
  for (let i = 1; i < n; i++) if (weights[i] > weights[first]) first = i;
  centers.push([...colors[first]]);
  while (centers.length < k) {
    let best = 0;
    let bestDist = -1;
    for (let i = 0; i < n; i++) {
      const d = Math.min(...centers.map((c) => sqDist(colors[i], c)));
      if (d > bestDist) {
        bestDist = d;
        best = i;
      }
    }
    centers.push([...colors[best]]);
  }

  const assignment = new Array<number>(n).fill(0);
  for (let iter = 0; iter < 20; iter++) {
    let changed = false;
    for (let i = 0; i < n; i++) {
      let best = 0;
      for (let c = 1; c < k; c++) if (sqDist(colors[i], centers[c]) < sqDist(colors[i], centers[best])) best = c;
      if (best !== assignment[i]) {
        assignment[i] = best;
        changed = true;
      }
    }
    const sums = centers.map(() => [0, 0, 0, 0]);
    for (let i = 0; i < n; i++) {
      const s = sums[assignment[i]];
      s[0] += colors[i][0] * weights[i];
      s[1] += colors[i][1] * weights[i];
      s[2] += colors[i][2] * weights[i];
      s[3] += weights[i];
    }
    sums.forEach((s, c) => {
      if (s[3] > 0) centers[c] = [s[0] / s[3], s[1] / s[3], s[2] / s[3]];
    });
    if (!changed && iter > 0) break;
  }

  // 넓이가 큰 묶음부터 번호를 매긴다
  const area = centers.map(() => 0);
  for (let i = 0; i < n; i++) area[assignment[i]] += weights[i];
  const order = centers.map((_, c) => c).sort((a, b) => area[b] - area[a]);
  const rank = new Array<number>(k);
  order.forEach((c, r) => (rank[c] = r));
  return { centers: order.map((c) => centers[c]), assignment: assignment.map((c) => rank[c]) };
}
