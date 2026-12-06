/** 처음부터 들어 있는 색칠 그림 (public/paintings/<id>/). 이젤의 고르는 창에 이 차례로 보인다. */
/** 그림의 난이도: 칸 수로 정한다 (levelFor) */
export type PaintingLevel = 'easy' | 'normal' | 'hard';

export const PAINTING_LEVELS: { id: PaintingLevel; label: string }[] = [
  { id: 'easy', label: '초급' },
  { id: 'normal', label: '중급' },
  { id: 'hard', label: '고급' },
];

export interface BuiltinPainting {
  id: string;
  title: string;
  /** 칸 수 (meta.json 의 칸 수와 같다. 다르면 테스트가 잡는다) */
  cells: number;
  /** 칸 수로 정한 난이도 */
  level: PaintingLevel;
}

/** 칸 수로 난이도를 정한다: 150 이하 초급, 400 이하 중급, 그보다 많으면 고급 (전문가 난이도는 일단 뺐다) */
export function levelFor(cells: number): PaintingLevel {
  if (cells <= 150) return 'easy';
  if (cells <= 400) return 'normal';
  return 'hard';
}

const painting = (id: string, title: string, cells: number): BuiltinPainting => ({ id, title, cells, level: levelFor(cells) });

/**
 * 모두 같은 과정으로 선화와 색칠본 한 쌍에서 만든다 (editor/pairV1/buildPainting.ts).
 * 그림마다 받은 원본과 기본값과 다르게 쓴 값은 editor/pairV1/paintingRecipes.ts 에 있고,
 * 그림 제작 도구(/editor.html)의 개발자 콘솔에서 await metelier.rebuild() 로 모두 다시 만든다.
 * 칠할 수 없는 칸이 하나도 없다. 이 차례로 고르는 창에 보인다.
 */
export const BUILTIN_PAINTINGS: BuiltinPainting[] = [
  painting('sunny-kitten', '햇살 아래 아기 고양이', 46),
  painting('garden-kitten', '꽃밭의 리본 고양이', 121),
  painting('snow-cutie', '눈밭의 귀염둥이', 81),
  painting('cloud-mountain', '구름 위의 산', 52),
  painting('goldfish-bowl', '뛰어오르는 금붕어', 97),
  painting('ocean-ichthyosaur', '바닷속 어룡', 152),
  painting('winter-cabin', '눈 내리는 산장', 380),
  painting('rose-peony', '장미모란', 912),
  painting('cypress-wheat', '사이프러스가 있는 밀밭', 620),
  painting('flower-teapot', '꽃밭의 찻주전자', 155),
  painting('water-lion', '물놀이하는 아기 사자', 128),
  painting('flower-birdhouse', '꽃밭의 새집', 299),
  painting('singing-hippo', '노래하는 아기 하마', 38),
  painting('baby-orca', '얼음 바다의 아기 범고래', 39),
  painting('fruit-flower-basket', '꽃과 과일 바구니', 385),
  painting('pastel-flowers', '파스텔 꽃무늬', 722),
  painting('mountain-village', '다리가 있는 산골 마을', 222),
  painting('starry-night', '별이 빛나는 밤', 222),
  painting('water-lily-bridge', '수련과 일본식 다리', 368),
  painting('wanderer-fog-sea', '안개 바다 위의 방랑자', 185),
  painting('the-scream', '절규', 129),
  painting('sunny-turtle', '햇살 아래 아기 거북이', 30),
  painting('great-wave', '가나가와 해변의 큰 파도', 348),
  painting('lakeside-village', '아테제 호수의 운터라흐', 583),
  painting('autumn-alyscamps', '알리스캉의 가로수길', 637),
  painting('winter-boulevard', '카퓌신 대로', 749),
  painting('wheat-field-road', '메지 극장의 밀밭', 502),
  painting('tiger-storm', '정글 속 호랑이', 690),
  painting('young-hare', '어린 산토끼', 553),
  painting('sunflowers', '해바라기', 443),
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

/** 기본 그림의 제목 (없는 그림이면 null) */
export function paintingTitle(id: string | null | undefined): string | null {
  return (id && BUILTIN_PAINTINGS.find((p) => p.id === id)?.title) || null;
}
