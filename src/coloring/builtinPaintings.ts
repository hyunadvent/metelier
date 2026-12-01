/** 처음부터 들어 있는 색칠 그림 (public/paintings/<id>/). 이젤의 고르는 창에 이 차례로 보인다. */
/** 그림의 난이도: 칸 수와 물감 수로 나눈다 */
export type PaintingLevel = 'easy' | 'normal' | 'hard';

export const PAINTING_LEVELS: { id: PaintingLevel; label: string }[] = [
  { id: 'easy', label: '초급' },
  { id: 'normal', label: '중급' },
  { id: 'hard', label: '고급' },
];

export interface BuiltinPainting {
  id: string;
  title: string;
  level: PaintingLevel;
}

export const BUILTIN_PAINTINGS: BuiltinPainting[] = [
  // 받은 선화에 어울리는 색을 직접 골라 칠했다 (칸 54, 물감 17)
  { id: 'cute-bunny', title: '귀여운 토끼', level: 'easy' },
  { id: 'singing-dino', title: '노래하는 공룡', level: 'easy' },
  { id: 'splash-elephant', title: '물놀이하는 아기 코끼리', level: 'easy' },
  { id: 'sunny-kitten', title: '햇살 아래 아기 고양이', level: 'easy' },
  // 받은 선화에 수면선이 없어 하늘과 바다가 한 칸이었다. 완성 그림처럼 둘로 나뉘게 배경에만 수면선을 긋고 색을 뽑았다 (칸 32, 물감 10)
  { id: 'iceberg-whale', title: '빙산 고래', level: 'easy' },
  // 받은 선화로 칸을 나누고 완성 그림에서 색을 뽑았다 (칸 54, 물감 17)
  { id: 'mixosaurus', title: '믹소사우르스', level: 'easy' },
  // 중급: 칸 40여 개, 물감 10가지 (받은 선화로 칸을 나누고 완성 그림에서 색을 뽑았다. 비슷한 구름 음영이 많다)
  { id: 'cloud-mountain', title: '구름 위의 산', level: 'normal' },
  // 받은 선화에 어울리는 색을 직접 골라 칠했다
  { id: 'flower-basket', title: '꽃바구니', level: 'normal' },
  { id: 'flower-teapot', title: '꽃무늬 주전자', level: 'normal' },
  { id: 'bird-house', title: '새집과 작은 새', level: 'normal' },
  // 받은 선화로 칸을 나누고 완성 그림에서 색을 뽑았다 (칸 146, 물감 17)
  { id: 'bath-mats', title: '발매트', level: 'normal' },
  // 받은 선화로 칸을 나누고 완성 그림에서 색을 뽑았다 (칸 131, 물감 17)
  { id: 'snow-friends', title: '눈사람과 동물', level: 'normal' },
  // 고급: 칸 500여 개, 물감 21가지 (받은 선화로 칸을 나누고 완성 그림에서 색을 뽑았다)
  { id: 'cypress-wheat', title: '사이프러스가 있는 밀밭', level: 'hard' },
  // 받은 선화로 칸을 나누고 완성 그림에서 색을 뽑았다 (칸 620, 물감 21)
  { id: 'daisy-garden', title: '활짝 핀 데이지', level: 'hard' },
  // 받은 선화로 칸을 나누고 완성 그림에서 색을 뽑았다 (칸 595, 물감 22)
  { id: 'garden-peony', title: '장원 모란', level: 'hard' },
  // 받은 선화로 칸을 나누고 완성 그림에서 색을 뽑았다 (칸 323, 물감 22)
  { id: 'snowy-mountain', title: '눈 덮인 산', level: 'hard' },
];

/**
 * 더는 고를 수 없게 뺀 그림. 이미 칠하던 기록과 완성작은 남겨 두므로 그림 파일은 지우지 않는다
 * (벽에 건 완성작이 계속 보이게). 이젤에는 올리지 않는다.
 */
export const RETIRED_PAINTINGS: ReadonlySet<string> = new Set([
  'hill-house',
  'duck-pond',
  'penguins',
  'puppy-ball',
  'swallows',
]);

/** 고르는 창에 보여 줄 작은 그림: 다 칠한 모습 (원본 대신 줄여 둔 섬네일) */
export function builtinThumbnail(id: string): string {
  return `${import.meta.env.BASE_URL}paintings/${id}/thumb.webp`;
}
