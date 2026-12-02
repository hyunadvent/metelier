import type { UnlockId } from '../atelier3d/decor';

/**
 * 붓 종류. 기본 붓은 처음부터 있고, 고급 붓과 고흐의 붓은 화실 메뉴의 '붓 교체' 에서 색칠 포인트로 산다.
 * 붓마다 고를 수 있는 색칠 범위(1~5)가 다르다. 고흐의 붓은 한 가지 색으로 칠해도 고흐 그림처럼 짧은 붓자국 무늬가 진다.
 */
export type BrushId = 'basic' | 'good' | 'gogh';

export interface BrushInfo {
  label: string;
  description: string;
  /** 고를 수 있는 색칠 범위 */
  sizes: readonly number[];
  /** 산 것으로 치는 열쇠 (화실 꾸밈의 unlocks). 기본 붓은 없다. */
  unlock?: UnlockId;
}

export const BRUSH_IDS: readonly BrushId[] = ['basic', 'good', 'gogh'];

export const BRUSHES: Record<BrushId, BrushInfo> = {
  basic: { label: '기본 붓', description: '나무 손잡이의 붓. 색칠 범위 2~3', sizes: [2, 3] },
  good: { label: '고급 붓', description: '짙은 손잡이에 금빛 쇠테. 색칠 범위 1~4', sizes: [1, 2, 3, 4], unlock: 'brush-good' },
  gogh: {
    label: '고흐의 붓',
    description: '붓털이 반짝이고, 고흐 그림처럼 붓자국 무늬로 칠해져요. 색칠 범위 1~5',
    sizes: [1, 2, 3, 4, 5],
    unlock: 'brush-gogh',
  },
};

/** 색칠 범위 1~5 */
export const BRUSH_SIZES = [1, 2, 3, 4, 5] as const;
export const DEFAULT_BRUSH_SIZE = 3;
/** 색칠 범위마다 붓 굵기의 배율 (3 이 지금까지의 굵기) */
export const SIZE_SCALE: Record<number, number> = { 1: 0.45, 2: 0.7, 3: 1, 4: 1.4, 5: 1.9 };

/** 가진 붓: 기본 붓과, 포인트로 연 붓 */
export function ownedBrushes(unlocks: readonly string[] = []): BrushId[] {
  return BRUSH_IDS.filter((id) => {
    const key = BRUSHES[id].unlock;
    return !key || unlocks.includes(key);
  });
}

/** 그 붓이 지원하는 가장 가까운 범위 (같으면 큰 쪽) */
export function fitSize(brush: BrushId, size: number): number {
  const sizes = BRUSHES[brush].sizes;
  if (sizes.includes(size)) return size;
  return [...sizes].sort((a, b) => Math.abs(a - size) - Math.abs(b - size) || b - a)[0];
}

export interface BrushChoice {
  brush: BrushId;
  size: number;
}

const KEY = 'metelier.brush';

/** 이 기기에서 쓰는 붓과 범위. 가진 붓이 아니면 기본 붓으로 */
export function loadBrushChoice(owned: readonly BrushId[]): BrushChoice {
  let saved: Partial<BrushChoice> = {};
  try {
    saved = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<BrushChoice>;
  } catch {
    // 읽을 수 없으면 기본값
  }
  const brush = saved.brush && owned.includes(saved.brush) ? saved.brush : 'basic';
  const size = typeof saved.size === 'number' ? saved.size : DEFAULT_BRUSH_SIZE;
  return { brush, size: fitSize(brush, size) };
}

export function saveBrushChoice(choice: BrushChoice): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(choice));
  } catch {
    // 저장할 수 없으면 이번 접속 동안만
  }
}
