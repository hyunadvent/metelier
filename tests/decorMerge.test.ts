import { describe, expect, it } from 'vitest';
import { DEFAULT_DECOR, normalizeDecor, type AtelierDecor, type WallPicture } from '../src/atelier3d/decor';
import { EMPTY_STAMPS, mergeDecor, normalizeStamps, stampChanges, type StampedDecor } from '../src/atelier3d/decorMerge';

const picture = (id: string, paintingId = `art-${id}`, z = 1): WallPicture => ({ id, paintingId, frame: 'wood', z, y: 1.95 });
const withWall = (wall: WallPicture[], base: AtelierDecor = DEFAULT_DECOR): AtelierDecor => ({ ...base, wall });

/** 기본 꾸밈에서 시작해 next 로 바꾼 기기 */
const device = (next: AtelierDecor, now: number, from: StampedDecor = { decor: DEFAULT_DECOR, stamps: EMPTY_STAMPS }): StampedDecor => ({
  decor: next,
  stamps: stampChanges(from.decor, next, from.stamps, now),
});

describe('꾸밈 합치기', () => {
  it('벽지와 바닥은 나중에 바꾼 쪽을 따르고, 처음 것은 저장하지 않는다', () => {
    const a = device({ ...DEFAULT_DECOR, wallpaper: 'wall-blush' }, 100);
    const b = device({ ...DEFAULT_DECOR, floor: 'floor-honey' }, 200);
    const merged = mergeDecor(a, b, 'a', 300).decor;
    expect(merged.wallpaper).toBe('wall-blush');
    expect(merged.floor).toBe('floor-honey');
    const later = device({ ...DEFAULT_DECOR, wallpaper: 'wall-sky' }, 400, a);
    expect(mergeDecor(a, later, 'a', 500).decor.wallpaper).toBe('wall-sky');
    expect(normalizeDecor({ wallpaper: 'plaster', floor: 'nope' }).wallpaper).toBeUndefined();
    expect(normalizeDecor({ wallpaper: 'wall-mint', floor: 'floor-gray' })).toMatchObject({ wallpaper: 'wall-mint', floor: 'floor-gray' });
  });

  it('벽지 무늬와 그 색도 나중에 바꾼 쪽을 따르고, 틀린 값은 읽지 않는다', () => {
    const a = device({ ...DEFAULT_DECOR, wallPattern: { id: 'pattern-stars', color: '#ffffff' } }, 100);
    const b = device({ ...DEFAULT_DECOR, wallPattern: { id: 'pattern-hearts', color: '#f7b6c8' } }, 200);
    expect(mergeDecor(a, b, 'a', 300).decor.wallPattern).toEqual({ id: 'pattern-hearts', color: '#f7b6c8' });
    // 무늬를 없앤 쪽이 나중이면 없앤다
    const cleared = device({ ...DEFAULT_DECOR }, 400, b);
    expect(mergeDecor(b, cleared, 'a', 500).decor.wallPattern).toBeUndefined();
    expect(normalizeDecor({ wallPattern: { id: 'pattern-paws', color: '#ABCDEF' } }).wallPattern).toEqual({ id: 'pattern-paws', color: '#abcdef' });
    expect(normalizeDecor({ wallPattern: { id: 'pattern-paws', color: 'red' } }).wallPattern).toEqual({ id: 'pattern-paws', color: '#ffffff' });
    expect(normalizeDecor({ wallPattern: { id: 'nope', color: '#ffffff' } }).wallPattern).toBeUndefined();
    expect(normalizeDecor({ wallpaper: 'wall-cloud' }).wallpaper).toBe('wall-cloud');
    // 배치: 바둑판은 적지 않고, 모르는 배치는 바둑판으로
    expect(normalizeDecor({ wallPattern: { id: 'pattern-paws', color: '#ffffff', layout: 'scatter' } }).wallPattern?.layout).toBe('scatter');
    expect(normalizeDecor({ wallPattern: { id: 'pattern-paws', color: '#ffffff', layout: 'grid' } }).wallPattern).toEqual({ id: 'pattern-paws', color: '#ffffff' });
    expect(normalizeDecor({ wallPattern: { id: 'pattern-paws', color: '#ffffff', layout: 'zigzag' } }).wallPattern).toEqual({ id: 'pattern-paws', color: '#ffffff' });
    // 크기와 간격: 범위 안으로 0.1 단위, 1 은 적지 않는다
    expect(normalizeDecor({ wallPattern: { id: 'pattern-paws', color: '#ffffff', size: 1.43, gap: 9 } }).wallPattern).toEqual({ id: 'pattern-paws', color: '#ffffff', size: 1.4, gap: 1.8 });
    expect(normalizeDecor({ wallPattern: { id: 'pattern-paws', color: '#ffffff', size: 1, gap: 'x' } }).wallPattern).toEqual({ id: 'pattern-paws', color: '#ffffff' });
  });

  it('전시관 그림도 그림마다 합치고, 같은 작품은 화실 벽과 전시관에 한 번만 건다', () => {
    const start = device({ ...DEFAULT_DECOR, exhibit: [picture('e1', 'art-x', 4)] }, 100);
    const moved = device({ ...DEFAULT_DECOR, exhibit: [picture('e1', 'art-x', 12)] }, 200, start);
    expect(moved.stamps.changed['exhibit:e1']).toBe(200);
    expect(mergeDecor(start, moved, 'a', 300).decor.exhibit?.[0].z).toBe(12);
    const removed = device(DEFAULT_DECOR, 300, start);
    expect(removed.stamps.removed['exhibit:e1']).toBe(300);
    expect(mergeDecor(start, removed, 'a', 400).decor.exhibit).toBeUndefined();
    // 다른 기기에서 같은 작품을 화실 벽에 걸었으면 한 곳에만 남는다
    const onWall = device(withWall([picture('w9', 'art-x')]), 150);
    const merged = mergeDecor(onWall, start, 'a', 400).decor;
    expect([...merged.wall, ...(merged.exhibit ?? [])].filter((x) => x.paintingId === 'art-x')).toHaveLength(1);
  });

  it('포인트로 연 것은 한쪽만 열었어도 합친 뒤에 열려 있다', () => {
    const opened = device({ ...DEFAULT_DECOR, unlocks: ['exhibition'] }, 100);
    const other = device({ ...DEFAULT_DECOR, plants: { 'window-stand': 'cactus' } }, 200);
    expect(mergeDecor(other, opened, 'a', 300).decor.unlocks).toEqual(['exhibition']);
    expect(mergeDecor(opened, other, 'b', 300).decor.unlocks).toEqual(['exhibition']);
  });

  it('한 기기에서 건 그림과 다른 기기에서 바꾼 화분이 둘 다 남는다', () => {
    const a = device(withWall([picture('w1')]), 100);
    const b = device({ ...DEFAULT_DECOR, plants: { 'window-stand': 'cactus' } }, 200);
    for (const prefer of ['a', 'b'] as const) {
      const merged = mergeDecor(a, b, prefer, 300);
      expect(merged.decor.plants['window-stand']).toBe('cactus');
      expect(merged.decor.wall.map((p) => p.id)).toEqual(['w1']);
    }
  });

  it('같은 그림을 두 기기에서 옮겼으면 나중에 옮긴 자리를 따른다', () => {
    const start = device(withWall([picture('w1', 'art', 1)]), 100);
    const a = device(withWall([picture('w1', 'art', 2)]), 200, start);
    const b = device(withWall([picture('w1', 'art', 3)]), 300, start);
    expect(mergeDecor(a, b, 'a', 400).decor.wall[0].z).toBe(3);
    expect(mergeDecor(b, a, 'a', 400).decor.wall[0].z).toBe(3);
  });

  it('치운 그림은 다른 기기에서 되살아나지 않는다', () => {
    const start = device(withWall([picture('w1')]), 100);
    const removedHere = device(withWall([]), 200, start);
    expect(removedHere.stamps.removed['wall:w1']).toBe(200);
    expect(mergeDecor(removedHere, start, 'b', 300).decor.wall).toEqual([]);
    expect(mergeDecor(start, removedHere, 'a', 300).decor.wall).toEqual([]);
  });

  it('치운 뒤에 다른 기기에서 그 그림을 옮겼으면 남긴다 (나중 일이 이긴다)', () => {
    const start = device(withWall([picture('w1', 'art', 1)]), 100);
    const removed = device(withWall([]), 200, start);
    const moved = device(withWall([picture('w1', 'art', 5)]), 300, start);
    expect(mergeDecor(removed, moved, 'a', 400).decor.wall.map((p) => p.z)).toEqual([5]);
  });

  it('같은 작품을 두 기기에서 따로 걸면 한 번만 건다', () => {
    const a = device(withWall([picture('w1', 'same-art')]), 100);
    const b = device(withWall([picture('w2', 'same-art')]), 200);
    expect(mergeDecor(a, b, 'a', 300).decor.wall.map((p) => p.id)).toEqual(['w1']);
  });

  it('조각마다의 기록이 없던 예전 꾸밈도 벽 그림을 잃지 않는다', () => {
    const old: StampedDecor = { decor: withWall([picture('w1')]), stamps: EMPTY_STAMPS };
    const other: StampedDecor = { decor: { ...DEFAULT_DECOR, plants: { 'window-stand': 'tulip' } }, stamps: EMPTY_STAMPS };
    const merged = mergeDecor(other, old, 'a', 300);
    expect(merged.decor.wall.map((p) => p.id)).toEqual(['w1']);
    expect(merged.decor.plants['window-stand']).toBe('tulip');
  });

  it('바뀐 조각만 기록한다', () => {
    const before = withWall([picture('w1'), picture('w2')]);
    const after = withWall([picture('w1', 'art-w1', 4), picture('w3')]);
    const stamps = stampChanges(before, after, EMPTY_STAMPS, 500);
    expect(stamps.changed).toEqual({ 'wall:w1': 500, 'wall:w3': 500 });
    expect(stamps.removed).toEqual({ 'wall:w2': 500 });
  });

  it('액자 크기만 바꿔도 바뀐 것으로 기록한다', () => {
    const before = withWall([picture('w1')]);
    const after = withWall([{ ...picture('w1'), size: 'large' }]);
    expect(stampChanges(before, after, EMPTY_STAMPS, 700).changed).toEqual({ 'wall:w1': 700 });
  });

  it('나만의 물감은 나중에 바꾼 기기의 것을 따른다', () => {
    const base: StampedDecor = { decor: DEFAULT_DECOR, stamps: EMPTY_STAMPS };
    const phone = { decor: { ...DEFAULT_DECOR, colors: ['#ff0000'] }, stamps: stampChanges(DEFAULT_DECOR, { ...DEFAULT_DECOR, colors: ['#ff0000'] }, EMPTY_STAMPS, 100) };
    const pc = { decor: { ...DEFAULT_DECOR, colors: ['#00ff00'] }, stamps: stampChanges(DEFAULT_DECOR, { ...DEFAULT_DECOR, colors: ['#00ff00'] }, EMPTY_STAMPS, 200) };
    expect(mergeDecor(phone, pc, 'a').decor.colors).toEqual(['#00ff00']);
    expect(mergeDecor(phone, base, 'b').decor.colors).toEqual(['#ff0000']);
  });

  it('물건 자리는 물건마다 나중에 옮긴 기기의 것을 따른다', () => {
    const moved = (props: AtelierDecor['props'], at: number): StampedDecor => {
      const decor = { ...DEFAULT_DECOR, props };
      return { decor, stamps: stampChanges(DEFAULT_DECOR, decor, EMPTY_STAMPS, at) };
    };
    const phone = moved({ crate: { x: 1, z: 1 } }, 100);
    const pc = moved({ crate: { x: 2, z: 2 }, boxes: { x: 0, z: 0 } }, 200);
    const merged = mergeDecor(phone, pc, 'a').decor;
    expect(merged.props?.crate).toEqual({ x: 2, z: 2 });
    expect(merged.props?.boxes).toEqual({ x: 0, z: 0 });
    expect(stampChanges(DEFAULT_DECOR, { ...DEFAULT_DECOR, props: { crate: { x: 1, z: 1 } } }, EMPTY_STAMPS, 5).changed).toEqual({ 'prop:crate': 5 });
  });

  it('가구 복사본도 기기마다 합치고, 나중에 지운 쪽이면 지운다', () => {
    // 휴대폰에서 상자를 하나 더 놓았다
    const placed = device({ ...DEFAULT_DECOR, props: { 'crate--aaa111': { x: 1, z: 2 } } }, 100);
    // PC 는 그것을 받은 뒤 지웠다
    const removedOnPc = device(DEFAULT_DECOR, 200, placed);
    expect(mergeDecor(placed, removedOnPc, 'a').decor.props?.['crate--aaa111']).toBeUndefined();
    // 각자 다른 복사본을 놓았으면 둘 다 남는다
    const pc = device({ ...DEFAULT_DECOR, props: { 'rug--bbb222': { x: 0, z: 3 } } }, 150);
    const both = mergeDecor(placed, pc, 'a').decor.props ?? {};
    expect(Object.keys(both).sort()).toEqual(['crate--aaa111', 'rug--bbb222']);
  });

  it('저장된 기록 가운데 이상한 값은 버린다', () => {
    expect(normalizeStamps({ changed: { 'wall:w1': 5, 'wall:../x': 9, 'plant:window-stand': 'a' }, removed: null })).toEqual({
      changed: { 'wall:w1': 5 },
      removed: {},
    });
  });
});

