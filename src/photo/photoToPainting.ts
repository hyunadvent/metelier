// 사진 한 장을 색칠 그림으로 바꾼다: 만화풍으로 다듬기 → 색 묶기 → 칸 나누기 → 선화와 번호.
// 모든 계산은 브라우저 안에서 하며, 사진을 어디에도 보내지 않는다.
import type { PaletteEntry } from '../coloring/painting';
import { describeRegions, type RegionInfo, type Segmentation } from '../editor/segment';
import { closeHoles, dilate, erode, featureLines, fillHolesWithSkin, flattenSkin, luminance, skinMask, upscaleMap } from './faceLines';
import {
  absorb,
  bilateral,
  components,
  contourEdges,
  edgeStrength,
  fillMasked,
  mergeWeakBorders,
  modeFilter,
  quantize,
  splitIntoNeighbours,
  toLab,
  upscaleLabels,
} from './imageOps';

export interface PhotoOptions {
  /** 물감 색의 수 (번호의 수) */
  colors: number;
  /** 칸의 수가 이보다 많으면 작은 칸부터 합친다 */
  maxRegions: number;
  /** 결과 그림의 긴 변 (픽셀). 색칠 화면의 칠 해상도다. */
  outputSize: number;
  /** 색을 묶을 때 쓰는 작업 크기의 긴 변 (픽셀). 작을수록 빠르다. */
  workSize: number;
  /** 다듬는 세기 (0~3). 클수록 자잘한 무늬가 사라지고 면이 평평해진다. */
  smoothing: number;
  /**
   * 사람의 눈·코·입을 칸으로 나누지 않고 선으로 남긴다.
   * 살색인 곳 안의 작은 무늬는 얼굴 칸에 합치고, 그 자리에 어두운 선을 그려 표정이 보이게 한다.
   */
  faceLines: boolean;
  /**
   * 가는 어두운 줄(벽의 줄무늬, 글씨, 머리카락 가닥)을 칸으로 나누지 않고 선으로 남긴다.
   * 가는 줄이 칸이 되면 칠하기 어렵고, 이웃 칸에 붙어 삐죽 튀어나온 모양을 만든다.
   */
  thinLines: boolean;
  /**
   * 실제 윤곽이 없는 경계를 합치는 세기 (0 = 끔). 클수록 흐릿한 경계까지 합쳐 칸이 단순해진다.
   * 조명 때문에 벽이나 옷이 여러 칸으로 쪼개지는 것을 막는다.
   */
  edgeMerge: number;
  /**
   * 색이 같아 나뉘지 않는 곳의 윤곽을 선으로 잡아 칸을 나누는 민감도 (0 = 끔).
   * 흰 바닥 위의 흰 매트, 흰 옷, 흰 강아지처럼 색으로는 구분되지 않는 물건의 테두리를 잡는다.
   * 클수록 더 약한 윤곽까지 잡지만 잡선이 늘어난다.
   */
  contours: number;
  /**
   * 폭이 좁고 길쭉한 칸(띠)을 한 줄의 선으로 합친다. 값은 긴 변에 대한 띠 폭의 절반 (0 = 끔).
   * 띠 양쪽의 경계선 두 줄과 그 사이의 좁은 칸이, 띠 가운데의 선 한 줄이 된다.
   * 클수록 더 넓은 띠까지 합쳐 선이 단순해진다. 눈·단추처럼 작고 동그란 칸은 합치지 않는다.
   */
  narrowStrip: number;
  /**
   * 음영 합치기 세기 (0 = 끔). 색조는 같고 밝기만 다른 이웃 칸(그늘, 하이라이트)을, 그 사이에
   * 검은 윤곽선이 없으면 한 칸으로 합친다. 만화 그림의 그늘은 경계가 또렷해서 "흐릿한 경계 합치기" 로는
   * 합쳐지지 않는다. 클수록 더 많이 다른 밝기와 색조까지 합친다.
   */
  shadeMerge: number;
  /**
   * 가는 줄 가운데 이보다 짧은 토막은 지운다 (긴 변에 대한 비율, 0 = 끔).
   * 옷의 잔주름이나 머리카락 끝이 잔선으로 남아 그림이 지저분해지는 것을 막는다.
   */
  shortLineCut: number;
}

/** 윤곽선이 지나가는 자리를 나타내는 색 묶음 번호. 물감 묶음(0..251)과 겹치지 않는다. */
const LINE = 255;
/** 경계가 흐려도 이보다 색조가 다른 두 칸은 합치지 않는다 (가중한 Lab 의 a, b 거리) */
const MAX_MERGE_HUE = 14;

export const DEFAULT_PHOTO_OPTIONS: PhotoOptions = {
  colors: 14,
  maxRegions: 160,
  outputSize: 2048,
  workSize: 1024,
  smoothing: 3,
  faceLines: true,
  thinLines: true,
  edgeMerge: 0.7,
  contours: 1,
  narrowStrip: 1 / 150,
  shadeMerge: 1,
  shortLineCut: 0.03,
};

/** 음영으로 보는 기준 (shadeMerge 가 1 일 때): 색조 각도 차이(도)와 밝기 차이(Lab L) */
const SHADE_HUE_DEG = 16;
const SHADE_MAX_LIGHTNESS = 42;
/** 이보다 색이 옅으면(무채색에 가까우면) 색조를 믿지 않는다 (가중한 Lab 의 a, b 크기) */
const SHADE_MIN_CHROMA = 14;
/** 이보다 어두운(Lab L) 두 색은 색조 대신 밝기 차이(SHADE_DARK_STEP 이내)로 음영인지 본다 */
const SHADE_DARK = 42;
const SHADE_DARK_STEP = 16;
/** 어두운 색에서 이보다 색기가 적으면(가중한 Lab 의 a, b 크기) 무채색으로 본다 */
const SHADE_DARK_TINT = 7;
/** 밝은 무채색 두 색은 밝기 차이가 이 안이면 음영으로 본다 */
const SHADE_GREY_STEP = 22;
/**
 * 두 칸이 맞닿은 길이가 둘 가운데 작은 칸의 둘레의 이만큼은 되어야 음영으로 합친다.
 * 그늘은 밝은 곳과 경계 전체로 맞닿지만, 윤곽선으로 둘러싸인 물건은 선이 끊긴 틈으로만 바탕과 맞닿는다.
 */
const SHADE_MIN_CONTACT = 0.2;
/** 어두운 무채색과 어두운 유채색: 작은 칸이 둘레의 절반 이상을 큰 칸에 둘러싸여 있어야(옷 안의 그늘) 합친다 */
const SHADE_MIXED_CONTACT = 0.5;
/** 경계 양쪽의 밝기(0~255) 차이가 이보다 크면 "또렷한" 경계 자리로 본다 */
const SHARP_STEP = 34;
/** 밝은 무채색 두 칸의 경계에서 또렷한 자리가 이 비율보다 많으면 음영으로 합치지 않는다 */
const SHARP_FRACTION = 0.25;
/** 음영을 합친 칸의 색을 고를 때 선명함을 쳐주는 정도 (평균 색과의 거리에서 채도 x 이 값을 뺀다) */
const VIVID_PULL = 0.45;

/** 이보다 길쭉해야(넓이 / 폭의 절반² 이 이보다 커야) 띠로 본다. 동그라미는 약 3, 네모는 4 다. */
const STRIP_ELONGATION = 14;

