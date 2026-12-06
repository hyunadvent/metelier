import { LINE_THRESHOLD } from './buildFromColored';

/** 선화의 이보다 옅은 얼룩(JPEG 잡티, 종이 결)은 선이 아니다 */
const LINEART_NOISE = 32;

/**
 * 선화를 색칠본 위에 겹쳐, 선화의 선이 검은 테두리로 그려진 색칠본을 만든다.
 *
 * 색칠본의 선이 가늘거나 회색이면 테두리로 잡히지 않아 선이 군데군데 끊긴다. 선화를 따로 받은 그림은
 * 선을 선화에서 가져온다: 선화에서 선으로 보는 진하기(LINE_THRESHOLD) 이상은 검정으로,
 * 그보다 옅은 가장자리는 진한 만큼 어둡게 한다. 이렇게 만든 색칠본으로 나머지 과정(buildFromColored)은 그대로다.
 *
 * @param colored 색칠본 RGBA (선화와 같은 크기로, 선화에 맞춰 둔 것)
 * @param lineDarkness 선화의 어두운 정도 (segment.ts 의 toDarkness)
 */
export function inkOverColored(colored: Uint8ClampedArray | Uint8Array, lineDarkness: Uint8Array): Uint8ClampedArray {
  const out = new Uint8ClampedArray(colored);
  for (let i = 0; i < lineDarkness.length; i++) {
    const d = lineDarkness[i];
    if (d < LINEART_NOISE) continue;
    const keep = 1 - Math.min(1, d / LINE_THRESHOLD);
    out[i * 4] = Math.round(colored[i * 4] * keep);
    out[i * 4 + 1] = Math.round(colored[i * 4 + 1] * keep);
    out[i * 4 + 2] = Math.round(colored[i * 4 + 2] * keep);
  }
  return out;
}
