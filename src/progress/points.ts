import { BUILTIN_PAINTINGS, PAINTING_LEVELS, RETIRED_PAINTINGS, type PaintingLevel } from '../coloring/builtinPaintings';
import type { BaseUnlockId, UnlockId } from '../atelier3d/decor';
import { OUTFIT_COST, OUTFIT_UNLOCK_IDS } from '../atelier3d/outfits';

/**
 * 색칠 포인트와 난이도 열기.
 *
 * 포인트는 따로 저장하지 않고, 그림을 완성해 포인트를 받은 횟수(화실 꾸밈의 earned)와
 * 포인트로 연 것(화실 꾸밈의 unlocks)에서 그때그때 셈한다.
 * 둘 다 이미 계정에 저장·동기화되므로 기기를 바꿔도 같다.
 * - 얻은 포인트: 완성할 때마다 그림의 칸 10개에 1점 (46칸이면 4점, 나머지 칸은 버린다). 사진으로 만든 그림은 0.
 *   같은 그림을 처음부터 다시 칠해 완성해도 또 받는다.
 * - 쓴 포인트: 연 것마다의 값 (전시관 80, 고급 붓 50, 고흐의 붓 200), 그리고 산 숨결의 붓 하나에 50.
 */
/** 칸 몇 개에 1점을 주는지 */
export const CELLS_PER_POINT = 10;

/** 고르는 창에서 뺀 예전 그림 (칸 수를 모른다): 모두 초급이었고 그때 받던 포인트를 그대로 준다 */
const RETIRED_POINTS = 10;

const BASE_COST: Record<BaseUnlockId, number> = {
  exhibition: 80,
  'exhibit-expand': 100,
  'brush-good': 50,
  // 가장 비싼 것: 그림을 꽤 모아야 살 수 있다
  'brush-gogh': 200,
  // 벽지와 바닥 색: 하나에 10
  'wall-blush': 10,
  'wall-mint': 10,
  'wall-sky': 10,
  'wall-lavender': 10,
  'wall-peach': 10,
  'wall-lemon': 10,
  'wall-sage': 10,
  'wall-aqua': 10,
  'wall-cloud': 10,
  // 벽지 무늬: 하나에 10 (무늬 색은 마음대로 바꾼다)
  'pattern-dots': 10,
  'pattern-hearts': 10,
  'pattern-stars': 10,
  'pattern-flowers': 10,
  'pattern-diamonds': 10,
  'pattern-clouds': 10,
  'pattern-leaves': 10,
  'pattern-moons': 10,
  'pattern-clovers': 10,
  'pattern-paws': 10,
  'floor-whitewash': 10,
  'floor-honey': 10,
  'floor-gray': 10,
  'floor-walnut': 10,
};

/** 숨결의 붓 (한 번 쓰는 붓) 하나의 값 */
export const BREATH_BRUSH_COST = 50;

/** 포인트로 여는 것의 값 (의상은 하나에 10) */
export const UNLOCK_COST = {
  ...BASE_COST,
  ...Object.fromEntries(OUTFIT_UNLOCK_IDS.map((id) => [id, OUTFIT_COST])),
} as Record<UnlockId, number>;

/**
 * 시험하는 동안 중급·고급을 잠그지 않는다 (그림을 고르는 창이 이 값을 본다).
 * 시험이 끝나면 false 로 되돌린다: 그러면 앞 난이도의 그림을 완성해야 다음 난이도가 열린다
 */
export const LEVELS_OPEN_FOR_TESTING = true;

/** 다음 난이도를 열려면 앞 난이도의 그림을 이만큼 완성해야 한다 */
export const LEVEL_UNLOCK_COUNT = 2;

/**
 * 그 난이도를 넘어가려면 완성해야 할 그림 수.
 * 그림이 LEVEL_UNLOCK_COUNT 보다 적으면 있는 만큼만 완성하면 되고, 한 장도 없으면 막지 않는다(0).
 * (칸 수로 난이도를 정하므로 가운데 난이도가 비어 있을 수 있다. 그때 다음 난이도가 영영 잠기면 안 된다.)
 */
export function unlockCountFor(level: PaintingLevel): number {
  const available = BUILTIN_PAINTINGS.filter((p) => p.level === level).length;
  return available === 0 ? 0 : Math.max(1, Math.min(LEVEL_UNLOCK_COUNT, available));
}

