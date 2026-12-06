/**
 * 색칠본 한 장으로 만드는 그림 목록 (colorV2/rebuild.ts 가 읽는다).
 * 만드는 과정과 기본값은 모든 그림이 같다 (buildFromColored.ts). 그림 크기는 색칠본의 긴 쪽을 2048 로 맞춘다.
 */
import type { ColorBuildSettings } from './buildFromColored';

export interface ColorRecipe {
  id: string;
  /** 색칠본 (docs/samples/ 아래) */
  colored: string;
  /**
   * 선화 (docs/samples/ 아래). 색칠본의 선이 가늘거나 회색이라 테두리로 잡히지 않는 그림에만 준다:
   * 선은 선화에서 가져오고 색칠본에서는 색만 읽는다 (withLineart.ts). 그림 크기는 선화의 긴 쪽을 2048 로 맞춘다.
   */
  lineart?: string;
  /** 이 그림에만 달리 주는 추출 설정 (새 규칙을 한 그림에서 먼저 시험할 때 쓴다) */
  settings?: Partial<ColorBuildSettings>;
}

/** 만들 그림의 긴 쪽 (픽셀) */
export const LONG_SIDE = 2048;

export const COLOR_RECIPES: ColorRecipe[] = [
  { id: 'sunny-kitten', colored: 'docs/samples/sunny-kitten-colored.webp' },
  { id: 'cloud-mountain', colored: 'docs/samples/cloud-mountain-colored-v2.webp' },
  { id: 'garden-kitten', colored: 'docs/samples/garden-kitten-colored.webp' },
  { id: 'snow-cutie', colored: 'docs/samples/snow-cutie-colored-v2.jpg' },
  { id: 'goldfish-bowl', colored: 'docs/samples/goldfish-bowl-colored-v2.webp' },
  { id: 'ocean-ichthyosaur', colored: 'docs/samples/ocean-ichthyosaur-colored-v2.webp' },
  { id: 'winter-cabin', colored: 'docs/samples/winter-cabin-colored-v3.webp' },
  { id: 'rose-peony', colored: 'docs/samples/rose-peony-colored-v3.webp' },
  { id: 'cypress-wheat', colored: 'docs/samples/cypress-wheat-colored-v3.webp' },
  { id: 'flower-teapot', colored: 'docs/samples/flower-teapot-colored.webp' },
  { id: 'water-lion', colored: 'docs/samples/water-lion-colored.webp' },
  { id: 'flower-birdhouse', colored: 'docs/samples/flower-birdhouse-colored.webp' },
  { id: 'singing-hippo', colored: 'docs/samples/singing-hippo-colored.webp' },
  { id: 'baby-orca', colored: 'docs/samples/baby-orca-colored.webp' },
  { id: 'fruit-flower-basket', colored: 'docs/samples/fruit-flower-basket-colored.webp' },
  { id: 'pastel-flowers', colored: 'docs/samples/pastel-flowers-colored.webp', lineart: 'docs/samples/pastel-flowers-lineart.jpg' },
  { id: 'mountain-village', colored: 'docs/samples/mountain-village-colored.webp', lineart: 'docs/samples/mountain-village-lineart.webp' },
  { id: 'starry-night', colored: 'docs/samples/starry-night-colored.webp', lineart: 'docs/samples/starry-night-lineart.webp' },
  { id: 'water-lily-bridge', colored: 'docs/samples/water-lily-bridge-colored.webp', lineart: 'docs/samples/water-lily-bridge-lineart.webp' },
  { id: 'wanderer-fog-sea', colored: 'docs/samples/wanderer-fog-sea-colored.webp', lineart: 'docs/samples/wanderer-fog-sea-lineart.webp' },
  { id: 'the-scream', colored: 'docs/samples/the-scream-colored.webp', lineart: 'docs/samples/the-scream-lineart.webp' },
  { id: 'great-wave', colored: 'docs/samples/great-wave-colored.webp', lineart: 'docs/samples/great-wave-lineart.webp' },
  { id: 'lakeside-village', colored: 'docs/samples/lakeside-village-colored.webp', lineart: 'docs/samples/lakeside-village-lineart.webp' },
  { id: 'autumn-alyscamps', colored: 'docs/samples/autumn-alyscamps-colored.webp', lineart: 'docs/samples/autumn-alyscamps-lineart.webp' },
  { id: 'winter-boulevard', colored: 'docs/samples/winter-boulevard-colored.webp', lineart: 'docs/samples/winter-boulevard-lineart.webp' },
  { id: 'wheat-field-road', colored: 'docs/samples/wheat-field-road-colored.webp', lineart: 'docs/samples/wheat-field-road-lineart.webp' },
  // 시험: 가는 어두운 줄을 테두리로 보지 않고 (선은 선화에서 온다), 작은 칸의 같은 색을 눈으로 보는 색 차이로 가린다.
  // 호랑이 줄무늬가 미리 채워지거나 잎 색으로 칠해지던 것을 고친다. 괜찮으면 모든 그림의 기본값으로 올린다
  {
    id: 'tiger-storm',
    colored: 'docs/samples/tiger-storm-colored.webp',
    lineart: 'docs/samples/tiger-storm-lineart.webp',
    settings: { softInk: false, smallDeltaE: 8, rimDeltaE: 12 },
  },
  { id: 'young-hare', colored: 'docs/samples/young-hare-colored.webp', lineart: 'docs/samples/young-hare-lineart.webp' },
  { id: 'sunflowers', colored: 'docs/samples/sunflowers-colored.webp', lineart: 'docs/samples/sunflowers-lineart.webp' },
  // 거북이의 선화는 채색본과 그림 비율·선이 달라 겹치면 선이 두 겹이 되므로, 선이 또렷한 채색본만으로 만든다
  { id: 'sunny-turtle', colored: 'docs/samples/sunny-turtle-colored.webp' },
];
