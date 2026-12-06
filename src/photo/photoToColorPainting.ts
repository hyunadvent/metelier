import { buildFromColored, DEFAULT_COLOR_BUILD, type ColorBuildResult, type ColorBuildSettings } from '../editor/colorV2/buildFromColored';
import { bilateral } from './imageOps';
import { fitSize, type PhotoStage } from './photoToPainting';

/**
 * 사진으로 색칠 그림 만들기 (두 번째 방식).
 * 사진을 만화풍 그림으로 다듬은 뒤, 그 그림에서 색과 칸을 나누는 일은 기본 그림을 만들 때와 같은 로직(colorV2 의 buildFromColored)에 맡긴다.
 * 그래서 칸을 나누는 규칙을 고치면 기본 그림과 사진 그림이 함께 바뀐다.
 */
export interface PhotoColorOptions {
  /** 결과 그림의 긴 변 (픽셀) */
  outputSize: number;
  /** 다듬는 횟수. 많을수록 자잘한 무늬가 사라지고 면이 평평해진다 */
  smoothing: number;
  /** 칸을 나누는 설정 가운데 기본값(DEFAULT_COLOR_BUILD)과 다르게 줄 것 (난이도마다 다르다) */
  settings: Partial<ColorBuildSettings>;
}

export const DEFAULT_PHOTO_COLOR_OPTIONS: PhotoColorOptions = {
  outputSize: 2048,
  smoothing: 3,
  settings: {},
};

/** 다듬은 그림을 결과 크기로 부드럽게 키운다 (이웃 네 픽셀을 섞는다) */
export function upscaleRgba(src: Uint8ClampedArray | Uint8Array, width: number, height: number, outWidth: number, outHeight: number): Uint8ClampedArray {
  const out = new Uint8ClampedArray(outWidth * outHeight * 4);
  const kx = width / outWidth;
  const ky = height / outHeight;
  for (let y = 0; y < outHeight; y++) {
    const sy = Math.min(height - 1, Math.max(0, (y + 0.5) * ky - 0.5));
    const y0 = Math.floor(sy);
    const y1 = Math.min(height - 1, y0 + 1);
    const fy = sy - y0;
    for (let x = 0; x < outWidth; x++) {
      const sx = Math.min(width - 1, Math.max(0, (x + 0.5) * kx - 0.5));
      const x0 = Math.floor(sx);
      const x1 = Math.min(width - 1, x0 + 1);
      const fx = sx - x0;
      const a = (y0 * width + x0) * 4;
      const b = (y0 * width + x1) * 4;
      const c = (y1 * width + x0) * 4;
      const d = (y1 * width + x1) * 4;
      const o = (y * outWidth + x) * 4;
      for (let ch = 0; ch < 3; ch++) {
        const top = src[a + ch] + (src[b + ch] - src[a + ch]) * fx;
        const bottom = src[c + ch] + (src[d + ch] - src[c + ch]) * fx;
        out[o + ch] = top + (bottom - top) * fy;
      }
      out[o + 3] = 255;
    }
  }
  return out;
}

/**
 * 사진을 색칠 그림으로 바꾼다.
 * @param rgba 작업 크기로 맞춘 사진의 픽셀
 * @param onStage 단계가 바뀔 때마다 불린다. 화면에 진행 상황을 보여 주고 싶으면 여기서 기다렸다가 돌아오면 된다.
 */
export async function photoToColorPainting(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  options: PhotoColorOptions = DEFAULT_PHOTO_COLOR_OPTIONS,
  onStage?: (stage: PhotoStage) => void | Promise<void>,
): Promise<ColorBuildResult> {
  // 1. 만화풍으로 다듬기: 윤곽은 남기고 자잘한 무늬를 뭉갠다
  await onStage?.('smooth');
  let smoothed = rgba;
  for (let pass = 0; pass < Math.round(options.smoothing); pass++) {
    smoothed = bilateral(smoothed, width, height, 4, 3, 28);
    // 다듬는 사이사이 화면이 멈추지 않게 틈을 준다
    await onStage?.('smooth');
  }

  // 2. 다듬은 그림을 결과 크기로 키워, 기본 그림과 같은 로직으로 색과 칸을 나눈다
  await onStage?.('colors');
  const out = fitSize(width, height, options.outputSize);
  const colored = upscaleRgba(smoothed, width, height, out.width, out.height);
  await onStage?.('regions');
  const result = buildFromColored(colored, out.width, out.height, { ...DEFAULT_COLOR_BUILD, ...options.settings });
  await onStage?.('lines');
  return result;
}
