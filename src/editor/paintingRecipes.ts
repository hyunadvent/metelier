import type { BuildSettings } from './buildPainting';

/**
 * 그림마다 만드는 법 (editor/rebuild.ts 가 읽는다). 만드는 과정과 기본값은 모든 그림이 같고 (buildPainting.ts),
 * 여기에는 그림마다 다른 것만 적는다: 받은 원본, 만들 크기, 기본값과 다르게 쓴 값.
 *
 * 값을 바꿔 색칠본과 맞추기보다, 측정값(색칠본과 다른 픽셀 비율)이 나쁘면 로직을 고쳐 모든 그림에 쓰는 것이 원칙이다.
 * settings 에 적는 값도 긴 쪽 2048 기준이다 (그림 크기에 맞춰 바꿔 쓴다).
 */
export interface PaintingRecipe {
  id: string;
  /** 만들 크기 (픽셀) */
  width: number;
  height: number;
  /**
   * 받은 원본. 'package' 는 원본 이미지가 남아 있지 않아 그림 패키지의 선 그림(lines.png)과
   * 완성 그림(reference.png)을 원본으로 쓴다는 뜻이다.
   */
  source: { lineart: string; colored: string } | 'package';
  /**
   * 색칠본이 선화와 조금 어긋나 있을 때 맞추는 법: 가운데를 기준으로 scale 배, 그림 폭·높이에 대한 비율만큼 옮긴다.
   * (선화의 선과 색칠본의 선이 가장 잘 겹치는 자리를 찾아 정한다)
   */
  colorFit?: { scale: number; dx: number; dy: number };
  /** 기본값과 다르게 쓴 값 */
  settings?: Partial<BuildSettings>;
}

const sample = (id: string, lineart: string, colored: string) => ({ lineart: `docs/samples/${id}-${lineart}`, colored: `docs/samples/${id}-${colored}` });

export const PAINTING_RECIPES: PaintingRecipe[] = [
  // 좁은 칸 기준(minClearance)은 그림마다 예전에 정한 값을 지킨다 (큼직한 그림은 넉넉히, 잘게 그린 그림은 좁게)
  { id: 'sunny-kitten', width: 1600, height: 1600, source: 'package', settings: { minClearance: 20 } },
  { id: 'garden-kitten', width: 1600, height: 1600, source: sample('garden-kitten', 'lineart.jpg', 'colored.webp'), settings: { minClearance: 20 } },
  { id: 'snow-cutie', width: 1227, height: 1600, source: sample('snow-cutie', 'lineart.jpg', 'colored.webp'), settings: { minClearance: 20 } },
  { id: 'cloud-mountain', width: 1600, height: 1600, source: 'package', settings: { minClearance: 20 } },
  { id: 'goldfish-bowl', width: 1500, height: 2000, source: sample('goldfish-bowl', 'lineart.webp', 'colored.webp') },
  { id: 'ocean-ichthyosaur', width: 2048, height: 2029, source: sample('ocean-ichthyosaur', 'lineart.webp', 'colored.webp') },
  { id: 'winter-cabin', width: 2048, height: 1973, source: sample('winter-cabin', 'lineart.webp', 'colored.webp') },
  { id: 'rose-bouquet', width: 2048, height: 1536, source: sample('rose-bouquet', 'lineart.jpg', 'colored.webp'), settings: { minClearance: 12 } },
  { id: 'cypress-wheat', width: 2048, height: 1536, source: 'package', settings: { minClearance: 12 } },
  { id: 'hollyhock-garden', width: 1448, height: 2048, source: sample('hollyhock-garden', 'lineart.jpg', 'colored.webp'), settings: { minClearance: 12 } },
  { id: 'daisy-bouquet', width: 2048, height: 2018, source: sample('daisy-bouquet', 'lineart.webp', 'colored.webp'), settings: { minClearance: 12 } },
  // 색칠본이 선화와 조금 어긋나 있다: 0.965배로 줄이고 왼쪽으로 조금 옮기면 선이 가장 잘 겹친다
  { id: 'twin-houses', width: 2048, height: 1624, source: sample('twin-houses', 'lineart.png', 'colored.webp'), colorFit: { scale: 0.965, dx: -0.02, dy: -0.0032 } },
];
