/**
 * 고흐의 붓 무늬: 굵고 짧은 붓자국이 소용돌이치듯 흐르며 겹겹이 쌓인 무늬 (반복되는 타일).
 *
 * 고흐 그림처럼 보이게 하는 것:
 * - 붓자국마다 밝기뿐 아니라 색조도 조금씩 다르다 (파랑이면 청록·남색·하늘색이 섞이고, 노랑이면 주황·연두가 섞인다)
 * - 흰색·회색처럼 색이 옅은 물감도 따뜻한 크림빛과 차가운 하늘빛 붓자국으로 칠해진다 (회색 얼룩이 되지 않게)
 * - 붓자국은 한 방향이 아니라 물결치는 흐름을 따라 휘어진다
 * - 붓자국 가장자리가 살짝 어두워 물감을 두껍게 바른 듯 하나하나 도드라진다
 */
export const GOGH_TILE = 256;

interface Tile {
  /** 밝기 -1(어둡게) ~ +1(밝게) */
  light: Float32Array;
  /** 색조 -1 ~ +1 (서로 다른 쪽으로 조금씩 돌린다) */
  hue: Float32Array;
}

let tile: Tile | null = null;

function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 붓자국이 흐르는 방향: 타일 경계에서 이어지도록 주기가 타일 크기인 물결들을 더한다 */
function flow(x: number, y: number): number {
  const k = (Math.PI * 2) / GOGH_TILE;
  return -1.05 + 0.85 * Math.sin(k * x + 0.6) * Math.cos(k * y + 1.3) + 0.55 * Math.sin(2 * k * y + 2.1) + 0.35 * Math.cos(2 * k * x - 0.8);
}

/** 무늬 타일 (처음 쓸 때 한 번 만든다) */
export function goghTile(): Tile {
  if (tile) return tile;
  const N = GOGH_TILE;
  const light = new Float32Array(N * N);
  const hue = new Float32Array(N * N);
  const random = seeded(1889);
  const put = (x: number, y: number, l: number, h: number) => {
    const i = ((((Math.round(y) % N) + N) % N) * N) + (((Math.round(x) % N) + N) % N);
    light[i] = l;
    hue[i] = h;
  };
  /** 흐름을 따라 휘어지는 붓자국 하나: 가장자리를 조금 어둡게 먼저 칠하고, 가운데를 칠한다 */
  const stroke = (x0: number, y0: number, length: number, width: number, l: number, h: number) => {
    const pts: [number, number, number][] = [];
    let x = x0;
    let y = y0;
    const steps = Math.ceil(length / 1.5);
    for (let k = 0; k < steps; k++) {
      const a = flow(x, y);
      pts.push([x, y, a]);
      x += Math.cos(a) * 1.5;
      y += Math.sin(a) * 1.5;
    }
    for (const pass of [0, 1]) {
      const w0 = pass === 0 ? width + 1.1 : width;
      const lv = pass === 0 ? Math.max(-1, l - 0.45) : l;
      pts.forEach(([px, py, a], k) => {
        // 가운데가 굵고 양 끝이 가는 붓자국
        const t = k / (pts.length - 1 || 1);
        const w = w0 * (0.55 + 0.45 * Math.sin(Math.PI * t));
        const nx = -Math.sin(a);
        const ny = Math.cos(a);
        for (let o = -w; o <= w; o += 0.7) put(px + nx * o, py + ny * o, lv, h);
      });
    }
  };
  // 바탕을 빈틈없이 덮는 붓자국들 (밝기와 색조가 제각각)
  for (let k = 0; k < 2600; k++) {
    const l = (random() - 0.5) * 1.5;
    const h = (random() - 0.5) * 2;
    stroke(random() * N, random() * N, 12 + random() * 16, 1.6 + random() * 1.8, l, h);
  }
  // 군데군데 아주 밝은 붓자국 (빛이 닿은 물감)
  for (let k = 0; k < 220; k++) stroke(random() * N, random() * N, 8 + random() * 10, 1 + random(), 0.85 + random() * 0.15, (random() - 0.5) * 2);
  tile = { light, hue };
  return tile;
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  r /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h / 6, s, l];
}

