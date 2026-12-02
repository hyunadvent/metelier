import { describe, expect, it } from 'vitest';
import {
  clampOnWall,
  DEFAULT_DECOR,
  findFreeSpot,
  FRAME_BORDER,
  FRAME_INFO,
  FRAME_KINDS,
  GALLERY_WALL,
  MAX_WALL_PICTURES,
  normalizeDecor,
  PICTURE_SLOTS,
  WALL_PICTURE_SIZE,
  wallPictureSize,
  isExhibitProp,
  EXHIBIT_PROP_FLOOR,
  EXHIBIT_PROP_DOOR,
  clampProp,
  PROP_INFO,
} from '../src/atelier3d/decor';

describe('화실 꾸밈 데이터', () => {
  it('저장된 것이 없으면 기본 꾸밈을 쓴다', () => {
    expect(normalizeDecor(null)).toEqual(DEFAULT_DECOR);
    expect(normalizeDecor('엉뚱한 값')).toEqual(DEFAULT_DECOR);
    expect(Object.keys(DEFAULT_DECOR.pictures).sort()).toEqual([...PICTURE_SLOTS].sort());
  });

  it('바꾼 자리만 반영하고 나머지는 기본값을 유지한다', () => {
    const decor = normalizeDecor({ version: 1, pictures: { 'back-large': { kind: 'painting', paintingId: 'cat-basket' } } });
    expect(decor.pictures['back-large']).toEqual({ kind: 'painting', paintingId: 'cat-basket' });
    expect(decor.pictures['door-far']).toEqual(DEFAULT_DECOR.pictures['door-far']);
  });

  it('잘못된 그림과 모르는 자리는 버린다', () => {
    const decor = normalizeDecor({
      pictures: {
        'back-large': { kind: 'builtin', id: '없는 그림' },
        'back-left': { kind: 'painting', paintingId: '../../etc/passwd' },
        'door-near': 42,
        ceiling: { kind: 'builtin', id: 'meadow' },
      },
    });
    expect(decor).toEqual(DEFAULT_DECOR);
    expect('ceiling' in decor.pictures).toBe(false);
  });

  it('화분은 고를 수 있는 종류만 받아들인다', () => {
    expect(normalizeDecor(null).plants['window-stand']).toBe('leafy');
    expect(normalizeDecor({ plants: { 'window-stand': 'cactus' } }).plants['window-stand']).toBe('cactus');
    expect(normalizeDecor({ plants: { 'window-stand': '야자수' } }).plants['window-stand']).toBe('leafy');
    expect(normalizeDecor({ plants: { 'window-stand': 'tulip', balcony: 'cactus' } }).plants).toEqual({ 'window-stand': 'tulip' });
    // 화분만 바꿔 저장해도 액자는 그대로다
    expect(normalizeDecor({ plants: { 'window-stand': 'tulip' } }).pictures).toEqual(DEFAULT_DECOR.pictures);
  });

  it('기본 꾸밈을 고쳐도 원본은 바뀌지 않는다', () => {
    const decor = normalizeDecor(null);
    decor.pictures['back-large'] = { kind: 'builtin', id: 'hills' };
    decor.plants['window-stand'] = 'cactus';
    expect(DEFAULT_DECOR.pictures['back-large']).toEqual({ kind: 'builtin', id: 'meadow' });
    expect(DEFAULT_DECOR.plants['window-stand']).toBe('leafy');
  });
});

