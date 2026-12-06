/**
 * 칸 수를 늘리려고 넓은 칸을 둘로 나누는 선.
 *
 * 칸의 긴 쪽 가운데를 가로질러 곧은 선을 긋는다 (긴 띠는 짧게 가로지르는 선으로 둘이 된다).
 * 굽은 띠처럼 그 선이 칸을 여러 번 지나면, 칸의 무게 중심에 가장 가까운 한 토막에만 긋는다.
 * 선은 색칠본에 검게 덧그려 넣고 그림을 처음부터 다시 만든다. 그래서 새 선도 다른 테두리와 똑같이 다뤄진다.
 */

/** 나누는 선의 굵기 (긴 쪽 2048 픽셀 그림에서, 픽셀) */
export const CUT_WIDTH = 7;

/** 칸 id 를 둘로 나누는 선의 픽셀 자리들. 칸이 없으면 빈 배열 */
export function cutAcross(ids: Uint16Array, width: number, height: number, id: number, lineWidth = CUT_WIDTH): Int32Array {
  let n = 0;
  let sx = 0;
  let sy = 0;
  for (let i = 0; i < ids.length; i++) {
    if (ids[i] !== id) continue;
    n++;
    sx += i % width;
    sy += Math.floor(i / width);
  }
  if (!n) return new Int32Array(0);
  const cx = sx / n;
  const cy = sy / n;
  let sxx = 0;
  let syy = 0;
  let sxy = 0;
  for (let i = 0; i < ids.length; i++) {
    if (ids[i] !== id) continue;
    const dx = (i % width) - cx;
    const dy = Math.floor(i / width) - cy;
    sxx += dx * dx;
    syy += dy * dy;
    sxy += dx * dy;
  }
  // 칸이 길게 뻗은 방향. 이 방향으로 잰 거리가 0 인 자리가 가로지르는 선이다
  const angle = 0.5 * Math.atan2(2 * sxy, sxx - syy);
  const ax = Math.cos(angle);
  const ay = Math.sin(angle);
  const half = lineWidth / 2;
  const strip: number[] = [];
  for (let i = 0; i < ids.length; i++) {
    if (ids[i] !== id) continue;
    const along = ((i % width) - cx) * ax + (Math.floor(i / width) - cy) * ay;
    if (Math.abs(along) <= half) strip.push(i);
  }
  // 선이 칸을 여러 번 지나면 토막마다 따로 모아, 무게 중심에 가장 가까운 토막만 남긴다
  const inStrip = new Set(strip);
  const seen = new Set<number>();
  let best: number[] = [];
  let bestDistance = Infinity;
  for (const start of strip) {
    if (seen.has(start)) continue;
    const piece: number[] = [];
    let nearest = Infinity;
    const queue = [start];
    seen.add(start);
    while (queue.length) {
      const i = queue.pop()!;
      piece.push(i);
      const x = i % width;
      const y = (i - x) / width;
      nearest = Math.min(nearest, (x - cx) ** 2 + (y - cy) ** 2);
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
          const j = ny * width + nx;
          if (!inStrip.has(j) || seen.has(j)) continue;
          seen.add(j);
          queue.push(j);
        }
      }
    }
    if (nearest < bestDistance) {
      bestDistance = nearest;
      best = piece;
    }
  }
  return Int32Array.from(best);
}

/** 색칠본(RGBA)에 나누는 선들을 검게 덧그린 새 그림 */
export function inkCuts(colored: Uint8ClampedArray | Uint8Array, cuts: readonly Int32Array[]): Uint8ClampedArray {
  const out = new Uint8ClampedArray(colored);
  for (const cut of cuts) {
    for (const i of cut) {
      out[i * 4] = 0;
      out[i * 4 + 1] = 0;
      out[i * 4 + 2] = 0;
    }
  }
  return out;
}