export interface PhotoPainting {
  width: number;
  height: number;
  /** 픽셀마다 칸 번호 (1..regions.length). 윤곽선이 지나가는 자리는 0 이며 칠할 수 없다. */
  seg: Segmentation;
  /** 선화: 픽셀마다 선의 진하기 (0~255) */
  darkness: Uint8Array;
  /** 칸마다 번호 자리와 크기 */
  regions: RegionInfo[];
  /** 칸마다 칠할 물감 번호 (regions 와 같은 순서) */
  assignment: number[];
  /** 번호와 색. 넓게 쓰이는 색이 앞 번호다. */
  palette: PaletteEntry[];
  /** 만화풍으로 다듬은 사진 (작업 크기). 변환 과정을 보여 줄 때 쓴다. */
  smoothed: { width: number; height: number; rgba: Uint8ClampedArray };
}

export type PhotoStage = 'smooth' | 'colors' | 'regions' | 'lines';

/** 긴 변이 size 가 되도록 맞춘 크기 */
export function fitSize(width: number, height: number, size: number): { width: number; height: number } {
  const scale = size / Math.max(width, height);
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/**
 * 색을 묶을 때 색상·채도의 차이를 밝기 차이보다 이만큼 더 크게 본다.
 * 사진은 한 가지 색조의 밝기 변화가 넓은 면적을 차지하기 쉬워서, 그대로 묶으면
 * 비슷한 색의 명암만 여러 번호가 되고 작지만 눈에 띄는 색(초록 잎, 분홍 꽃)은 번호를 얻지 못한다.
 */
const CHROMA_WEIGHT = 1.7;

const toHex = (r: number, g: number, b: number) =>
  '#' + [r, g, b].map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')).join('').toUpperCase();

/**
 * 원본 사진에서 살색을 구한다.
 * 살색 면에 속한 픽셀 가운데 실제로 살색인 것만 보고, 밝기 순으로 밝은 쪽 구간(50% ~ 92%)만 평균 낸 뒤, 밝은 살구빛 쪽으로 끌어올린다.
 * 어두운 쪽(그늘, 주름, 머리카락 그림자)과 가장 밝은 쪽(빛이 번들거리는 곳)을 빼야
 * 사람 눈이 "이 사람의 피부색" 으로 느끼는 색에 가깝다.
 */
function skinTone(rgba: Uint8ClampedArray, labels: Uint8Array, skin: Uint8Array, skinLabel: number): [number, number, number] | null {
  const brightness: number[] = [];
  for (let i = 0; i < labels.length; i++) {
    if (labels[i] !== skinLabel || !skin[i]) continue;
    brightness.push(0.299 * rgba[i * 4] + 0.587 * rgba[i * 4 + 1] + 0.114 * rgba[i * 4 + 2]);
  }
  if (brightness.length === 0) return null;
  const sorted = Float64Array.from(brightness).sort();
  const low = sorted[Math.floor(sorted.length * 0.5)];
  const high = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.92))];
  let r = 0;
  let g = 0;
  let b = 0;
  let n = 0;
  for (let i = 0; i < labels.length; i++) {
    if (labels[i] !== skinLabel || !skin[i]) continue;
    const value = 0.299 * rgba[i * 4] + 0.587 * rgba[i * 4 + 1] + 0.114 * rgba[i * 4 + 2];
    if (value < low || value > high) continue;
    r += rgba[i * 4];
    g += rgba[i * 4 + 1];
    b += rgba[i * 4 + 2];
    n++;
  }
  if (n === 0) return null;
  // 사진의 피부는 조명과 그늘 때문에 실제 느낌보다 어둡고 탁하게 찍힌다. 밝은 살구빛 쪽으로 끌어올린다.
  const lift = SKIN_LIFT;
  return [r / n + (SKIN_LIGHT[0] - r / n) * lift, g / n + (SKIN_LIGHT[1] - g / n) * lift, b / n + (SKIN_LIGHT[2] - b / n) * lift];
}

/** 살색을 이 밝은 살구빛 쪽으로 이만큼 끌어올린다 (0 이면 사진 그대로) */
const SKIN_LIGHT = [255, 236, 222] as const;
const SKIN_LIFT = 0.35;

/**
 * 가는 줄 지도에서 짧고 흐린 토막을 지운다. 줄로 보이는 곳(0.3 이상)이 이어진 덩어리의 길이(가로세로 중 긴 쪽)가
 * minLength 보다 짧으면 그 덩어리를 통째로 0 으로 만든다.
 * 다만 밝은 바탕 위의 또렷한 줄(벽의 숫자, 간판의 글씨)은 짧아도 남긴다. 옷의 잔주름은 어두운 천 위에 있다.
 */
function removeShortLines(map: Float32Array, width: number, height: number, minLength: number, lum: Float32Array): void {
  const n = width * height;
  const seen = new Uint8Array(n);
  const stack: number[] = [];
  const members: number[] = [];
  /** 토막 둘레(조금 떨어진 곳)의 평균 밝기: 토막의 픽셀마다 가로세로로 몇 픽셀 떨어진 줄이 아닌 곳 */
  const backgroundOf = (pixels: number[]) => {
    let sum = 0;
    let count = 0;
    const d = 4;
    for (let k = 0; k < pixels.length; k += 3) {
      const i = pixels[k];
      const x = i % width;
      for (const j of [x >= d ? i - d : -1, x < width - d ? i + d : -1, i - width * d, i + width * d]) {
        if (j < 0 || j >= n || map[j] >= 0.3) continue;
        sum += lum[j];
        count++;
      }
    }
    return count ? sum / count : 0;
  };
  for (let start = 0; start < n; start++) {
    if (seen[start] || map[start] < 0.3) continue;
    seen[start] = 1;
    stack.push(start);
    members.length = 0;
    let minX = width;
    let maxX = 0;
    let minY = height;
    let maxY = 0;
    let peak = 0;
    while (stack.length > 0) {
      const i = stack.pop()!;
      members.push(i);
      if (map[i] > peak) peak = map[i];
      const x = i % width;
      const y = (i - x) / width;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
          const j = ny * width + nx;
          if (!seen[j] && map[j] >= 0.3) {
            seen[j] = 1;
            stack.push(j);
          }
        }
      }
    }
    if (Math.max(maxX - minX, maxY - minY) + 1 < minLength && !(peak >= SHORT_LINE_KEEP && backgroundOf(members) > SHORT_LINE_LIGHT_BG)) {
      // 덩어리와 그 흐린 가장자리까지 지운다
      for (const i of members) map[i] = 0;
    }
  }
  // 지운 토막 둘레에 남은 흐린 가장자리(0.3 미만)도 정리한다
  for (let i = 0; i < n; i++) {
    if (map[i] >= 0.3 || map[i] === 0) continue;
    const x = i % width;
    let near = false;
    for (const j of [i - 1, i + 1, i - width, i + width]) {
      if (j >= 0 && j < n && Math.abs((j % width) - x) <= 1 && map[j] >= 0.3) near = true;
    }
    if (!near) map[i] = 0;
  }
}

/** 밝은 바탕 위에서 이보다 진한 곳이 있는 줄 토막은 짧아도 지우지 않는다 (글씨, 숫자) */
const SHORT_LINE_KEEP = 0.97;
/** 짧아도 남기는 줄의 바탕 밝기 (0~255) */
const SHORT_LINE_LIGHT_BG = 140;

