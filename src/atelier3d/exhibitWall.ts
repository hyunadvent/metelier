import { clampProp, isExhibitProp, propKind, setExhibitPropFloor, wallPictureSize, type PropPlace, type WallPictureSizeKind } from './decor';

/**
 * 전시관의 벽 자리.
 *
 * 전시관은 화실과 같은 너비(8m)의 정사각형 방이다 (전시관 확장을 하면 벽마다 2배, 16m). 네 벽을 한 줄로 펼쳐 0~4L 의 자리(s)로 적는다
 * (L 은 벽 하나의 길이. 아래는 처음 크기 L = 8 일 때):
 * 벽 하나가 8m 이고, 방 안에서 그 벽을 바라볼 때 왼쪽에서 오른쪽으로 s 가 커진다.
 *   0~8   안쪽 벽 (들어와서 정면)
 *   8~16  왼쪽 벽
 *   16~24 문이 있는 벽 (가운데에 투명 문)
 *   24~32 오른쪽 벽
 * 화실의 그림 벽과 같은 { z, y } 자리(WallPicture)를 쓰고, z 에 이 s 를 넣는다.
 */
export const EXHIBIT = {
  /** 처음 크기. 전시관 확장을 하면 setExhibitExpanded 가 바꾼다 (z1 도 함께) */
  halfW: 4,
  /** 문이 있는 벽 안쪽 면의 z (화실과 겹치지 않게 멀리 둔다. 한 번에 한 방만 보인다) */
  z0: 40,
  /** 안쪽 벽 안쪽 면의 z */
  z1: 48,
  height: 3.6,
  /** 문: 문 벽 가운데, 너비와 높이 (화실 쪽 투명 문과 같은 한쪽 문) */
  doorHalfW: 0.4,
  doorHeight: 2.25,
};

/** 처음 크기 (벽 하나 8m) */
export const EXHIBIT_BASE_HALF_W = 4;

/** 벽 하나의 길이 (전시관을 넓히면 바뀐다) */
export let EXHIBIT_WALL_LENGTH = EXHIBIT.halfW * 2;
/** 액자를 걸 수 있는 높이 (액자 바깥 테두리 기준) */
const MIN_Y = 0.35;
const MAX_Y = EXHIBIT.height - 0.3;
/** 벽 모서리에서 띄우는 거리 */
const CORNER = 0.3;
/** 문 둘레에서 띄우는 거리 */
const DOOR_GAP = 0.12;
/** 문 벽에서 문이 차지하는 자리 (s) */
let DOOR_S = { from: 0, to: 0 };
const placeDoor = () => {
  const mid = EXHIBIT_WALL_LENGTH * 2 + EXHIBIT.halfW;
  DOOR_S = { from: mid - EXHIBIT.doorHalfW, to: mid + EXHIBIT.doorHalfW };
};
placeDoor();

/** 지금 크기에서 네 벽을 펼친 길이 */
export function exhibitPerimeter(): number {
  return EXHIBIT_WALL_LENGTH * 4;
}

/** 전시관이 넓혀졌는가 */
export function isExhibitExpanded(): boolean {
  return EXHIBIT.halfW > EXHIBIT_BASE_HALF_W;
}

/**
 * 전시관을 넓히거나(벽마다 2배) 처음 크기로 둔다. 방을 다시 만들기 전에 부른다.
 * 가구를 놓을 수 있는 바닥도 함께 바뀐다.
 */
export function setExhibitExpanded(expanded: boolean): void {
  EXHIBIT.halfW = expanded ? EXHIBIT_BASE_HALF_W * 2 : EXHIBIT_BASE_HALF_W;
  EXHIBIT.z1 = EXHIBIT.z0 + EXHIBIT.halfW * 2;
  EXHIBIT_WALL_LENGTH = EXHIBIT.halfW * 2;
  placeDoor();
  setExhibitPropFloor(EXHIBIT.halfW, EXHIBIT.z0, EXHIBIT.z1);
}

/**
 * 처음 크기의 벽 자리를 넓힌 전시관의 자리로 옮긴다: 같은 벽의 같은 상대 위치 (높이는 그대로).
 * 전시관을 넓힐 때 걸려 있던 그림을 그대로 두는 데 쓴다.
 */
