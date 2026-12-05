import { isColoredOutline } from './fromPair';
import { distanceTo } from '../segment';

/**
 * 색칠본을 선화에 맞춘다.
 *
 * 받은 색칠본은 선화와 크기·자리가 조금 다르거나(몇 % 확대, 몇 픽셀 이동), 군데군데 몇 픽셀씩 밀려 있을 수 있다.
 * 선이 3픽셀인 그림에서 4픽셀만 어긋나도 작은 칸은 옆 칸의 색을 집는다.
 *
 * 색칠본에 그려진 검은 테두리를 실마리로 쓴다: 테두리가 선화의 선에 가장 가깝게 놓이도록
 * 1. 그림 전체의 배율과 이동을 찾고 (거칠게 → 촘촘히),
 * 2. 구역마다 남은 어긋남을 찾아, 구역 사이를 부드럽게 이어 조금씩 편다.
 * 색칠본에 검은 테두리가 거의 없으면 (맞출 실마리가 없다) 그대로 둔다.
 *
 * DOM 과 무관하다.
 */
export interface Alignment {
  /** 맞췄는가 (실마리가 없거나 나아지지 않으면 false: 색칠본 그대로) */
  applied: boolean;
  /** 그림 가운데 기준 배율과 이동 (픽셀) */
  scale: number;
  dx: number;
  dy: number;
  /** 구역별로 편 가장 큰 이동 (픽셀) */
  maxLocal: number;
  /** 색칠본 테두리에서 선화의 선까지 평균 거리 (픽셀, 상한 있음): 맞추기 전과 뒤 */
  before: number;
  after: number;
}

const IDENTITY = (cost: number): Alignment => ({ applied: false, scale: 1, dx: 0, dy: 0, maxLocal: 0, before: cost, after: cost });

/** 색칠본의 검은 테두리 픽셀 좌표 (stride 마다 하나) */
function outlinePoints(colored: Uint8ClampedArray | Uint8Array, width: number, height: number, stride: number): Int32Array {
  const pts: number[] = [];
  let n = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4;
      if (isColoredOutline(colored[o], colored[o + 1], colored[o + 2]) && n++ % stride === 0) pts.push(x, y);
    }
  }
  return Int32Array.from(pts);
}

/** (x, y) 를 가운데 기준 scale 배 하고 (dx, dy) 옮긴 자리의 색 (두 방향 보간). 밖은 흰색 */
function sample(src: Uint8ClampedArray | Uint8Array, width: number, height: number, x: number, y: number, out: Uint8ClampedArray, o: number): void {
  if (x < 0 || y < 0 || x > width - 1 || y > height - 1) {
    out[o] = out[o + 1] = out[o + 2] = 255;
    out[o + 3] = 255;
    return;
  }
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const x1 = Math.min(width - 1, x0 + 1);
  const y1 = Math.min(height - 1, y0 + 1);
  const fx = x - x0;
  const fy = y - y0;
  const a = (y0 * width + x0) * 4;
  const b = (y0 * width + x1) * 4;
  const c = (y1 * width + x0) * 4;
  const d = (y1 * width + x1) * 4;
  for (let k = 0; k < 3; k++) {
    out[o + k] = (src[a + k] * (1 - fx) + src[b + k] * fx) * (1 - fy) + (src[c + k] * (1 - fx) + src[d + k] * fx) * fy;
  }
  out[o + 3] = 255;
}

/**
 * @param lineDarkness 선화의 어두운 정도 (toDarkness)
 * @param colored 선화와 같은 크기로 늘여 그린 색칠본 RGBA
 * @returns 맞춘 색칠본과 맞춘 정도
 */