function hslToRgb(h: number, s: number, l: number, out: number[]): void {
  h = ((h % 1) + 1) % 1;
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const f = (t: number) => {
    t = ((t % 1) + 1) % 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  out[0] = f(h + 1 / 3) * 255;
  out[1] = f(h) * 255;
  out[2] = f(h - 1 / 3) * 255;
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/**
 * 붓자국마다 밝기를 이만큼까지 올리고 내린다 (0~1 의 밝기 기준).
 * 크게 주면 결은 또렷하지만, 연한 물감이 흰색까지 올라가 칠이 깨진 것처럼 보인다.
 */
const LIGHT_ROOM = 0.085;
/** 붓자국 색이 넘지 않는 밝기 (흰색·검정이 되면 칠하지 않은 틈처럼 보인다) */
const LIGHT_MAX = 0.94;
const LIGHT_MIN = 0.07;

/** 밝기와 색조를 몇 단계로 나눠 둘지: 픽셀마다 색을 계산하지 않고, 물감 색마다 한 번 만든 표에서 찾는다 */
const LIGHT_STEPS = 32;
const HUE_STEPS = 16;
let indexTile: Uint16Array | null = null;
const palettes = new Map<number, Uint8ClampedArray>();

/** 타일의 픽셀마다 표의 몇 번째 색인지 (밝기 단계 × 색조 단계) */
function goghIndexTile(): Uint16Array {
  if (indexTile) return indexTile;
  const { light, hue } = goghTile();
  const out = new Uint16Array(light.length);
  for (let i = 0; i < light.length; i++) {
    const lq = Math.min(LIGHT_STEPS - 1, Math.max(0, Math.round(((light[i] + 1) / 2) * (LIGHT_STEPS - 1))));
    const hq = Math.min(HUE_STEPS - 1, Math.max(0, Math.round(((hue[i] + 1) / 2) * (HUE_STEPS - 1))));
    out[i] = lq * HUE_STEPS + hq;
  }
  indexTile = out;
  return out;
}

/** (x, y) 픽셀이 표에서 몇 번째 색인가 (타일 좌표로 넘긴다) */
export function goghIndex(x: number, y: number): number {
  return goghIndexTile()[(y % GOGH_TILE) * GOGH_TILE + (x % GOGH_TILE)];
}

/**
 * 물감 색 하나로 칠할 고흐 붓자국 색 표 (밝기 단계 × 색조 단계 × RGB).
 * 색조를 조금 돌리고(±20도), 채도를 살짝 올리고, 밝기를 붓자국마다 다르게 한다.
 * 흰색·회색은 따뜻한 크림빛과 차가운 하늘빛 붓자국을 섞는다.
 */
export function goghPalette(base: readonly [number, number, number]): Uint8ClampedArray {
  const key = (base[0] << 16) | (base[1] << 8) | base[2];
  const cached = palettes.get(key);
  if (cached) return cached;
  const [h0, s0, l] = rgbToHsl(base[0], base[1], base[2]);
  const table = new Uint8ClampedArray(LIGHT_STEPS * HUE_STEPS * 3);
  const rgb = [0, 0, 0];
  for (let lq = 0; lq < LIGHT_STEPS; lq++) {
    const v = (lq / (LIGHT_STEPS - 1)) * 2 - 1;
    for (let hq = 0; hq < HUE_STEPS; hq++) {
      const u = (hq / (HUE_STEPS - 1)) * 2 - 1;
      let h = h0;
      let s: number;
      if (s0 < 0.18) {
        h = u > 0 ? 0.11 : 0.58;
        s = 0.08 + Math.abs(u) * 0.13;
      } else {
        h += u * 0.05;
        s = clamp01(s0 + 0.03 + Math.abs(u) * 0.05);
      }
      // 아주 밝은 색은 어두운 쪽으로, 아주 어두운 색은 밝은 쪽으로 조금 더 움직여 결이 보이게 한다
      const room = l > 0.82 || l < 0.2 ? LIGHT_ROOM * 1.15 : LIGHT_ROOM;
      const shift = l > 0.82 ? v * room - 0.02 : l < 0.2 ? v * room + 0.02 : v * room;
      // 흰색·검정까지 가지 않게 묶는다: 끝까지 가면 칠하지 않은 틈처럼 보여 칠이 깨져 보인다
      const lit = Math.min(LIGHT_MAX, Math.max(LIGHT_MIN, l + shift));
      hslToRgb(h, s, lit, rgb);
      const o = (lq * HUE_STEPS + hq) * 3;
      table[o] = rgb[0];
      table[o + 1] = rgb[1];
      table[o + 2] = rgb[2];
    }
  }
  // 물감은 많아야 수십 가지: 너무 쌓이면 비운다
  if (palettes.size > 64) palettes.clear();
  palettes.set(key, table);
  return table;
}