export function expandExhibitSpot(s: number): number {
  const base = EXHIBIT_BASE_HALF_W * 2;
  const wall = Math.min(3, Math.max(0, Math.floor(s / base)));
  const u = s - wall * base;
  return wall * base * 2 + u * 2;
}

/** expandExhibitSpot 의 반대: 넓힌 전시관의 자리를 처음 크기의 같은 벽, 같은 상대 위치로 */
export function shrinkExhibitSpot(s: number): number {
  const big = EXHIBIT_BASE_HALF_W * 4;
  const wall = Math.min(3, Math.max(0, Math.floor(s / big)));
  const u = s - wall * big;
  return wall * (big / 2) + u / 2;
}

/** 잠깐 다른 크기로 셈한다 (방은 다시 짓지 않는다) */
function withExhibitSize<T>(expanded: boolean, run: () => T): T {
  const was = isExhibitExpanded();
  setExhibitExpanded(expanded);
  try {
    return run();
  } finally {
    setExhibitExpanded(was);
  }
}

/**
 * 넓힌 전시관을 처음 크기로 줄일 때 걸린 그림의 새 자리 (rects 와 같은 순서).
 * 같은 벽의 같은 상대 위치를 먼저 보고, 겹치면 가까운 빈자리(다른 벽 포함)로 옮긴다.
 * 그림이 너무 많거나 커서 겹치지 않게 다 걸 수 없으면 null.
 */
export function shrinkExhibitLayout(rects: readonly ExhibitRect[]): { z: number; y: number }[] | null {
  return withExhibitSize(false, () => {
    const placed: ExhibitRect[] = [];
    const out: ({ z: number; y: number } | null)[] = rects.map(() => null);
    // 큰 그림부터 자리를 잡는다 (작은 그림이 빈틈에 들어가기 쉽다)
    const order = rects.map((_, i) => i).sort((a, b) => rects[b].w * rects[b].h - rects[a].w * rects[a].h);
    for (const i of order) {
      const r = rects[i];
      const spot = findExhibitSpot(placed, r.w, r.h, { z: shrinkExhibitSpot(r.z), y: r.y });
      if (!exhibitSpotFree(placed, spot.z, spot.y, r.w, r.h)) return null;
      placed.push({ z: spot.z, y: spot.y, w: r.w, h: r.h });
      out[i] = spot;
    }
    return out as { z: number; y: number }[];
  });
}

/** 넓힌 전시관을 줄일 때 전시관 가구를 작은 바닥 안으로 들인다 (다른 가구는 그대로) */
export function shrinkExhibitProps(props: Partial<Record<string, PropPlace>> | undefined): Partial<Record<string, PropPlace>> | undefined {
  if (!props) return props;
  return withExhibitSize(false, () => {
    const out: Partial<Record<string, PropPlace>> = {};
    for (const [key, place] of Object.entries(props)) {
      const kind = propKind(key);
      if (!place || !kind || !isExhibitProp(kind) || place.gone || place.on) {
        out[key] = place;
        continue;
      }
      const fit = clampProp(kind, place.x, place.z, place.r ?? 0);
      out[key] = { ...place, x: fit.x, z: fit.z };
    }
    return out;
  });
}

/** 전시관 그림은 화실 그림 벽보다 크게 건다 */
export const EXHIBIT_PICTURE_SCALE = 1.55;
/** 전시 액자가 그림 둘레에 더하는 폭 (양쪽 합): 넓은 흰 여백(매트) 0.11 과 얇은 테두리 0.035 */
export const EXHIBIT_MAT = 0.11;
export const EXHIBIT_FRAME = 0.035;
export const EXHIBIT_BORDER = (EXHIBIT_MAT + EXHIBIT_FRAME) * 2;

export function exhibitPictureSize(aspect: number, size?: WallPictureSizeKind, scale?: number): { w: number; h: number } {
  const { w, h } = wallPictureSize(aspect, size, scale);
  return { w: w * EXHIBIT_PICTURE_SCALE, h: h * EXHIBIT_PICTURE_SCALE };
}

/** s 가 있는 벽 (0~3) */
export function wallOf(s: number): number {
  return Math.min(3, Math.max(0, Math.floor(s / EXHIBIT_WALL_LENGTH)));
}

