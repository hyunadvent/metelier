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
  /** 칸 색이 이보다 어두우면(밝기 0~255) 테두리 옆의 번진 픽셀을 옅게 그리지 않는다 (테두리와 구분되지 않는다) */
  inkLuma: number;
  /**
   * 거의 검정인 색: 검정에서 이 거리(RGB) 안의 픽셀만 테두리로 본다.
   * 밝기로 가르면 어둡게 칠한 색(짙은 남색, 짙은 초록)이 테두리로 잡혀 칸 안에 점이 찍히고 검은 덩어리가 생긴다
   */
  inkBlack: number;
  /** 이보다 어둡고(밝기) 양옆보다 inkContrast 넘게 어두운 가는 줄도 테두리로 본다 */
  inkSoftLuma: number;
  inkContrast: number;
  /**
   * 양옆보다 어두운 가는 줄을 테두리로 볼 것인가. 선화를 따로 받은 그림은 선을 선화에서 가져오므로 끌 수 있다:
   * 켜 두면 호랑이 줄무늬처럼 밝은 색 사이에 낀 가늘고 어두운 색띠가 테두리로 잡혀, 칸이 되지 못하고 미리 채워진다
   */
  softInk: boolean;
  /** 가는 줄로 보는 굵기의 절반 (길이): 이보다 굵은 어두운 띠는 거의 검정(inkBlack)일 때만 테두리다 */
  inkThinWidth: number;
  /** 색이 테두리 색에서 이 거리(RGB) 안인 덩어리는 번호가 들어가지 않으면 칸이 아니라 테두리로 본다 */
  inkSameDistance: number;
  /** 테두리에서 이 거리 안의 픽셀 가운데 둘레보다 어두운 것은 테두리가 번진 자리로 본다 (길이) */
  fringeWidth: number;
  /** 번진 자리로 보는 어두운 정도: 둘레(fringeWidth 안)의 가장 밝은 값보다 이만큼 넘게 어둡다 (밝기) */
  fringeContrast: number;
  /** 칸 경계를 다듬을 때 보는 둘레의 반지름 (길이). 색 덩어리의 경계는 픽셀 잡음을 따라 울퉁불퉁하다 */
  borderSmooth: number;
  /** 색칠본 색을 처음에 몇 가지로 묶을지 (넉넉히 잡고, 비슷한 이웃은 joinDistance 로 다시 합친다) */
  colors: number;
  /** 잡티를 다듬을 때 보는 둘레의 반지름 (길이) */
  smoothRadius: number;
  /** 이보다 작은 색 덩어리는 잡티로 보고 둘레에 흡수시킨다 (넓이) */
  minArea: number;
  /**
   * 선에 갇힌 덩어리가 이보다 작으면 (넓이) 눈에 보이지도 눌리지도 않는 점이다: 칸으로 삼지 않고 선으로 채운다.
   * 그보다 크면 작아도 제 색의 칸이 된다 (옆 칸에 딸려 들어가 다른 색으로 칠해지지 않는다)
   */
  speckArea: number;
  /** 폭(반지름)이 이보다 좁은 색 덩어리는 두 색 사이의 번진 띠로 보고 둘레에 흡수시킨다 (길이) */
  minHalfWidth: number;
  /**
   * 선 없이 맞닿은 두 칸의 색이 눈으로 보는 색 차이(CIEDE2000)로 이 값 안이면 한 칸으로 본다.
   * RGB 거리로는 가를 수 없다: 노랑은 파랑 값이 50 넘게 달라도 눈에는 거의 같고, 살색은 40 만 달라도 그림자로 보인다
   */
  sameDeltaE: number;
  /** 테두리 색의 좁은 덩어리가 이웃 덩어리의 가장자리인지 볼 때 쓰는 색 거리(RGB)의 아래쪽 값 (위쪽은 smallDistance) */
  joinDistance: number;
  /**
   * 눈으로 보는 색 차이(CIEDE2000)가 이 값 안인 색은 한 물감(같은 번호)으로 묶는다.
   * 5 는 나란히 붙여 놓으면 조금 다르지만 그림 안에서는 같은 색으로 보이는 정도다
   */
  paintDeltaE: number;
  /**
   * 번호가 들어가지 않는 작은 칸은 물감을 따로 갖지 않고, 번호가 들어가는 칸들의 물감 가운데 눈에 가장 가까운 색을 쓴다.
   * 가장 가까운 색도 이 값(CIEDE2000)보다 멀면 눈에 분명히 다른 색이므로 제 물감을 그대로 둔다
   */
  smallPaintDeltaE: number;
  /** 번호가 들어가지 않는 작은 칸은 물감 색이 이 거리(RGB) 안인 이웃도 같은 색으로 보고 합친다 */
  smallDistance: number;
  /** 번호가 들어가지 않는 칸이 테두리를 따라 붙은 띠(테두리에서 fringeWidth 의 두 배 안)이면 이 거리(RGB) 안의 이웃까지 같은 색으로 본다 */
  rimDistance: number;
  /**
   * 주면 번호가 들어가지 않는 작은 칸의 "같은 색" 을 RGB 거리(smallDistance, rimDistance) 대신 눈으로 보는 색 차이(CIEDE2000)로 본다.
   * 어두운 색끼리는 RGB 거리가 작게 나와, 짙은 갈색 줄무늬가 짙은 초록 잎에 합쳐져 잎 색으로 칠해지기 때문이다.
   * smallDeltaE 는 칸 안쪽의 작은 칸, rimDeltaE 는 테두리를 따라 붙은 띠에 쓴다
   */
  smallDeltaE: number | null;
  rimDeltaE: number | null;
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
  inkBlack: 48,
  inkSoftLuma: 110,
  inkContrast: 35,
  softInk: true,
  inkThinWidth: 6,
  inkSameDistance: 35,
  fringeWidth: 4,
  fringeContrast: 16,
  borderSmooth: 3,
  colors: 48,
  smoothRadius: 1,
  minArea: 60,
  speckArea: 16,
  minHalfWidth: 1.5,
  sameDeltaE: 10,
  joinDistance: 16,
  paintDeltaE: 5,
  smallPaintDeltaE: 15,
  smallDistance: 32,
  rimDistance: 48,
  smallDeltaE: null,
  rimDeltaE: null,
  lineWidth: 2,
  labelZoom: 5,
  labelScreen: 360,
  labelPx: 13,
};