/** 칸 경계를 따라 일정한 굵기의 선을 그린다. 경계에서 만들므로 모든 칸이 닫혀 있다. */
function drawLines(ids: Int32Array | Uint16Array, width: number, height: number, halfWidth: number, isLine?: Uint8Array): Uint8Array {
  const alpha = new Float32Array(width * height);
  const reach = Math.ceil(halfWidth + 1);
  const splat = (cx: number, cy: number, halfWidth: number) => {
    const x0 = Math.max(0, Math.floor(cx - reach));
    const x1 = Math.min(width - 1, Math.ceil(cx + reach));
    const y0 = Math.max(0, Math.floor(cy - reach));
    const y1 = Math.min(height - 1, Math.ceil(cy + reach));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
        const a = Math.min(1, Math.max(0, halfWidth - d + 0.5));
        const i = y * width + x;
        if (a > alpha[i]) alpha[i] = a;
      }
    }
  };
  // 윤곽선 조각은 이미 두세 픽셀 굵기라, 다른 선과 굵기가 비슷해지도록 가는 붓을 쓴다
  const lineHalf = Math.max(0.8, halfWidth - 0.9);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const id = ids[y * width + x];
      if (isLine && isLine[id]) {
        // 윤곽선 조각의 픽셀: 그 자리에 가는 붓으로 점을 찍어 부드러운 선으로 만든다
        splat(x + 0.5, y + 0.5, lineHalf);
        continue;
      }
      const right = x + 1 < width ? ids[y * width + x + 1] : id;
      const below = y + 1 < height ? ids[(y + 1) * width + x] : id;
      if (right !== id && !(isLine && isLine[right])) splat(x + 1, y + 0.5, halfWidth);
      if (below !== id && !(isLine && isLine[below])) splat(x + 0.5, y + 1, halfWidth);
    }
  }
  const darkness = new Uint8Array(width * height);
  for (let i = 0; i < darkness.length; i++) darkness[i] = Math.round(alpha[i] * 255);
  return darkness;
}

/**
 * 사진을 색칠 그림으로 바꾼다.
 * @param rgba 작업 크기로 맞춘 사진의 픽셀. 긴 변이 options.workSize 이하여야 한다.
 * @param detail 결과 크기(긴 변 options.outputSize)로 맞춘 같은 사진. 주면 얼굴의 선을 더 정밀하게 뽑는다.
 * @param onStage 단계가 바뀔 때마다 불린다. 화면에 진행 상황을 보여 주고 싶으면 여기서 기다렸다가 돌아오면 된다.
 */
