import type { UnlockId } from './decor';

/**
 * 화실의 벽지와 바닥. 처음 것(크림색 회벽, 나무 마루)은 늘 쓸 수 있고,
 * 나머지는 화실 메뉴의 '벽지 변경' · '바닥 변경' 에서 색칠 포인트로 산다 (산 것은 꾸밈의 unlocks 에 남는다).
 */
export const WALLPAPER_IDS = ['plaster', 'wall-stripe', 'wall-floral', 'wall-dots', 'wall-gingham'] as const;
export type WallpaperId = (typeof WALLPAPER_IDS)[number];

export const FLOOR_IDS = ['wood', 'floor-chevron', 'floor-walnut', 'floor-checker', 'floor-marble'] as const;
export type FloorId = (typeof FLOOR_IDS)[number];

export type SkinId = WallpaperId | FloorId;

export interface SkinInfo {
  label: string;
  description: string;
  /** 산 것으로 치는 열쇠. 처음 것은 없다. */
  unlock?: UnlockId;
}

export const WALLPAPERS: Record<WallpaperId, SkinInfo> = {
  plaster: { label: '크림 회벽', description: '처음 화실의 포근한 크림색 벽' },
  'wall-stripe': { label: '분홍 줄무늬', description: '크림 바탕에 굵고 가는 분홍 줄', unlock: 'wall-stripe' },
  'wall-floral': { label: '민트 꽃무늬', description: '민트 바탕에 작은 흰 꽃', unlock: 'wall-floral' },
  'wall-dots': { label: '레몬 물방울', description: '연노랑 바탕에 흰 물방울', unlock: 'wall-dots' },
  'wall-gingham': { label: '하늘 깅엄', description: '하늘색 깅엄 체크', unlock: 'wall-gingham' },
};

export const FLOORS: Record<FloorId, SkinInfo> = {
  wood: { label: '나무 마루', description: '처음 화실의 밝은 나무 마루' },
  'floor-chevron': { label: '쉐브론 원목', description: '브이 자로 엇갈려 깐 밝은 원목', unlock: 'floor-chevron' },
  'floor-walnut': { label: '월넛 마루', description: '짙고 차분한 호두나무 마루', unlock: 'floor-walnut' },
  'floor-checker': { label: '체크 타일', description: '크림과 분홍이 번갈아 깔린 타일', unlock: 'floor-checker' },
  'floor-marble': { label: '흰 대리석', description: '회색 결이 흐르는 흰 대리석', unlock: 'floor-marble' },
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
