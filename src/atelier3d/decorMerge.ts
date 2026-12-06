import { isPropCopy, MAX_ALIVE, MAX_PROP_COPIES, MAX_WALL_PICTURES, PICTURE_SLOTS, PLANT_SLOTS, PROP_IDS, UNLOCK_IDS, type AtelierDecor, type PropPlace, type WallPicture } from './decor';

/** 두 꾸밈에 나오는 물건 열쇠 모두 (처음부터 있던 물건 + 양쪽의 복사본) */
function propKeysOf(a: AtelierDecor, b: AtelierDecor): string[] {
  return [...new Set<string>([...PROP_IDS, ...Object.keys(a.props ?? {}), ...Object.keys(b.props ?? {})])];
}

/**
 * 꾸밈을 조각마다 언제 바꿨는지의 기록.
 * 꾸밈 전체를 한 덩어리로 "나중 것이 이긴다" 로 맞추면, 다른 기기에서 화분 하나만 바꿔도
 * 이 기기에서 건 그림이 통째로 사라진다. 그래서 화분 자리, 액자 자리, 벽 그림 하나하나를 따로 맞춘다.
 *
 * 열쇠: "plant:<자리>", "picture:<자리>", "wall:<벽 그림 ID>", "exhibit:<전시관 그림 ID>", "palette:colors" (나만의 물감 전체),
 * "prop:<물건>" (옮긴 자리), "alive:<그림 ID>" (숨결을 불어넣거나 거둔 때).
 * 포인트로 연 것(unlocks)은 기록 없이 두 쪽을 합친다 (한 번 열면 닫히지 않는다).
 */
export interface DecorStamps {
  /** 그 조각을 마지막으로 바꾼(걸거나 옮긴) 때 */
  changed: Record<string, number>;
  /** 벽 그림을 치운 때. 치운 것이 다른 기기에서 되살아나지 않게 한다. */
  removed: Record<string, number>;
}

export const EMPTY_STAMPS: DecorStamps = { changed: {}, removed: {} };

/** 치운 기록을 이보다 오래 두지 않는다 (기록이 끝없이 늘지 않게) */
const KEEP_REMOVED_MS = 180 * 24 * 60 * 60 * 1000;

function stampMap(raw: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (typeof raw !== 'object' || raw === null) return out;
  for (const [key, value] of Object.entries(raw)) {
    if (typeof value === 'number' && Number.isFinite(value) && value > 0 && /^(plant|picture|wall|exhibit|palette|prop|skin|alive):[a-z0-9-]{1,41}$/.test(key)) out[key] = value;
  }
  return out;
}

export function normalizeStamps(raw: unknown): DecorStamps {
  const source = typeof raw === 'object' && raw !== null ? (raw as { changed?: unknown; removed?: unknown }) : {};
  return { changed: stampMap(source.changed), removed: stampMap(source.removed) };
}

const sameWall = (a: WallPicture, b: WallPicture) =>
  a.paintingId === b.paintingId && a.frame === b.frame && (a.size ?? 'medium') === (b.size ?? 'medium') && (a.scale ?? 1) === (b.scale ?? 1) && a.z === b.z && a.y === b.y;

/** 꾸밈을 prev 에서 next 로 바꿨을 때, 바뀐 조각의 기록을 남긴다. */
export function stampChanges(prev: AtelierDecor, next: AtelierDecor, stamps: DecorStamps, now: number): DecorStamps {
  const changed = { ...stamps.changed };
  const removed = { ...stamps.removed };
  for (const slot of PLANT_SLOTS) if (prev.plants[slot] !== next.plants[slot]) changed[`plant:${slot}`] = now;
  for (const slot of PICTURE_SLOTS) {
    if (JSON.stringify(prev.pictures[slot]) !== JSON.stringify(next.pictures[slot])) changed[`picture:${slot}`] = now;
  }
  if (JSON.stringify(prev.colors ?? []) !== JSON.stringify(next.colors ?? [])) changed['palette:colors'] = now;
  if ((prev.wallpaper ?? 'plaster') !== (next.wallpaper ?? 'plaster')) changed['skin:wallpaper'] = now;
  if (JSON.stringify(prev.wallPattern ?? null) !== JSON.stringify(next.wallPattern ?? null)) changed['skin:wall-pattern'] = now;
  if ((prev.floor ?? 'wood') !== (next.floor ?? 'wood')) changed['skin:floor'] = now;
  if (JSON.stringify(prev.outfit ?? {}) !== JSON.stringify(next.outfit ?? {})) changed['skin:outfit'] = now;
  if (!!prev.exhibitSmall !== !!next.exhibitSmall) changed['skin:exhibit-size'] = now;
  for (const id of propKeysOf(prev, next)) {
    if (JSON.stringify(prev.props?.[id] ?? null) !== JSON.stringify(next.props?.[id] ?? null)) changed[`prop:${id}`] = now;
  }
  // 숨결: 불어넣은 것도 거둔 것도 그림마다 때를 적는다 (거둔 것이 다른 기기에서 되살아나지 않게)
  for (const id of aliveIdsOf(prev, next)) {
    if ((prev.alive?.includes(id) ?? false) !== (next.alive?.includes(id) ?? false)) changed[`alive:${id}`] = now;
  }
  for (const [prefix, prevWall, nextWall] of [
    ['wall', prev.wall, next.wall],
    ['exhibit', prev.exhibit ?? [], next.exhibit ?? []],
  ] as const) {
    const before = new Map(prevWall.map((p) => [p.id, p]));
    const after = new Set(nextWall.map((p) => p.id));
    for (const p of nextWall) {
      const old = before.get(p.id);
      if (!old || !sameWall(old, p)) {
        changed[`${prefix}:${p.id}`] = now;
        delete removed[`${prefix}:${p.id}`];
      }
    }
    for (const p of prevWall) {
      if (!after.has(p.id)) {
        removed[`${prefix}:${p.id}`] = now;
        delete changed[`${prefix}:${p.id}`];
      }
    }
  }
  return { changed, removed };
}

