import type { UnlockId } from '../atelier3d/decor';

/**
 * 붓 종류. 기본 붓은 처음부터 있고, 고급 붓과 고흐의 붓은 화실 메뉴의 '붓 교체' 에서 색칠 포인트로 산다.
 * 붓마다 고를 수 있는 색칠 범위(1~5)가 다르다. 고흐의 붓은 한 가지 색으로 칠해도 고흐 그림처럼 짧은 붓자국 무늬가 진다.
 * 숨결의 붓은 한 번 쓰는 붓이다: 산 개수만큼 가지고, 이 붓으로 그림을 끝까지 칠해 완성하면 하나가 사라지고
 * 그 그림에 숨결이 깃든다 (전시관에서 움직인다). 그 뒤에는 숨결의 붓을 고르기 전에 쓰던 붓으로 돌아간다.
 * 칠하는 도중에 다른 붓으로 바꾸면 아무 일도 없다 (붓도 그대로 남는다).
 */
export type BrushId = 'basic' | 'good' | 'gogh' | 'breath';

export interface BrushInfo {
  label: string;
  description: string;
  /** 고를 수 있는 색칠 범위 */
  sizes: readonly number[];
  /** 산 것으로 치는 열쇠 (화실 꾸밈의 unlocks). 기본 붓은 없다. */
  unlock?: UnlockId;
  /** 한 번 쓰는 붓: 열쇠 대신 산 개수만큼 가진다 (화실 꾸밈의 breathBrushes) */
  consumable?: true;
}

export const BRUSH_IDS: readonly BrushId[] = ['basic', 'good', 'gogh', 'breath'];

export const BRUSHES: Record<BrushId, BrushInfo> = {
  basic: { label: '기본 붓', description: '나무 손잡이의 붓. 색칠 범위 2~3', sizes: [2, 3] },
  good: { label: '고급 붓', description: '짙은 손잡이에 금빛 쇠테. 색칠 범위 1~4', sizes: [1, 2, 3, 4], unlock: 'brush-good' },
  gogh: {
    label: '고흐의 붓',
    description: '붓털이 반짝이고, 고흐 그림처럼 붓자국 무늬로 칠해져요. 색칠 범위 1~5',
    sizes: [1, 2, 3, 4, 5],
    unlock: 'brush-gogh',
  },
  breath: {
    label: '숨결의 붓',
    description: '한 번 쓰는 신비로운 붓. 이 붓으로 그림을 끝까지 칠하면 그림에 숨결이 깃들어 전시관에서 움직여요. 다 칠하면 사라져요. 색칠 범위 2~4',
    sizes: [2, 3, 4],
    consumable: true,
  },
};

/** 색칠 범위 1~5 */
export const BRUSH_SIZES = [1, 2, 3, 4, 5] as const;
export const DEFAULT_BRUSH_SIZE = 3;
/** 색칠 범위마다 붓 굵기의 배율 (3 이 지금까지의 굵기) */
export const SIZE_SCALE: Record<number, number> = { 1: 0.45, 2: 0.7, 3: 1, 4: 1.4, 5: 1.9 };

/**
 * 가진 붓: 기본 붓과, 포인트로 연 붓, 그리고 남아 있으면 숨결의 붓
 * @param breathHeld 가진 숨결의 붓 개수 (decor.ts 의 breathBrushesHeld)
 */
export function ownedBrushes(unlocks: readonly string[] = [], breathHeld = 0): BrushId[] {
  return BRUSH_IDS.filter((id) => {
    if (BRUSHES[id].consumable) return breathHeld > 0;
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

/** 한 번 쓰는 붓이 아닌 붓 (숨결의 붓을 다 쓰면 돌아갈 붓) */
export type LastingBrushId = Exclude<BrushId, 'breath'>;

export interface BrushChoice {
  brush: BrushId;
  size: number;
  /** 숨결의 붓을 고르기 전에 쓰던 붓과 범위. 숨결의 붓으로 완성하면 이리로 돌아간다 */
  previous?: { brush: LastingBrushId; size: number };
}

/**
 * 붓을 바꾼다. 숨결의 붓으로 바꿀 때는 쓰던 붓을 기억해 두고(숨결의 붓에서 숨결의 붓이면 그대로),
 * 다른 붓으로 바꾸면 기억을 지운다. 범위는 새 붓이 지원하는 가장 가까운 것으로.
 */
export function chooseBrush(current: BrushChoice, brush: BrushId): BrushChoice {
  const size = fitSize(brush, current.size);
  if (brush !== 'breath') return { brush, size };
  const previous = current.brush === 'breath' ? current.previous : { brush: current.brush, size: current.size };
  return previous ? { brush, size, previous } : { brush, size };
}

/** 숨결의 붓을 다 썼다: 그 전에 쓰던 붓으로 돌아간다 (그 붓을 이제 못 쓰면 기본 붓) */
export function previousBrush(choice: BrushChoice, owned: readonly BrushId[]): BrushChoice {
  const back = choice.previous;
  if (back && owned.includes(back.brush)) return { brush: back.brush, size: fitSize(back.brush, back.size) };
  return { brush: 'basic', size: fitSize('basic', back?.size ?? choice.size) };
}

const isLasting = (v: unknown): v is LastingBrushId => typeof v === 'string' && v !== 'breath' && (BRUSH_IDS as readonly string[]).includes(v);

const KEY = 'metelier.brush';

/**
 * 이 기기에서 쓰는 붓과 범위. 가진 붓이 아니면 기본 붓으로.
 * 숨결의 붓을 골라 두었는데 남은 것이 없으면 (다른 기기에서 다 썼다) 그 전에 쓰던 붓으로.
 */
export function loadBrushChoice(owned: readonly BrushId[]): BrushChoice {
  let saved: Partial<BrushChoice> = {};
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    if (typeof raw === 'object' && raw !== null) saved = raw as Partial<BrushChoice>;
  } catch {
    // 읽을 수 없으면 기본값
  }
  const size = typeof saved.size === 'number' ? saved.size : DEFAULT_BRUSH_SIZE;
  const prev = saved.previous;
  const previous = prev && isLasting(prev.brush) ? { brush: prev.brush, size: typeof prev.size === 'number' ? prev.size : size } : undefined;
  if (saved.brush === 'breath') {
    const choice: BrushChoice = previous ? { brush: 'breath', size, previous } : { brush: 'breath', size };
    if (owned.includes('breath')) return { ...choice, size: fitSize('breath', size) };
    return previousBrush(choice, owned);
  }
  const brush = saved.brush && owned.includes(saved.brush) ? saved.brush : 'basic';
  return { brush, size: fitSize(brush, size) };
}

export function saveBrushChoice(choice: BrushChoice): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(choice));
  } catch {
    // 저장할 수 없으면 이번 접속 동안만
  }
}