/**
 * 벽 위의 자리 s 를 방 안의 점과, 그 벽에서 방 안쪽을 향하는 방향으로 바꾼다.
 * 그림 앞면을 방 안쪽으로 돌리는 y 축 회전도 함께 준다.
 */
export function exhibitWallPoint(s: number): { x: number; z: number; nx: number; nz: number; turn: number } {
  const { halfW, z0, z1 } = EXHIBIT;
  const wall = wallOf(s);
  const u = s - wall * EXHIBIT_WALL_LENGTH;
  switch (wall) {
    case 0:
      return { x: halfW - u, z: z1, nx: 0, nz: -1, turn: Math.PI };
    case 1:
      return { x: -halfW, z: z1 - u, nx: 1, nz: 0, turn: Math.PI / 2 };
    case 2:
      return { x: -halfW + u, z: z0, nx: 0, nz: 1, turn: 0 };
    default:
      return { x: halfW, z: z0 + u, nx: -1, nz: 0, turn: -Math.PI / 2 };
  }
}

/**
 * 액자가 벽 밖으로, 모서리 너머로, 문 위로 나가지 않도록 그림 가운데의 자리를 고친다.
 * 지금 있는 벽 안에서만 고친다 (다른 벽으로 넘어가려면 끌어서 그 벽을 가리킨다).
 */
export function clampOnExhibitWall(s: number, y: number, w: number, h: number): { z: number; y: number } {
  const hw = (w + EXHIBIT_BORDER) / 2;
  const hh = (h + EXHIBIT_BORDER) / 2;
  const clamp = (v: number, lo: number, hi: number) => (lo > hi ? (lo + hi) / 2 : Math.min(hi, Math.max(lo, v)));
  const wall = wallOf(s);
  const start = wall * EXHIBIT_WALL_LENGTH;
  let z = clamp(s, start + CORNER + hw, start + EXHIBIT_WALL_LENGTH - CORNER - hw);
  const cy = clamp(y, MIN_Y + hh, MAX_Y - hh);
  // 문 벽: 문과 겹치면 가까운 옆으로 비킨다 (문 위로 올릴 만큼 높이가 남지 않는다)
  if (wall === 2 && z + hw > DOOR_S.from - DOOR_GAP && z - hw < DOOR_S.to + DOOR_GAP && cy - hh < EXHIBIT.doorHeight + DOOR_GAP) {
    const left = DOOR_S.from - DOOR_GAP - hw;
    const right = DOOR_S.to + DOOR_GAP + hw;
    z = Math.abs(z - left) <= Math.abs(z - right) ? left : right;
  }
  return { z, y: cy };
}

/**
 * 그 자리의 액자가 차지할 수 있는 벽의 범위 (s 와 높이). 모서리에서 띄우고, 문 벽이면 문 옆까지만.
 * 모서리를 끌어 키울 때 이 밖으로는 키우지 않는다.
 */
export function exhibitWallRange(s: number): { minZ: number; maxZ: number; minY: number; maxY: number } {
  const start = wallOf(s) * EXHIBIT_WALL_LENGTH;
  let minZ = start + CORNER;
  let maxZ = start + EXHIBIT_WALL_LENGTH - CORNER;
  if (wallOf(s) === 2) {
    if (s < (DOOR_S.from + DOOR_S.to) / 2) maxZ = DOOR_S.from - DOOR_GAP;
    else minZ = DOOR_S.to + DOOR_GAP;
  }
  return { minZ, maxZ, minY: MIN_Y, maxY: MAX_Y };
}

export interface ExhibitRect {
  z: number;
  y: number;
  w: number;
  h: number;
}

const SPOT_GAP = 0.25;

function overlapsAny(existing: readonly ExhibitRect[], z: number, y: number, w: number, h: number): boolean {
  return existing.some(
    (r) =>
      wallOf(r.z) === wallOf(z) &&
      Math.abs(r.z - z) < (r.w + w) / 2 + EXHIBIT_BORDER + SPOT_GAP &&
      Math.abs(r.y - y) < (r.h + h) / 2 + EXHIBIT_BORDER + SPOT_GAP,
  );
}

