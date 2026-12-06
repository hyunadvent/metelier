// 벽지와 바닥: 이어 붙여도 끊기지 않는 한 장을 캔버스에 그린다. 벽지에는 무늬를 여러 가지 배치로 얹을 수 있다.
import * as THREE from 'three';
import { plasterTexture, woodFloorTexture } from './textures';
import { FLOORS, WALLPAPERS, type FloorId, type WallPattern, type WallPatternId, type WallPatternLayout, type WallpaperId } from './skins';

/** 벽지 한 장이 벽 위에서 차지하는 크기 (미터) */
export const WALLPAPER_TILE: [number, number] = [8 / 3, 3.3 / 1.2];
/** 바닥 한 장이 차지하는 크기 (미터) */
export const FLOOR_TILE: [number, number] = [2, 4.5];

/** 바둑판 배치에서 벽지 한 장에 무늬를 가로·세로 몇 개씩 놓는가 */
const PATTERN_GRID = 4;
/** 무늬 하나의 반지름 (바둑판 한 칸에 대한 비율). 배치마다 이 크기에 배율을 곱한다 */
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

/**
 * 무늬를 고르는 창에 보여 줄 작은 그림: 벽지 한 장(base)에 무늬를 얹는다 (벽지를 다시 그리지 않아 빠르다).
 * 간격을 바꾸면 벽에서처럼 한 장의 크기가 바뀌므로, 작은 그림에도 한 장을 그만큼 줄이거나 늘려 되풀이해 깐다
 */
export function patternSwatch(base: THREE.CanvasTexture, pattern: WallPattern): string {
  const src = base.image as HTMLCanvasElement;
  const tileSize = 256;
  const tile = document.createElement('canvas');
  tile.width = tileSize;
  tile.height = tileSize;
  const t = tile.getContext('2d')!;
  t.drawImage(src, 0, 0, src.width, src.height, 0, 0, tileSize, tileSize);
  drawPattern(t, tileSize, pattern);
  const c = document.createElement('canvas');
  c.width = 160;
  c.height = 160;
  const ctx = c.getContext('2d')!;
  const fill = ctx.createPattern(tile, 'repeat')!;
  const k = (160 * (pattern.gap ?? 1)) / tileSize;
  fill.setTransform(new DOMMatrix([k, 0, 0, k, 0, 0]));
  ctx.fillStyle = fill;
  ctx.fillRect(0, 0, 160, 160);
  return c.toDataURL('image/png');
}

/** 벽에 깔 때 한 장의 크기 배율: 간격을 넓히면 한 장이 커져 무늬 사이가 벌어진다 */
export function patternTileScale(pattern: WallPattern | null | undefined): number {
  return pattern?.gap ?? 1;
}

/** 무늬 하나를 놓는 자리: 한 장에서의 비율 (0~1), 크기 배율, 돌린 각도 */
interface MotifSpot {
  x: number;
  y: number;
  scale: number;
  rotate: number;
}

/** 늘 같은 흩뿌림이 나오는 난수 */
function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

/**
 * 배치마다 무늬를 놓을 자리. 한 장을 이어 붙여도 끊기지 않게, 줄 수와 비켜 놓는 거리가 한 장에 딱 맞는다.
 * - grid 바둑판, brick 엇갈림(한 줄 걸러 반 칸 비킨다), diagonal 사선(줄마다 4분의 1칸씩 비켜 비스듬한 줄이 된다),
 *   dense 촘촘히(작게 6줄), tilt 갸우뚱(바둑판에서 이웃끼리 반대로 기울인다), scatter 흩뿌림(크기와 각도를 조금씩 달리해 흩어 놓는다)
 */
export function motifSpots(layout: WallPatternLayout): MotifSpot[] {
  const spots: MotifSpot[] = [];
  const lattice = (n: number, shift: (row: number) => number, each: (row: number, col: number) => Partial<MotifSpot> = () => ({})) => {
    for (let row = 0; row < n; row++) {
      for (let col = 0; col < n; col++) spots.push({ x: (col + 0.5 + shift(row)) / n, y: (row + 0.5) / n, scale: 1, rotate: 0, ...each(row, col) });
    }
  };
  switch (layout) {
    case 'brick':
      lattice(PATTERN_GRID, (row) => (row % 2) * 0.5);
      break;
    case 'diagonal':
      lattice(PATTERN_GRID, (row) => row * 0.25);
      break;
    case 'dense':
      lattice(6, (row) => (row % 2) * 0.5, () => ({ scale: 0.72 }));
      break;
    case 'tilt':
      lattice(PATTERN_GRID, () => 0, (row, col) => ({ rotate: ((row + col) % 2 ? 1 : -1) * 0.42 }));
      break;
    case 'scatter': {
      // 5 × 5 칸마다 하나씩, 칸 안에서 자리를 흔들어 놓아 겹치지 않으면서 흩어진 듯 보이게 한다
      const random = seeded(7);
      const n = 5;
      lattice(n, () => 0, () => ({}));
      for (const s of spots) {
        s.x += ((random() - 0.5) * 0.5) / n;
        s.y += ((random() - 0.5) * 0.5) / n;
        s.scale = 0.7 + random() * 0.35;
        s.rotate = (random() - 0.5) * 1.3;
      }
      break;
    }
    default:
      lattice(PATTERN_GRID, () => 0);
  }
  return spots;
}

/** 한 장(size × size)에 무늬를 배치대로 놓는다. 무늬를 따로 그린 뒤 얹어, 무늬 속의 구멍(꽃술, 잎맥)으로 바탕이 보인다 */
function drawPattern(ctx: CanvasRenderingContext2D, size: number, pattern: WallPattern): void {
  const layer = document.createElement('canvas');
  layer.width = size;
  layer.height = size;
  const g = layer.getContext('2d')!;
  // 간격을 넓히면 한 장이 그만큼 커지므로, 무늬는 한 장 안에서 그만큼 작게 그려 벽 위의 크기는 크기 배율만 따르게 한다
  const r = ((size / PATTERN_GRID) * PATTERN_SIZE * (pattern.size ?? 1)) / (pattern.gap ?? 1);
  for (const spot of motifSpots(pattern.layout ?? 'grid')) {
    // 가장자리에 걸친 무늬는 반대쪽에도 그려 이음매를 없앤다
    for (const dx of [-size, 0, size]) {
      for (const dy of [-size, 0, size]) {
        const x = spot.x * size + dx;
        const y = spot.y * size + dy;
        const reach = r * spot.scale * 1.6;
        if (x < -reach || x > size + reach || y < -reach || y > size + reach) continue;
        g.save();
        g.translate(x, y);
        g.rotate(spot.rotate);
        g.fillStyle = pattern.color;
        g.strokeStyle = pattern.color;
        drawMotif(g, pattern.id, r * spot.scale);
        g.restore();
      }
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