describe('그림 벽', () => {
  it('저장된 벽 그림을 읽고, 잘못된 항목은 버린다', () => {
    const wall = normalizeDecor({
      wall: [
        { id: 'w1', paintingId: 'hill-house', frame: 'wood', z: 1, y: 2 },
        { id: 'w2', paintingId: 'photo-abc', frame: '금테', z: 2, y: 2 },
        { id: 'w1', paintingId: 'hill-house', frame: 'wood', z: 3, y: 2 },
        { id: 'w3', paintingId: '../secret', frame: 'wood', z: 1, y: 2 },
        { id: 'w4', paintingId: 'hill-house', frame: 'wood', z: 'a', y: 2 },
        { id: 'w5', paintingId: 'hill-house', frame: 'wood', z: 99, y: -5 },
        '그림',
      ],
    }).wall;
    expect(wall.map((w) => w.id)).toEqual(['w1', 'w2', 'w5']);
    // 모르는 액자는 나무 액자로 본다
    expect(wall[1].frame).toBe('wood');
    // 벽 밖의 자리는 벽 안으로 고친다
    expect(wall[2].z).toBe(GALLERY_WALL.maxZ);
    expect(wall[2].y).toBe(GALLERY_WALL.minY);
  });

  it('저장된 것이 없거나 배열이 아니면 벽은 비어 있다', () => {
    expect(normalizeDecor({}).wall).toEqual([]);
    expect(normalizeDecor({ wall: '그림' }).wall).toEqual([]);
  });

  it('벽 그림은 정해 둔 수까지만 읽는다', () => {
    const many = Array.from({ length: MAX_WALL_PICTURES + 5 }, (_, i) => ({ id: `w${i}`, paintingId: 'hill-house', frame: 'wood', z: 1, y: 2 }));
    expect(normalizeDecor({ wall: many }).wall).toHaveLength(MAX_WALL_PICTURES);
  });

  it('그림 크기는 긴 변을 정해 둔 길이로 하고 비율을 지킨다', () => {
    const wide = wallPictureSize(4 / 3);
    expect(wide.w).toBe(WALL_PICTURE_SIZE);
    expect(wide.h).toBeCloseTo(WALL_PICTURE_SIZE * 0.75);
    const tall = wallPictureSize(0.75);
    expect(tall.w).toBeCloseTo(WALL_PICTURE_SIZE * 0.75);
    expect(tall.h).toBe(WALL_PICTURE_SIZE);
    expect(wallPictureSize(NaN)).toEqual({ w: WALL_PICTURE_SIZE, h: WALL_PICTURE_SIZE });
  });

  it('액자 테두리가 벽 밖으로 나가지 않게 자리를 고친다', () => {
    const w = 0.6;
    const h = 0.4;
    const p = clampOnWall(-100, 100, w, h);
    expect(p.z - (w + FRAME_BORDER) / 2).toBeCloseTo(GALLERY_WALL.minZ);
    expect(p.y + (h + FRAME_BORDER) / 2).toBeCloseTo(GALLERY_WALL.maxY);
    expect(clampOnWall(2, 2, w, h)).toEqual({ z: 2, y: 2 });
  });

  it('새 그림은 다른 액자와 겹치지 않는, 바라던 자리에 가장 가까운 곳에 건다', () => {
    const size = { w: 0.6, h: 0.45 };
    // 빈 벽이면 바라던 자리 그대로
    expect(findFreeSpot([], size.w, size.h, { z: 2, y: 1.95 })).toEqual({ z: 2, y: 1.95 });
    // 바라던 자리에 이미 그림이 있으면 옆으로 비켜 건다
    const taken = [{ z: 2, y: 1.95, ...size }];
    const spot = findFreeSpot(taken, size.w, size.h, { z: 2, y: 1.95 });
    const apartZ = Math.abs(spot.z - 2) >= size.w + FRAME_BORDER;
    const apartY = Math.abs(spot.y - 1.95) >= size.h + FRAME_BORDER;
    expect(apartZ || apartY).toBe(true);
    // 너무 멀리 가지는 않는다
    expect(Math.hypot(spot.z - 2, spot.y - 1.95)).toBeLessThan(1.2);
  });
});