/** 두 꾸밈에 나오는 숨결을 불어넣은 그림 모두 (앞 꾸밈의 차례대로) */
function aliveIdsOf(a: AtelierDecor, b: AtelierDecor): string[] {
  return [...new Set([...(a.alive ?? []), ...(b.alive ?? [])])];
}

export interface StampedDecor {
  decor: AtelierDecor;
  stamps: DecorStamps;
}

/**
 * 두 기기의 꾸밈을 합친다. 조각마다 나중에 바꾼 쪽을 따른다.
 * - 한쪽에만 있는 벽 그림은 남긴다. 다른 쪽에서 그보다 나중에 치웠을 때만 없앤다.
 * - 기록이 없는(같은 때인) 조각은 `prefer` 쪽을 따른다.
 */
export function mergeDecor(a: StampedDecor, b: StampedDecor, prefer: 'a' | 'b', now = Date.now()): StampedDecor {
  const [first, second] = prefer === 'a' ? [a, b] : [b, a];
  const time = (side: StampedDecor, key: string) => side.stamps.changed[key] ?? 0;
  const pick = <T>(key: string, fromFirst: T, fromSecond: T): T => (time(second, key) > time(first, key) ? fromSecond : fromFirst);

  const plants = { ...first.decor.plants };
  for (const slot of PLANT_SLOTS) plants[slot] = pick(`plant:${slot}`, first.decor.plants[slot], second.decor.plants[slot]);
  const pictures = { ...first.decor.pictures };
  for (const slot of PICTURE_SLOTS) pictures[slot] = pick(`picture:${slot}`, first.decor.pictures[slot], second.decor.pictures[slot]);

  const changed: Record<string, number> = { ...first.stamps.changed };
  for (const [key, t] of Object.entries(second.stamps.changed)) changed[key] = Math.max(changed[key] ?? 0, t);
  const removed: Record<string, number> = {};
  for (const side of [first, second]) {
    for (const [key, t] of Object.entries(side.stamps.removed)) if (now - t < KEEP_REMOVED_MS) removed[key] = Math.max(removed[key] ?? 0, t);
  }

  // 벽 그림: 먼저 따르는 쪽의 순서대로, 다른 쪽에만 있는 것은 뒤에 붙인다.
  // 같은 작품은 화실 벽과 전시관을 통틀어 한 번만 건다 (두 기기에서 따로 걸었을 때)
  const seenPaintings = new Set<string>();
  const mergeWall = (prefix: 'wall' | 'exhibit', firstList: WallPicture[], secondList: WallPicture[]): WallPicture[] => {
    const firstWall = new Map(firstList.map((p) => [p.id, p]));
    const secondWall = new Map(secondList.map((p) => [p.id, p]));
    const ids = [...firstList.map((p) => p.id), ...secondList.map((p) => p.id).filter((id) => !firstWall.has(id))];
    const out: WallPicture[] = [];
    for (const id of ids) {
      const key = `${prefix}:${id}`;
      const p1 = firstWall.get(id);
      const p2 = secondWall.get(id);
      const chosen = p1 && p2 ? pick(key, p1, p2) : (p1 ?? p2)!;
      const presentAt = Math.max(p1 ? time(first, key) : 0, p2 ? time(second, key) : 0);
      if ((removed[key] ?? 0) > presentAt) continue;
      if (seenPaintings.has(chosen.paintingId)) continue;
      if (out.length >= MAX_WALL_PICTURES) break;
      seenPaintings.add(chosen.paintingId);
      out.push(chosen);
    }
    for (const p of out) delete removed[`${prefix}:${p.id}`];
    return out;
  };
  const wall = mergeWall('wall', first.decor.wall, second.decor.wall);
  const exhibit = mergeWall('exhibit', first.decor.exhibit ?? [], second.decor.exhibit ?? []);
  const unlocks = UNLOCK_IDS.filter((id) => first.decor.unlocks?.includes(id) || second.decor.unlocks?.includes(id));

  const colors = pick('palette:colors', first.decor.colors ?? [], second.decor.colors ?? []);
  const wallpaper = pick('skin:wallpaper', first.decor.wallpaper, second.decor.wallpaper);
  const wallPattern = pick('skin:wall-pattern', first.decor.wallPattern, second.decor.wallPattern);
  const floor = pick('skin:floor', first.decor.floor, second.decor.floor);
  const outfit = pick('skin:outfit', first.decor.outfit, second.decor.outfit);
  // 덤 포인트는 DB 에서만 넣는다: 두 쪽 가운데 큰 값 (기기에 남은 옛 값이 새 값을 덮지 않게)
  const bonusPoints = Math.max(first.decor.bonusPoints ?? 0, second.decor.bonusPoints ?? 0);
  // 포인트를 받은 횟수도 그림마다 큰 값 (줄어들지 않는 값이라 기록 없이 합친다)
  const earned: Record<string, number> = { ...first.decor.earned };
  for (const [id, times] of Object.entries(second.decor.earned ?? {})) earned[id] = Math.max(earned[id] ?? 0, times);
  // 숨결의 붓: 산 개수와 쓴 개수 모두 줄지 않는 값이라 각각 큰 값
  const breathBought = Math.max(first.decor.breathBrushes?.bought ?? 0, second.decor.breathBrushes?.bought ?? 0);
  const breathUsed = Math.min(breathBought, Math.max(first.decor.breathBrushes?.used ?? 0, second.decor.breathBrushes?.used ?? 0));
  // 숨결의 붓을 쓰기 시작한 그림: 아직 남은 붓이 있을 때만 (다 썼으면 풀린다)
  const breathPainting = breathUsed < breathBought ? (first.decor.breathBrushes?.painting ?? second.decor.breathBrushes?.painting) : undefined;
  const exhibitSmall = pick('skin:exhibit-size', first.decor.exhibitSmall, second.decor.exhibitSmall);
  // 숨결: 그림마다 나중에 불어넣거나 거둔 쪽을 따른다
  const alive = aliveIdsOf(first.decor, second.decor)
    .filter((id) => pick(`alive:${id}`, first.decor.alive?.includes(id) ?? false, second.decor.alive?.includes(id) ?? false))
    .slice(0, MAX_ALIVE);
  // 물건마다 나중에 바꾼 쪽을 따른다 (복사본은 지운 쪽이 나중이면 지운다)
  const props: Partial<Record<string, PropPlace>> = {};
  let copies = 0;
  for (const id of propKeysOf(first.decor, second.decor)) {
    const place = pick(`prop:${id}`, first.decor.props?.[id], second.decor.props?.[id]);
    if (!place) continue;
    if (isPropCopy(id) && ++copies > MAX_PROP_COPIES) continue;
    props[id] = place;
  }

  return {
    decor: {
      version: 1,
      pictures,
      plants,
      wall,
      ...(colors.length ? { colors } : {}),
      ...(Object.keys(props).length ? { props } : {}),
      ...(exhibit.length ? { exhibit } : {}),
      ...(unlocks.length ? { unlocks } : {}),
      ...(wallpaper ? { wallpaper } : {}),
      ...(wallPattern ? { wallPattern } : {}),
      ...(floor ? { floor } : {}),
      ...(outfit && Object.keys(outfit).length ? { outfit } : {}),
      ...(exhibitSmall ? { exhibitSmall } : {}),
      ...(bonusPoints > 0 ? { bonusPoints } : {}),
      ...(Object.keys(earned).length ? { earned } : {}),
      ...(alive.length ? { alive } : {}),
      ...(breathBought > 0
        ? { breathBrushes: { bought: breathBought, used: breathUsed, ...(breathPainting ? { painting: breathPainting } : {}) } }
        : {}),
    },
    stamps: { changed, removed },
  };
}

/** 두 꾸밈이 같은가 (기록까지) */
export function sameStampedDecor(a: StampedDecor, b: StampedDecor): boolean {
  return JSON.stringify(a.decor) === JSON.stringify(b.decor) && JSON.stringify(sortKeys(a.stamps)) === JSON.stringify(sortKeys(b.stamps));
}

function sortKeys(stamps: DecorStamps): DecorStamps {
  const sort = (m: Record<string, number>) => Object.fromEntries(Object.entries(m).sort(([x], [y]) => x.localeCompare(y)));
  return { changed: sort(stamps.changed), removed: sort(stamps.removed) };
}
