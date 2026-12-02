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

/**
 * 모두 선화의 칸 그대로 나누고 (작은 칸은 이웃에 합친다), 완성 그림에서 색을 뽑아 만들었다.
 * 칠할 수 없는 칸이 하나도 없다 (예전 그림들은 작은 칸을 버려서 색칠 못 하는 구멍이 남았다).
 */
export const BUILTIN_PAINTINGS: BuiltinPainting[] = [
  // 칸 45, 물감 12
  { id: 'sunny-kitten', title: '햇살 아래 아기 고양이', level: 'easy' },
  // 칸 111, 물감 18
  { id: 'garden-kitten', title: '꽃밭의 리본 고양이', level: 'easy' },
  // 칸 81, 물감 13
  { id: 'snow-cutie', title: '눈밭의 귀염둥이', level: 'easy' },
  // 칸 36, 물감 9 (칸은 적지만 구름 음영처럼 비슷한 색이 많다)
  { id: 'cloud-mountain', title: '구름 위의 산', level: 'normal' },
  // 칸 441, 물감 22
  { id: 'rose-bouquet', title: '장미 다발', level: 'normal' },
  // 칸 854, 물감 20 (비슷한 색을 넓게 묶었다: mergeDistance 45)
  { id: 'hollyhock-garden', title: '접시꽃 정원', level: 'normal' },
  // 칸 394, 물감 23
  { id: 'cypress-wheat', title: '사이프러스가 있는 밀밭', level: 'hard' },
  // 칸 1338, 물감 21 (비슷한 색을 묶었다: mergeDistance 35)
  { id: 'daisy-bouquet', title: '데이지 꽃다발', level: 'hard' },
  // 칸 1490, 물감 24. 완성본이 선화와 조금 어긋나 있어 선이 가장 잘 겹치게 0.965배로 줄이고 옮겨 색을 뽑았다 (mergeDistance 45)
  { id: 'twin-houses', title: '쌍둥이집', level: 'hard' },
];

/**
 * 더는 고를 수 없게 뺀 그림. 그림 파일은 남아 있어 이미 칠하던 기록과 완성작은 그대로 쓴다.
 * 이젤에는 올리지 않는다. 파일까지 지운 그림은 여기가 아니라 아무 데도 없어야 한다
 * (storage/cleanupPaintings.ts 가 그런 그림의 기록을 계정에서 지운다).
 */
export const RETIRED_PAINTINGS: ReadonlySet<string> = new Set([]);

/** 고르는 창에 보여 줄 작은 그림: 다 칠한 모습 (원본 대신 줄여 둔 섬네일) */
export function builtinThumbnail(id: string): string {
  return `${import.meta.env.BASE_URL}paintings/${id}/thumb.webp`;
}