/** 그 자리에 액자가 벽(모서리·문) 안에 들어가고 다른 액자와 겹치지 않는가 */
export function exhibitSpotFree(existing: readonly ExhibitRect[], z: number, y: number, w: number, h: number): boolean {
  const range = exhibitWallRange(z);
  const hw = (w + EXHIBIT_BORDER) / 2;
  const hh = (h + EXHIBIT_BORDER) / 2;
  const e = 1e-6;
  if (z - hw < range.minZ - e || z + hw > range.maxZ + e || y - hh < range.minY - e || y + hh > range.maxY + e) return false;
  return !overlapsAny(existing, z, y, w, h);
}

/** 다른 액자와 겹치지 않는 자리 가운데 prefer 에 가장 가까운 곳. 같은 벽을 먼저, 없으면 다른 벽에서 찾는다. */
export function findExhibitSpot(existing: ExhibitRect[], w: number, h: number, prefer: { z: number; y: number }): { z: number; y: number } {
  const overlaps = (z: number, y: number) => overlapsAny(existing, z, y, w, h);
  const start = clampOnExhibitWall(prefer.z, prefer.y, w, h);
  if (!overlaps(start.z, start.y)) return start;
  const home = wallOf(start.z);
  let best: { z: number; y: number } | null = null;
  let bestScore = Infinity;
  for (let s = 0; s < exhibitPerimeter(); s += 0.1) {
    for (let y = MIN_Y; y <= MAX_Y; y += 0.1) {
      const p = clampOnExhibitWall(s, y, w, h);
      if (Math.abs(p.z - s) > 1e-9 || Math.abs(p.y - y) > 1e-9) continue;
      if (overlaps(p.z, p.y)) continue;
      // 같은 벽이면 가까운 곳, 다른 벽은 그 뒤에 (눈높이에 가까운 곳)
      const score = (wallOf(p.z) === home ? 0 : 100) + Math.hypot(wallOf(p.z) === home ? p.z - start.z : 0, (p.y - start.y) * 1.5);
      if (score < bestScore) {
        best = p;
        bestScore = score;
      }
    }
  }
  return best ?? start;
}

/**
 * 방 안에서 쏜 광선이 처음 닿는 벽 위의 자리. 벽에 닿지 않으면 null.
 * origin, direction 은 방 좌표 (direction 은 단위 벡터가 아니어도 된다).
 */
export function exhibitWallPointOfRay(
  origin: { x: number; y: number; z: number },
  direction: { x: number; y: number; z: number },
): { z: number; y: number } | null {
  const { halfW, z0, z1, height } = EXHIBIT;
  let best: { t: number; s: number; y: number } | null = null;
  const consider = (t: number, s: number) => {
    if (!(t > 0) || (best && t >= best.t)) return;
    const y = origin.y + direction.y * t;
    if (y < 0 || y > height) return;
    best = { t, s, y };
  };
  const at = (t: number) => ({ x: origin.x + direction.x * t, z: origin.z + direction.z * t });
  const inside = (v: number, lo: number, hi: number) => v >= lo - 1e-6 && v <= hi + 1e-6;
  if (Math.abs(direction.z) > 1e-6) {
    let t = (z1 - origin.z) / direction.z;
    let p = at(t);
    if (inside(p.x, -halfW, halfW)) consider(t, halfW - p.x);
    t = (z0 - origin.z) / direction.z;
    p = at(t);
    if (inside(p.x, -halfW, halfW)) consider(t, EXHIBIT_WALL_LENGTH * 2 + p.x + halfW);
  }
  if (Math.abs(direction.x) > 1e-6) {
    let t = (-halfW - origin.x) / direction.x;
    let p = at(t);
    if (inside(p.z, z0, z1)) consider(t, EXHIBIT_WALL_LENGTH + (z1 - p.z));
    t = (halfW - origin.x) / direction.x;
    p = at(t);
    if (inside(p.z, z0, z1)) consider(t, EXHIBIT_WALL_LENGTH * 3 + (p.z - z0));
  }
  const hit = best as { t: number; s: number; y: number } | null;
  return hit ? { z: Math.min(exhibitPerimeter() - 0.001, Math.max(0, hit.s)), y: hit.y } : null;
}
