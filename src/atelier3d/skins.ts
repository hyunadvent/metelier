import type { UnlockId } from './decor';

/**
 * 화실의 벽지와 바닥 색. 처음 것(크림 벽, 밝은 원목)은 늘 쓸 수 있고,
 * 나머지는 화실 메뉴의 '벽지 변경' · '바닥 변경' 에서 색칠 포인트로 산다 (산 것은 꾸밈의 unlocks 에 남는다).
 * 지금은 색만 바꾼다 (무늬는 나중에 따로 더한다). 벽지를 바꾸면 천장도 같은 색 계열로 바뀐다.
 */
export const WALLPAPER_IDS = ['plaster', 'wall-blush', 'wall-mint', 'wall-sky', 'wall-lavender'] as const;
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
};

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
