import { describe, expect, it } from 'vitest';
import { resizeRange } from '../src/atelier3d/decor';
import { clampOnExhibitWall, EXHIBIT, EXHIBIT_BORDER, exhibitWallPoint, exhibitWallRange, expandExhibitSpot, setExhibitExpanded, exhibitPerimeter, exhibitWallPointOfRay, findExhibitSpot, wallOf, shrinkExhibitSpot, shrinkExhibitLayout, exhibitSpotFree, isExhibitExpanded } from '../src/atelier3d/exhibitWall';

describe('전시관 벽 자리', () => {
  it('네 벽을 한 줄로 펼친 자리를 방 안의 점으로 바꾼다', () => {
    expect(exhibitWallPoint(4)).toMatchObject({ x: 0, z: EXHIBIT.z1, nz: -1 });
    expect(exhibitWallPoint(12)).toMatchObject({ x: -EXHIBIT.halfW, z: EXHIBIT.z1 - 4, nx: 1 });
    expect(exhibitWallPoint(20)).toMatchObject({ x: 0, z: EXHIBIT.z0, nz: 1 });
    expect(exhibitWallPoint(28)).toMatchObject({ x: EXHIBIT.halfW, z: EXHIBIT.z0 + 4, nx: -1 });
  });

  it('액자는 모서리를 넘지 않고 지금 벽 안에 머문다', () => {
    const p = clampOnExhibitWall(7.95, 1.6, 1, 0.8);
    expect(wallOf(p.z)).toBe(0);
    expect(p.z + (1 + EXHIBIT_BORDER) / 2).toBeLessThanOrEqual(8);
    const q = clampOnExhibitWall(8.05, 1.6, 1, 0.8);
    expect(wallOf(q.z)).toBe(1);
  });

  it('문 벽에서는 문 위에 걸리지 않고 옆으로 비킨다', () => {
    const p = clampOnExhibitWall(20, 1.5, 1, 0.8);
    const hw = (1 + EXHIBIT_BORDER) / 2;
    const doorFrom = 20 - EXHIBIT.doorHalfW;
    const doorTo = 20 + EXHIBIT.doorHalfW;
    expect(p.z + hw <= doorFrom || p.z - hw >= doorTo).toBe(true);
  });

  it('빈자리는 다른 액자와 겹치지 않는다', () => {
    const first = findExhibitSpot([], 1, 0.8, { z: 4, y: 1.6 });
    expect(first).toEqual({ z: 4, y: 1.6 });
    const second = findExhibitSpot([{ ...first, w: 1, h: 0.8 }], 1, 0.8, { z: 4, y: 1.6 });
    expect(Math.abs(second.z - first.z) >= 1 + EXHIBIT_BORDER || Math.abs(second.y - first.y) >= 0.8 + EXHIBIT_BORDER).toBe(true);
    expect(wallOf(second.z)).toBe(0);
  });

  it('방 가운데에서 쏜 광선이 닿는 벽', () => {
    const center = { x: 0, y: 1.6, z: (EXHIBIT.z0 + EXHIBIT.z1) / 2 };
    expect(exhibitWallPointOfRay(center, { x: 0, y: 0, z: 1 })).toEqual({ z: 4, y: 1.6 });
    expect(exhibitWallPointOfRay(center, { x: -1, y: 0, z: 0 })).toEqual({ z: 12, y: 1.6 });
    expect(exhibitWallPointOfRay(center, { x: 0, y: 0, z: -1 })).toEqual({ z: 20, y: 1.6 });
    expect(exhibitWallPointOfRay(center, { x: 1, y: 0, z: 0 })).toEqual({ z: 28, y: 1.6 });
    // 천장을 보면 벽에 닿지 않는다
    expect(exhibitWallPointOfRay(center, { x: 0, y: 1, z: 0.01 })).toBeNull();
  });

  it('모서리로 키울 때 천장·바닥과 벽 끝을 넘지 않는다 (가운데는 그대로)', () => {
    // 눈높이(1.6) 가운데의 1m x 0.8m 그림
    const r = resizeRange({ z: 4, y: 1.6 }, 1, 0.8, EXHIBIT_BORDER, exhibitWallRange(4));
    // 위아래: 바닥 쪽(1.6 - 0.35)이 더 가까우므로 그만큼까지만
    expect(0.8 * r.max + EXHIBIT_BORDER).toBeCloseTo((1.6 - 0.35) * 2);
    expect(r.min).toBeLessThan(1);
    // 문 벽에서는 문 옆까지만 키운다
    const door = exhibitWallRange(18);
    expect(door.maxZ).toBeLessThan(20 - EXHIBIT.doorHalfW);
  });

  it('전시관을 넓히면 벽마다 2배, 그림은 같은 벽의 같은 상대 위치로', () => {
    expect(expandExhibitSpot(4)).toBe(8);
    expect(expandExhibitSpot(12)).toBe(24);
    expect(expandExhibitSpot(18)).toBe(36);
    setExhibitExpanded(true);
    try {
      expect(exhibitPerimeter()).toBe(64);
      expect(EXHIBIT.z1).toBe(EXHIBIT.z0 + 16);
      expect(exhibitWallPoint(8)).toMatchObject({ x: 0, z: EXHIBIT.z1 });
      expect(wallOf(expandExhibitSpot(12))).toBe(1);
      // 문은 넓힌 문 벽의 가운데
      const p = clampOnExhibitWall(40, 1.5, 1, 0.8);
      const hw = (1 + EXHIBIT_BORDER) / 2;
      expect(p.z + hw <= 40 - EXHIBIT.doorHalfW || p.z - hw >= 40 + EXHIBIT.doorHalfW).toBe(true);
    } finally {
      setExhibitExpanded(false);
    }
    expect(exhibitPerimeter()).toBe(32);
  });
});

describe('전시관 축소', () => {
  it('넓힌 자리를 처음 크기의 같은 벽, 같은 상대 위치로 되돌린다', () => {
    for (const s of [1, 7.5, 12.3, 20, 30.7]) expect(shrinkExhibitSpot(expandExhibitSpot(s))).toBeCloseTo(s);
  });

  it('겹치지 않으면 그림을 작은 벽에 다시 놓고, 크기는 그대로 둔다', () => {
    setExhibitExpanded(true);
    const rects = [
      { z: 4, y: 1.6, w: 1.2, h: 1 },
      { z: 12, y: 1.6, w: 1.2, h: 1 },
      { z: 20, y: 1.6, w: 1.2, h: 1 },
    ];
    const spots = shrinkExhibitLayout(rects);
    expect(isExhibitExpanded()).toBe(true);
    expect(spots).not.toBeNull();
    setExhibitExpanded(false);
    const placed = spots!.map((p, i) => ({ ...p, w: rects[i].w, h: rects[i].h }));
    placed.forEach((r, i) => expect(exhibitSpotFree(placed.filter((_, k) => k !== i), r.z, r.y, r.w, r.h)).toBe(true));
  });

  it('그림이 너무 많으면 줄이지 못한다', () => {
    setExhibitExpanded(true);
    const rects = Array.from({ length: 24 }, (_, i) => ({ z: 0.8 + i * 2.6, y: 1.8, w: 1.8, h: 1.9 }));
    expect(shrinkExhibitLayout(rects)).toBeNull();
    setExhibitExpanded(false);
  });
});