describe('덤 포인트 합치기', () => {
  it('DB 에서 넣은 덤 포인트는 옛 기기와 합쳐도 사라지지 않는다', () => {
    const server: StampedDecor = { decor: { ...DEFAULT_DECOR, bonusPoints: 300 }, stamps: EMPTY_STAMPS };
    const local = device({ ...DEFAULT_DECOR, wallpaper: 'wall-mint' }, 500);
    expect(mergeDecor(local, server, 'a', 600).decor.bonusPoints).toBe(300);
    expect(mergeDecor(server, local, 'a', 600).decor.bonusPoints).toBe(300);
  });
});

describe('포인트를 받은 횟수 합치기', () => {
  it('그림마다 많이 센 쪽을 따른다 (기기마다 따로 완성했을 때)', () => {
    const server: StampedDecor = { decor: { ...DEFAULT_DECOR, earned: { 'sunny-kitten': 3, 'cloud-mountain': 1 } }, stamps: EMPTY_STAMPS };
    const local = device({ ...DEFAULT_DECOR, earned: { 'sunny-kitten': 1, 'cypress-wheat': 2 } }, 500);
    const merged = { 'sunny-kitten': 3, 'cloud-mountain': 1, 'cypress-wheat': 2 };
    expect(mergeDecor(local, server, 'a', 600).decor.earned).toEqual(merged);
    expect(mergeDecor(server, local, 'a', 600).decor.earned).toEqual(merged);
  });

  it('한 번도 받지 않았으면 적지 않는다', () => {
    expect(mergeDecor(device(DEFAULT_DECOR, 500), device(DEFAULT_DECOR, 400), 'a', 600).decor.earned).toBeUndefined();
  });
});

