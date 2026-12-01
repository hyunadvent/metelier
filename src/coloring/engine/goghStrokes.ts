/**
 * 고흐의 붓 무늬: 짧고 비스듬한 붓자국이 겹겹이 쌓인 무늬 (반복되는 타일).
 * 픽셀마다 -1(어둡게) ~ +1(밝게) 의 값을 주고, 칠하는 색을 그만큼 밝히거나 어둡게 한다.
 * 한 가지 색으로 칠해도 고흐 그림처럼 결이 보인다.
 */
export const GOGH_TILE = 192;

let tile: Float32Array | null = null;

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

/** 무늬 타일 (처음 쓸 때 한 번 만든다) */
export function goghTile(): Float32Array {
  if (tile) return tile;
  const N = GOGH_TILE;
  const t = new Float32Array(N * N);
  const random = seeded(1853);
  /** 끝이 가늘어지는 짧은 붓자국 하나를 타일에 (가장자리는 이어 붙인다) */
  const stroke = (cx: number, cy: number, angle: number, length: number, width: number, value: number) => {
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    const reach = Math.ceil(length / 2 + width);
    for (let oy = -reach; oy <= reach; oy++) {
      for (let ox = -reach; ox <= reach; ox++) {
        const along = ox * dx + oy * dy;
        const across = -ox * dy + oy * dx;
        const half = length / 2;
        if (Math.abs(along) > half) continue;
        // 가운데가 굵고 양 끝이 가는 붓자국
        const w = width * (1 - (along / half) ** 2 * 0.7);
        if (Math.abs(across) > w) continue;
        const x = (((Math.round(cx + ox) % N) + N) % N);
        const y = (((Math.round(cy + oy) % N) + N) % N);
        t[y * N + x] = value;
      }
    }
  };
  // 밝고 어두운 붓자국을 빽빽하게: 대부분 비스듬히 위로 (오른쪽 위에서 왼쪽 아래로) 흐른다
  for (let k = 0; k < 1500; k++) {
    const angle = -1.15 + (random() - 0.5) * 0.7;
    stroke(random() * N, random() * N, angle, 9 + random() * 13, 1.4 + random() * 2.2, (random() - 0.45) * 1.2);
  }
  // 군데군데 가늘고 진한 선 (붓자국 사이의 그늘)
  for (let k = 0; k < 140; k++) {
    const angle = -1.15 + (random() - 0.5) * 0.6;
    stroke(random() * N, random() * N, angle, 7 + random() * 10, 0.7 + random() * 0.6, -0.95);
  }
  tile = t;
  return t;
}

/** 무늬 값 v(-1~1)만큼 색 한 채널을 밝히거나 어둡게 한다 */
export function goghChannel(c: number, v: number): number {
  return v >= 0 ? c + (255 - c) * v * 0.5 : c * (1 + v * 0.55);
}

/** (x, y) 픽셀의 무늬 값 */
export function goghValue(x: number, y: number): number {
  const t = goghTile();
  return t[(y % GOGH_TILE) * GOGH_TILE + (x % GOGH_TILE)];
}