describe('액자 고르기', () => {
  it('고를 수 있는 액자마다 이름과 버튼 색이 있다', () => {
    expect(FRAME_KINDS[0]).toBe('wood');
    for (const kind of FRAME_KINDS) {
      expect(FRAME_INFO[kind].label).toMatch(/액자$/);
      expect(FRAME_INFO[kind].swatch).toMatch(/^#[0-9a-f]{6}$/i);
    }
  });

  it('저장된 액자 종류를 그대로 읽는다', () => {
    const wall = normalizeDecor({
      wall: FRAME_KINDS.map((frame, i) => ({ id: 'w' + i, paintingId: 'hill-house', frame, z: 1 + i, y: 2 })),
    }).wall;
    expect(wall.map((w) => w.frame)).toEqual([...FRAME_KINDS]);
  });
});

describe('액자 크기', () => {
  it('작게·크게는 보통보다 작고 크며, 비율은 그대로다', () => {
    const medium = wallPictureSize(4 / 3);
    const small = wallPictureSize(4 / 3, 'small');
    const large = wallPictureSize(4 / 3, 'large');
    expect(small.w).toBeLessThan(medium.w);
    expect(large.w).toBeGreaterThan(medium.w);
    expect(large.w / large.h).toBeCloseTo(4 / 3);
    expect(medium.w).toBe(WALL_PICTURE_SIZE);
  });

  it('저장된 크기를 읽고, 보통이거나 이상한 값이면 크기를 적지 않는다', () => {
    const wall = normalizeDecor({
      wall: [
        { id: 'a', paintingId: 'hill-house', frame: 'wood', size: 'large', z: 1, y: 2 },
        { id: 'b', paintingId: 'hill-house', frame: 'wood', size: 'medium', z: 3, y: 2 },
        { id: 'c', paintingId: 'hill-house', frame: 'wood', size: 'huge', z: 5, y: 2 },
      ],
    }).wall;
    expect(wall.map((w) => w.size)).toEqual(['large', undefined, undefined]);
  });
});

describe('나만의 물감', () => {
  it('#rrggbb 만, 겹치지 않게, 소문자로 읽는다', async () => {
    const { parseCustomColors, MAX_CUSTOM_COLORS } = await import('../src/atelier3d/decor');
    expect(parseCustomColors(['#FFAA00', '#ffaa00', 'red', '#12345', 3, '#00ff00'])).toEqual(['#ffaa00', '#00ff00']);
    expect(parseCustomColors(Array.from({ length: 20 }, (_, i) => `#0000${(i + 16).toString(16)}`))).toHaveLength(MAX_CUSTOM_COLORS);
    expect(normalizeDecor({ colors: [] }).colors).toBeUndefined();
    expect(normalizeDecor({ colors: ['#abcdef'] }).colors).toEqual(['#abcdef']);
  });
});

describe('옮길 수 있는 물건', () => {
  it('옮긴 자리를 읽고, 바닥 밖이면 안으로 들이고, 옮기지 않은 물건은 처음 자리', async () => {
    const { propPlace, PROP_INFO, PROP_FLOOR } = await import('../src/atelier3d/decor');
    const decor = normalizeDecor({ props: { crate: { x: 1.2, z: 0.4 }, boxes: { x: -99, z: 0 }, 'plant-big': { x: 'a', z: 1 }, sofa: { x: 0, z: 0 } } });
    expect(decor.props?.crate).toEqual({ x: 1.2, z: 0.4 });
    expect(decor.props?.boxes?.x).toBeGreaterThan(PROP_FLOOR.minX);
    expect(decor.props?.['plant-big']).toBeUndefined();
    expect(propPlace(decor, 'plant-big')).toEqual(PROP_INFO['plant-big'].home);
    expect(Object.keys(decor.props ?? {})).not.toContain('sofa');
    expect(normalizeDecor({}).props).toBeUndefined();
  });
  it('문 쪽 끝까지 옮길 수 있지만 문 앞은 비워 둔다', async () => {
    const { clampProp, PROP_DOOR } = await import('../src/atelier3d/decor');
    // 방 앞쪽(문이 있는 벽) 가까이까지
    expect(clampProp('crate', -2, 7).z).toBeGreaterThan(6.8);
    // 문 앞 한가운데에 놓으면 밖으로 밀려난다
    const p = clampProp('crate', 1.4, 7);
    const r = 0.5 * 0.6;
    expect(p.x <= PROP_DOOR.minX - r + 1e-9 || p.x >= PROP_DOOR.maxX + r - 1e-9 || p.z <= PROP_DOOR.minZ - r + 1e-9).toBe(true);
  });

  it('모든 물건의 처음 자리는 방 안에 그대로 들어간다', async () => {
    const { clampProp, PROP_IDS, PROP_INFO } = await import('../src/atelier3d/decor');
    for (const id of PROP_IDS) {
      const home = PROP_INFO[id].home;
      // 벽에 붙인 서랍장처럼 처음부터 돌려 놓은 물건은 그 각도로 본다
      const p = clampProp(id, home.x, home.z, home.r ?? 0);
      expect([id, p.x, p.z]).toEqual([id, expect.closeTo(home.x, 6), expect.closeTo(home.z, 6)]);
    }
  });

  it('돌린 물건은 돌아간 모양대로 벽에 닿는다', async () => {
    const { clampProp, propExtent, propLocalToRoom, PROP_FLOOR } = await import('../src/atelier3d/decor');
    // 책상(가로 2.5)을 90도 돌리면 세로로 길어진다
    const turned = propExtent('desk', Math.PI / 2);
    expect(turned.hz).toBeCloseTo(1.25);
    expect(clampProp('desk', 0, -9, Math.PI / 2).z).toBeCloseTo(PROP_FLOOR.minZ + 1.25);
    // 90도 돌리면 물건의 오른쪽(+x)이 방의 뒤쪽(-z)으로 간다 (three.js 의 y 축 회전과 같다)
    const p = propLocalToRoom(0, 0, Math.PI / 2, 1, 0);
    expect(p.x).toBeCloseTo(0);
    expect(p.z).toBeCloseTo(-1);
  });

  it('치운 물건은 치울 수 있는 것만 치운 채로 읽는다', () => {
    const decor = normalizeDecor({ props: { crate: { x: -3.5, z: 1.85, gone: true }, easel: { x: -0.35, z: -1.55, gone: true }, rug: { x: 0.35, z: 0.05, gone: 'yes' } } });
    expect(decor.props?.crate?.gone).toBe(true);
    // 쓰임이 있는 물건(이젤)은 치울 수 없다
    expect(decor.props?.easel?.gone).toBeUndefined();
    expect(decor.props?.rug?.gone).toBeUndefined();
  });

  it('가구는 캐릭터 가까이의 빈자리에 놓는다', async () => {
    const { findPropSpot, propReach } = await import('../src/atelier3d/decor');
    // 방 가운데에서 앞(+z)을 보고 있으면 바로 앞에 놓는다
    const front = findPropSpot('crate', { x: 0, z: 2 }, 0, []);
    expect(front?.x).toBeCloseTo(0);
    expect(front!.z).toBeGreaterThan(2);
    // 앞이 막혀 있으면 다른 쪽 빈자리를 찾는다 (다른 물건과 겹치지 않는다)
    const blocked = [{ x: 0, z: 3, r: 1.2, propId: 'boxes' }];
    const spot = findPropSpot('crate', { x: 0, z: 2 }, 0, blocked)!;
    expect(Math.hypot(spot.x - 0, spot.z - 3)).toBeGreaterThanOrEqual(1.2 + propReach('crate') - 1e-9);
    // 자기 자신의 원은 막지 않는다
    expect(findPropSpot('crate', { x: 0, z: 2 }, 0, [{ x: 0, z: 2.95, r: 0.5, propId: 'crate' }])?.x).toBeCloseTo(0);
    // 벽 앞에서 벽 쪽을 보고 있으면 벽 안이 아니라 방 안쪽에 놓는다
    const wall = findPropSpot('crate', { x: 3.6, z: 2 }, Math.PI / 2, [])!;
    expect(wall.x).toBeLessThanOrEqual(4 - 0.36 + 1e-9);
  });

  it('가구 복사본은 늘릴 수 있는 종류만, 정해진 수까지 읽는다', async () => {
    const { propKind, isPropCopy, newPropCopyKey, MAX_PROP_COPIES } = await import('../src/atelier3d/decor');
    expect(propKind('plant-big--k3f9a')).toBe('plant-big');
    expect(propKind('easel--k3f9a')).toBeNull();
    expect(propKind('piano--k3f9a')).toBeNull();
    // 가구 추가로만 놓는 것과 의자·방석도 복사본이 된다
    expect(propKind('sofa--k3f9a')).toBe('sofa');
    expect(propKind('stool--k3f9a')).toBe('stool');
    expect(isPropCopy('crate')).toBe(false);
    const key = newPropCopyKey('rug', ['rug--aaaaaa']);
    expect(propKind(key)).toBe('rug');
    const raw: Record<string, unknown> = { 'easel--x1': { x: 0, z: 0 }, 'crate--x2': { x: 0, z: 0, gone: true } };
    for (let i = 0; i < MAX_PROP_COPIES + 5; i++) raw['boxes--n' + i] = { x: 0, z: 0 };
    const props = normalizeDecor({ props: raw }).props ?? {};
    expect(props['easel--x1']).toBeUndefined();
    // 복사본은 치운 표시 없이 읽는다 (치우면 지운다)
    expect(props['crate--x2']?.gone).toBeUndefined();
    expect(Object.keys(props).filter(isPropCopy).length).toBe(MAX_PROP_COPIES);
  });

  it('가구 추가 목록은 20가지가 넘고, 모두 바닥 안에 들어가는 크기다', async () => {
    const { ALL_PROP_KINDS, EXTRA_KINDS, PROP_INFO } = await import('../src/atelier3d/decor');
    const list = ALL_PROP_KINDS.filter((k) => PROP_INFO[k].copyable);
    expect(EXTRA_KINDS.length).toBeGreaterThanOrEqual(20);
    expect(list).toContain('stool');
    expect(list).toContain('pouf');
    for (const k of list) {
      expect(PROP_INFO[k].group, k).toBeTruthy();
      expect(PROP_INFO[k].half[0], k).toBeLessThan(2.1);
    }
    // 쓰임이 있는 의자는 늘릴 수는 있지만 원래 것은 치울 수 없다
    expect(PROP_INFO.stool.removable).toBeFalsy();
  });

  it('가구끼리 겹치지 않는다: 처음 화실 배치는 겹치지 않고, 상자 둘은 겹쳐 놓을 수 없다', async () => {
    const { PROP_IDS, PROP_INFO, propLocalToRoom, propOverlaps } = await import('../src/atelier3d/decor');
    // 다른 가구 위에 올려 둔 물건(서랍장 위의 스피커)은 바닥에서 부딪히지 않으므로 뺀다
    const onFloor = PROP_IDS.filter((id) => !PROP_INFO[id].home.on);
    const circles = onFloor.flatMap((id) =>
      PROP_INFO[id].circles.map((c) => ({ ...propLocalToRoom(PROP_INFO[id].home.x, PROP_INFO[id].home.z, PROP_INFO[id].home.r ?? 0, c.x, c.z), r: c.r, propId: id as string })),
    );
    for (const id of onFloor) expect([id, propOverlaps(id, id, PROP_INFO[id].home.x, PROP_INFO[id].home.z, PROP_INFO[id].home.r ?? 0, circles)]).toEqual([id, false]);
    const crate = [{ x: 0, z: 2, r: 0.5, propId: 'crate' }];
    expect(propOverlaps('crate', 'crate--b', 0.3, 2, 0, crate)).toBe(true);
    // 나란히 붙여 놓을 수는 있다
    expect(propOverlaps('crate', 'crate--b', 0.75, 2, 0, crate)).toBe(false);
    // 깔개는 가구 밑에 깔 수 있다
    expect(propOverlaps('round-rug', 'round-rug--a', 0, 2, 0, crate)).toBe(false);
  });

  it('스탠드 조명은 꺼 둔 것을 기억한다 (다른 가구는 받지 않는다)', () => {
    const props = normalizeDecor({ props: { 'floor-lamp--a1': { x: 0, z: 2, off: true }, 'crate--a2': { x: 1, z: 2, off: true } } }).props ?? {};
    expect(props['floor-lamp--a1']?.off).toBe(true);
    expect(props['crate--a2']?.off).toBeUndefined();
  });

  it('작은 물건은 평평한 윗면에 올리고, 올린 것을 기억한다', async () => {
    const { canStackProp, onSurface } = await import('../src/atelier3d/decor');
    expect(canStackProp('teddy')).toBe(true);
    expect(canStackProp('cactus')).toBe(true);
    expect(canStackProp('sofa')).toBe(false);
    expect(canStackProp('round-rug')).toBe(false);
    // 책상(가로 2.5) 윗면 안과 밖, 90도 돌린 찻상
    expect(onSurface('desk', 0, 0, 0, 1.0, 0.2)).toBe(true);
    expect(onSurface('desk', 0, 0, 0, 0, 0.6)).toBe(false);
    expect(onSurface('drawer', 0, 0, Math.PI / 2, 0, 0.35)).toBe(true);
    expect(onSurface('sofa', 0, 0, 0, 0, 0)).toBe(false);
    const props = normalizeDecor({ props: { teddy: { x: 0, z: 0 }, 'teddy--a1': { x: 0, z: 0, on: 'desk' }, 'sofa--a2': { x: 0, z: 0, on: 'desk' }, 'cactus--a3': { x: 0, z: 0, on: 'sofa--zz' } } }).props ?? {};
    expect(props['teddy--a1']?.on).toBe('desk');
    // 큰 가구는 올리지 않고, 윗면이 없는 가구 위에도 올리지 않는다
    expect(props['sofa--a2']?.on).toBeUndefined();
    expect(props['cactus--a3']?.on).toBeUndefined();
  });

  it('돌린 각도를 읽는다', async () => {
    const { normalizeTurn } = await import('../src/atelier3d/decor');
    const decor = normalizeDecor({ props: { stool: { x: 0, z: 0, r: Math.PI * 2 + 0.5 }, pouf: { x: 2, z: 0, r: 'a' }, basket: { x: -2, z: -1, r: 0 } } });
    expect(decor.props?.stool?.r).toBeCloseTo(0.5);
    expect(decor.props?.pouf).toEqual({ x: 2, z: 0 });
    expect(decor.props?.basket).toEqual({ x: -2, z: -1 });
    expect(normalizeTurn(Math.PI * 2)).toBe(0);
  });
});

describe('전시관 가구', () => {
  it('전시관 가구는 전시관 바닥 안에만, 문 앞은 비워 둔다', () => {
    expect(isExhibitProp('statue-figure')).toBe(true);
    expect(isExhibitProp('sofa')).toBe(false);
    // 화실 자리를 주면 전시관 안으로 들인다
    const inside = clampProp('statue-bust', 0, 2);
    expect(inside.z).toBeGreaterThanOrEqual(EXHIBIT_PROP_FLOOR.minZ);
    // 문 바로 앞은 비킨다
    const door = clampProp('statue-figure', 0, 40.5);
    expect(Math.abs(door.x) > EXHIBIT_PROP_DOOR.maxX || door.z > EXHIBIT_PROP_DOOR.maxZ).toBe(true);
    // 가운데는 그대로
    expect(clampProp('statue-figure', 1, 44)).toEqual({ x: 1, z: 44 });
  });

  it('조각상 넷은 모두 전시관 가구이고 조각 갈래에 들어간다', () => {
    for (const kind of ['statue-figure', 'statue-bust', 'statue-horse', 'statue-bird'] as const) {
      expect(isExhibitProp(kind)).toBe(true);
      expect(PROP_INFO[kind].group).toBe('sculpture');
      expect(PROP_INFO[kind].copyable).toBe(true);
    }
  });
});