/** RGB 를 CIELAB 로 (D65) */
export function toLab(rgb: readonly number[]): [number, number, number] {
  const lin = (v: number) => {
    const c = v / 255;
    return c > 0.04045 ? ((c + 0.055) / 1.055) ** 2.4 : c / 12.92;
  };
  const r = lin(rgb[0]);
  const g = lin(rgb[1]);
  const b = lin(rgb[2]);
  const f = (v: number) => (v > 0.008856 ? Math.cbrt(v) : 7.787 * v + 16 / 116);
  const x = f((r * 0.4124 + g * 0.3576 + b * 0.1805) / 0.95047);
  const y = f(r * 0.2126 + g * 0.7152 + b * 0.0722);
  const z = f((r * 0.0193 + g * 0.1192 + b * 0.9505) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}

/** 눈으로 보는 색 차이 (CIEDE2000). 1 은 겨우 알아보는 차이, 10 은 나란히 두면 다른 색으로 보이기 시작하는 차이 */
export function deltaE(labA: readonly number[], labB: readonly number[]): number {
  const [l1, a1, b1] = labA;
  const [l2, a2, b2] = labB;
  const rad = Math.PI / 180;
  const cm = (Math.hypot(a1, b1) + Math.hypot(a2, b2)) / 2;
  const g = 0.5 * (1 - Math.sqrt(cm ** 7 / (cm ** 7 + 25 ** 7)));
  const a1p = (1 + g) * a1;
  const a2p = (1 + g) * a2;
  const c1 = Math.hypot(a1p, b1);
  const c2 = Math.hypot(a2p, b2);
  const hue = (a: number, b: number) => {
    if (a === 0 && b === 0) return 0;
    const v = Math.atan2(b, a) / rad;
    return v < 0 ? v + 360 : v;
  };
  const h1 = hue(a1p, b1);
  const h2 = hue(a2p, b2);
  const dl = l2 - l1;
  const dc = c2 - c1;
  let dh = 0;
  if (c1 * c2 !== 0) {
    dh = h2 - h1;
    if (dh > 180) dh -= 360;
    else if (dh < -180) dh += 360;
  }
  const dH = 2 * Math.sqrt(c1 * c2) * Math.sin((dh * rad) / 2);
  const lm = (l1 + l2) / 2;
  const cpm = (c1 + c2) / 2;
  let hm = h1 + h2;
  if (c1 * c2 !== 0) hm = Math.abs(h1 - h2) <= 180 ? hm / 2 : (hm + (hm < 360 ? 360 : -360)) / 2;
  const tt = 1 - 0.17 * Math.cos((hm - 30) * rad) + 0.24 * Math.cos(2 * hm * rad) + 0.32 * Math.cos((3 * hm + 6) * rad) - 0.2 * Math.cos((4 * hm - 63) * rad);
  const rc = 2 * Math.sqrt(cpm ** 7 / (cpm ** 7 + 25 ** 7));
  const sl = 1 + (0.015 * (lm - 50) ** 2) / Math.sqrt(20 + (lm - 50) ** 2);
  const sc = 1 + 0.045 * cpm;
  const sh = 1 + 0.015 * cpm * tt;
  const rt = -Math.sin(2 * 30 * Math.exp(-(((hm - 275) / 25) ** 2)) * rad) * rc;
  return Math.sqrt((dl / sl) ** 2 + (dc / sc) ** 2 + (dH / sh) ** 2 + rt * (dc / sc) * (dH / sh));
}

/** 선을 그리는 색: 색칠본의 테두리가 검정이 아니어도 검정으로 그린다 */
export const INK_COLOR = [0, 0, 0] as const;
/** 선으로 보는 어두운 정도 (그림 패키지의 선 그림 기준) */
export const LINE_THRESHOLD = 110;
/** 색칠본 색과 이보다 먼(RGB 거리) 픽셀을 "다르다" 로 센다 */
export const MISMATCH_DISTANCE = 40;

export function scaledColorSettings(settings: ColorBuildSettings, width: number, height: number): ColorBuildSettings {
  const k = Math.max(width, height) / REFERENCE_SIZE;
  return {
    ...settings,
    inkThinWidth: Math.max(1, Math.round(settings.inkThinWidth * k)),
    fringeWidth: Math.max(1, Math.round(settings.fringeWidth * k)),
    borderSmooth: Math.max(1, Math.round(settings.borderSmooth * k)),
    smoothRadius: Math.max(1, Math.round(settings.smoothRadius * k)),
    minArea: Math.max(1, Math.round(settings.minArea * k * k)),
    speckArea: Math.max(1, Math.round(settings.speckArea * k * k)),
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

  // 1. 테두리: 거의 검정인 곳은 폭과 관계없이 모두 선이다 (검은 눈동자처럼 넓게 칠한 검정도 선으로 처음부터 채워진다).
  // 선과 면을 굵기로 가르면 선이 만나 굵어진 자리가 검은 칸이 되기 때문이다. 어둡더라도 검정이 아닌 색(짙은 남색, 짙은 초록)은 칠하는 칸이다
  const luma = new Uint8Array(n);
  const light = new Uint8Array(n);
  const black = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    luma[i] = Math.round(0.299 * colored[i * 4] + 0.587 * colored[i * 4 + 1] + 0.114 * colored[i * 4 + 2]);
    if (Math.hypot(colored[i * 4], colored[i * 4 + 1], colored[i * 4 + 2]) < s.inkBlack) black[i] = 1;
  }
  // 가는 선은 번져서 아주 어둡지는 않다 (회색빛 선, 색 위에 겹친 옅은 선). 그런 선도 테두리다:
  // 양옆보다 뚜렷이 어두운 가는 줄 (둘레의 밝기로 메웠을 때보다 inkContrast 넘게 어둡고, 밝기가 inkSoftLuma 아래).
  // 넓게 칠한 어두운 색은 한쪽만 밝으므로 여기에 걸리지 않는다
  const around = closing(luma, width, height, s.inkThinWidth);
  for (let i = 0; i < n; i++) {
    const ink = black[i] === 1 || (s.softInk && luma[i] < s.inkSoftLuma && around[i] - luma[i] >= s.inkContrast);
    if (!ink) light[i] = 1;
  }
  // 이 그림의 테두리 색: 가는 검은 선들의 가운데 줄 색
  let inkTone: number[] | null = null;
  {
    const first = distanceTo(light, width, height);
    const ridges: number[] = [];
    for (let y = 1; y < height - 1; y++) {
      for (let x = 1; x < width - 1; x++) {
        const i = y * width + x;
        const d = first[i];
        // 테두리 색은 진한 선에서만 잰다: 옅게 번진 가는 선의 색은 바탕색이 섞여 있어 테두리 색이 아니다
        if (light[i] || !black[i] || d < first[i - 1] || d < first[i + 1] || d < first[i - width] || d < first[i + width]) continue;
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
    }
  }
  const depth = distanceTo(light, width, height);
  // 선의 가운데 줄(둘레보다 깊은 픽셀)에서 잰 깊이가 그 선의 반지름이다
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
  const line = new Uint8Array(n);
  for (let i = 0; i < n; i++) if (!light[i]) line[i] = 1;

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
  // (어두운 색으로 칠한 곳에 붙은 검은 테두리는 그 곳과 함께 칠하는 곳으로 잡혔다가 색으로 갈라져 가느다란 검은 칸이 된다. 그대로 두면 선이 있을 자리가 빈 칸으로 남는다)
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
  // 선에 갇혀 흡수해 줄 이웃이 없는 덩어리는 작고 좁아도 그대로 칸이 된다 (규칙 4: 작아도 제 색을 가진 칸).
  // 칸으로 삼지 않으면 선 아래 픽셀처럼 가장 가까운 칸에 딸려 들어가, 창유리나 돌벽 조각이 옆 칸의 색으로 칠해진다.
  // 보이지 않을 만큼 작은 점(speckArea 미만)만 선으로 채운다
  let trapped = false;
  for (let i = 0; i < n; i++) {
    const c = first.comp[i];
    if (owner[i] !== 0 || !c) continue;
    if (size[c] >= s.speckArea) {
      owner[i] = c;
      trapped = true;
    } else {
      owner[i] = -1;
      line[i] = 1;
    }
  }
  // 갇힌 칸 둘레의 번진 자리는 그 칸이 갖는다. 그래도 어느 칸에도 닿지 않는 번진 자리는 테두리의 일부다
  if (trapped) spread(owner, width);
  for (let i = 0; i < n; i++) {
    if (owner[i] !== 0) continue;
    owner[i] = -1;
    line[i] = 1;
  }

  // 4. 맞닿은 덩어리의 색이 눈으로 거의 같으면 한 칸으로 합친다 (가까운 쌍부터, 합친 뒤의 평균 색으로 다시 본다)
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
  const meanLab = (c: number) => toLab([sums[c * 4] / sums[c * 4 + 3], sums[c * 4 + 1] / sums[c * 4 + 3], sums[c * 4 + 2] / sums[c * 4 + 3]]);
  const far = (a: number, b: number) => deltaE(meanLab(a), meanLab(b));
  const order = [...pairs]
    .map((p) => [Math.floor(p / M), p % M])
    .map(([a, b]) => [a, b, far(a, b)])
    .sort((p, q) => p[2] - q[2]);
  for (const [a, b] of order) {
    const ra = union.find(a);
    const rb = union.find(b);
    if (ra === rb || far(ra, rb) > s.sameDeltaE) continue;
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
  const paints = groupPaints(firstColors.colors, Array.from(firstColors.total.subarray(1)), s.paintDeltaE);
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
  // 번호가 들어가지 않는 작은 칸은 물감을 따로 갖지 않는다: 번호가 들어가는 칸들이 쓰는 물감 가운데 눈에 가장 가까운 색을 쓴다.
  // (작은 칸은 테두리 색이 섞여 제 색이 조금씩 틀어져 있어, 그대로 두면 칸 하나만 쓰는 물감이 수십 가지 생긴다)
  {
    const kept = new Uint8Array(paints.palette.length + 1);
    for (const r of before) if (fits(r.id, r.clearance)) kept[numberOf[r.id]] = 1;
    const paintLab = paints.palette.map((p) => toLab(p));
    for (const r of before) {
      const mine = numberOf[r.id];
      if (kept[mine]) continue;
      let best = 0;
      let bestD = s.smallPaintDeltaE;
      for (let g = 1; g <= paints.palette.length; g++) {
        if (!kept[g]) continue;
        const d = deltaE(paintLab[g - 1], paintLab[mine - 1]);
        if (d <= bestD) {
          best = g;
          bestD = d;
        }
      }
      if (best) numberOf[r.id] = best;
    }
  }
  const contact = new Map<number, Map<number, number>>();
  // 선 없이 바로 맞닿은 길이: 그런 이웃이 있으면 선 건너편의 이웃보다 먼저 고른다.
  // (동그라미 안쪽 가장자리의 조각이 테두리 건너 바깥 칸에 합쳐지면, 동그라미 안에 바깥 칸의 조각이 남는다)
  const direct = new Map<number, Map<number, number>>();
  // 같은 색: 같은 물감이거나, 물감 색이 smallDistance 안으로 가깝다.
  // 번호도 안 들어가는 작은 칸은 가장자리 색이 섞여 제 색이 조금 틀어져 있기 쉬워, 물감을 묶을 때보다 넉넉히 본다
  // 테두리를 따라 붙은 띠는 테두리 색이 번져 제 색이 더 많이 틀어져 있다 (압축된 그림의 테두리 둘레 얼룩): 더 넉넉히 본다
  const inside = new Uint8Array(count + 1);
  for (let i = 0; i < n; i++) if (own[i] && toInk[i] > s.fringeWidth * 2) inside[own[i]] = 1;
  const smallLab = s.smallDeltaE !== null && s.rimDeltaE !== null ? paints.palette.map((p) => toLab(p)) : null;
  const sameColor = (a: number, b: number) => {
    if (numberOf[a] === numberOf[b]) return true;
    if (smallLab) return deltaE(smallLab[numberOf[a] - 1], smallLab[numberOf[b] - 1]) <= (inside[a] ? s.smallDeltaE! : s.rimDeltaE!);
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
  const addDirect = (a: number, b: number) => {
    if (!a || !b || a === b || !sameColor(a, b)) return;
    let m = direct.get(a);
    if (!m) direct.set(a, (m = new Map()));
    m.set(b, (m.get(b) ?? 0) + 1);
  };
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      if (x + 1 < width) {
        addContact(full[i], full[i + 1]);
        addContact(full[i + 1], full[i]);
        addDirect(own[i], own[i + 1]);
        addDirect(own[i + 1], own[i]);
      }
      if (y + 1 < height) {
        addContact(full[i], full[i + width]);
        addContact(full[i + width], full[i]);
        addDirect(own[i], own[i + width]);
        addDirect(own[i + width], own[i]);
      }
    }
  }
  const smallUnion = new Union(count + 1);
  const bySize = before.map((r) => r).sort((a, b) => a.pixels - b.pixels);
  for (const r of bySize) {
    if (fits(r.id, r.clearance)) continue;
    let best = 0;
    let bestLength = 0;
    for (const [other, length] of direct.get(r.id) ?? contact.get(r.id) ?? []) {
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

  // 선 없이 맞닿은 두 칸의 물감 색이 눈으로 거의 같으면 한 칸이다: 그 사이에 선을 긋지 않고, 넓은 쪽의 물감으로 칠한다.
  // (테두리 옆에 번진 옅은 띠, 압축으로 생긴 얼룩이 따로 칸이 되어 그림에 없던 선이 생기는 것을 막는다)
  {
    const paintLab = paints.palette.map((p) => toLab(p));
    const area = new Int32Array(count + 1);
    for (let i = 0; i < n; i++) if (own[i]) area[own[i]]++;
    const same = new Union(count + 1);
    const near = (a: number, b: number) => {
      if (!a || !b || a === b) return;
      const ra = same.find(a);
      const rb = same.find(b);
      if (ra === rb) return;
      if (numberOf[a] !== numberOf[b] && deltaE(paintLab[numberOf[a] - 1], paintLab[numberOf[b] - 1]) > s.sameDeltaE) return;
      same.parent[ra] = rb;
    };
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = y * width + x;
        if (x + 1 < width) near(own[i], own[i + 1]);
        if (y + 1 < height) near(own[i], own[i + width]);
      }
    }
    const widest = new Int32Array(count + 1);
    for (let c = 1; c <= count; c++) {
      const root = same.find(c);
      if (!widest[root] || area[c] > area[widest[root]]) widest[root] = c;
    }
    const paintOf = Int32Array.from(numberOf);
    for (let c = 1; c <= count; c++) {
      cellUnion.parent[c] = same.find(c);
      numberOf[c] = paintOf[widest[same.find(c)]];
    }
    relabel();
  }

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
    painting: { width, height, darkness, seg, regions, assignment: finalAssignment, palette, lineColor: INK_COLOR },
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
  const labs = colors.map((c) => toLab(c));
  for (const i of order) {
    const c = colors[i];
    let best = -1;
    let bestDistance = distance;
    palette.forEach((p, g) => {
      const d = deltaE(toLab(p), labs[i]);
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
    const paletteLab = palette.map((q) => toLab(q));
    colors.forEach((_, i) => {
      let best = groupOf[i];
      let bestD = Infinity;
      paletteLab.forEach((q, g) => {
        const d = deltaE(q, labs[i]);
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
  // 평균 색으로 옮기다 보면 두 물감이 서로 가까워질 수 있다:
  // 가장 가까운 두 물감부터, 눈으로 보는 차이가 기준 안이면 (넓이로 잰 평균 색의) 한 물감으로 합친다
  area.fill(0);
  colors.forEach((_, i) => (area[groupOf[i]] += Math.max(1, areas[i])));
  const alive = palette.map((_, g) => area[g] > 0);
  for (;;) {
    const paletteLab = palette.map((q) => toLab(q));
    let a = -1;
    let b = -1;
    let bestD = distance;
    for (let g = 0; g < palette.length; g++) {
      if (!alive[g]) continue;
      for (let h = g + 1; h < palette.length; h++) {
        if (!alive[h]) continue;
        const d = deltaE(paletteLab[g], paletteLab[h]);
        if (d <= bestD) {
          a = g;
          b = h;
          bestD = d;
        }
      }
    }
    if (a < 0) break;
    const total = area[a] + area[b];
    palette[a] = palette[a].map((v, k) => Math.round((v * area[a] + palette[b][k] * area[b]) / total));
    area[a] = total;
    alive[b] = false;
    for (let i = 0; i < groupOf.length; i++) if (groupOf[i] === b) groupOf[i] = a;
  }
  area.fill(0);
  colors.forEach((_, i) => (area[groupOf[i]] += areas[i]));
  const rank = palette
    .map((_, g) => g)
    .filter((g) => alive[g])
    .sort((a, b) => area[b] - area[a]);
  const newIndex = new Array<number>(palette.length);
  rank.forEach((g, r) => (newIndex[g] = r));
  return { palette: rank.map((g) => palette[g]), groupOf: groupOf.map((g) => newIndex[g]) };
}
