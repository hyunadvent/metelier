import type { PaletteEntry } from '../../coloring/painting';
import { labelFit, rgbToHex, type EditorPainting } from '../exportPainting';
import { clusterColors, describeLabelRegions, describeRegions, distanceTo } from '../segment';

/**
 * 색칠본 한 장으로 색칠 그림을 만든다 (두 번째 방식). 선화는 쓰지 않는다.
 *
 * 1. 색칠본의 진한 테두리를 선으로 삼는다. 넓게 칠한 어두운 면은 선이 아니라 칠하는 칸이다.
 * 2. 색을 기준으로 칸을 나눈다. 테두리가 없어도 색이 다르면 다른 칸이고, 그 경계에 얇은 선을 긋는다.
 * 3. 500% 로 확대해도 번호가 들어가지 않는 칸은, 같은 색(같은 물감)의 칸이 붙어 있으면 그 칸에 합친다.
 * 4. 붙어 있는 같은 색 칸이 없으면 작아도 한 칸으로 남고 제 색을 가진다.
 *
 * 값은 모두 긴 쪽 2048 픽셀 그림 기준이다. 그림 크기에 맞춰 길이는 비례로, 넓이는 제곱으로 바꿔 쓴다.
 * DOM 과 무관하다.
 */
export interface ColorBuildSettings {
  /** 이보다 어두운(밝기 0~255) 픽셀을 테두리 색으로 본다 */
  inkLuma: number;
  /** 이보다 어둡고(밝기) 양옆보다 inkContrast 넘게 어두운 가는 줄도 테두리로 본다 */
  inkSoftLuma: number;
  inkContrast: number;
  /** 가는 줄로 보는 굵기의 절반 (길이): 이보다 굵은 어두운 띠는 밝기(inkLuma)로만 테두리인지 본다 */
  inkThinWidth: number;
  /** 어두운 곳의 폭(반지름)이 이보다 넓으면 선이 아니라 칠하는 면으로 본다 (길이) */
  inkHalfWidth: number;
  /**
   * 어두운 곳의 폭이 이 그림의 가장 굵은 테두리의 이 배수보다 넓어야 면으로 본다.
   * 테두리 두세 줄이 만나는 곳은 테두리보다 1.2~1.4배 넓다: 그런 곳이 칸이 되지 않게 그보다 크게 잡는다
   */
  inkWideRatio: number;
  /** 가장 굵은 테두리는 보통 굵기의 이 배수를 넘지 않는다고 본다 (그보다 굵은 어두운 곳은 칠한 면) */
  inkSpread: number;
  /** 어두운 픽셀이라도 색이 이 그림의 테두리 색에서 이 거리(RGB) 넘게 멀면 테두리가 아니라 어두운 색으로 칠한 곳으로 본다 */
  inkColorDistance: number;
  /** 색이 테두리 색에서 이 거리(RGB) 안인 덩어리는 번호가 들어가지 않으면 칸이 아니라 테두리로 본다 */
  inkSameDistance: number;
  /** 테두리에서 이 거리 안의 픽셀 가운데 둘레보다 어두운 것은 테두리가 번진 자리로 본다 (길이) */
  fringeWidth: number;
  /** 번진 자리로 보는 어두운 정도: 둘레(fringeWidth 안)의 가장 밝은 값보다 이만큼 넘게 어둡다 (밝기) */
  fringeContrast: number;
  /** 어두운 면의 가장자리에서 이 거리 안에 남은 어두운 조각은 선이 아니라 그 면에 넣는다 (길이) */
  faceRim: number;
  /** 어두운 면에 붙은 테두리 조각의 넓이가 (면으로 보는 반지름 × 이 값)² 보다 작으면 선이 아니라 그 면에 넣는다 */
  facePieceRatio: number;
  /** 칸 경계를 다듬을 때 보는 둘레의 반지름 (길이). 색 덩어리의 경계는 픽셀 잡음을 따라 울퉁불퉁하다 */
  borderSmooth: number;
  /** 색칠본 색을 처음에 몇 가지로 묶을지 (넉넉히 잡고, 비슷한 이웃은 joinDistance 로 다시 합친다) */
  colors: number;
  /** 잡티를 다듬을 때 보는 둘레의 반지름 (길이) */
  smoothRadius: number;
  /** 이보다 작은 색 덩어리는 잡티로 보고 둘레에 흡수시킨다 (넓이) */
  minArea: number;
  /** 폭(반지름)이 이보다 좁은 색 덩어리는 두 색 사이의 번진 띠로 보고 둘레에 흡수시킨다 (길이) */
  minHalfWidth: number;
  /** 맞닿은 두 덩어리의 색이 이 거리(RGB) 안이면 한 칸으로 본다 (같은 색의 얼룩·그라데이션) */
  joinDistance: number;
  /** 이 거리(RGB) 안의 색은 한 물감(같은 번호)으로 묶는다 */
  paintDistance: number;
  /** 번호가 들어가지 않는 작은 칸은 물감 색이 이 거리(RGB) 안인 이웃도 같은 색으로 보고 합친다 */
  smallDistance: number;
  /** 번호가 들어가지 않는 칸이 테두리를 따라 붙은 띠(테두리에서 fringeWidth 의 두 배 안)이면 이 거리(RGB) 안의 이웃까지 같은 색으로 본다 */
  rimDistance: number;
  /** 색 경계에 긋는 선의 가장 가는 굵기 (길이). 그림에 테두리가 있으면 그 가운데 가장 가는 테두리의 굵기로 긋는다 */
  lineWidth: number;
  /** 번호가 들어가는지 볼 때의 확대 배율 (5 = 500%) */
  labelZoom: number;
  /** 번호가 들어가는지 볼 때의 화면 폭 (CSS 픽셀: 좁은 휴대폰 기준) */
  labelScreen: number;
  /** 화면에서 읽히는 번호 글자 크기 (CSS 픽셀: 색칠 화면의 LABEL_SCREEN_PX 와 같다) */
  labelPx: number;
}

export const REFERENCE_SIZE = 2048;

export const DEFAULT_COLOR_BUILD: ColorBuildSettings = {
  inkLuma: 64,
  inkSoftLuma: 110,
  inkContrast: 35,
  inkThinWidth: 6,
  inkHalfWidth: 7,
  inkWideRatio: 1.6,
  inkSpread: 3,
  inkColorDistance: 70,
  inkSameDistance: 35,
  fringeWidth: 4,
  fringeContrast: 16,
  faceRim: 3,
  facePieceRatio: 3,
  borderSmooth: 3,
  colors: 48,
  smoothRadius: 1,
  minArea: 60,
  minHalfWidth: 1.5,
  joinDistance: 16,
  paintDistance: 16,
  smallDistance: 32,
  rimDistance: 48,
  lineWidth: 2,
  labelZoom: 5,
  labelScreen: 360,
  labelPx: 13,
};