const LEVEL_OF = new Map<string, PaintingLevel>(BUILTIN_PAINTINGS.map((p) => [p.id, p.level]));
const CELLS_OF = new Map<string, number>(BUILTIN_PAINTINGS.map((p) => [p.id, p.cells]));

/** 칸 수로 셈한 포인트: 칸 10개에 1점 (적어도 1점) */
export function pointsForCells(cells: number): number {
  return Math.max(1, Math.floor(cells / CELLS_PER_POINT));
}

/** 그림의 난이도. 고르는 창에서 뺀 예전 그림은 모두 초급이었다. 사진 그림이나 모르는 그림은 null */
export function levelOf(paintingId: string): PaintingLevel | null {
  return LEVEL_OF.get(paintingId) ?? (RETIRED_PAINTINGS.has(paintingId) ? 'easy' : null);
}

/** 이 그림을 완성하면 얻는 포인트 (사진 그림이나 모르는 그림은 0) */
export function pointsFor(paintingId: string): number {
  const cells = CELLS_OF.get(paintingId);
  if (cells !== undefined) return pointsForCells(cells);
  return RETIRED_PAINTINGS.has(paintingId) ? RETIRED_POINTS : 0;
}

export interface PointsSummary {
  earned: number;
  spent: number;
  /** 지금 쓸 수 있는 포인트 */
  points: number;
}

/** 그림마다 포인트를 받은 횟수 */
export type EarnedTimes = Readonly<Record<string, number>>;

/**
 * 포인트를 받은 횟수를 셈한다.
 * 횟수가 적혀 있지 않은데 작품집에 있는 그림은 한 번으로 본다 (횟수를 적기 전에 완성한 그림).
 * @param earned 화실 꾸밈의 earned
 * @param completed 작품집에 있는 그림의 ID 들
 */
export function earnedTimes(earned: EarnedTimes | undefined, completed: Iterable<string> = []): Record<string, number> {
  const times: Record<string, number> = { ...earned };
  for (const id of completed) times[id] = Math.max(1, times[id] ?? 0);
  return times;
}

/**
 * @param times 그림마다 포인트를 받은 횟수 (earnedTimes 로 셈한 것)
 * @param bonus 운영자가 넣어 준 덤 포인트 (화실 꾸밈의 bonusPoints)
 * @param breathBought 산 숨결의 붓 개수 (화실 꾸밈의 breathBrushes.bought). 다 써도 쓴 포인트는 그대로다
 */
export function summarizePoints(times: EarnedTimes, unlocks: readonly UnlockId[] = [], bonus = 0, breathBought = 0): PointsSummary {
  let earned = Math.max(0, bonus);
  for (const [id, count] of Object.entries(times)) earned += pointsFor(id) * Math.max(0, Math.floor(count));
  const spent = unlocks.reduce((sum, id) => sum + (UNLOCK_COST[id] ?? 0), 0) + BREATH_BRUSH_COST * Math.max(0, Math.floor(breathBought));
  return { earned, spent, points: Math.max(0, earned - spent) };
}

/** 난이도마다 완성한 그림 수 */
export function completedByLevel(completed: Iterable<string>): Record<PaintingLevel, number> {
  const counts: Record<PaintingLevel, number> = { easy: 0, normal: 0, hard: 0 };
  for (const id of new Set(completed)) {
    const level = levelOf(id);
    if (level) counts[level]++;
  }
  return counts;
}

export interface LevelLock {
  level: PaintingLevel;
  unlocked: boolean;
  /** 잠겨 있으면: 앞 난이도의 이름과, 더 완성해야 할 그림 수 */
  previousLabel?: string;
  remaining?: number;
}

/** 초급은 늘 열려 있고, 앞 난이도의 그림을 2개 완성하면 다음 난이도가 열린다 */
export function levelLocks(completed: Iterable<string>): LevelLock[] {
  const counts = completedByLevel(completed);
  return PAINTING_LEVELS.map((level, i) => {
    // 바로 앞 난이도에 그림이 없으면 그 앞을 본다 (빈 난이도는 길을 막지 않는다)
    for (let k = i - 1; k >= 0; k--) {
      const previous = PAINTING_LEVELS[k];
      const need = unlockCountFor(previous.id);
      if (need === 0) continue;
      const remaining = Math.max(0, need - counts[previous.id]);
      return remaining === 0 ? { level: level.id, unlocked: true } : { level: level.id, unlocked: false, previousLabel: previous.label, remaining };
    }
    return { level: level.id, unlocked: true };
  });
}
