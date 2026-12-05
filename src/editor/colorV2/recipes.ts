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
  { id: 'sunny-kitten', colored: 'docs/samples/sunny-kitten-colored.webp' },
  // 받은 색칠본이 남아 있지 않아, 예전 그림 패키지의 칸 색과 테두리로 색칠본을 되살려 쓴다
  { id: 'cloud-mountain', colored: 'docs/samples/cloud-mountain-colored.png' },
  { id: 'garden-kitten', colored: 'docs/samples/garden-kitten-colored.webp' },
  { id: 'snow-cutie', colored: 'docs/samples/snow-cutie-colored-v2.jpg' },
  { id: 'goldfish-bowl', colored: 'docs/samples/goldfish-bowl-colored-v2.webp' },
  { id: 'ocean-ichthyosaur', colored: 'docs/samples/ocean-ichthyosaur-colored-v2.webp' },
  { id: 'winter-cabin', colored: 'docs/samples/winter-cabin-colored.webp' },
  { id: 'rose-bouquet', colored: 'docs/samples/rose-bouquet-colored.webp' },
  { id: 'cypress-wheat', colored: 'docs/samples/cypress-wheat-colored-v2.webp' },
  { id: 'hollyhock-garden', colored: 'docs/samples/hollyhock-garden-colored.webp' },
  { id: 'daisy-bouquet', colored: 'docs/samples/daisy-bouquet-colored.webp' },
  { id: 'twin-houses', colored: 'docs/samples/twin-houses-colored.webp' },
];