/** 선으로 보는 어두운 정도 (그림 패키지의 선 그림 기준) */
export const LINE_THRESHOLD = 110;
/** 색칠본 색과 이보다 먼(RGB 거리) 픽셀을 "다르다" 로 센다 */
export const MISMATCH_DISTANCE = 40;

export function scaledColorSettings(settings: ColorBuildSettings, width: number, height: number): ColorBuildSettings {
  const k = Math.max(width, height) / REFERENCE_SIZE;
  return {
    ...settings,
    inkHalfWidth: settings.inkHalfWidth * k,
    inkThinWidth: Math.max(1, Math.round(settings.inkThinWidth * k)),
    fringeWidth: Math.max(1, Math.round(settings.fringeWidth * k)),
    faceRim: settings.faceRim * k,
    borderSmooth: Math.max(1, Math.round(settings.borderSmooth * k)),
    smoothRadius: Math.max(1, Math.round(settings.smoothRadius * k)),
    minArea: Math.max(1, Math.round(settings.minArea * k * k)),
    minHalfWidth: settings.minHalfWidth * k,
    lineWidth: Math.max(1, Math.round(settings.lineWidth * k)),
  };
}

/**
 * 번호가 칸에 들어가는가: 좁은 휴대폰 화면에 그림을 꽉 채우고 labelZoom 배로 확대했을 때,
 * 읽히는 크기의 번호가 칸의 한도(labelFit) 안에 들어오는가. 색칠 화면이 번호를 보여 주는 조건과 같다.
 * @param clearance 칸 안에 그릴 수 있는 가장 큰 원의 반지름 (그림 픽셀)
 */
export function numberFits(clearance: number, digits: number, width: number, height: number, settings: ColorBuildSettings = DEFAULT_COLOR_BUILD): boolean {
  const scale = (settings.labelScreen / Math.max(width, height)) * settings.labelZoom;
  return settings.labelPx / scale <= labelFit(clearance, digits);
}

export interface ColorBuildResult {
  /** 그림 패키지로 내보낼 내용 (id·title 은 부르는 쪽이 채운다) */
  painting: Omit<EditorPainting, 'id' | 'title'>;
  cells: number;
  paints: number;
  /** 번호가 들어가지 않는데 붙어 있는 같은 색 칸이 없어 그대로 남은 칸 수 */
  smallCells: number;
  /** 색 경계에 새로 그은 선의 굵기 (픽셀) */
  addedLineWidth: number;
  /** 색칠본과 색이 다른 픽셀 비율 (%). 선은 세지 않는다 */
  mismatch: number;
}

const LINE = 255;

class Union {
  readonly parent: Int32Array;
  constructor(n: number) {
    this.parent = new Int32Array(n);
    for (let i = 0; i < n; i++) this.parent[i] = i;
  }
  find(a: number): number {
    const p = this.parent;
    while (p[a] !== a) {
      p[a] = p[p[a]];
      a = p[a];
    }
    return a;
  }
}

/**
 * 둘레의 밝기로 메운 밝기: 반지름 r 안의 가장 밝은 값을 구한 뒤(넓히기), 다시 반지름 r 안의 가장 어두운 값(좁히기).
 * 폭이 2r 보다 좁은 어두운 줄은 메워져 둘레의 밝기가 되고, 넓은 어두운 면은 그대로 남는다.
 */
function closing(values: Uint8Array, width: number, height: number, r: number): Uint8Array {
  return extreme(extreme(values, width, height, r, true), width, height, r, false);
}

/** 반지름 r (네모) 안의 가장 밝은 값(max) 또는 가장 어두운 값 */
function extreme(src: Uint8Array, width: number, height: number, r: number, max: boolean): Uint8Array {
  {
    const tmp = new Uint8Array(src.length);
    const out = new Uint8Array(src.length);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        let v = src[y * width + x];
        const x0 = Math.max(0, x - r);
        const x1 = Math.min(width - 1, x + r);
        for (let xx = x0; xx <= x1; xx++) {
          const w = src[y * width + xx];
          if (max ? w > v : w < v) v = w;
        }
        tmp[y * width + x] = v;
      }
    }
    for (let y = 0; y < height; y++) {
      const y0 = Math.max(0, y - r);
      const y1 = Math.min(height - 1, y + r);
      for (let x = 0; x < width; x++) {
        let v = tmp[y * width + x];
        for (let yy = y0; yy <= y1; yy++) {
          const w = tmp[yy * width + x];
          if (max ? w > v : w < v) v = w;
        }
        out[y * width + x] = v;
      }
    }
    return out;
  }
}

/** 채널마다 가운데 값 */
function median(hist: Uint32Array, offset: number, n: number): number[] {
  return [0, 1, 2].map((c) => {
    let seen = 0;
    let v = 0;
    while (v < 255 && seen + hist[offset + c * 256 + v] <= n / 2) seen += hist[offset + c * 256 + v++];
    return v;
  });
}

/** 같은 라벨끼리 이어진 덩어리 (상하좌우). 0 인 곳은 건너뛴다. @returns 픽셀마다 덩어리 번호 (1..count, 0 은 그대로 0) */
function components(label: Uint8Array | Int32Array, width: number, height: number): { comp: Int32Array; count: number } {
  const n = width * height;
  const comp = new Int32Array(n);
  const stack = new Int32Array(n);
  let count = 0;
  for (let start = 0; start < n; start++) {
    if (comp[start] || label[start] === LINE) continue;
    const l = label[start];
    count++;
    let top = 0;
    stack[top++] = start;
    comp[start] = count;
    while (top > 0) {
      const i = stack[--top];
      const x = i % width;
      if (x > 0 && !comp[i - 1] && label[i - 1] === l) {
        comp[i - 1] = count;
        stack[top++] = i - 1;
      }
      if (x + 1 < width && !comp[i + 1] && label[i + 1] === l) {
        comp[i + 1] = count;
        stack[top++] = i + 1;
      }
      if (i >= width && !comp[i - width] && label[i - width] === l) {
        comp[i - width] = count;
        stack[top++] = i - width;
      }
      if (i + width < n && !comp[i + width] && label[i + width] === l) {
        comp[i + width] = count;
        stack[top++] = i + width;
      }
    }
  }
  return { comp, count };
}