export function alignColored(
  lineDarkness: Uint8Array,
  colored: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
  threshold: number,
): { colored: Uint8ClampedArray | Uint8Array; alignment: Alignment } {
  const n = width * height;
  const k = Math.max(width, height) / 2048;
  const CAP = 12 * k;

  // 선화의 선까지 거리
  const lineMask = new Uint8Array(n);
  let linePixels = 0;
  for (let i = 0; i < n; i++) {
    if (lineDarkness[i] >= threshold) {
      lineMask[i] = 1;
      linePixels++;
    }
  }
  const dist = distanceTo(lineMask, width, height);
  for (let i = 0; i < n; i++) if (dist[i] > CAP) dist[i] = CAP;

  const all = outlinePoints(colored, width, height, 1);
  const count = all.length / 2;
  // 실마리가 모자라면 그대로 둔다: 테두리 픽셀이 선화 선의 1/5 도 안 되면 테두리 없는 색칠본이다
  if (linePixels === 0 || count < linePixels / 5) return { colored, alignment: IDENTITY(0) };

  const cx = (width - 1) / 2;
  const cy = (height - 1) / 2;
  const pick = (max: number) => {
    const stride = Math.max(1, Math.ceil(count / max));
    const out: number[] = [];
    for (let p = 0; p < count; p += stride) out.push(all[p * 2], all[p * 2 + 1]);
    return Int32Array.from(out);
  };
  const cost = (pts: Int32Array, s: number, dx: number, dy: number): number => {
    let sum = 0;
    for (let p = 0; p < pts.length; p += 2) {
      const x = Math.round(cx + (pts[p] - cx) * s + dx);
      const y = Math.round(cy + (pts[p + 1] - cy) * s + dy);
      sum += x < 0 || y < 0 || x >= width || y >= height ? CAP : dist[y * width + x];
    }
    return sum / (pts.length / 2);
  };

  // 1. 전체 배율과 이동: 거칠게 찾고 촘촘히 좁힌다
  const coarse = pick(4000);
  const fine = pick(30000);
  const before = cost(fine, 1, 0, 0);
  let best = { c: cost(coarse, 1, 0, 0), s: 1, dx: 0, dy: 0 };
  const step = Math.max(2, Math.round(4 * k));
  const reachX = Math.round(width * 0.06);
  const reachY = Math.round(height * 0.06);
  for (let s = 0.92; s <= 1.0801; s += 0.01) {
    for (let dy = -reachY; dy <= reachY; dy += step) {
      for (let dx = -reachX; dx <= reachX; dx += step) {
        const c = cost(coarse, s, dx, dy);
        if (c < best.c) best = { c, s, dx, dy };
      }
    }
  }
  const refine = (pts: Int32Array, ds: number, sStep: number, dd: number, dStep: number) => {
    const from = { ...best };
    best = { ...from, c: cost(pts, from.s, from.dx, from.dy) };
    for (let s = from.s - ds; s <= from.s + ds + 1e-9; s += sStep) {
      for (let dy = from.dy - dd; dy <= from.dy + dd + 1e-9; dy += dStep) {
        for (let dx = from.dx - dd; dx <= from.dx + dd + 1e-9; dx += dStep) {
          const c = cost(pts, s, dx, dy);
          if (c < best.c) best = { c, s, dx, dy };
        }
      }
    }
  };
  refine(fine, 0.012, 0.002, step + 2, 1);
  refine(fine, 0.002, 0.0005, 2, 1);
  // 뚜렷이 나아질 때만 옮긴다 (이미 맞는 색칠본을 괜히 다시 그려 흐리게 하지 않는다)
  const useGlobal = best.c < before * 0.9;
  const g = useGlobal ? best : { c: before, s: 1, dx: 0, dy: 0 };

  let current: Uint8ClampedArray | Uint8Array = colored;
  if (useGlobal) {
    const moved = new Uint8ClampedArray(n * 4);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        // 옮긴 그림의 (x, y) 는 원래 그림의 어디인가
        sample(colored, width, height, cx + (x - g.dx - cx) / g.s, cy + (y - g.dy - cy) / g.s, moved, (y * width + x) * 4);
      }
    }
    current = moved;
  }

  // 2. 구역마다 남은 어긋남
  const tile = Math.max(48, Math.round(160 * k));
  const cols = Math.max(1, Math.round(width / tile));
  const rows = Math.max(1, Math.round(height / tile));
  const reach = Math.max(4, Math.round(24 * k));
  const pts = outlinePoints(current, width, height, 1);
  const buckets: number[][] = Array.from({ length: cols * rows }, () => []);
  for (let p = 0; p < pts.length; p += 2) {
    const c = Math.min(cols - 1, Math.floor((pts[p] * cols) / width));
    const r = Math.min(rows - 1, Math.floor((pts[p + 1] * rows) / height));
    buckets[r * cols + c].push(pts[p], pts[p + 1]);
  }
  const shiftX = new Float32Array(cols * rows).fill(NaN);
  const shiftY = new Float32Array(cols * rows).fill(NaN);
  const minPoints = Math.max(60, Math.round(150 * k));
  for (let t = 0; t < cols * rows; t++) {
    const b = buckets[t];
    if (b.length / 2 < minPoints) continue;
    const stride = Math.max(1, Math.ceil(b.length / 2 / 800)) * 2;
    const at = (dx: number, dy: number) => {
      let sum = 0;
      let m = 0;
      for (let p = 0; p < b.length; p += stride) {
        const x = b[p] + dx;
        const y = b[p + 1] + dy;
        sum += x < 0 || y < 0 || x >= width || y >= height ? CAP : dist[y * width + x];
        m++;
      }
      // 멀리 옮길수록 조금 불리하게: 비슷하면 덜 옮기는 쪽을 고른다
      return sum / m + 0.01 * Math.hypot(dx, dy);
    };
    const here = at(0, 0);
    let bc = here;
    let bx = 0;
    let by = 0;
    for (let dy = -reach; dy <= reach; dy++) {
      for (let dx = -reach; dx <= reach; dx++) {
        const c = at(dx, dy);
        if (c < bc) {
          bc = c;
          bx = dx;
          by = dy;
        }
      }
    }
    // 뚜렷이 나아질 때만 옮긴다 (이미 맞는 구역을 괜히 밀지 않는다)
    const better = bc < here * 0.85 && here - bc > 0.25;
    shiftX[t] = better ? bx : 0;
    shiftY[t] = better ? by : 0;
  }
  // 실마리가 없던 구역은 둘레 구역의 평균으로 채운다
  for (let pass = 0; pass < cols + rows; pass++) {
    let missing = false;
    const nx = Float32Array.from(shiftX);
    const ny = Float32Array.from(shiftY);
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const t = r * cols + c;
        if (!Number.isNaN(shiftX[t])) continue;
        let sx = 0;
        let sy = 0;
        let m = 0;
        for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const cc = c + dc;
          const rr = r + dr;
          if (cc < 0 || rr < 0 || cc >= cols || rr >= rows || Number.isNaN(shiftX[rr * cols + cc])) continue;
          sx += shiftX[rr * cols + cc];
          sy += shiftY[rr * cols + cc];
          m++;
        }
        if (m) {
          nx[t] = sx / m;
          ny[t] = sy / m;
        } else missing = true;
      }
    }
    shiftX.set(nx);
    shiftY.set(ny);
    if (!missing) break;
  }
  for (let t = 0; t < cols * rows; t++) {
    if (Number.isNaN(shiftX[t])) {
      shiftX[t] = 0;
      shiftY[t] = 0;
    }
  }
  // 혼자 크게 튀는 구역만 둘레의 가운데 값으로 누른다 (잘못 맞은 구역). 둘레와 비슷하게 밀린 구역은 그대로 둔다:
  // 모두를 가운데 값으로 바꾸면 그림 구석처럼 한쪽으로만 밀린 곳이 덜 펴진다
  const median = (v: number[]) => v.sort((a, b) => a - b)[v.length >> 1];
  const jump = Math.max(3, 8 * k);
  const smooth = (f: Float32Array) => {
    const out = Float32Array.from(f);
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const v: number[] = [];
        for (let dr = -1; dr <= 1; dr++) {
          for (let dc = -1; dc <= 1; dc++) {
            const cc = c + dc;
            const rr = r + dr;
            if ((dr || dc) && cc >= 0 && rr >= 0 && cc < cols && rr < rows) v.push(f[rr * cols + cc]);
          }
        }
        if (v.length === 0) continue;
        const m = median(v);
        if (Math.abs(f[r * cols + c] - m) > jump) out[r * cols + c] = m;
      }
    }
    return out;
  };
  const fx = smooth(shiftX);
  const fy = smooth(shiftY);
  let maxLocal = 0;
  for (let t = 0; t < cols * rows; t++) maxLocal = Math.max(maxLocal, Math.hypot(fx[t], fy[t]));

  if (maxLocal >= 1) {
    // 구역 가운데 사이를 두 방향으로 이어 픽셀마다의 이동을 구한다
    const field = (f: Float32Array, x: number, y: number) => {
      const u = Math.min(cols - 1, Math.max(0, (x * cols) / width - 0.5));
      const v = Math.min(rows - 1, Math.max(0, (y * rows) / height - 0.5));
      const c0 = Math.floor(u);
      const r0 = Math.floor(v);
      const c1 = Math.min(cols - 1, c0 + 1);
      const r1 = Math.min(rows - 1, r0 + 1);
      const a = u - c0;
      const b = v - r0;
      return (f[r0 * cols + c0] * (1 - a) + f[r0 * cols + c1] * a) * (1 - b) + (f[r1 * cols + c0] * (1 - a) + f[r1 * cols + c1] * a) * b;
    };
    const warped = new Uint8ClampedArray(n * 4);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        sample(current, width, height, x - field(fx, x, y), y - field(fy, x, y), warped, (y * width + x) * 4);
      }
    }
    current = warped;
  }

  const applied = useGlobal || maxLocal >= 1;
  if (!applied) return { colored, alignment: IDENTITY(before) };
  const after = cost(outlinePoints(current, width, height, Math.max(1, Math.ceil(count / 30000))), 1, 0, 0);
  // 맞췄는데 더 나빠졌으면 (실마리가 틀렸다) 그대로 둔다
  if (after >= before * 0.95) return { colored, alignment: IDENTITY(before) };
  return { colored: current, alignment: { applied: true, scale: g.s, dx: g.dx, dy: g.dy, maxLocal, before, after } };
}