export async function photoToPainting(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  options: PhotoOptions = DEFAULT_PHOTO_OPTIONS,
  onStage?: (stage: PhotoStage) => void | Promise<void>,
  detail?: { width: number; height: number; rgba: Uint8ClampedArray },
): Promise<PhotoPainting> {
  // 1. 만화풍으로 다듬기: 윤곽은 남기고 자잘한 무늬를 뭉갠다
  await onStage?.('smooth');
  let smoothed = rgba;
  for (let pass = 0; pass < Math.round(options.smoothing); pass++) {
    smoothed = bilateral(smoothed, width, height, 4, 3, 28);
  }

  // 1-1. 얼굴은 다듬지 않는다: 살색인 곳(과 그 안의 눈·입)은 원본 그대로 되돌린다.
  // 다듬으면 작은 얼굴의 눈·코·입이 살색에 섞여 사라지기 때문이다.
  // 살색인 곳은 다듬은 사진에서 찾는다 (원본은 픽셀마다 색이 흔들려 구멍이 많이 난다).
  const reach = Math.max(4, Math.round(Math.max(width, height) / 130));
  const skin = options.faceLines ? skinMask(smoothed) : null;
  const closed = skin ? closeHoles(skin, width, height, reach) : null;
  if (closed && smoothed !== rgba) {
    const keep = dilate(closed, width, height, 2);
    for (let i = 0; i < keep.length; i++) {
      if (!keep[i]) continue;
      const o = i * 4;
      smoothed[o] = rgba[o];
      smoothed[o + 1] = rgba[o + 1];
      smoothed[o + 2] = rgba[o + 2];
    }
  }

  // 2. 색 묶기: 비슷한 색을 물감 수만큼의 묶음으로 나눈다
  await onStage?.('colors');
  const lab = toLab(smoothed);
  for (let i = 0; i < lab.length; i += 3) {
    lab[i + 1] *= CHROMA_WEIGHT;
    lab[i + 2] *= CHROMA_WEIGHT;
  }
  const { labels: rough, k } = quantize(lab, options.colors, 7);
  // 살색 전용 묶음의 번호. 얼굴과 팔을 한 면으로 만들 때만 쓰인다.
  const SKIN = k;
  // 묶음의 수: 살색 전용 묶음이 생기면 하나 늘어난다
  let groups = k;
  // 묶음마다의 대표 색 (칸을 합칠 때 색이 비슷한 이웃을 고르는 데 쓴다)
  const centers = new Float64Array((k + 1) * 4);
  for (let i = 0; i < rough.length; i++) {
    const c = rough[i] * 4;
    centers[c] += lab[i * 3];
    centers[c + 1] += lab[i * 3 + 1];
    centers[c + 2] += lab[i * 3 + 2];
    centers[c + 3]++;
  }
  /** 두 묶음의 색조(밝기를 뺀 색) 차이. 조명 때문에 생긴 명암은 밝기만 다르고, 다른 물건은 색조가 다르다. */
  const hueDistance = (a: number, b: number) => {
    if (a === LINE || b === LINE) return 90;
    const na = centers[a * 4 + 3] || 1;
    const nb = centers[b * 4 + 3] || 1;
    return Math.hypot(centers[a * 4 + 1] / na - centers[b * 4 + 1] / nb, centers[a * 4 + 2] / na - centers[b * 4 + 2] / nb);
  };
  const colorDistance = (a: number, b: number) => {
    // 윤곽선은 어느 물감 색과도 멀다고 본다: 작은 칸이 선이 아니라 색이 있는 이웃에 합쳐지게 한다
    if (a === LINE || b === LINE) return 90;
    const na = centers[a * 4 + 3] || 1;
    const nb = centers[b * 4 + 3] || 1;
    return Math.hypot(
      centers[a * 4] / na - centers[b * 4] / nb,
      centers[a * 4 + 1] / na - centers[b * 4 + 1] / nb,
      centers[a * 4 + 2] / na - centers[b * 4 + 2] / nb,
    );
  };
  let labels = modeFilter(rough, width, height, 2, k);
  labels = modeFilter(labels, width, height, 2, k);

  // 2-0. 가는 어두운 줄은 칸이 아니라 선으로 남긴다 (얼굴 안은 아래에서 따로 다룬다)
  let thin: Float32Array | null = null;
  if (options.thinLines) {
    const outside = new Uint8Array(width * height);
    for (let i = 0; i < outside.length; i++) outside[i] = closed && closed[i] ? 0 : 1;
    const sigma = Math.max(0.9, Math.max(width, height) / 700);
    const lum = luminance(rgba);
    thin = featureLines(lum, width, height, outside, sigma, { start: 0.075, range: 0.05, blob: 0 });
    // 짧은 토막(옷의 잔주름, 머리카락 끝, 사진의 잡티)은 지운다: 색칠할 그림에서는 잔선이 되어 지저분하다.
    // 벽의 줄무늬나 물건의 윤곽처럼 길게 이어진 줄만 남긴다.
    if (options.shortLineCut > 0) removeShortLines(thin, width, height, Math.round(Math.max(width, height) * options.shortLineCut), lum);
    // 줄이 있던 자리는 칸을 나눌 때 없는 것으로 친다: 줄 양옆의 색 묶음으로 메운다
    const keep = new Uint8Array(width * height);
    const everywhere = new Uint8Array(width * height).fill(1);
    for (let i = 0; i < keep.length; i++) keep[i] = thin[i] > 0.5 ? 0 : 1;
    fillHolesWithSkin(labels, keep, everywhere, width, height);
  }

  // 2-1. 얼굴: 눈·코·입을 칸이 아니라 선으로 남긴다
  // 선을 그려도 되는 곳(작업 크기)과, 얼굴의 크기를 짐작한 값
  let face: { inside: Uint8Array; size: number } | null = null;
  let skinColor: [number, number, number] | null = null;
  if (skin && closed) {
    // 살색 안에 뚫린 작은 구멍(눈, 입, 콧구멍)을 얼굴과 같은 색 묶음으로 메운다
    fillHolesWithSkin(labels, skin, closed, width, height);
    // 얼굴과 팔을 한 가지 살색 면으로 만든다 (명암으로 쪼개진 칸을 없앤다)
    // 살색은 색을 묶어 나온 묶음 가운데 하나를 빌려 쓰지 않고 전용 묶음으로 둔다.
    // 빌려 쓰면 그 묶음에 함께 들어 있는 그늘이나 갈색 물건의 색이 섞여 살색이 어둡게 나온다.
    const largest = flattenSkin(labels, closed, width, height, k, 0.12, SKIN);
    if (largest > 0) {
      groups = k + 1;
      // 칸을 합칠 때 쓰는 살색 묶음의 대표 색
      for (let i = 0; i < labels.length; i++) {
        if (labels[i] !== SKIN || !skin[i]) continue;
        centers[SKIN * 4] += lab[i * 3];
        centers[SKIN * 4 + 1] += lab[i * 3 + 1];
        centers[SKIN * 4 + 2] += lab[i * 3 + 2];
        centers[SKIN * 4 + 3]++;
      }
      skinColor = skinTone(rgba, labels, skin, SKIN);
    }
    // 가장 큰 살색 면의 넓이로 얼굴의 폭을 짐작한다. 한 면으로 만든 것이 없으면 사진 크기로 어림한다.
    const size = largest > 0 ? Math.sqrt(largest) : Math.sqrt(width * height) * 0.25;
    // 살색 면의 테두리(머리카락, 옷과 맞닿은 곳)는 뺀다: 거기는 칸의 경계선이 이미 있다
    face = { inside: erode(closed, width, height, Math.max(2, Math.round(size / 22))), size };
  }

  // 3. 결과 크기로 늘린 뒤 칸을 정리한다
  await onStage?.('regions');
  const out = fitSize(width, height, options.outputSize);
  let big = out.width === width && out.height === height ? labels : upscaleLabels(labels, width, height, out.width, out.height);
  if (big !== labels) big = modeFilter(big, out.width, out.height, 2, groups);
  const total = out.width * out.height;

  // 너무 작은 칸은 번호를 적거나 칠하기 어렵다: 이웃 칸에 합친다.
  // 그래도 칸이 너무 많으면 기준을 조금씩 올려 가며 더 합친다.
  let minArea = Math.max(4, Math.round(total * 0.0003));
  let comp = components(big, out.width, out.height);

  // 실제 윤곽이 없는 경계를 합친다: 조명 때문에 쪼개진 벽, 그늘, 옷의 주름이 한 칸이 된다
  if (options.edgeMerge > 0) {
    const edges = edgeStrength(smoothed, width, height);
    // 가는 줄이 지나가는 자리는 뺀다: 줄 자체가 뚜렷한 윤곽이라, 벽을 가로지르는 줄무늬가 있으면
    // 그 위를 지나는 경계가 모두 "윤곽이 있는 경계" 로 보이기 때문이다.
    if (thin) {
      const lines = new Uint8Array(thin.length);
      for (let i = 0; i < lines.length; i++) lines[i] = thin[i] > 0.2 ? 1 : 0;
      const near = dilate(lines, width, height, 4);
      for (let i = 0; i < edges.length; i++) if (near[i]) edges[i] = -1;
    }
    const strengthAt = (i: number) => {
      const x = i % out.width;
      const y = (i - x) / out.width;
      const sx = Math.min(width - 1, Math.floor(((x + 0.5) * width) / out.width));
      const sy = Math.min(height - 1, Math.floor(((y + 0.5) * height) / out.height));
      return edges[sy * width + sx];
    };
    for (let round = 0; round < 3; round++) {
      // 연분홍 붓질과 흰 바탕처럼 경계가 번져 있어도 색조가 다르면 다른 칸으로 둔다
      const mergeDistance = (a: number, b: number) => (hueDistance(a, b) > MAX_MERGE_HUE ? 999 : colorDistance(a, b));
      if (mergeWeakBorders(big, out.width, out.height, comp, strengthAt, options.edgeMerge, mergeDistance, 45) === 0) break;
      comp = components(big, out.width, out.height);
    }
    // 합친 뒤 남은 경계의 잔물결을 한 번 더 다듬는다
    big = modeFilter(big, out.width, out.height, 3, groups);
    comp = components(big, out.width, out.height);
  }
  // 색이 같아 나뉘지 않은 곳의 윤곽을 선으로 넣는다. 선이 닫혀 있으면 그 안팎이 서로 다른 칸이 된다.
  if (options.contours > 0) {
    const softness = Math.max(3.5, Math.max(width, height) / 190);
    // 다듬은 사진이 아니라 원본에서 찾는다: 다듬기는 색 차이가 작은 경계(흰 바닥과 흰 매트)를 지워 버린다.
    // 대신 넉넉히 흐려서 천의 결이나 누빔 줄 같은 잔무늬는 사라지게 한다. 물건의 테두리는 흐려도 "턱" 으로 남는다.
    // 흐릴수록 턱이 완만해지므로 기준도 그만큼 낮춘다.
    // 가는 어두운 줄(벽의 줄무늬, 글씨)은 먼저 지운다: 줄 둘레의 색으로 메운 사진에서 윤곽을 찾는다
    let lineMask: Uint8Array | null = null;
    if (thin) {
      const lines = new Uint8Array(thin.length);
      for (let i = 0; i < lines.length; i++) lines[i] = thin[i] > 0.2 ? 1 : 0;
      lineMask = dilate(lines, width, height, Math.ceil(softness * 0.6) + 1);
    }
    const source = lineMask ? fillMasked(rgba, width, height, lineMask) : rgba;
    const edges = contourEdges(
      source,
      width,
      height,
      1.0 / softness / options.contours,
      0.45 / softness / options.contours,
      Math.round(Math.max(width, height) * 0.06),
      softness,
    );
    // 얼굴 안과 가는 줄 자리는 뺀다: 거기는 따로 선을 그린다. 줄은 미리 지웠으므로 줄 자리만 피하면 된다.
    // 가는 줄은 미리 지웠으므로 줄 자리도 피하지 않는다: 피하면 줄무늬가 물건의 윤곽을 가로지르는 곳마다 윤곽이 끊긴다
    const avoid: Uint8Array | null = null;
    const map = new Float32Array(edges.length);
    for (let i = 0; i < map.length; i++) {
      if (edges[i] && !(closed && closed[i]) && !(avoid && avoid[i])) map[i] = 1;
    }
    const bigMap = upscaleMap(map, width, height, out.width, out.height);
    // 윤곽선은 색으로 나뉘지 않는 곳(양쪽이 같은 색 묶음)에만 넣는다. 양쪽 색이 이미 다르면 칸의 경계가 그 자리에
    // 선을 그린다. 거기까지 윤곽선을 넣으면 그늘의 경계(밝은 노랑과 어두운 노랑)가 선으로 굳어 음영을 합칠 수 없다.
    const labelsBefore = big.slice();
    const reachSide = Math.max(3, Math.round(Math.max(out.width, out.height) / 300));
    const sameAround = (i: number) => {
      const own = labelsBefore[i];
      const x = i % out.width;
      for (const [dx, dy] of [[reachSide, 0], [-reachSide, 0], [0, reachSide], [0, -reachSide]]) {
        const nx = x + dx;
        const ny = (i - x) / out.width + dy;
        if (nx < 0 || ny < 0 || nx >= out.width || ny >= out.height) continue;
        if (labelsBefore[ny * out.width + nx] !== own) return false;
      }
      return true;
    };
    // 양쪽이 모두 밝은 무채색(흰 옷과 벽에 진 회색 그림자)이면 색 묶음이 달라도 윤곽선을 넣는다.
    // 회색끼리는 아래의 음영 합치기가 합쳐 버리므로, 진짜 윤곽(흰 옷의 테두리)은 선으로 남겨야 한다.
    // 그림자 가장자리처럼 흐린 선은 음영 합치기 전에 다시 지운다 (밝기 차이가 서서히 바뀌는 선).
    const greyLabel = (l: number) => {
      if (l === LINE) return true;
      const k = centers[l * 4 + 3] || 1;
      return Math.hypot(centers[l * 4 + 1] / k, centers[l * 4 + 2] / k) < SHADE_MIN_CHROMA && centers[l * 4] / k >= SHADE_DARK;
    };
    const greysAround = (i: number) => {
      const x = i % out.width;
      if (!greyLabel(labelsBefore[i])) return false;
      for (const [dx, dy] of [[reachSide, 0], [-reachSide, 0], [0, reachSide], [0, -reachSide]]) {
        const nx = x + dx;
        const ny = (i - x) / out.width + dy;
        if (nx < 0 || ny < 0 || nx >= out.width || ny >= out.height) continue;
        if (!greyLabel(labelsBefore[ny * out.width + nx])) return false;
      }
      return true;
    };
    let placed = 0;
    for (let i = 0; i < total; i++) {
      if (bigMap[i] > 0.3 && (sameAround(i) || greysAround(i))) {
        big[i] = LINE;
        placed++;
      }
    }
    if (placed > 0) comp = components(big, out.width, out.height);
  }

  // 음영 합치기: 같은 물건의 그늘과 밝은 곳(색조는 같고 밝기만 다름)을 한 칸으로 합친다.
  // 두 칸 사이에 검은 윤곽선(가는 줄)이 지나가면 서로 다른 물건이므로 합치지 않는다.
  // 윤곽을 잡아 넣은 선(LINE) 으로 나뉜 칸은 서로 맞닿지 않으므로 저절로 합쳐지지 않는다.
  if (options.shadeMerge > 0) {
    const lineNear = (() => {
      if (!thin) return null;
      const lines = new Uint8Array(thin.length);
      for (let i = 0; i < lines.length; i++) lines[i] = thin[i] > 0.25 ? 1 : 0;
      return dilate(lines, width, height, 2);
    })();
    const lineAt = (i: number) => {
      if (!lineNear) return 0;
      const x = i % out.width;
      const y = (i - x) / out.width;
      const sx = Math.min(width - 1, Math.floor(((x + 0.5) * width) / out.width));
      const sy = Math.min(height - 1, Math.floor(((y + 0.5) * height) / out.height));
      return lineNear[sy * width + sx];
    };
    const meanOf = (g: number) => {
      const n = centers[g * 4 + 3] || 1;
      return [centers[g * 4] / n, centers[g * 4 + 1] / n, centers[g * 4 + 2] / n];
    };
    const maxL = SHADE_MAX_LIGHTNESS * options.shadeMerge;
    /** 어두운 두 색 가운데 한쪽만 무채색인가 (남색 옷과 그 검은 그늘, 또는 남색 옷과 짙은 회색 배경) */
    const darkMixed = (a: number, b: number) => {
      if (a === LINE || b === LINE) return false;
      const [la, aa, ba] = meanOf(a);
      const [lb, ab, bb] = meanOf(b);
      if (la >= SHADE_DARK || lb >= SHADE_DARK) return false;
      return Math.hypot(aa, ba) < SHADE_DARK_TINT !== Math.hypot(ab, bb) < SHADE_DARK_TINT;
    };
    /** 두 색의 색조 각도 차이 (도) */
    const hueGap = (a1: number, b1: number, a2: number, b2: number) => {
      const d = Math.abs(Math.atan2(b1, a1) - Math.atan2(b2, a2)) * (180 / Math.PI);
      return d > 180 ? 360 - d : d;
    };
    /** 음영 관계인 두 색 묶음의 거리: 색조 각도 차이. 음영이 아니면 아주 멀다. */
    const shadeDistance = (a: number, b: number) => {
      if (a === b) return 0;
      if (a === LINE || b === LINE) return 999;
      const [la, aa, ba] = meanOf(a);
      const [lb, ab, bb] = meanOf(b);
      if (Math.abs(la - lb) > maxL) return 999;
      const ca = Math.hypot(aa, ba);
      const cb = Math.hypot(ab, bb);
      // 어두운 무채색끼리 (검은 머리와 그 그늘, 검은 옷의 주름): 색조가 없으므로 밝기만 본다.
      // 남색처럼 어두워도 색이 있는 것은 아래의 색조 비교를 따른다: 남색 옷과 짙은 회색 배경이 합쳐지면 안 된다.
      if (la < SHADE_DARK && lb < SHADE_DARK) {
        const step = Math.abs(la - lb);
        if (ca < SHADE_DARK_TINT && cb < SHADE_DARK_TINT) return step < SHADE_DARK_STEP * options.shadeMerge ? 0 : 999;
        // 한쪽만 무채색: 남색 옷의 짙은 그늘(거의 검정)일 수도, 남색 옷 뒤의 짙은 회색 배경일 수도 있다.
        // 밝기가 가까우면 일단 후보로 두고, 맞닿은 길이로 가른다 (그늘은 옷에 둘러싸여 있다: darkMixed 참고)
        if (ca < SHADE_DARK_TINT || cb < SHADE_DARK_TINT) return step < SHADE_DARK_STEP * 1.5 * options.shadeMerge ? 1 : 999;
      }
      // 밝은 무채색끼리 (흰 벽과 벽에 진 회색 그림자): 밝기 차이가 크지 않을 때만.
      // 흰 옷과 흰 벽은 그 사이에 잡아 넣은 윤곽선 때문에 거의 맞닿지 않아, 아래의 맞닿은 길이 기준에서 걸러진다.
      if (ca < SHADE_MIN_CHROMA && cb < SHADE_MIN_CHROMA) return Math.abs(la - lb) < SHADE_GREY_STEP * options.shadeMerge ? 0 : 999;
      if (ca < SHADE_MIN_CHROMA || cb < SHADE_MIN_CHROMA) return 999;
      return hueGap(aa, ba, ab, bb);
    };
    // 그늘과 합친 칸의 색은 선명한 색(물건 본래의 색) 쪽으로: 그늘은 어둡고 탁하며, 넓이로만 고르면
    // 그늘이 더 넓은 곳(볼, 옷의 아래쪽)이 그늘 색으로 칠해진다. 다만 넓이도 함께 본다.
    // 무리 전체의 평균 색(넓이로 가중)에 가장 가까운 색 묶음을 고르되, 선명한 쪽을 조금 더 쳐준다.
    // 빨간 볼과 그 어두운 그늘은 평균이 빨강 쪽이고, 남색 바지와 좁은 파란 반사광은 평균이 남색 쪽이다.
    const vivid = (byLabel: Map<number, number>) => {
      let total = 0;
      const mean = [0, 0, 0];
      for (const [label, area] of byLabel) {
        const c = meanOf(label);
        for (let k = 0; k < 3; k++) mean[k] += c[k] * area;
        total += area;
      }
      for (let k = 0; k < 3; k++) mean[k] /= total || 1;
      let best = -1;
      let bestScore = Infinity;
      for (const [label] of byLabel) {
        const c = meanOf(label);
        const score = Math.hypot(c[0] - mean[0], c[1] - mean[1], c[2] - mean[2]) - Math.hypot(c[1], c[2]) * VIVID_PULL;
        if (score < bestScore) {
          bestScore = score;
          best = label;
        }
      }
      return best;
    };
    /** 칸마다 둘레(다른 칸과 맞닿은 픽셀 수) */
    const perimeterOf = (c: typeof comp) => {
      const per = new Uint32Array(c.count + 1);
      const n = out.width * out.height;
      for (let i = 0; i < n; i++) {
        const a = c.ids[i];
        const x = i % out.width;
        if ((x > 0 && c.ids[i - 1] !== a) || (x < out.width - 1 && c.ids[i + 1] !== a) || (i >= out.width && c.ids[i - out.width] !== a) || (i < n - out.width && c.ids[i + out.width] !== a)) per[a]++;
      }
      return per;
    };
    /** 윤곽선 토막마다 맞닿은 칠하는 칸의 수 */
    const touchCount = (c: typeof comp) => {
      const touching = new Map<number, Set<number>>();
      const n = out.width * out.height;
      const note = (lineId: number, other: number) => {
        if (c.labelOf[other] === LINE) return;
        let set = touching.get(lineId);
        if (!set) touching.set(lineId, (set = new Set()));
        set.add(other);
      };
      for (let i = 0; i < n; i++) {
        const a = c.ids[i];
        if (c.labelOf[a] !== LINE) continue;
        const x = i % out.width;
        if (x > 0) note(a, c.ids[i - 1]);
        if (x < out.width - 1) note(a, c.ids[i + 1]);
        if (i >= out.width) note(a, c.ids[i - out.width]);
        if (i < n - out.width) note(a, c.ids[i + out.width]);
      }
      return touching;
    };
    // 서로 다른 색이지만 음영 관계인 두 칸(흰 벽과 벽의 회색 그림자) 사이에만 잡힌 윤곽선은 그늘의 경계다: 지운다.
    // 같은 색 두 칸 사이의 윤곽선(흰 벽 앞의 흰 옷)은 그 선이 아니면 나뉘지 않으므로 남긴다.
    {
      const around = touchCount(comp);
      const inkedLine = new Uint32Array(comp.count + 1);
      const sharpLine = new Uint32Array(comp.count + 1);
      const lumSrc = luminance(rgba);
      const lumOut = (x: number, y: number) => {
        const sx = Math.min(width - 1, Math.max(0, Math.floor(((x + 0.5) * width) / out.width)));
        const sy = Math.min(height - 1, Math.max(0, Math.floor(((y + 0.5) * height) / out.height)));
        return lumSrc[sy * width + sx];
      };
      const r = Math.max(4, Math.round(Math.max(out.width, out.height) / 200));
      for (let i = 0; i < out.width * out.height; i++) {
        const id = comp.ids[i];
        if (comp.labelOf[id] !== LINE) continue;
        if (lineAt(i)) inkedLine[id]++;
        const x = i % out.width;
        const y = (i - x) / out.width;
        const step = Math.max(Math.abs(lumOut(x - r, y) - lumOut(x + r, y)), Math.abs(lumOut(x, y - r) - lumOut(x, y + r)));
        if (step > SHARP_STEP) sharpLine[id]++;
      }
      const shadeEdge = new Uint8Array(comp.count + 1);
      let count = 0;
      for (const [id, set] of around) {
        if (set.size !== 2 || inkedLine[id] > comp.sizes[id] * 0.3 || sharpLine[id] > comp.sizes[id] * SHARP_FRACTION) continue;
        const [p, q] = [...set];
        const la = comp.labelOf[p];
        const lb = comp.labelOf[q];
        if (la === lb || shadeDistance(la, lb) > SHADE_HUE_DEG * options.shadeMerge) continue;
        shadeEdge[id] = 1;
        count++;
      }
      if (count > 0 && splitIntoNeighbours(big, out.width, out.height, comp, shadeEdge, LINE) > 0) comp = components(big, out.width, out.height);
    }
    // 합치기 전에 두 칸 이상을 가르던 윤곽선 픽셀. 합친 뒤 한 칸 안에 남은 토막 가운데 이런 것만 지운다.
    // (처음부터 한 칸 안에 끊겨 있던 선, 예를 들어 흰 벽 앞 흰 옷의 덜 닫힌 윤곽은 그대로 둔다)
    // 윤곽선 픽셀마다: 합치기 전에 그 선의 양쪽이 서로 다른 색 묶음이었는가 (그늘의 경계를 따라 잡힌 선)
    const separating = new Uint8Array(out.width * out.height);
    {
      const n = out.width * out.height;
      for (let i = 0; i < n; i++) {
        if (big[i] !== LINE) continue;
        const x = i % out.width;
        let first = -1;
        const look = (j: number) => {
          const l = big[j];
          if (l === LINE) return;
          if (first === -1) first = l;
          else if (l !== first) separating[i] = 1;
        };
        // 선은 몇 픽셀 굵기이므로 조금 떨어진 양옆까지 본다
        for (const d of [1, 3, 5]) {
          if (x >= d) look(i - d);
          if (x < out.width - d) look(i + d);
          if (i >= out.width * d) look(i - out.width * d);
          if (i < n - out.width * d) look(i + out.width * d);
        }
      }
    }
    /** 이보다 짧은(픽셀 수) 윤곽선 토막은 양쪽 색과 상관없이 잔선으로 본다 */
    const shortLine = Math.max(out.width, out.height) * 0.1;
    // 원본 사진의 밝기 (작업 크기). 두 칸의 경계에서 밝기가 "뚝" 떨어지는지 본다.
    const lumWork = luminance(rgba);
    const lumAt = (x: number, y: number) => {
      const sx = Math.min(width - 1, Math.max(0, Math.floor(((x + 0.5) * width) / out.width)));
      const sy = Math.min(height - 1, Math.max(0, Math.floor(((y + 0.5) * height) / out.height)));
      return lumWork[sy * width + sx];
    };
    /**
     * 맞닿은 두 칸마다, 경계 가운데 밝기가 또렷하게 바뀌는 자리의 비율.
     * 벽에 진 그림자의 가장자리는 밝기가 서서히 바뀌지만, 흰 옷과 그 옆 그림자 사이는 밝기가 뚝 바뀐다.
     */
    const sharpBorder = (c: typeof comp) => {
      const stride = c.count + 1;
      const stat = new Map<number, [number, number]>();
      const reach = Math.max(2, Math.round(Math.max(out.width, out.height) / 400));
      const n = out.width * out.height;
      const visit = (i: number, j: number, dx: number, dy: number) => {
        const a = c.ids[i];
        const b = c.ids[j];
        if (a === b || c.labelOf[a] === LINE || c.labelOf[b] === LINE) return;
        const x = i % out.width;
        const y = (i - x) / out.width;
        const step = Math.abs(lumAt(x - dx * reach, y - dy * reach) - lumAt(x + dx * (reach + 1), y + dy * (reach + 1)));
        const key = a < b ? a * stride + b : b * stride + a;
        const e = stat.get(key) ?? [0, 0];
        e[0]++;
        if (step > SHARP_STEP) e[1]++;
        stat.set(key, e);
      };
      for (let i = 0; i < n; i++) {
        if (i % out.width < out.width - 1) visit(i, i + 1, 1, 0);
        if (i < n - out.width) visit(i, i + out.width, 0, 1);
      }
      return (a: number, b: number) => {
        const e = stat.get(a < b ? a * stride + b : b * stride + a);
        return e ? e[1] / e[0] : 0;
      };
    };
    for (let round = 0; round < 3; round++) {
      const perimeter = perimeterOf(comp);
      const sharp = sharpBorder(comp);
      const contactOk = (a: number, b: number, length: number) => {
        // 밝은 무채색끼리(흰 벽과 그림자, 흰 옷과 그림자): 경계의 상당 부분에서 밝기가 뚝 바뀌면 다른 물건이다
        const ma = meanOf(comp.labelOf[a]);
        const mb = meanOf(comp.labelOf[b]);
        const greys = Math.hypot(ma[1], ma[2]) < SHADE_MIN_CHROMA && Math.hypot(mb[1], mb[2]) < SHADE_MIN_CHROMA && (ma[0] >= SHADE_DARK || mb[0] >= SHADE_DARK);
        if (greys && sharp(a, b) > SHARP_FRACTION) return false;
        if (darkMixed(comp.labelOf[a], comp.labelOf[b])) {
          // 무채색 쪽이 유채색 쪽 안에 들어 있는 그늘이어야 한다: 무채색 칸이 더 작고, 그 둘레의 절반 이상이 유채색 칸과 맞닿는다.
          // (넓은 짙은 회색 배경이 남색 옷 조각을 삼키지 않게)
          const neutral = Math.hypot(...meanOf(comp.labelOf[a]).slice(1)) < SHADE_DARK_TINT ? a : b;
          const tinted = neutral === a ? b : a;
          return comp.sizes[neutral] < comp.sizes[tinted] && length >= SHADE_MIXED_CONTACT * perimeter[neutral];
        }
        return length >= SHADE_MIN_CONTACT * Math.min(perimeter[a], perimeter[b]);
      };
      // "윤곽선이 없는 자리" 가 경계의 대부분이면 합친다 (경계 세기 대신 선이 있는지를 본다)
      // 남색 옷과 그 검은 그늘처럼 한쪽만 무채색인 짝은, 바로 맞닿아 합칠 때만 가깝다고 본다.
      // 그늘을 사이에 두고 남색 옷과 짙은 회색 배경이 한 무리로 이어지지 않게 한다.
      const linkDistance = (x: number, y: number) => (darkMixed(x, y) ? 999 : shadeDistance(x, y));
      if (mergeWeakBorders(big, out.width, out.height, comp, lineAt, 0.5, shadeDistance, SHADE_HUE_DEG * options.shadeMerge, vivid, contactOk, linkDistance) === 0) break;
      comp = components(big, out.width, out.height);
    }
    // 그늘의 경계를 따라 잡혔던 윤곽선(LINE) 토막은, 그늘을 합친 뒤 한 칸 안에 덩그러니 남는다.
    // 한 칸에만 맞닿아 있고 검은 윤곽선(가는 줄)과 겹치지 않는 토막은 그 칸에 합친다.
    // (팔과 몸 사이처럼 진짜 윤곽은 가는 줄로 따로 그려지므로 사라지지 않는다)
    const touching = touchCount(comp);
    const inked = new Uint32Array(comp.count + 1);
    const wasSeparating = new Uint32Array(comp.count + 1);
    for (let i = 0; i < out.width * out.height; i++) {
      const a = comp.ids[i];
      if (comp.labelOf[a] !== LINE) continue;
      if (lineAt(i)) inked[a]++;
      if (separating[i]) wasSeparating[a]++;
    }
    const stray = new Uint8Array(comp.count + 1);
    let strays = 0;
    for (let id = 1; id <= comp.count; id++) {
      if (comp.labelOf[id] !== LINE) continue;
      // 한 칸 안에 덩그러니 남았고 검은 잉크 선도 아닌 토막 가운데, 그늘의 경계였던 것과 아주 짧은 것만 지운다.
      // 양쪽이 같은 색인 긴 토막(흰 벽 앞 흰 옷의 덜 닫힌 윤곽)은 남긴다.
      const lonely = (touching.get(id)?.size ?? 0) <= 1 && inked[id] < comp.sizes[id] * 0.5;
      if (lonely && (wasSeparating[id] > comp.sizes[id] * 0.3 || comp.sizes[id] < shortLine)) {
        stray[id] = 1;
        strays++;
      }
    }
    if (strays > 0 && splitIntoNeighbours(big, out.width, out.height, comp, stray, LINE) > 0) comp = components(big, out.width, out.height);
  }

  // 윤곽선은 칠하는 칸이 아니므로 가늘어도 그대로 둔다. 먼지처럼 아주 작은 토막만 이웃에 합친다.
  const lineDust = Math.max(6, Math.round(total * 0.00002));
  for (let round = 0; round < 60; round++) {
    const selected = new Uint8Array(comp.count + 1);
    let small = 0;
    let paintable = 0;
    for (let id = 1; id <= comp.count; id++) {
      const isLine = comp.labelOf[id] === LINE;
      if (!isLine) paintable++;
      if (comp.sizes[id] < (isLine ? lineDust : minArea)) {
        selected[id] = 1;
        small++;
      }
    }
    if (small === 0) {
      if (paintable <= options.maxRegions) break;
      minArea = Math.ceil(minArea * 1.35);
      continue;
    }
    if (absorb(big, out.width, out.height, comp, selected, colorDistance) === 0) break;
    comp = components(big, out.width, out.height);
  }

  // 실처럼 가느다란 칸도 칠하기 어렵다: 번호를 놓을 자리의 여유가 거의 없는 칸을 한 번 더 합친다.
  for (let round = 0; round < 3; round++) {
    const seg: Segmentation = { ids: Uint16Array.from(comp.ids), count: comp.count };
    const info = describeRegions(seg, out.width, out.height);
    const selected = new Uint8Array(comp.count + 1);
    let thin = 0;
    for (const r of info) {
      if (comp.labelOf[r.id] !== LINE && r.clearance < Math.max(3, out.width / 400) && comp.count - thin > 1) {
        selected[r.id] = 1;
        thin++;
      }
    }
    if (thin === 0 || absorb(big, out.width, out.height, comp, selected, colorDistance) === 0) break;
    comp = components(big, out.width, out.height);
  }

  // 폭이 좁고 길쭉한 칸(띠)을 없애, 띠 양쪽의 두 줄을 가운데의 한 줄로 만든다
  if (options.narrowStrip > 0) {
    const limit = Math.max(3, Math.max(out.width, out.height) * options.narrowStrip);
    for (let round = 0; round < 3; round++) {
      const seg: Segmentation = { ids: Uint16Array.from(comp.ids), count: comp.count };
      const info = describeRegions(seg, out.width, out.height);
      const selected = new Uint8Array(comp.count + 1);
      let strips = 0;
      let paintable = 0;
      for (const r of info) if (comp.labelOf[r.id] !== LINE) paintable++;
      for (const r of info) {
        if (comp.labelOf[r.id] === LINE || paintable - strips <= 1) continue;
        const c = Math.max(1, r.clearance);
        if (c < limit && r.pixels / (c * c) > STRIP_ELONGATION) {
          selected[r.id] = 1;
          strips++;
        }
      }
      if (strips === 0 || splitIntoNeighbours(big, out.width, out.height, comp, selected, LINE) === 0) break;
      comp = components(big, out.width, out.height);
    }
  }

  // 4. 선화와 번호
  await onStage?.('lines');
  // 윤곽선 조각은 그 자체가 선이다
  const isLineComp = new Uint8Array(comp.count + 1);
  for (let id = 1; id <= comp.count; id++) if (comp.labelOf[id] === LINE) isLineComp[id] = 1;
  const darkness = drawLines(comp.ids, out.width, out.height, Math.max(1.5, out.width / 850), isLineComp);
  if (thin) {
    // 가는 줄을 결과 크기로 늘려 선화에 더한다. 흐릿한 가장자리는 잘라 내 또렷한 선으로 만든다.
    const bigThin = upscaleMap(thin, width, height, out.width, out.height);
    for (let i = 0; i < darkness.length; i++) {
      const t = Math.min(1, Math.max(0, (bigThin[i] - 0.35) / 0.3));
      const line = Math.round(t * t * (3 - 2 * t) * 255);
      if (line > darkness[i]) darkness[i] = line;
    }
  }
  if (face) {
    // 얼굴의 선은 결과 크기에서 뽑는다. 작업 크기에서 뽑아 늘리면 작은 얼굴의 선이 뭉개진다.
    const up = out.width / width;
    const lum =
      detail && detail.width === out.width && detail.height === out.height
        ? luminance(detail.rgba)
        : upscaleMap(luminance(rgba), width, height, out.width, out.height);
    const inside = new Float32Array(face.inside.length);
    for (let i = 0; i < inside.length; i++) inside[i] = face.inside[i];
    const insideBig = upscaleMap(inside, width, height, out.width, out.height);
    const mask = new Uint8Array(insideBig.length);
    for (let i = 0; i < mask.length; i++) mask[i] = insideBig[i] > 0.5 ? 1 : 0;
    // 얼굴 폭에 비례해 선의 기본 굵기를 정한다. 작은 얼굴일수록 가는 선이 된다.
    const sigma = Math.min(3.2, Math.max(1, (face.size * up) / 190));
    const ink = featureLines(lum, out.width, out.height, mask, sigma);
    for (let i = 0; i < darkness.length; i++) {
      const line = Math.round(ink[i] * 255);
      if (line > darkness[i]) darkness[i] = line;
    }
  }
  // 칠하는 칸에만 번호를 매긴다. 윤곽선이 지나가는 자리는 칸 번호 0 (칠할 수 없는 곳) 이 된다.
  const newId = new Uint16Array(comp.count + 1);
  const labelOfRegion: number[] = [0];
  for (let id = 1; id <= comp.count; id++) {
    if (isLineComp[id]) continue;
    newId[id] = labelOfRegion.length;
    labelOfRegion.push(comp.labelOf[id]);
  }
  const ids = new Uint16Array(total);
  for (let i = 0; i < total; i++) ids[i] = newId[comp.ids[i]];
  const seg: Segmentation = { ids, count: labelOfRegion.length - 1 };
  const regions = describeRegions(seg, out.width, out.height, darkness, 128);

  // 묶음마다의 색. 칸 전체의 평균을 내면, 칸에 메워 넣은 검은 테두리 선과 경계의 번진 색이 섞여 색이 탁해진다.
  // 그래서 "원래 그 색 묶음으로 분류된 픽셀" 만 모아, 원본 사진에서 채널마다 가운데 값을 쓴다.
  // 가운데 값은 테두리 근처의 어두운 픽셀이 조금 섞여 있어도 흔들리지 않는다.
  const sums = new Float64Array(groups * 4);
  const hist = new Uint32Array(groups * 3 * 256);
  const pure = new Float64Array(groups);
  for (let y = 0; y < out.height; y++) {
    const sy = Math.min(height - 1, Math.floor(((y + 0.5) * height) / out.height));
    for (let x = 0; x < out.width; x++) {
      const sx = Math.min(width - 1, Math.floor(((x + 0.5) * width) / out.width));
      const label = big[y * out.width + x];
      if (label === LINE) continue;
      const si = sy * width + sx;
      const o = si * 4;
      sums[label * 4] += smoothed[o];
      sums[label * 4 + 1] += smoothed[o + 1];
      sums[label * 4 + 2] += smoothed[o + 2];
      sums[label * 4 + 3]++;
      const own = label === SKIN ? skin !== null && skin[si] === 1 : rough[si] === label;
      if (!own || (thin && thin[si] > 0.1)) continue;
      pure[label]++;
      const h = label * 768;
      hist[h + rgba[o]]++;
      hist[h + 256 + rgba[o + 1]]++;
      hist[h + 512 + rgba[o + 2]]++;
    }
  }
  for (let label = 0; label < groups; label++) {
    // 원래 그 색이던 픽셀이 너무 적으면 (다른 묶음에 거의 다 먹힌 경우) 평균을 그대로 쓴다
    const n = pure[label];
    if (n < Math.max(16, sums[label * 4 + 3] * 0.05)) continue;
    for (let c = 0; c < 3; c++) {
      const h = label * 768 + c * 256;
      let seen = 0;
      let v = 0;
      while (v < 255 && seen + hist[h + v] <= n / 2) seen += hist[h + v++];
      sums[label * 4 + c] = v * sums[label * 4 + 3];
    }
  }
  // 쓰이는 묶음에만 번호를 매긴다. 넓게 쓰이는 색이 앞 번호다.
  const used = [];
  // 살색 묶음의 색은 원본 사진의 살색에서 따로 구한 값으로 바꾼다
  if (skinColor && sums[SKIN * 4 + 3] > 0) {
    const count = sums[SKIN * 4 + 3];
    sums[SKIN * 4] = skinColor[0] * count;
    sums[SKIN * 4 + 1] = skinColor[1] * count;
    sums[SKIN * 4 + 2] = skinColor[2] * count;
  }
  for (let label = 0; label < groups; label++) if (sums[label * 4 + 3] > 0) used.push(label);
  used.sort((a, b) => sums[b * 4 + 3] - sums[a * 4 + 3]);
  const numberOf = new Int16Array(groups);
  const palette: PaletteEntry[] = used.map((label, index) => {
    numberOf[label] = index + 1;
    const count = sums[label * 4 + 3];
    return { number: index + 1, color: toHex(sums[label * 4] / count, sums[label * 4 + 1] / count, sums[label * 4 + 2] / count) };
  });

  return {
    width: out.width,
    height: out.height,
    seg,
    darkness,
    regions,
    assignment: regions.map((r) => numberOf[labelOfRegion[r.id]]),
    palette,
    smoothed: { width, height, rgba: smoothed },
  };
}
