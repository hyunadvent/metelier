/**
 * 색칠본 한 장으로 만드는 그림 목록 (colorV2/rebuild.ts 가 읽는다).
 * 만드는 과정과 기본값은 모든 그림이 같다 (buildFromColored.ts). 그림 크기는 색칠본의 긴 쪽을 2048 로 맞춘다.
 */
export interface ColorRecipe {
  id: string;
  /** 색칠본 (docs/samples/ 아래) */
  colored: string;
}

/** 만들 그림의 긴 쪽 (픽셀) */
export const LONG_SIDE = 2048;

export const COLOR_RECIPES: ColorRecipe[] = [
  { id: 'garden-kitten', colored: 'docs/samples/garden-kitten-colored.webp' },
  { id: 'snow-cutie', colored: 'docs/samples/snow-cutie-colored-v2.jpg' },
  { id: 'goldfish-bowl', colored: 'docs/samples/goldfish-bowl-colored.webp' },
  { id: 'ocean-ichthyosaur', colored: 'docs/samples/ocean-ichthyosaur-colored.webp' },
  { id: 'winter-cabin', colored: 'docs/samples/winter-cabin-colored.webp' },
  { id: 'rose-bouquet', colored: 'docs/samples/rose-bouquet-colored.webp' },
  { id: 'hollyhock-garden', colored: 'docs/samples/hollyhock-garden-colored.webp' },
  { id: 'daisy-bouquet', colored: 'docs/samples/daisy-bouquet-colored.webp' },
  { id: 'twin-houses', colored: 'docs/samples/twin-houses-colored.webp' },
];
