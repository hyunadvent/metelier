/** 처음부터 들어 있는 색칠 그림 (public/paintings/<id>/). 이젤의 고르는 창에 이 차례로 보인다. */
/** 그림의 난이도: 칸 수로 정한다 (levelFor) */
export type PaintingLevel = 'easy' | 'normal' | 'hard' | 'expert';

export const PAINTING_LEVELS: { id: PaintingLevel; label: string }[] = [
  { id: 'easy', label: '초급' },
  { id: 'normal', label: '중급' },
  { id: 'hard', label: '고급' },
  { id: 'expert', label: '전문가' },
];

export interface BuiltinPainting {
  id: string;
  title: string;
  /** 칸 수 (meta.json 의 칸 수와 같다. 다르면 테스트가 잡는다) */
  cells: number;
  /** 칸 수로 정한 난이도 */
  level: PaintingLevel;
}

/** 칸 수로 난이도를 정한다: 100 이하 초급, 300 이하 중급, 500 이하 고급, 그보다 많으면 전문가 */
export function levelFor(cells: number): PaintingLevel {
  if (cells <= 100) return 'easy';
  if (cells <= 300) return 'normal';
  if (cells <= 500) return 'hard';
  return 'expert';
}

const painting = (id: string, title: string, cells: number): BuiltinPainting => ({ id, title, cells, level: levelFor(cells) });

/**
 * 모두 선화의 칸 그대로 나누고 (붓 끝을 올려놓을 수 없는 좁은 칸은 이웃에 합친다), 완성 그림에서 색을 뽑아 만들었다.
 * 칠할 수 없는 칸이 하나도 없다.
 *
 * "좁은 칸" 의 기준(minClearance, 칸에 그릴 수 있는 가장 큰 원의 반지름)은 그림마다 다르다.
 * 큼직한 그림은 넉넉히 잡아도 잃을 것이 없고, 잘게 그린 그림은 좁게 잡아야 결이 살아 있다.
 * 아래 주석의 "폭" 이 그 값이다 (칸과 물감 수는 그렇게 만든 결과다).
 */
export const BUILTIN_PAINTINGS: BuiltinPainting[] = [
  // 물감 12 (폭 16)
  painting('sunny-kitten', '햇살 아래 아기 고양이', 28),
  // 물감 14 (폭 16)
  painting('garden-kitten', '꽃밭의 리본 고양이', 90),
  // 물감 9 (폭 16)
  painting('snow-cutie', '눈밭의 귀염둥이', 55),
  // 물감 9 (폭 16. 구름 음영처럼 비슷한 색이 많지만 칸이 적다)
  painting('cloud-mountain', '구름 위의 산', 29),
  // 물감 11 (폭 8. 지느러미와 물방울이 잘다. 흰 바탕도 한 칸이라 1번이 흰 물감이다)
  painting('goldfish-bowl', '뛰어오르는 금붕어', 71),
  // 물감 21 (폭 8. 바닷말과 물방울이 잘아 좁게 잡았다)
  painting('ocean-ichthyosaur', '바닷속 어룡', 116),
  // 물감 19 (폭 8. 산의 음영과 전나무가 잘다. 비슷한 색을 묶었다: mergeDistance 28. 하얀 눈송이는 칠하지 않고 비워 둔다)
  painting('winter-cabin', '눈 내리는 산장', 295),
  // 물감 12 (폭 12)
  painting('rose-bouquet', '장미 다발', 313),
  // 물감 21 (폭 12)
  painting('cypress-wheat', '사이프러스가 있는 밀밭', 327),
  // 물감 13 (폭 12. 비슷한 색을 넓게 묶었다: mergeDistance 45)
  painting('hollyhock-garden', '접시꽃 정원', 430),
  // 물감 10 (폭 12. 비슷한 색을 묶었다: mergeDistance 35)
  painting('daisy-bouquet', '데이지 꽃다발', 493),
  // 물감 20 (폭 8. 잎을 잘게 그려 좁게 잡았다. mergeDistance 45)
  painting('twin-houses', '쌍둥이집', 683),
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
