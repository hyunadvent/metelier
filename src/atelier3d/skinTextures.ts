// 벽지와 바닥 무늬: 이어 붙여도 끊기지 않는 한 장(타일)을 캔버스에 그린다.
import * as THREE from 'three';
import { plasterTexture, seededRandom, woodFloorTexture } from './textures';
import type { FloorId, WallpaperId } from './skins';

function canvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  return [c, c.getContext('2d')!];
}

function tiled(c: HTMLCanvasElement): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** 타일 경계에 걸치는 것은 반대편에도 그린다 */
function wrapDraw(size: number, draw: (dx: number, dy: number) => void): void {
  for (const dx of [-size, 0, size]) for (const dy of [-size, 0, size]) draw(dx, dy);
}

/** 종이 같은 은은한 얼룩 (벽지 바탕) */
function paperGrain(ctx: CanvasRenderingContext2D, size: number, seed: number): void {
  const random = seededRandom(seed);
  for (let k = 0; k < 40; k++) {
    const x = random() * size;
    const y = random() * size;
    const r = 20 + random() * 60;
    wrapDraw(size, (dx, dy) => {
      const g = ctx.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, r);
      g.addColorStop(0, random() < 0.5 ? 'rgba(255,255,255,0.08)' : 'rgba(150,120,90,0.04)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x + dx - r, y + dy - r, r * 2, r * 2);
    });
  }
}

/** 벽지 한 장이 벽 위에서 차지하는 크기 (미터) */
export const WALLPAPER_TILE: Record<WallpaperId, [number, number]> = {
  plaster: [8 / 3, 3.3 / 1.2],
  'wall-stripe': [0.9, 0.9],
  'wall-floral': [0.7, 0.7],
  'wall-dots': [0.55, 0.55],
  'wall-gingham': [0.45, 0.45],
};

/** 바닥 한 장이 차지하는 크기 (미터) */
export const FLOOR_TILE: Record<FloorId, [number, number]> = {
  wood: [2, 4.5],
  'floor-chevron': [1.6, 1.6],
  'floor-walnut': [2, 4.5],
  'floor-checker': [1.2, 1.2],
  'floor-marble': [2.4, 2.4],
};

