import type { UnlockId } from './decor';

/**
 * 화실의 벽지와 바닥 색. 처음 것(크림 벽, 밝은 원목)은 늘 쓸 수 있고,
 * 나머지는 화실 메뉴의 '벽지 변경' · '바닥 변경' 에서 색칠 포인트로 산다 (산 것은 꾸밈의 unlocks 에 남는다).
 * 벽지를 바꾸면 천장도 같은 색 계열로 바뀐다. 벽지에는 무늬(WALL_PATTERNS)를 바둑판처럼 되풀이해 얹을 수 있다.
 */
export const WALLPAPER_IDS = [
  'plaster',
  'wall-blush',
  'wall-mint',
  'wall-sky',
  'wall-lavender',
  'wall-peach',
  'wall-lemon',
  'wall-sage',
  'wall-aqua',
  'wall-cloud',
] as const;
export type WallpaperId = (typeof WALLPAPER_IDS)[number];

export const FLOOR_IDS = ['wood', 'floor-whitewash', 'floor-honey', 'floor-gray', 'floor-walnut'] as const;
export type FloorId = (typeof FLOOR_IDS)[number];

export type SkinId = WallpaperId | FloorId;

export interface SkinInfo {
  label: string;
  description: string;
  /** 산 것으로 치는 열쇠. 처음 것은 없다. */
  unlock?: UnlockId;
}

export interface WallpaperInfo extends SkinInfo {
  /** 벽 바탕색 (은은한 얼룩을 얹는다) */
  wall: string;
  /** 천장 색 */
  ceiling: number;
}

export interface FloorInfo extends SkinInfo {
  /** 널빤지마다 조금씩 다른 나무 색 */
  tones: string[];
  /** 널빤지 이음매 색 */
  seam: string;
}

export const WALLPAPERS: Record<WallpaperId, WallpaperInfo> = {
  plaster: { label: '크림', description: '처음 화실의 포근한 크림색', wall: '#fdf1df', ceiling: 0xfff6ea },
  'wall-blush': { label: '연분홍', description: '복숭아꽃 같은 연한 분홍', wall: '#fbe2e1', ceiling: 0xfff0ef, unlock: 'wall-blush' },
  'wall-mint': { label: '민트', description: '산뜻하고 부드러운 민트', wall: '#ddf0e3', ceiling: 0xf0faf3, unlock: 'wall-mint' },
  'wall-sky': { label: '하늘', description: '맑은 날의 연한 하늘색', wall: '#dfebf8', ceiling: 0xf1f7fd, unlock: 'wall-sky' },
  'wall-lavender': { label: '라벤더', description: '은은한 연보라', wall: '#ebe2f5', ceiling: 0xf6f1fb, unlock: 'wall-lavender' },
  'wall-peach': { label: '살구', description: '달콤하고 따뜻한 살구색', wall: '#fde0cc', ceiling: 0xfff1e6, unlock: 'wall-peach' },
  'wall-lemon': { label: '레몬', description: '햇살 같은 연한 레몬색', wall: '#fbf2c6', ceiling: 0xfffae6, unlock: 'wall-lemon' },
  'wall-sage': { label: '세이지', description: '차분한 풀잎 같은 연두', wall: '#e2e9d2', ceiling: 0xf2f6ea, unlock: 'wall-sage' },
  'wall-aqua': { label: '아쿠아', description: '맑은 물빛 청록', wall: '#d7eeec', ceiling: 0xedf8f7, unlock: 'wall-aqua' },
  'wall-cloud': { label: '구름', description: '포근한 구름 같은 연회색', wall: '#ebe8e4', ceiling: 0xf7f5f2, unlock: 'wall-cloud' },
};

/** 벽지에 바둑판처럼 되풀이해 얹는 무늬. 하나씩 색칠 포인트로 산다 (산 무늬의 열쇠는 무늬 이름과 같다) */
export const WALL_PATTERN_IDS = [
  'pattern-dots',
  'pattern-hearts',
  'pattern-stars',
  'pattern-flowers',
  'pattern-diamonds',
  'pattern-clouds',
  'pattern-leaves',
  'pattern-moons',
  'pattern-clovers',
  'pattern-paws',
] as const;
export type WallPatternId = (typeof WALL_PATTERN_IDS)[number];

export const WALL_PATTERNS: Record<WallPatternId, SkinInfo> = {
  'pattern-dots': { label: '물방울', description: '동글동글 물방울', unlock: 'pattern-dots' },
  'pattern-hearts': { label: '하트', description: '사랑스러운 하트', unlock: 'pattern-hearts' },
  'pattern-stars': { label: '별', description: '반짝이는 별', unlock: 'pattern-stars' },
  'pattern-flowers': { label: '꽃', description: '다섯 잎 작은 꽃', unlock: 'pattern-flowers' },
  'pattern-diamonds': { label: '마름모', description: '단정한 마름모', unlock: 'pattern-diamonds' },
  'pattern-clouds': { label: '구름', description: '몽실몽실 구름', unlock: 'pattern-clouds' },
  'pattern-leaves': { label: '나뭇잎', description: '싱그러운 나뭇잎', unlock: 'pattern-leaves' },
  'pattern-moons': { label: '초승달', description: '살며시 뜬 초승달', unlock: 'pattern-moons' },
  'pattern-clovers': { label: '클로버', description: '행운의 네잎클로버', unlock: 'pattern-clovers' },
  'pattern-paws': { label: '발자국', description: '콩콩 고양이 발자국', unlock: 'pattern-paws' },
};

