// 벽지와 바닥: 이어 붙여도 끊기지 않는 한 장을 캔버스에 그린다. 벽지에는 무늬를 바둑판처럼 얹을 수 있다.
import * as THREE from 'three';
import { plasterTexture, woodFloorTexture } from './textures';
import { FLOORS, WALLPAPERS, type FloorId, type WallPattern, type WallPatternId, type WallpaperId } from './skins';

/** 벽지 한 장이 벽 위에서 차지하는 크기 (미터) */
export const WALLPAPER_TILE: [number, number] = [8 / 3, 3.3 / 1.2];
/** 바닥 한 장이 차지하는 크기 (미터) */
export const FLOOR_TILE: [number, number] = [2, 4.5];

/** 벽지 한 장에 무늬를 가로·세로 몇 개씩 놓는가 (칸 한가운데에 놓아 이어 붙여도 끊기지 않는다) */
const PATTERN_GRID = 4;
/** 무늬 하나의 반지름 (칸 크기에 대한 비율) */
const PATTERN_SIZE = 0.21;
/** 무늬를 바탕에 얹는 진하기 */
const PATTERN_ALPHA = 0.92;

export function wallpaperTexture(id: WallpaperId, pattern?: WallPattern | null): THREE.CanvasTexture {
  const t = plasterTexture(1, 1, WALLPAPERS[id].wall);
  if (pattern) {
    const canvas = t.image as HTMLCanvasElement;
    drawPattern(canvas.getContext('2d')!, canvas.width, pattern);
    t.needsUpdate = true;
  }
  return t;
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

/** 무늬를 고르는 창에 보여 줄 작은 그림: 벽지 한 장(base)에 무늬를 얹는다 (벽지를 다시 그리지 않아 빠르다) */
export function patternSwatch(base: THREE.CanvasTexture, pattern: WallPattern): string {
  const src = base.image as HTMLCanvasElement;
  const c = document.createElement('canvas');
  c.width = 160;
  c.height = 160;
  const ctx = c.getContext('2d')!;
  ctx.drawImage(src, 0, 0, src.width, src.height, 0, 0, 160, 160);
  drawPattern(ctx, 160, pattern);
  return c.toDataURL('image/png');
}

/** 한 장(size × size)에 무늬를 바둑판처럼 놓는다. 무늬를 따로 그린 뒤 얹어, 무늬 속의 구멍(꽃술, 잎맥)으로 바탕이 보인다 */
function drawPattern(ctx: CanvasRenderingContext2D, size: number, pattern: WallPattern): void {
  const layer = document.createElement('canvas');
  layer.width = size;
  layer.height = size;
  const g = layer.getContext('2d')!;
  const cell = size / PATTERN_GRID;
  const r = cell * PATTERN_SIZE;
  for (let row = 0; row < PATTERN_GRID; row++) {
    for (let col = 0; col < PATTERN_GRID; col++) {
      g.save();
      g.translate((col + 0.5) * cell, (row + 0.5) * cell);
      g.fillStyle = pattern.color;
      g.strokeStyle = pattern.color;
      drawMotif(g, pattern.id, r);
      g.restore();
    }
  }
  ctx.save();
  ctx.globalAlpha = PATTERN_ALPHA;
  ctx.drawImage(layer, 0, 0);
  ctx.restore();
}

/** 가운데(0, 0)에 반지름 r 만큼의 무늬 하나를 그린다 */
function drawMotif(g: CanvasRenderingContext2D, id: WallPatternId, r: number): void {
  const circle = (x: number, y: number, radius: number) => {
    g.beginPath();
    g.arc(x, y, radius, 0, Math.PI * 2);
    g.fill();
  };
  /** 이미 그린 무늬에 구멍을 낸다 */
  const punch = (draw: () => void) => {
    g.save();
    g.globalCompositeOperation = 'destination-out';
    g.fillStyle = '#000';
    g.strokeStyle = '#000';
    draw();
    g.restore();
  };
  const heart = (s: number) => {
    g.beginPath();
    g.moveTo(0, s * 0.95);
    g.bezierCurveTo(-s * 1.25, s * 0.1, -s * 0.9, -s * 1.0, 0, -s * 0.4);
    g.bezierCurveTo(s * 0.9, -s * 1.0, s * 1.25, s * 0.1, 0, s * 0.95);
    g.fill();
  };
  switch (id) {
    case 'pattern-dots':
      circle(0, 0, r * 0.62);
      break;
    case 'pattern-hearts':
      heart(r);
      break;
    case 'pattern-stars': {
      g.beginPath();
      for (let k = 0; k < 10; k++) {
        const a = -Math.PI / 2 + (k * Math.PI) / 5;
        const d = k % 2 === 0 ? r : r * 0.45;
        g.lineTo(Math.cos(a) * d, Math.sin(a) * d);
      }
      g.closePath();
      g.fill();
      break;
    }
    case 'pattern-flowers':
      for (let k = 0; k < 5; k++) {
        const a = -Math.PI / 2 + (k * Math.PI * 2) / 5;
        circle(Math.cos(a) * r * 0.55, Math.sin(a) * r * 0.55, r * 0.42);
      }
      punch(() => circle(0, 0, r * 0.24));
      circle(0, 0, r * 0.14);
      break;
    case 'pattern-diamonds':
      g.beginPath();
      g.moveTo(0, -r);
      g.lineTo(r * 0.7, 0);
      g.lineTo(0, r);
      g.lineTo(-r * 0.7, 0);
      g.closePath();
      g.fill();
      break;
    case 'pattern-clouds':
      circle(-r * 0.5, r * 0.15, r * 0.42);
      circle(0, -r * 0.15, r * 0.55);
      circle(r * 0.55, r * 0.12, r * 0.45);
      g.beginPath();
      g.roundRect(-r * 0.9, r * 0.05, r * 1.85, r * 0.52, r * 0.26);
      g.fill();
      break;
    case 'pattern-leaves':
      g.rotate(-Math.PI / 4);
      g.beginPath();
      g.moveTo(0, -r);
      g.quadraticCurveTo(r * 0.85, 0, 0, r);
      g.quadraticCurveTo(-r * 0.85, 0, 0, -r);
      g.fill();
      // 잎맥
      punch(() => {
        g.lineWidth = r * 0.09;
        g.beginPath();
        g.moveTo(0, -r * 0.7);
        g.lineTo(0, r * 0.8);
        g.stroke();
      });
      // 꼭지
      g.lineWidth = r * 0.12;
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(0, r * 0.9);
      g.lineTo(0, r * 1.2);
      g.stroke();
      break;
    case 'pattern-moons':
      circle(0, 0, r * 0.85);
      punch(() => circle(r * 0.42, -r * 0.22, r * 0.75));
      break;
    case 'pattern-clovers':
      for (let k = 0; k < 4; k++) {
        g.save();
        g.rotate((k * Math.PI) / 2);
        g.translate(0, -r * 0.5);
        heart(r * 0.46);
        g.restore();
      }
      g.lineWidth = r * 0.12;
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(0, 0);
      g.quadraticCurveTo(r * 0.2, r * 0.7, r * 0.55, r * 1.05);
      g.stroke();
      break;
    case 'pattern-paws':
      g.beginPath();
      g.ellipse(0, r * 0.3, r * 0.5, r * 0.42, 0, 0, Math.PI * 2);
      g.fill();
      for (const [x, y] of [
        [-r * 0.68, -r * 0.18],
        [-r * 0.26, -r * 0.6],
        [r * 0.26, -r * 0.6],
        [r * 0.68, -r * 0.18],
      ]) {
        circle(x, y, r * 0.22);
      }
      break;
  }
}
