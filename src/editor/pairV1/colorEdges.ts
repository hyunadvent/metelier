import { clusterColors, distanceTo } from '../segment';

/**
 * 색칠본의 색 경계를 선화에 선으로 더한다.
 *
 * 받은 선화는 선이 닫혀 있지 않은 곳이 있다 (나무 밑동이 열려 눈밭과 이어지거나, 산의 밝은 면과 어두운 면 사이에
 * 선이 없다). 선으로만 칸을 나누면 그런 곳이 한 칸이 되어 한 가지 색으로 칠해진다.
 * 색칠본에서 색이 확연히 바뀌는 곳에 가는 선을 그려 넣으면, 그 뒤의 칸 나누기가 색칠본대로 칸을 나눈다.
 *
 * - 색칠본 색을 몇 가지로 묶고(clusterColors), 둘레의 흔한 색으로 다듬어(잡티 제거) 같은 색끼리 덩어리를 만든다.
 * - 두 덩어리가 모두 충분히 크고, 색이 서로 충분히 다를 때만 그 경계에 선을 긋는다 (그라데이션·잡티는 무시).
 * - 원래 선 위나 선 바로 옆은 건드리지 않는다.
 * - 선화의 선 가까이에 있는 색칠본의 어두운 픽셀은 색으로 보지 않는다 (outlineReach). 색칠본이 선화의 선을 굵게 덧그린 것이라,
 *   그 가장자리에 선을 그으면 선 옆에 어두운 띠 모양의 칸이 생긴다. 그 자리는 둘레의 색으로 채워 본다.
 *
 * DOM 과 무관하다.
 */
export interface ColorEdgeOptions {
  /** 선으로 보는 어두운 정도 (0~255) */
  threshold: number;
  /** 색칠본 색을 몇 가지로 묶을지 */
  colors: number;
  /** 이보다 작은 덩어리의 경계는 긋지 않는다 (픽셀) */
  minPixels: number;
  /** 두 덩어리 색의 거리(RGB)가 이보다 가까우면 긋지 않는다 */
  minDistance: number;
  /** 새로 긋는 선의 굵기 (픽셀) */
  lineWidth: number;
  /** 잡티를 다듬을 때 보는 둘레의 반지름 (픽셀). 없으면 2 (5x5) */
  smoothRadius?: number;
  /** 선화의 선에서 이 거리(픽셀) 안에 있는 색칠본의 어두운 픽셀은 굵게 그린 선으로 보고 색 경계를 찾지 않는다. 없으면 0 (쓰지 않는다) */
  outlineReach?: number;
}

export interface ColorEdgeResult {
  /** 원래 선에 색 경계 선을 더한 어두운 정도 */
  darkness: Uint8Array;
  /** 새로 그은 선 픽셀 수 */
  added: number;
}

const LINE = 255;

/** 색칠본에서 선을 그린 색인가: 어둡다. 검정뿐 아니라 짙은 갈색·남색으로 선을 그린 색칠본도 있어 색조는 보지 않는다 */
const isInk = (r: number, g: number, b: number) => 0.299 * r + 0.587 * g + 0.114 * b < 70;