/** 값이 0 인 픽셀을 가장 가까운 양수 픽셀의 값으로 채운다 (상하좌우로 번져 나간다). 음수인 픽셀은 벽이다 */
function spread(values: Int32Array, width: number): void {
  const n = values.length;
  const queue = new Int32Array(n);
  let head = 0;
  let tail = 0;
  for (let i = 0; i < n; i++) if (values[i] > 0) queue[tail++] = i;
  while (head < tail) {
    const i = queue[head++];
    const x = i % width;
    const v = values[i];
    if (x > 0 && !values[i - 1]) {
      values[i - 1] = v;
      queue[tail++] = i - 1;
    }
    if (x + 1 < width && !values[i + 1]) {
      values[i + 1] = v;
      queue[tail++] = i + 1;
    }
    if (i >= width && !values[i - width]) {
      values[i - width] = v;
      queue[tail++] = i - width;
    }
    if (i + width < n && !values[i + width]) {
      values[i + width] = v;
      queue[tail++] = i + width;
    }
  }
}

/**
 * @param colored 색칠본 RGBA
 */
export function buildFromColored(colored: Uint8ClampedArray | Uint8Array, width: number, height: number, settings: ColorBuildSettings = DEFAULT_COLOR_BUILD): ColorBuildResult {
  const s = scaledColorSettings(settings, width, height);
  const n = width * height;

  // 1. 테두리: 어둡고 좁은 곳. 어두워도 넓은 곳(반지름 inkHalfWidth 의 원이 들어가는 곳)은 칠하는 면이다
  const luma = new Uint8Array(n);
  const light = new Uint8Array(n);
  for (let i = 0; i < n; i++) luma[i] = Math.round(0.299 * colored[i * 4] + 0.587 * colored[i * 4 + 1] + 0.114 * colored[i * 4 + 2]);
  // 가는 선은 번져서 아주 어둡지는 않다 (회색빛 선, 색 위에 겹친 옅은 선). 그런 선도 테두리다:
  // 양옆보다 뚜렷이 어두운 가는 줄 (둘레의 밝기로 메웠을 때보다 inkContrast 넘게 어둡고, 밝기가 inkSoftLuma 아래).
  // 넓게 칠한 어두운 색은 한쪽만 밝으므로 여기에 걸리지 않는다
  const around = closing(luma, width, height, s.inkThinWidth);
  for (let i = 0; i < n; i++) {
    const ink = luma[i] < s.inkLuma || (luma[i] < s.inkSoftLuma && around[i] - luma[i] >= s.inkContrast);
    if (!ink) light[i] = 1;
  }
  // 어두운 색으로 칠한 좁은 곳 (짙은 초록 잎처럼) 은 테두리가 아니다: 이 그림의 테두리 색 (가는 선들의 가운데 줄 색) 과 다른 색이고,
  // 테두리 가장자리의 번진 한두 줄이 아니라 폭이 있는 덩어리면 칠하는 곳으로 돌린다
  let inkTone: number[] | null = null;
  {
    const first = distanceTo(light, width, height);
    const ridges: number[] = [];
    for (let y = 1; y < height - 1; y++) {
      for (let x = 1; x < width - 1; x++) {
        const i = y * width + x;
        const d = first[i];
        // 테두리 색은 진한 선에서만 잰다: 옅게 번진 가는 선의 색은 바탕색이 섞여 있어 테두리 색이 아니다
        if (light[i] || luma[i] >= s.inkLuma || d < first[i - 1] || d < first[i + 1] || d < first[i - width] || d < first[i + width]) continue;
        ridges.push(i);
      }
    }
    if (ridges.length > 0) {
      const depths = ridges.map((i) => first[i]).sort((a, b) => a - b);
      const typical = depths[depths.length >> 1];
      const hist = new Uint32Array(768);
      let count = 0;
      for (const i of ridges) {
        if (first[i] > typical) continue;
        hist[colored[i * 4]]++;
        hist[256 + colored[i * 4 + 1]]++;
        hist[512 + colored[i * 4 + 2]]++;
        count++;
      }
      const inkColor = median(hist, 0, count);
      inkTone = inkColor;
      // 테두리보다 어두운 픽셀은 색이 달라 보여도 테두리다 (칠한 색은 테두리보다 밝다)
      const inkLevel = 0.299 * inkColor[0] + 0.587 * inkColor[1] + 0.114 * inkColor[2];
      const other = new Uint8Array(n).fill(LINE);
      const notOther = new Uint8Array(n);
      for (let i = 0; i < n; i++) {
        if (!light[i] && luma[i] < s.inkLuma && luma[i] > inkLevel && Math.hypot(colored[i * 4] - inkColor[0], colored[i * 4 + 1] - inkColor[1], colored[i * 4 + 2] - inkColor[2]) > s.inkColorDistance) other[i] = 1;
        else notOther[i] = 1;
      }
      const inside = distanceTo(notOther, width, height);
      // 폭이 있는 곳만 (가운데에서 reach 만큼 되돌려 넓힌 곳): 테두리 가장자리의 번진 한두 줄은 그대로 테두리다
      const reach = s.minHalfWidth * 2;
      const core = new Uint8Array(n);
      let anyCore = false;
      for (let i = 0; i < n; i++) {
        if (other[i] === 1 && inside[i] >= reach) {
          core[i] = 1;
          anyCore = true;
        }
      }
      if (anyCore) {
        const toCore = distanceTo(core, width, height);
        for (let i = 0; i < n; i++) if (other[i] === 1 && toCore[i] <= reach) light[i] = 1;
      }
    }
  }
  const depth = distanceTo(light, width, height);
  // 그림마다 테두리 굵기가 다르다: 이 그림의 테두리 굵기를 재서, 그보다 훨씬 넓은 곳만 면으로 본다.
  // 선의 가운데 줄(둘레보다 깊은 픽셀)에서 잰 깊이가 그 선의 반지름이다. 가운데 줄은 선의 길이만큼만 있으므로,
  // 검게 칠한 넓은 면이 있어도 가운데 값은 길게 이어진 테두리의 굵기를 따른다
  const depthHist = new Uint32Array(512);
  let ridge = 0;
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const i = y * width + x;
      const d = depth[i];
      if (light[i] || d < depth[i - 1] || d < depth[i + 1] || d < depth[i - width] || d < depth[i + width]) continue;
      depthHist[Math.min(511, Math.round(d * 4))]++;
      ridge++;
    }
  }
  // 한 그림에 가는 선과 굵은 테두리가 섞여 있다: 가장 굵은 테두리(가운데 줄의 위쪽 2% 를 뺀 가장 큰 반지름)를 기준으로 삼는다.
  // 보통 굵기를 기준으로 하면 굵은 테두리가 서로 만나는 곳(조금 더 넓다)이 면으로 잡혀 검은 칸이 된다
  let thickest = 0;
  for (let b = 0, seen = 0; b < 512; b++) {
    seen += depthHist[b];
    if (seen >= ridge * 0.98) {
      thickest = b / 4;
      break;
    }
  }
  // 가장 가는 테두리: 가운데 줄의 아래쪽 5% 를 뺀 가장 작은 반지름 (선의 끝과 잡티는 더 가늘게 재어지므로 뺀다).
  // 색 경계에 새로 긋는 선은 이 굵기로 그린다: 그림에 원래 있던 선과 어울린다
  let thinnest = 0;
  for (let b = 0, seen = 0; b < 512 && ridge > 0; b++) {
    seen += depthHist[b];
    if (seen > ridge * 0.05) {
      thinnest = b / 4;
      break;
    }
  }
  const addedWidth = Math.max(s.lineWidth, Math.round(thinnest * 2 - 1));
  // 어두운 색으로 칠한 좁은 칸이 많으면 (짙은 남색 잎처럼) 그 칸의 가운데 줄이 위쪽 2% 를 넘겨 "가장 굵은 테두리" 로 잡힌다.
  // 한 그림의 테두리는 보통 굵기(가운데 값)의 inkSpread 배를 넘지 않는다고 보고, 그보다 굵게 재어지면 그만큼으로 낮춘다
  let typical = 0;
  for (let b = 0, seen = 0; b < 512 && ridge > 0; b++) {
    seen += depthHist[b];
    if (seen >= ridge * 0.5) {
      typical = b / 4;
      break;
    }
  }
  const faceHalfWidth = Math.max(s.inkHalfWidth, Math.min(thickest, typical * s.inkSpread) * s.inkWideRatio);
  const wide = new Uint8Array(n);
  let anyWide = false;
  for (let i = 0; i < n; i++) {
    if (depth[i] > faceHalfWidth) {
      wide[i] = 1;
      anyWide = true;
    }
  }
  const toWide = anyWide ? distanceTo(wide, width, height) : null;
  const line = new Uint8Array(n);
  // 면은 넓은 곳에서 faceHalfWidth 만큼 되돌려 넓힌 곳이다. 면의 가장자리에 남는 얇은 조각(굴곡진 곳의 초승달 모양)까지
  // 면에 넣는다 (faceRim): 그대로 두면 면 둘레에 굵기가 들쭉날쭉한 선으로 남는다
  for (let i = 0; i < n; i++) if (!light[i] && (toWide === null || toWide[i] > faceHalfWidth + s.faceRim)) line[i] = 1;

  // 면에 붙어 있는 작은 테두리 조각은 그 면의 일부다 (눈동자의 반짝이와 눈 가장자리 사이처럼 검은 곳이 가늘게 이어진 자리).
  // 선으로 두면 그 면을 칠해도 그 자리만 선 색으로 남아 덜 칠한 것처럼 보인다. 길게 이어진 테두리는 조각이 크므로 선으로 남는다
  if (anyWide) {
    const lineLabel = new Uint8Array(n).fill(LINE);
    for (let i = 0; i < n; i++) if (line[i]) lineLabel[i] = 1;
    const pieces = components(lineLabel, width, height);
    const pieceSize = new Int32Array(pieces.count + 1);
    const isFace = (j: number) => !light[j] && !line[j];
    // 조각이 붙어 있는 면과 색이 같아야 그 면의 일부다. 색이 다르면 (짙은 남색 면 사이를 지나는 검은 테두리처럼)
    // 면과 면을 가르는 테두리이므로 선으로 둔다
    const faceLabel = new Uint8Array(n).fill(LINE);
    for (let i = 0; i < n; i++) if (isFace(i)) faceLabel[i] = 1;
    const faces = components(faceLabel, width, height);
    const pieceSum = new Float64Array((pieces.count + 1) * 3);
    const faceSum = new Float64Array((faces.count + 1) * 4);
    const touching = new Map<number, Set<number>>();
    for (let i = 0; i < n; i++) {
      const fc = faces.comp[i];
      if (fc) {
        for (let k2 = 0; k2 < 3; k2++) faceSum[fc * 4 + k2] += colored[i * 4 + k2];
        faceSum[fc * 4 + 3]++;
      }
      const c = pieces.comp[i];
      if (!c) continue;
      pieceSize[c]++;
      for (let k2 = 0; k2 < 3; k2++) pieceSum[c * 3 + k2] += colored[i * 4 + k2];
      const x = i % width;
      for (const j of [x > 0 ? i - 1 : -1, x + 1 < width ? i + 1 : -1, i - width, i + width]) {
        if (j < 0 || j >= n || !faces.comp[j]) continue;
        let set = touching.get(c);
        if (!set) touching.set(c, (set = new Set()));
        set.add(faces.comp[j]);
      }
    }
    const limit = (faceHalfWidth * s.facePieceRatio) ** 2;
    const rejoin = new Uint8Array(pieces.count + 1);
    for (const [c, set] of touching) {
      if (pieceSize[c] >= limit) continue;
      for (const fc of set) {
        const d = Math.hypot(pieceSum[c * 3] / pieceSize[c] - faceSum[fc * 4] / faceSum[fc * 4 + 3], pieceSum[c * 3 + 1] / pieceSize[c] - faceSum[fc * 4 + 1] / faceSum[fc * 4 + 3], pieceSum[c * 3 + 2] / pieceSize[c] - faceSum[fc * 4 + 2] / faceSum[fc * 4 + 3]);
        if (d <= s.joinDistance) rejoin[c] = 1;
      }
    }
    for (let i = 0; i < n; i++) if (rejoin[pieces.comp[i]]) line[i] = 0;
  }

  // 2. 색을 넉넉한 가짓수로 묶고, 둘레의 흔한 색으로 다듬는다
  const sample: number[][] = [];
  const step = Math.max(1, Math.floor(n / 60000));
  for (let i = 0; i < n; i += step) if (!line[i]) sample.push([colored[i * 4], colored[i * 4 + 1], colored[i * 4 + 2]]);
  if (sample.length === 0) return emptyResult(width, height);
  const { centers } = clusterColors(sample, sample.map(() => 1), Math.min(s.colors, 200, sample.length));
  const k = centers.length;
  const lut = new Int16Array(1 << 18).fill(-1);
  let cls = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    if (line[i]) {
      cls[i] = LINE;
      continue;
    }
    const r = colored[i * 4];
    const g = colored[i * 4 + 1];
    const b = colored[i * 4 + 2];
    const key = ((r >> 2) << 12) | ((g >> 2) << 6) | (b >> 2);
    let best = lut[key];
    if (best < 0) {
      let bestD = Infinity;
      for (let c = 0; c < k; c++) {
        const d = (r - centers[c][0]) ** 2 + (g - centers[c][1]) ** 2 + (b - centers[c][2]) ** 2;
        if (d < bestD) {
          bestD = d;
          best = c;
        }
      }
      lut[key] = best;
    }
    cls[i] = best;
  }
  const smooth = new Uint8Array(n);
  const votes = new Uint16Array(k);
  const sr = s.smoothRadius;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      if (cls[i] === LINE) {
        smooth[i] = LINE;
        continue;
      }
      votes.fill(0);
      for (let dy = -sr; dy <= sr; dy++) {
        const yy = y + dy;
        if (yy < 0 || yy >= height) continue;
        for (let dx = -sr; dx <= sr; dx++) {
          const xx = x + dx;
          if (xx < 0 || xx >= width) continue;
          const c = cls[yy * width + xx];
          if (c !== LINE) votes[c]++;
        }
      }
      let best = cls[i];
      for (let c = 0; c < k; c++) if (votes[c] > votes[best]) best = c;
      smooth[i] = best;
    }
  }
  cls = smooth;

  // 테두리가 번진 자리 (테두리 바로 옆의, 둘레보다 어두운 픽셀) 는 제 색이 아니다: 덩어리로 세지 않고 둘레의 덩어리가 나눠 갖는다.
  // 그대로 두면 가는 선을 따라 회색 띠가 칸이 되어 들쭉날쭉한 선이 생긴다
  const blur = new Uint8Array(n);
  const toInk = distanceTo(line, width, height);
  {
    // 둘레의 가장 밝은 값은 테두리를 넘지 않고 닿는 곳에서만 찾는다: 가는 선 건너편의 밝은 칸 때문에
    // 어두운 색의 좁은 칸이 통째로 번진 자리로 잡히지 않는다
    let bright = luma.slice();
    for (let round = 0; round < s.fringeWidth; round++) {
      const next = bright.slice();
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const i = y * width + x;
          if (line[i]) continue;
          let v = bright[i];
          if (x > 0 && !line[i - 1] && bright[i - 1] > v) v = bright[i - 1];
          if (x + 1 < width && !line[i + 1] && bright[i + 1] > v) v = bright[i + 1];
          if (y > 0 && !line[i - width] && bright[i - width] > v) v = bright[i - width];
          if (y + 1 < height && !line[i + width] && bright[i + width] > v) v = bright[i + width];
          next[i] = v;
        }
      }
      bright = next;
    }
    for (let i = 0; i < n; i++) {
      if (cls[i] !== LINE && toInk[i] <= s.fringeWidth && bright[i] - luma[i] >= s.fringeContrast) {
        blur[i] = 1;
        cls[i] = LINE;
      }
    }
  }

  // 3. 같은 색끼리 이어진 덩어리. 잡티(작은 덩어리)와 번진 띠(좁은 덩어리)는 둘레의 덩어리가 나눠 갖는다
  const first = components(cls, width, height);
  const size = new Int32Array(first.count + 1);
  const halfWidth = new Float32Array(first.count + 1);
  {
    const edge = new Uint8Array(n);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = y * width + x;
        const c = first.comp[i];
        if (!c || x === 0 || y === 0 || x === width - 1 || y === height - 1 || first.comp[i - 1] !== c || first.comp[i + 1] !== c || first.comp[i - width] !== c || first.comp[i + width] !== c) edge[i] = 1;
      }
    }
    const dist = distanceTo(edge, width, height);
    for (let i = 0; i < n; i++) {
      const c = first.comp[i];
      if (!c) continue;
      size[c]++;
      if (dist[i] > halfWidth[c]) halfWidth[c] = dist[i];
    }
  }
  // 테두리 색의 덩어리인데 번호가 들어가지 않을 만큼 좁으면 칸이 아니라 테두리다.
  // (어두운 면에 붙은 검은 테두리는 면과 한 덩어리로 잡혔다가 색으로 갈라져 가느다란 검은 칸이 된다. 그대로 두면 선이 있을 자리가 빈 칸으로 남는다)
  const inkPiece = new Uint8Array(first.count + 1);
  if (inkTone) {
    const tone = new Float64Array((first.count + 1) * 3);
    for (let i = 0; i < n; i++) {
      const c = first.comp[i];
      if (c) for (let k2 = 0; k2 < 3; k2++) tone[c * 3 + k2] += colored[i * 4 + k2];
    }
    for (let c = 1; c <= first.count; c++) {
      if (numberFits(halfWidth[c], 1, width, height, settings)) continue;
      const d = Math.hypot(tone[c * 3] / size[c] - inkTone[0], tone[c * 3 + 1] / size[c] - inkTone[1], tone[c * 3 + 2] / size[c] - inkTone[2]);
      if (d <= s.inkSameDistance) inkPiece[c] = 1;
    }
    // 같은 색의 넓은 덩어리에 붙어 있으면 그 덩어리의 가장자리다 (검은 눈동자의 둘레처럼): 테두리가 아니라 그 칸에 들어간다
    const keep = new Uint8Array(first.count + 1);
    const near = (a: number, b: number) => {
      if (!a || !b || a === b) return;
      for (const [p, q] of [[a, b], [b, a]]) {
        if (!inkPiece[p] || inkPiece[q] || keep[p]) continue;
        const d = Math.hypot(tone[p * 3] / size[p] - tone[q * 3] / size[q], tone[p * 3 + 1] / size[p] - tone[q * 3 + 1] / size[q], tone[p * 3 + 2] / size[p] - tone[q * 3 + 2] / size[q]);
        if (d <= (s.joinDistance + s.smallDistance) / 2) keep[p] = 1;
      }
    };
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = y * width + x;
        if (x + 1 < width) near(first.comp[i], first.comp[i + 1]);
        if (y + 1 < height) near(first.comp[i], first.comp[i + width]);
      }
    }
    for (let c = 1; c <= first.count; c++) if (keep[c]) inkPiece[c] = 0;
  }
  const owner = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    const c = first.comp[i];
    if (inkPiece[c]) {
      owner[i] = -1;
      line[i] = 1;
      continue;
    }
    // 선은 번지는 것을 막는다 (-1), 흡수될 덩어리는 비워 둔다 (0)
    owner[i] = !c ? (blur[i] ? 0 : -1) : size[c] < s.minArea || halfWidth[c] < s.minHalfWidth ? 0 : c;
  }
  spread(owner, width);
  // 선에 갇혀 흡수해 줄 이웃이 없는 덩어리: 잡티만큼 작으면 칸으로 삼지 않고 (선 아래 픽셀처럼 가까운 칸에 들어간다),
  // 그보다 크면 좁아도 그대로 칸이 된다 (규칙 4: 작아도 제 색을 가진 칸)
  for (let i = 0; i < n; i++) if (owner[i] === 0) owner[i] = size[first.comp[i]] < s.minArea ? -1 : first.comp[i];

  // 4. 맞닿은 덩어리의 색이 비슷하면 한 칸으로 합친다 (가까운 쌍부터, 합친 뒤의 평균 색으로 다시 본다)
  // 덩어리의 색은 테두리에서 떨어진 픽셀로 잰다 (그런 픽셀이 있는 덩어리만): 테두리 둘레에는 테두리 색이 옅게 번져 있어,
  // 다 넣어 재면 테두리를 낀 덩어리가 실제보다 어둡게 나와 같은 색의 이웃과 합쳐지지 않는다
  const sums = new Float64Array((first.count + 1) * 4);
  const away = new Uint8Array(first.count + 1);
  for (let i = 0; i < n; i++) if (owner[i] > 0 && toInk[i] > s.fringeWidth * 2) away[owner[i]] = 1;
  for (let i = 0; i < n; i++) {
    const c = owner[i];
    if (c <= 0 || (away[c] && toInk[i] <= s.fringeWidth * 2)) continue;
    sums[c * 4] += colored[i * 4];
    sums[c * 4 + 1] += colored[i * 4 + 1];
    sums[c * 4 + 2] += colored[i * 4 + 2];
    sums[c * 4 + 3]++;
  }
  const pairs = new Set<number>();
  const M = first.count + 1;
  const touch = (a: number, b: number) => {
    if (a > 0 && b > 0 && a !== b) pairs.add(a < b ? a * M + b : b * M + a);
  };
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      if (x + 1 < width) touch(owner[i], owner[i + 1]);
      if (y + 1 < height) touch(owner[i], owner[i + width]);
    }
  }
  const union = new Union(M);
  const far = (a: number, b: number) =>
    Math.hypot(sums[a * 4] / sums[a * 4 + 3] - sums[b * 4] / sums[b * 4 + 3], sums[a * 4 + 1] / sums[a * 4 + 3] - sums[b * 4 + 1] / sums[b * 4 + 3], sums[a * 4 + 2] / sums[a * 4 + 3] - sums[b * 4 + 2] / sums[b * 4 + 3]);
  const order = [...pairs].map((p) => [Math.floor(p / M), p % M]).sort((p, q) => far(p[0], p[1]) - far(q[0], q[1]));
  for (const [a, b] of order) {
    const ra = union.find(a);
    const rb = union.find(b);
    if (ra === rb || far(ra, rb) > s.joinDistance) continue;
    union.parent[ra] = rb;
    for (let c = 0; c < 4; c++) sums[rb * 4 + c] += sums[ra * 4 + c];
  }

  // 칸 경계를 다듬는다: 경계 가까이의 픽셀은 둘레에서 가장 흔한 칸으로 옮긴다 (선은 건드리지 않는다).
  // 다듬다가 절반 넘게 깎이는 칸(가늘고 작은 칸)은 원래대로 둔다
  const lab = new Int32Array(n);
  for (let i = 0; i < n; i++) if (owner[i] > 0) lab[i] = union.find(owner[i]);
  {
    const br = s.borderSmooth;
    const border = new Uint8Array(n);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = y * width + x;
        const a = lab[i];
        if (!a) continue;
        if ((x + 1 < width && lab[i + 1] && lab[i + 1] !== a) || (y + 1 < height && lab[i + width] && lab[i + width] !== a)) border[i] = 1;
      }
    }
    const toBorder = distanceTo(border, width, height);
    const next = Int32Array.from(lab);
    const votes = new Map<number, number>();
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = y * width + x;
        if (!lab[i] || toBorder[i] > br) continue;
        votes.clear();
        for (let dy = -br; dy <= br; dy++) {
          const yy = y + dy;
          if (yy < 0 || yy >= height) continue;
          for (let dx = -br; dx <= br; dx++) {
            const xx = x + dx;
            if (xx < 0 || xx >= width || dx * dx + dy * dy > br * br + 1) continue;
            const c = lab[yy * width + xx];
            if (c) votes.set(c, (votes.get(c) ?? 0) + 1);
          }
        }
        let best = lab[i];
        let bestVotes = votes.get(best) ?? 0;
        for (const [c, v] of votes) {
          if (v > bestVotes) {
            best = c;
            bestVotes = v;
          }
        }
        next[i] = best;
      }
    }
    const was = new Int32Array(M);
    const now = new Int32Array(M);
    for (let i = 0; i < n; i++) {
      if (!lab[i]) continue;
      was[lab[i]]++;
      if (next[i] === lab[i]) now[lab[i]]++;
    }
    for (let i = 0; i < n; i++) if (lab[i]) lab[i] = now[lab[i]] * 2 < was[lab[i]] ? lab[i] : now[next[i]] * 2 < was[next[i]] ? lab[i] : next[i];
  }

  // 칸 번호를 1 부터 매긴다
  const cellOf = new Int32Array(M);
  let count = 0;
  const own = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    const root = lab[i];
    if (!root) continue;
    if (!cellOf[root]) cellOf[root] = ++count;
    own[i] = cellOf[root];
  }
  if (count === 0) return emptyResult(width, height);
  if (count > 65535) throw new Error(`칸이 너무 많습니다 (${count})`);

  // 5. 칸 색 (가운데 값) 과 물감 번호
  // 칸 가장자리에는 테두리와 옆 칸의 색이 번져 있다: 가장자리에서 조금 들어온 픽셀이 있는 칸은 그 픽셀로만 색을 뽑는다
  const inset = 2.5 * (Math.max(width, height) / REFERENCE_SIZE);
  const colorsOf = (ids: Int32Array, cells: number) => {
    const edge = new Uint8Array(n);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = y * width + x;
        const c = ids[i];
        if (c <= 0 || x === 0 || y === 0 || x === width - 1 || y === height - 1 || ids[i - 1] !== c || ids[i + 1] !== c || ids[i - width] !== c || ids[i + width] !== c) edge[i] = 1;
      }
    }
    const inside = distanceTo(edge, width, height);
    const deep = new Uint32Array(cells + 1);
    const area = new Uint32Array(cells + 1);
    for (let i = 0; i < n; i++) {
      const c = ids[i];
      if (c <= 0) continue;
      area[c]++;
      if (inside[i] >= inset) deep[c]++;
    }
    const hist = new Uint32Array((cells + 1) * 768);
    const total = new Uint32Array(cells + 1);
    for (let i = 0; i < n; i++) {
      const c = ids[i];
      if (c <= 0 || (deep[c] > 0 && inside[i] < inset)) continue;
      total[c]++;
      hist[c * 768 + colored[i * 4]]++;
      hist[c * 768 + 256 + colored[i * 4 + 1]]++;
      hist[c * 768 + 512 + colored[i * 4 + 2]]++;
    }
    return { colors: Array.from({ length: cells }, (_, c) => median(hist, (c + 1) * 768, total[c + 1])), total: area };
  };
  const firstColors = colorsOf(own, count);
  const paints = groupPaints(firstColors.colors, Array.from(firstColors.total.subarray(1)), s.paintDistance);
  let numberOf = new Int32Array(count + 1);
  for (let c = 1; c <= count; c++) numberOf[c] = paints.groupOf[c - 1] + 1;

  // 선 아래 픽셀도 가장 가까운 칸에 넣는다
  const full = Int32Array.from(own);
  spread(full, width);

  // 6. 같은 물감의 칸이 선 없이 맞닿아 있으면 한 칸이다 (나눌 까닭이 없다)
  const cellUnion = new Union(count + 1);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const a = own[i];
      if (!a) continue;
      for (const j of [x + 1 < width ? i + 1 : -1, y + 1 < height ? i + width : -1]) {
        if (j < 0) continue;
        const b = own[j];
        if (!b || a === b || numberOf[a] !== numberOf[b]) continue;
        const ra = cellUnion.find(a);
        const rb = cellUnion.find(b);
        if (ra !== rb) cellUnion.parent[ra] = rb;
      }
    }
  }

  // 7. 번호가 들어가지 않는 칸은 붙어 있는 같은 물감의 칸에 합친다 (가장 길게 맞닿은 칸 하나에)
  const relabel = () => {
    const next = new Int32Array(count + 1);
    let m = 0;
    for (let c = 1; c <= count; c++) {
      const root = cellUnion.find(c);
      if (!next[root]) next[root] = ++m;
    }
    const numbers = new Int32Array(m + 1);
    for (let c = 1; c <= count; c++) {
      next[c] = next[cellUnion.find(c)];
      numbers[next[c]] = numberOf[c];
    }
    for (let i = 0; i < n; i++) {
      full[i] = next[full[i]];
      own[i] = next[own[i]];
    }
    count = m;
    numberOf = numbers;
  };
  relabel();
  const lineDarkness = new Uint8Array(n);
  for (let i = 0; i < n; i++) if (!own[i]) lineDarkness[i] = 255;
  const toSeg = () => ({ ids: Uint16Array.from(full), count });
  const before = describeRegions(toSeg(), width, height, lineDarkness, LINE_THRESHOLD);
  const fits = (c: number, clearance: number) => numberFits(clearance, String(numberOf[c]).length, width, height, settings);
  const contact = new Map<number, Map<number, number>>();
  // 같은 색: 같은 물감이거나, 물감 색이 smallDistance 안으로 가깝다.
  // 번호도 안 들어가는 작은 칸은 가장자리 색이 섞여 제 색이 조금 틀어져 있기 쉬워, 물감을 묶을 때보다 넉넉히 본다
  // 테두리를 따라 붙은 띠는 테두리 색이 번져 제 색이 더 많이 틀어져 있다 (압축된 그림의 테두리 둘레 얼룩): 더 넉넉히 본다
  const inside = new Uint8Array(count + 1);
  for (let i = 0; i < n; i++) if (own[i] && toInk[i] > s.fringeWidth * 2) inside[own[i]] = 1;
  const sameColor = (a: number, b: number) => {
    if (numberOf[a] === numberOf[b]) return true;
    const p = paints.palette[numberOf[a] - 1];
    const q = paints.palette[numberOf[b] - 1];
    return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) <= (inside[a] ? s.smallDistance : s.rimDistance);
  };
  const addContact = (a: number, b: number) => {
    if (a === b || !sameColor(a, b)) return;
    let m = contact.get(a);
    if (!m) contact.set(a, (m = new Map()));
    m.set(b, (m.get(b) ?? 0) + 1);
  };
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      if (x + 1 < width) {
        addContact(full[i], full[i + 1]);
        addContact(full[i + 1], full[i]);
      }
      if (y + 1 < height) {
        addContact(full[i], full[i + width]);
        addContact(full[i + width], full[i]);
      }
    }
  }
  const smallUnion = new Union(count + 1);
  const bySize = before.map((r) => r).sort((a, b) => a.pixels - b.pixels);
  for (const r of bySize) {
    if (fits(r.id, r.clearance)) continue;
    let best = 0;
    let bestLength = 0;
    for (const [other, length] of contact.get(r.id) ?? []) {
      if (smallUnion.find(other) === smallUnion.find(r.id)) continue;
      if (length > bestLength) {
        best = other;
        bestLength = length;
      }
    }
    if (best) smallUnion.parent[smallUnion.find(r.id)] = smallUnion.find(best);
  }
  // 합쳐진 칸은 그 묶음에서 가장 넓은 칸의 물감을 쓴다
  const biggest = new Int32Array(count + 1);
  for (const r of before) {
    const root = smallUnion.find(r.id);
    if (!biggest[root] || r.pixels > before[biggest[root] - 1].pixels) biggest[root] = r.id;
  }
  for (let c = 1; c <= count; c++) cellUnion.parent[c] = c;
  for (let c = 1; c <= count; c++) {
    const root = smallUnion.find(c);
    if (root !== c) cellUnion.parent[c] = root;
  }
  for (let c = 1; c <= count; c++) numberOf[c] = numberOf[biggest[smallUnion.find(c)]];
  relabel();

  // 8. 선 그림: 색칠본의 테두리 + 선 없이 맞닿은 다른 칸 사이의 얇은 선
  const finalColors = colorsOf(own, count).colors;
  const darkness = new Uint8Array(n);
  // 테두리는 색칠본의 진하기대로. 테두리에 갇힌 잡티는 선으로 세지 않을 만큼만 어둡게
  for (let i = 0; i < n; i++) if (!own[i]) darkness[i] = line[i] ? Math.max(LINE_THRESHOLD, 255 - luma[i]) : Math.min(LINE_THRESHOLD - 10, 255 - luma[i]);
  // 테두리 가장자리의 번진 픽셀: 칸 색보다 어두운 만큼 옅게 (선으로 세지는 않는다)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const c = own[i];
      if (!c) continue;
      const nearLine = (x > 0 && !own[i - 1]) || (x + 1 < width && !own[i + 1]) || (y > 0 && !own[i - width]) || (y + 1 < height && !own[i + width]);
      if (!nearLine) continue;
      const f = finalColors[c - 1];
      const base = 0.299 * f[0] + 0.587 * f[1] + 0.114 * f[2];
      if (base <= s.inkLuma) continue;
      const t = (base - luma[i]) / (base - s.inkLuma / 2);
      darkness[i] = Math.max(0, Math.min(LINE_THRESHOLD - 10, Math.round(t * 255)));
    }
  }
  // 경계에서의 거리로 진하기를 정해 가장자리가 부드럽게 흐려지게 한다 (계단 모양이 덜 보인다)
  const boundary = new Uint8Array(n);
  let anyBoundary = false;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const c = own[i];
      if (!c) continue;
      if ((x + 1 < width && own[i + 1] && own[i + 1] !== c) || (y + 1 < height && own[i + width] && own[i + width] !== c)) {
        boundary[i] = 1;
        anyBoundary = true;
      }
    }
  }
  if (anyBoundary) {
    const toBoundary = distanceTo(boundary, width, height);
    const half = (addedWidth - 1) / 2;
    for (let i = 0; i < n; i++) {
      if (!own[i]) continue;
      const d = toBoundary[i];
      if (d >= half + 1) continue;
      const v = d <= half ? 230 : Math.round(230 * (half + 1 - d));
      if (v > darkness[i]) darkness[i] = v;
    }
  }

  // 9. 번호 자리, 물감, 측정
  const seg = toSeg();
  const regions = describeLabelRegions(seg, width, height, darkness, LINE_THRESHOLD);
  const assignment = Array.from(numberOf.subarray(1));
  const used = [...new Set(assignment)].sort((a, b) => a - b);
  const renumber = new Map(used.map((v, k2) => [v, k2 + 1]));
  const palette: PaletteEntry[] = used.map((v) => ({ number: renumber.get(v)!, color: rgbToHex(paints.palette[v - 1]) }));
  const finalAssignment = assignment.map((v) => renumber.get(v)!);
  let smallCells = 0;
  regions.forEach((r) => {
    if (!numberFits(r.clearance, String(finalAssignment[r.id - 1]).length, width, height, settings)) smallCells++;
  });
  let bad = 0;
  let total = 0;
  const limit = MISMATCH_DISTANCE * MISMATCH_DISTANCE;
  // 선과 그 둘레(테두리의 번진 가장자리)는 세지 않는다
  const lineMask = new Uint8Array(n);
  for (let i = 0; i < n; i++) if (darkness[i] >= LINE_THRESHOLD) lineMask[i] = 1;
  const toLine = distanceTo(lineMask, width, height);
  const fringe = 2 * (Math.max(width, height) / REFERENCE_SIZE) + 0.5;
  for (let i = 0; i < n; i++) {
    if (toLine[i] <= fringe) continue;
    const f = paints.palette[assignment[full[i] - 1] - 1];
    total++;
    if ((colored[i * 4] - f[0]) ** 2 + (colored[i * 4 + 1] - f[1]) ** 2 + (colored[i * 4 + 2] - f[2]) ** 2 > limit) bad++;
  }
  return {
    painting: { width, height, darkness, seg, regions, assignment: finalAssignment, palette },
    cells: count,
    paints: palette.length,
    smallCells,
    addedLineWidth: addedWidth,
    mismatch: total === 0 ? 0 : Math.round((bad * 10000) / total) / 100,
  };
}