/** 무늬를 놓는 배치 (바꾸는 데 포인트가 들지 않는다) */
export const WALL_PATTERN_LAYOUTS = ['grid', 'brick', 'diagonal', 'dense', 'tilt', 'scatter'] as const;
export type WallPatternLayout = (typeof WALL_PATTERN_LAYOUTS)[number];
export const WALL_PATTERN_LAYOUT_LABELS: Record<WallPatternLayout, string> = {
  grid: '바둑판',
  brick: '엇갈림',
  diagonal: '사선',
  dense: '촘촘히',
  tilt: '갸우뚱',
  scatter: '흩뿌림',
};

/** 벽지에 얹은 무늬와 그 색 (#rrggbb), 배치 (없으면 바둑판), 크기와 간격의 배율 (없으면 1) */
export interface WallPattern {
  id: WallPatternId;
  color: string;
  layout?: WallPatternLayout;
  size?: number;
  gap?: number;
}

/** 무늬의 크기와 간격으로 고를 수 있는 배율 (0.1 씩) */
export const PATTERN_SIZE_RANGE: [number, number] = [0.5, 1.8];
export const PATTERN_GAP_RANGE: [number, number] = [0.6, 1.8];

/** 무늬 모양을 뺀 나머지: 색, 배치, 크기, 간격 (무늬를 바꿔도 그대로 둔다) */
export type WallPatternLook = Required<Omit<WallPattern, 'id'>>;

export function patternLook(p: WallPattern | null | undefined): WallPatternLook {
  return { color: p?.color ?? DEFAULT_PATTERN_COLOR, layout: p?.layout ?? 'grid', size: p?.size ?? 1, gap: p?.gap ?? 1 };
}

/** 범위 안으로, 0.1 단위로 */
const step = (v: unknown, [lo, hi]: [number, number]): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.round(Math.min(hi, Math.max(lo, v)) * 10) / 10 : 1;

/** 무늬와 그 모양새로 저장할 값을 만든다: 처음 값(바둑판, 배율 1)은 적지 않는다 */
export function patternOf(id: WallPatternId, look: WallPatternLook): WallPattern {
  const size = step(look.size, PATTERN_SIZE_RANGE);
  const gap = step(look.gap, PATTERN_GAP_RANGE);
  return {
    id,
    color: look.color,
    ...(look.layout !== 'grid' ? { layout: look.layout } : {}),
    ...(size !== 1 ? { size } : {}),
    ...(gap !== 1 ? { gap } : {}),
  };
}

/** 무늬의 처음 색 */
export const DEFAULT_PATTERN_COLOR = '#ffffff';

export function isWallPatternId(v: unknown): v is WallPatternId {
  return (WALL_PATTERN_IDS as readonly unknown[]).includes(v);
}

/** 저장한 무늬를 읽는다: 무늬 이름이 맞아야 하고, 색이 #rrggbb 가 아니면 처음 색으로 */
export function parseWallPattern(v: unknown): WallPattern | undefined {
  if (!v || typeof v !== 'object') return undefined;
  const { id, color, layout, size, gap } = v as { id?: unknown; color?: unknown; layout?: unknown; size?: unknown; gap?: unknown };
  if (!isWallPatternId(id)) return undefined;
  return patternOf(id, {
    color: typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color) ? color.toLowerCase() : DEFAULT_PATTERN_COLOR,
    layout: (WALL_PATTERN_LAYOUTS as readonly unknown[]).includes(layout) ? (layout as WallPatternLayout) : 'grid',
    size: size as number,
    gap: gap as number,
  });
}

export const FLOORS: Record<FloorId, FloorInfo> = {
  wood: {
    label: '밝은 원목',
    description: '처음 화실의 밝은 나무 마루',
    tones: ['#e6b685', '#e3b180', '#e9bb8b', '#e1ae7d', '#e7b888'],
    seam: 'rgba(105, 62, 28, 0.3)',
  },
  'floor-whitewash': {
    label: '화이트 워시',
    description: '하얗게 칠한 듯 밝은 나무 마루',
    tones: ['#efe4d6', '#ebdfcf', '#f2e8db', '#e8dbca', '#eee2d3'],
    seam: 'rgba(130, 110, 90, 0.22)',
    unlock: 'floor-whitewash',
  },
  'floor-honey': {
    label: '꿀빛 원목',
    description: '노릇노릇 따뜻한 꿀빛 마루',
    tones: ['#d99a4e', '#d4944a', '#dea256', '#cf8e45', '#da9d52'],
    seam: 'rgba(95, 52, 18, 0.32)',
    unlock: 'floor-honey',
  },
  'floor-gray': {
    label: '그레이 원목',
    description: '차분한 잿빛 나무 마루',
    tones: ['#b8b0a6', '#b2aa9f', '#bdb5ab', '#aea599', '#b6ada3'],
    seam: 'rgba(70, 64, 58, 0.3)',
    unlock: 'floor-gray',
  },
  'floor-walnut': {
    label: '월넛',
    description: '짙고 차분한 호두나무 마루',
    tones: ['#8a5a3a', '#835435', '#91603f', '#7d4f31', '#8c5c3b'],
    seam: 'rgba(40, 20, 8, 0.35)',
    unlock: 'floor-walnut',
  },
};

export function isWallpaperId(v: unknown): v is WallpaperId {
  return (WALLPAPER_IDS as readonly unknown[]).includes(v);
}

export function isFloorId(v: unknown): v is FloorId {
  return (FLOOR_IDS as readonly unknown[]).includes(v);
}

/** 가진 것 (처음 것과 산 것) */
export function ownsSkin(info: SkinInfo, unlocks: readonly string[] = []): boolean {
  return !info.unlock || unlocks.includes(info.unlock);
}