describe('숨결 합치기', () => {
  const withAlive = (alive: string[]): AtelierDecor => ({ ...DEFAULT_DECOR, ...(alive.length ? { alive } : {}) });

  it('기기마다 따로 불어넣은 그림은 모두 남는다', () => {
    const a = device(withAlive(['sunny-kitten']), 100);
    const b = device(withAlive(['cloud-mountain']), 200);
    expect(a.stamps.changed['alive:sunny-kitten']).toBe(100);
    expect(mergeDecor(a, b, 'a', 300).decor.alive).toEqual(['sunny-kitten', 'cloud-mountain']);
    expect(mergeDecor(b, a, 'a', 300).decor.alive).toEqual(['cloud-mountain', 'sunny-kitten']);
  });

  it('나중에 거둔 쪽을 따른다 (거둔 그림이 다른 기기에서 되살아나지 않는다)', () => {
    const breathed = device(withAlive(['sunny-kitten']), 100);
    const taken = device(withAlive([]), 200, breathed);
    expect(taken.stamps.changed['alive:sunny-kitten']).toBe(200);
    expect(mergeDecor(breathed, taken, 'a', 300).decor.alive).toBeUndefined();
    expect(mergeDecor(taken, breathed, 'a', 300).decor.alive).toBeUndefined();
    // 그 뒤에 다시 불어넣으면 다시 살아난다
    const again = device(withAlive(['sunny-kitten']), 400, taken);
    expect(mergeDecor(taken, again, 'a', 500).decor.alive).toEqual(['sunny-kitten']);
  });

  it('한 번도 불어넣지 않았으면 적지 않는다', () => {
    expect(mergeDecor(device(DEFAULT_DECOR, 500), device(DEFAULT_DECOR, 400), 'a', 600).decor.alive).toBeUndefined();
  });
});