export function wallpaperTexture(id: WallpaperId): THREE.CanvasTexture {
  const S = 512;
  switch (id) {
    case 'plaster':
      return plasterTexture(1, 1);
    case 'wall-stripe': {
      // 크림 바탕에 굵은 분홍 줄과 가는 흰 줄
      const [c, ctx] = canvas(S);
      ctx.fillStyle = '#fff3ea';
      ctx.fillRect(0, 0, S, S);
      paperGrain(ctx, S, 3);
      for (let k = 0; k < 4; k++) {
        const x = k * (S / 4);
        ctx.fillStyle = '#f7c9d4';
        ctx.fillRect(x, 0, S / 8, S);
        ctx.fillStyle = 'rgba(255,255,255,0.75)';
        ctx.fillRect(x + S / 8 + 14, 0, 4, S);
        ctx.fillStyle = 'rgba(235,160,180,0.55)';
        ctx.fillRect(x + S / 8 + 30, 0, 2, S);
      }
      return tiled(c);
    }
    case 'wall-floral': {
      // 민트 바탕에 작은 흰 꽃 (엇갈린 격자), 꽃 사이에 작은 잎
      const [c, ctx] = canvas(S);
      ctx.fillStyle = '#cdebdc';
      ctx.fillRect(0, 0, S, S);
      paperGrain(ctx, S, 5);
      const flower = (x: number, y: number, r: number) => {
        ctx.fillStyle = '#fffdf6';
        for (let p = 0; p < 5; p++) {
          const a = (p / 5) * Math.PI * 2 - Math.PI / 2;
          ctx.beginPath();
          ctx.ellipse(x + Math.cos(a) * r * 0.9, y + Math.sin(a) * r * 0.9, r * 0.62, r * 0.42, a, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = '#f6d36a';
        ctx.beginPath();
        ctx.arc(x, y, r * 0.42, 0, Math.PI * 2);
        ctx.fill();
      };
      const leaf = (x: number, y: number, a: number) => {
        ctx.fillStyle = '#8fc9a4';
        ctx.beginPath();
        ctx.ellipse(x, y, 11, 5, a, 0, Math.PI * 2);
        ctx.fill();
      };
      const step = S / 4;
      for (let i = 0; i < 4; i++) {
        for (let j = 0; j < 4; j++) {
          const x = i * step + (j % 2 ? step / 2 : 0);
          const y = j * step + step / 2;
          wrapDraw(S, (dx, dy) => {
            flower(x + dx, y + dy, 17);
            leaf(x + dx + 30, y + dy + 22, 0.7);
            leaf(x + dx - 28, y + dy - 24, 0.7);
          });
        }
      }
      return tiled(c);
    }
    case 'wall-dots': {
      // 연노랑 바탕에 흰 물방울 (엇갈린 격자)
      const [c, ctx] = canvas(S);
      ctx.fillStyle = '#fbefb8';
      ctx.fillRect(0, 0, S, S);
      paperGrain(ctx, S, 9);
      const step = S / 4;
      for (let i = 0; i < 4; i++) {
        for (let j = 0; j < 8; j++) {
          const x = i * step + (j % 2 ? step / 2 : 0);
          const y = j * (step / 2);
          wrapDraw(S, (dx, dy) => {
            ctx.fillStyle = '#fffdf3';
            ctx.beginPath();
            ctx.arc(x + dx, y + dy, 15, 0, Math.PI * 2);
            ctx.fill();
          });
        }
      }
      return tiled(c);
    }
    case 'wall-gingham': {
      // 하늘색 깅엄: 가로세로 반투명 띠가 겹친 곳이 진해진다
      const [c, ctx] = canvas(S);
      ctx.fillStyle = '#f4faff';
      ctx.fillRect(0, 0, S, S);
      const band = S / 8;
      ctx.fillStyle = 'rgba(126, 182, 230, 0.42)';
      for (let k = 0; k < 4; k++) {
        ctx.fillRect(k * band * 2, 0, band, S);
        ctx.fillRect(0, k * band * 2, S, band);
      }
      // 실 짠 결: 가는 사선
      ctx.strokeStyle = 'rgba(255,255,255,0.18)';
      ctx.lineWidth = 1;
      for (let k = -S; k < S * 2; k += 6) {
        ctx.beginPath();
        ctx.moveTo(k, 0);
        ctx.lineTo(k + S, S);
        ctx.stroke();
      }
      return tiled(c);
    }
  }
}

export function floorTexture(id: FloorId): THREE.CanvasTexture {
  const S = 1024;
  switch (id) {
    case 'wood':
      return woodFloorTexture(1, 1);
    case 'floor-walnut':
      return woodFloorTexture(1, 1, ['#8a5a3a', '#835435', '#91603f', '#7d4f31', '#8c5c3b'], 'rgba(40, 20, 8, 0.35)');
    case 'floor-chevron': {
      // 쉐브론: 세로 줄마다 널빤지가 V 자로 엇갈려 기운다
      const [c, ctx] = canvas(S);
      const random = seededRandom(17);
      const cols = 4;
      const cw = S / cols;
      const ph = cw / 2;
      const tones = ['#e8c49a', '#e2bb8f', '#ecca9f', '#dfb689', '#e6c095'];
      for (let col = 0; col < cols; col++) {
        const x0 = col * cw;
        const dir = col % 2 === 0 ? 1 : -1;
        for (let k = -4; k < S / ph + 4; k++) {
          const y = k * ph;
          ctx.fillStyle = tones[Math.floor(random() * tones.length)];
          ctx.beginPath();
          ctx.moveTo(x0, y);
          ctx.lineTo(x0 + cw, y + dir * cw * 0.5);
          ctx.lineTo(x0 + cw, y + dir * cw * 0.5 + ph);
          ctx.lineTo(x0, y + ph);
          ctx.closePath();
          ctx.fill();
          ctx.strokeStyle = 'rgba(110, 70, 35, 0.35)';
          ctx.lineWidth = 2;
          ctx.stroke();
          // 결
          ctx.strokeStyle = 'rgba(120, 75, 35, 0.08)';
          ctx.lineWidth = 1;
          for (let g = 1; g < 4; g++) {
            ctx.beginPath();
            ctx.moveTo(x0, y + (ph * g) / 4);
            ctx.lineTo(x0 + cw, y + dir * cw * 0.5 + (ph * g) / 4);
            ctx.stroke();
          }
        }
      }
      return tiled(c);
    }
    case 'floor-checker': {
      // 크림과 분홍 타일이 번갈아, 사이에 흰 줄눈
      const [c, ctx] = canvas(S);
      const n = 4;
      const cell = S / n;
      for (let i = 0; i < n; i++) {
        for (let j = 0; j < n; j++) {
          ctx.fillStyle = (i + j) % 2 ? '#f6c9cf' : '#fff4e6';
          ctx.fillRect(i * cell, j * cell, cell, cell);
          // 유약의 은은한 빛
          const g = ctx.createLinearGradient(i * cell, j * cell, (i + 1) * cell, (j + 1) * cell);
          g.addColorStop(0, 'rgba(255,255,255,0.18)');
          g.addColorStop(1, 'rgba(255,255,255,0)');
          ctx.fillStyle = g;
          ctx.fillRect(i * cell, j * cell, cell, cell);
        }
      }
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      for (let k = 0; k <= n; k++) {
        ctx.fillRect(k * cell - 3, 0, 6, S);
        ctx.fillRect(0, k * cell - 3, S, 6);
      }
      return tiled(c);
    }
    case 'floor-marble': {
      // 흰 바탕에 회색 결이 구불구불 흐르는 대리석, 큰 판 사이에 가는 줄눈
      const [c, ctx] = canvas(S);
      const random = seededRandom(31);
      ctx.fillStyle = '#dedad5';
      ctx.fillRect(0, 0, S, S);
      for (let k = 0; k < 60; k++) {
        const x = random() * S;
        const y = random() * S;
        const r = 60 + random() * 200;
        wrapDraw(S, (dx, dy) => {
          const g = ctx.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, r);
          g.addColorStop(0, random() < 0.5 ? 'rgba(196,190,184,0.35)' : 'rgba(250,248,245,0.35)');
          g.addColorStop(1, 'rgba(255,255,255,0)');
          ctx.fillStyle = g;
          ctx.fillRect(x + dx - r, y + dy - r, r * 2, r * 2);
        });
      }
      for (let v = 0; v < 9; v++) {
        let x = random() * S;
        let y = random() * S;
        const angle = random() * Math.PI;
        const width = 0.6 + random() * 2.2;
        const alpha = 0.3 + random() * 0.35;
        const pts: [number, number][] = [[x, y]];
        for (let s = 0; s < 40; s++) {
          x += Math.cos(angle + (random() - 0.5) * 1.4) * 22;
          y += Math.sin(angle + (random() - 0.5) * 1.4) * 22;
          pts.push([x, y]);
        }
        wrapDraw(S, (dx, dy) => {
          ctx.strokeStyle = `rgba(110, 108, 112, ${alpha})`;
          ctx.lineWidth = width;
          ctx.beginPath();
          pts.forEach(([px, py], i) => (i ? ctx.lineTo(px + dx, py + dy) : ctx.moveTo(px + dx, py + dy)));
          ctx.stroke();
        });
      }
      ctx.fillStyle = 'rgba(190, 186, 182, 0.6)';
      ctx.fillRect(0, 0, S, 3);
      ctx.fillRect(0, 0, 3, S);
      return tiled(c);
    }
  }
}

/** 고르는 창에 보여 줄 작은 그림 (data URL) */
export function skinSwatch(texture: THREE.CanvasTexture): string {
  const src = texture.image as HTMLCanvasElement;
  const [c, ctx] = canvas(160);
  ctx.drawImage(src, 0, 0, src.width, src.height, 0, 0, 160, 160);
  return c.toDataURL('image/png');
}