function emptyResult(width: number, height: number): ColorBuildResult {
  const n = width * height;
  return { painting: { width, height, darkness: new Uint8Array(n), seg: { ids: new Uint16Array(n), count: 0 }, regions: [], assignment: [], palette: [] }, cells: 0, paints: 0, smallCells: 0, addedLineWidth: 0, mismatch: 0 };
}

/** 비슷한 색을 한 물감으로 묶는다. 물감 색은 그 물감을 쓰는 칸들의 평균 색이고, 넓게 쓰인 물감이 앞 번호다. */
export function groupPaints(colors: number[][], areas: number[], distance: number): { palette: number[][]; groupOf: number[] } {
  const order = colors.map((_, i) => i).sort((a, b) => areas[b] - areas[a]);
  const palette: number[][] = [];
  const area: number[] = [];
  const groupOf = new Array<number>(colors.length).fill(-1);
  for (const i of order) {
    const c = colors[i];
    let best = -1;
    let bestDistance = distance;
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
  // 물감 색을 그 물감을 쓰는 칸들의 (넓이로 잰) 평균 색으로 옮기고, 칸마다 가장 가까운 물감을 다시 고른다.
  // 처음 잡힌 넓은 칸의 색에 끌려가지 않아, 같은 가짓수로도 칸 색이 색칠본에 더 가깝다
  for (let round = 0; round < 6; round++) {
    const sum = palette.map(() => [0, 0, 0, 0]);
    colors.forEach((c, i) => {
      const t = sum[groupOf[i]];
      const a = Math.max(1, areas[i]);
      t[0] += c[0] * a;
      t[1] += c[1] * a;
      t[2] += c[2] * a;
      t[3] += a;
    });
    sum.forEach((t, g) => {
      if (t[3] > 0) palette[g] = [Math.round(t[0] / t[3]), Math.round(t[1] / t[3]), Math.round(t[2] / t[3])];
    });
    let moved = false;
    colors.forEach((c, i) => {
      let best = groupOf[i];
      let bestD = Infinity;
      palette.forEach((q, g) => {
        const d = (q[0] - c[0]) ** 2 + (q[1] - c[1]) ** 2 + (q[2] - c[2]) ** 2;
        if (d < bestD) {
          bestD = d;
          best = g;
        }
      });
      if (best !== groupOf[i]) {
        groupOf[i] = best;
        moved = true;
      }
    });
    if (!moved) break;
  }
  area.fill(0);
  colors.forEach((_, i) => (area[groupOf[i]] += areas[i]));
  const rank = palette.map((_, g) => g).sort((a, b) => area[b] - area[a]);
  const newIndex = new Array<number>(palette.length);
  rank.forEach((g, r) => (newIndex[g] = r));
  return { palette: rank.map((g) => palette[g]), groupOf: groupOf.map((g) => newIndex[g]) };
}