export function addColorEdges(darkness: Uint8Array, colored: Uint8ClampedArray | Uint8Array, width: number, height: number, options: ColorEdgeOptions): ColorEdgeResult {
  const n = width * height;
  // 칸 나누기와 같은 기준으로 선을 본다. 더 엄하게(옅은 선 가장자리까지 선으로) 보면, 칸 나누기는 그 가장자리를
  // 지나다니는데 여기서는 건너뛰어, 새 선과 원래 선 끝 사이에 틈이 남아 색이 샌다
  const isLine = (i: number) => darkness[i] >= options.threshold;

  // 1. 색칠본 색을 몇 가지로 묶는다 (선 위는 빼고 골고루 뽑아서)
  const sample: number[][] = [];
  const step = Math.max(1, Math.floor(n / 60000));
  for (let i = 0; i < n; i += step) if (!isLine(i)) sample.push([colored[i * 4], colored[i * 4 + 1], colored[i * 4 + 2]]);
  const { centers } = clusterColors(sample, sample.map(() => 1), Math.min(options.colors, Math.max(1, sample.length)));
  const k = centers.length;
  let cls = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    if (isLine(i)) {
      cls[i] = LINE;
      continue;
    }
    const r = colored[i * 4];
    const g = colored[i * 4 + 1];
    const b = colored[i * 4 + 2];
    let best = 0;
    let bestD = Infinity;
    for (let c = 0; c < k; c++) {
      const d = (r - centers[c][0]) ** 2 + (g - centers[c][1]) ** 2 + (b - centers[c][2]) ** 2;
      if (d < bestD) {
        bestD = d;
        best = c;
      }
    }
    cls[i] = best;
  }

  // 2. 둘레(기본 5x5)의 가장 흔한 색으로 다듬는다: 잡티와 들쭉날쭉한 경계를 없앤다
  const sr = Math.max(1, options.smoothRadius ?? 2);
  const smooth = new Uint8Array(n);
  const counts = new Uint16Array(k);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      if (cls[i] === LINE) {
        smooth[i] = LINE;
        continue;
      }
      counts.fill(0);
      for (let dy = -sr; dy <= sr; dy++) {
        const yy = y + dy;
        if (yy < 0 || yy >= height) continue;
        for (let dx = -sr; dx <= sr; dx++) {
          const xx = x + dx;
          if (xx < 0 || xx >= width) continue;
          const c = cls[yy * width + xx];
          if (c !== LINE) counts[c]++;
        }
      }
      let best = cls[i];
      for (let c = 0; c < k; c++) if (counts[c] > counts[best]) best = c;
      smooth[i] = best;
    }
  }
  cls = smooth;

  // 3. 같은 색끼리 이어진 덩어리 (선이 가르면 다른 덩어리)
  const parent = new Int32Array(n);
  for (let i = 0; i < n; i++) parent[i] = i;
  const find = (a: number): number => {
    while (parent[a] !== a) {
      parent[a] = parent[parent[a]];
      a = parent[a];
    }
    return a;
  };
  const join = (a: number, b: number) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent[ra] = rb;
  };
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      if (cls[i] === LINE) continue;
      if (x + 1 < width && cls[i + 1] === cls[i]) join(i, i + 1);
      if (y + 1 < height && cls[i + width] === cls[i]) join(i, i + width);
    }
  }
  const size = new Int32Array(n);
  for (let i = 0; i < n; i++) if (cls[i] !== LINE) size[find(i)]++;

  // 작은 덩어리(두 색 사이의 중간 색 띠, 잡티)는 둘레의 큰 덩어리 색으로 채운다.
  // 띠를 그대로 두면 큰 덩어리끼리 맞닿지 않아 그 사이에 선을 긋지 못한다.
  const small = new Uint8Array(n);
  const queue = new Int32Array(n);
  let head = 0;
  let tail = 0;
  // 선 가까이의 검은 픽셀(굵게 덧그린 선)도 같은 방법으로 둘레의 색으로 채운다
  // 굵게 덧그린 선: 선화의 선 가까이에 있고(reach), 폭이 좁은(반지름 reach/2 의 원이 들어가지 않는) 어두운 곳.
  // 넓게 칠한 어두운 면은 선 옆이라도 색으로 남긴다.
  const reach = options.outlineReach ?? 0;
  let toLine: Float32Array | null = null;
  let toWide: Float32Array | null = null;
  if (reach > 0) {
    const lineMask = new Uint8Array(n);
    const paper = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      if (isLine(i)) lineMask[i] = 1;
      if (!isInk(colored[i * 4], colored[i * 4 + 1], colored[i * 4 + 2])) paper[i] = 1;
    }
    toLine = distanceTo(lineMask, width, height);
    const depth = distanceTo(paper, width, height);
    const wide = new Uint8Array(n);
    for (let i = 0; i < n; i++) if (depth[i] > reach / 2) wide[i] = 1;
    toWide = distanceTo(wide, width, height);
  }
  for (let i = 0; i < n; i++) {
    if (cls[i] === LINE) continue;
    const thick = toLine !== null && toWide !== null && toLine[i] <= reach && toWide[i] > reach / 2 && isInk(colored[i * 4], colored[i * 4 + 1], colored[i * 4 + 2]);
    if (thick || size[find(i)] < options.minPixels) small[i] = 1;
    else queue[tail++] = i;
  }
  while (head < tail) {
    const i = queue[head++];
    const x = i % width;
    const grow = (j: number) => {
      if (!small[j]) return;
      small[j] = 0;
      cls[j] = cls[i];
      queue[tail++] = j;
    };
    if (x > 0) grow(i - 1);
    if (x + 1 < width) grow(i + 1);
    if (i >= width) grow(i - width);
    if (i + width < n) grow(i + width);
  }

  // 4. 색이 확연히 다른 두 덩어리의 경계에 표시한다
  const minSq = options.minDistance ** 2;
  const far = (a: number, b: number) => {
    const ca = centers[a];
    const cb = centers[b];
    return (ca[0] - cb[0]) ** 2 + (ca[1] - cb[1]) ** 2 + (ca[2] - cb[2]) ** 2 >= minSq;
  };
  const edge = new Uint8Array(n);
  const check = (i: number, j: number) => {
    if (cls[i] === LINE || cls[j] === LINE || cls[i] === cls[j]) return;
    // 큰 덩어리에 닿지 못한 작은 덩어리(선으로 둘러싸인 잡티)는 그대로 둔다
    if (small[i] || small[j]) return;
    if (!far(cls[i], cls[j])) return;
    edge[i] = 1;
  };
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      if (x + 1 < width) check(i, i + 1);
      if (y + 1 < height) check(i, i + width);
    }
  }

  // 5. 표시한 곳을 선 굵기만큼 넓혀 선으로 긋는다
  const out = Uint8Array.from(darkness);
  const r = Math.max(0, Math.floor((options.lineWidth - 1) / 2));
  let added = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!edge[y * width + x]) continue;
      for (let dy = -r; dy <= r; dy++) {
        const yy = y + dy;
        if (yy < 0 || yy >= height) continue;
        for (let dx = -r; dx <= r; dx++) {
          const xx = x + dx;
          if (xx < 0 || xx >= width) continue;
          const j = yy * width + xx;
          if (out[j] < 230) {
            out[j] = 230;
            added++;
          }
        }
      }
    }
  }
  return { darkness: out, added };
}
