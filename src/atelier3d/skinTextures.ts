// 벽지와 바닥: 지금은 색만 바꾼다 (무늬는 나중에 따로 더한다). 이어 붙여도 끊기지 않는 한 장을 캔버스에 그린다.
import * as THREE from 'three';
import { plasterTexture, woodFloorTexture } from './textures';
import { FLOORS, WALLPAPERS, type FloorId, type WallpaperId } from './skins';

/** 벽지 한 장이 벽 위에서 차지하는 크기 (미터) */
export const WALLPAPER_TILE: [number, number] = [8 / 3, 3.3 / 1.2];
/** 바닥 한 장이 차지하는 크기 (미터) */
export const FLOOR_TILE: [number, number] = [2, 4.5];

export function wallpaperTexture(id: WallpaperId): THREE.CanvasTexture {
  return plasterTexture(1, 1, WALLPAPERS[id].wall);
}

export function floorTexture(id: FloorId): THREE.CanvasTexture {
  const info = FLOORS[id];
  return woodFloorTexture(1, 1, info.tones, info.seam);
}

/** 고르는 창에 보여 줄 작은 그림 (data URL) */
export function skinSwatch(texture: THREE.CanvasTexture): string {
  const src = texture.image as HTMLCanvasElement;
  const c = document.createElement('canvas');
  c.width = 160;
  c.height = 160;
  c.getContext('2d')!.drawImage(src, 0, 0, src.width, src.height, 0, 0, 160, 160);
  return c.toDataURL('image/png');
}
