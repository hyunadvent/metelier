import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ALIVE_RECIPES, alivePetals, layerIdsFor } from '../src/atelier3d/alivePicture';
import { BUILTIN_PAINTINGS } from '../src/coloring/builtinPaintings';

/** 칸 지도: 칸 ID 를 R(아래 8비트)·G(위 8비트)에 적는다 */
function regionMap(width: number, height: number, cells: { id: number; x: [number, number]; y: [number, number] }[]) {
  const ids = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i++) ids[i * 4] = 1;
  for (const c of cells) {
    for (let y = c.y[0]; y <= c.y[1]; y++) for (let x = c.x[0]; x <= c.x[1]; x++) ids[(y * width + x) * 4] = c.id;
  }
  return { ids, width, height };
}

describe('살아 있는 그림의 층', () => {
  // 100×100 그림: 2 는 물방울(6번 물감), 3 은 금붕어(4번), 4 는 금붕어 꼬리 끝이 담긴 물보라(9번)
  const map = regionMap(100, 100, [
    { id: 2, x: [10, 19], y: [10, 19] },
    { id: 3, x: [30, 39], y: [10, 19] },
    { id: 4, x: [40, 49], y: [10, 19] },
  ]);
  const numberOf = new Map([
    [1, 1],
    [2, 6],
    [3, 4],
    [4, 9],
  ]);
  /** 층 지도에서 그림 좌표(0~100)의 층 번호와 무게 */
  const at = (r: ReturnType<typeof layerIdsFor>, x: number, y: number) => {
    const i = Math.floor((y / 100) * r.height) * r.width + Math.floor((x / 100) * r.width);
    return { id: r.ids[i], weight: r.weight[i] };
  };

  it('물감 번호를 주면 네모 안의 칸 가운데 그 번호의 칸만 가져간다', () => {
    const r = layerIdsFor(map, [{ box: [0, 0, 0.45, 0.5], numbers: [4], motion: 'leap', amount: 0.02 }], numberOf);
    expect(at(r, 35, 15).id).toBe(1);
    // 같은 네모 안의 물방울은 가져가지 않는다
    expect(at(r, 15, 15).id).toBe(0);
  });

  it('stickTo 로 정한 칸에 맞닿은 곳은 붙어 있고(무게 0), 멀어질수록 크게 움직인다', () => {
    const r = layerIdsFor(map, [{ box: [0, 0, 0.45, 0.5], numbers: [4], motion: 'leap', amount: 0.02, stick: 0.1, stickTo: { numbers: [9] } }], numberOf);
    const near = at(r, 39.5, 15).weight;
    const far = at(r, 30.5, 15).weight;
    // 층은 테두리 선 바깥 반쪽까지 넓혀 가지므로, 붙는 곳은 넓힌 끝이다 (맞닿은 선에서 몇 픽셀)
    expect(near).toBeLessThan(70);
    expect(far).toBeGreaterThan(near + 150);
  });

  it('halo 는 바탕의 선을 가져가되, 움직이지 않는 다른 칸의 테두리 앞에서 멈춘다', () => {
    // 2 는 움직이는 칸(나비), 5 는 옆의 움직이지 않는 칸(꽃). 둘 사이는 바탕(1)
    const near = regionMap(100, 100, [
      { id: 2, x: [10, 19], y: [10, 19] },
      { id: 5, x: [26, 35], y: [10, 19] },
    ]);
    const r = layerIdsFor(near, [{ box: [0, 0, 0.2, 0.2], motion: 'flutter', amount: 0.4, halo: 0.12 }]);
    // 바탕은 멀리까지 가져간다 (수염, 더듬이)
    expect(at(r, 23, 15).id).toBe(1);
    expect(at(r, 15, 28).id).toBe(1);
    // 꽃의 테두리와 꽃 안은 가져가지 않는다
    expect(at(r, 25.8, 15).id).toBe(0);
    expect(at(r, 30, 15).id).toBe(0);
  });

  it('움직임을 정해 둔 그림은 모두 있는 그림이고, 층은 8개까지', () => {
    const ids = new Set(BUILTIN_PAINTINGS.map((p) => p.id));
    for (const [id, recipe] of Object.entries(ALIVE_RECIPES)) {
      expect(ids.has(id)).toBe(true);
      expect(recipe.layers?.length ?? 0).toBeLessThanOrEqual(8);
    }
    expect(ALIVE_RECIPES['goldfish-bowl']).toBeDefined();
    expect(ALIVE_RECIPES['garden-kitten']).toBeDefined();
    expect(ALIVE_RECIPES['ocean-ichthyosaur']).toBeDefined();
  });

  it('움직임에 적은 물감 번호는 모두 그 그림에 있는 물감이다 (그림을 다시 만들어 번호가 바뀌면 잡는다)', () => {
    for (const [id, recipe] of Object.entries(ALIVE_RECIPES)) {
      const meta = JSON.parse(readFileSync(`public/paintings/${id}/meta.json`, 'utf8')) as { regions: { number: number }[] };
      const used = new Set(meta.regions.map((r) => r.number));
      const numbers = [...(recipe.billow ?? []), ...(recipe.layers ?? []).flatMap((l) => [...(l.numbers ?? []), ...(l.stickTo?.numbers ?? [])])];
      for (const n of numbers) expect(used.has(n), `${id}: ${n}번 물감을 쓰는 칸이 없다`).toBe(true);
    }
  });

  it('흩날리는 꽃잎은 색을 가져올 자리를 텍스처 uv(아래가 0)로 바꾸고, 자리가 없으면 날리지 않는다', () => {
    const p = alivePetals({ petals: { from: [[0.2, 0.1]], amount: 2 } });
    expect(p?.from[0].x).toBeCloseTo(0.2);
    expect(p?.from[0].y).toBeCloseTo(0.9);
    expect(p?.amount).toBe(1);
    expect(alivePetals({ petals: { from: [], amount: 1 } })).toBeNull();
    // 꽃잎의 수: 적지 않으면 1 배, 너무 크게 적으면 3 배까지만
    expect(p?.many).toBe(1);
    expect(alivePetals({ petals: { from: [[0.2, 0.1]], amount: 1, many: 2 } })?.many).toBe(2);
    expect(alivePetals({ petals: { from: [[0.2, 0.1]], amount: 1, many: 9 } })?.many).toBe(3);
    // 날리는 자리: 그림 좌표의 네모(왼쪽, 위, 오른쪽, 아래)를 텍스처 uv(왼쪽, 아래, 오른쪽, 위)로 바꾼다
    const w = alivePetals({ petals: { from: [[0.2, 0.1]], amount: 1, within: [[0.1, 0.2, 0.5, 0.6]] } })?.within[0];
    expect([w?.x, w?.y, w?.z, w?.w]).toEqual([0.1, 0.4, 0.5, 0.8]);
    expect(p?.within).toEqual([]);
    expect(alivePetals({})).toBeNull();
    expect(ALIVE_RECIPES['flower-teapot']?.petals?.from.length).toBe(5);
  });
});
