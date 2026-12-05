import { describe, expect, it } from 'vitest';
import { DEFAULT_DECOR, normalizeDecor, type AtelierDecor } from '../src/atelier3d/decor';
import { BUILTIN_PAINTINGS } from '../src/coloring/builtinPaintings';
import { decorWithoutRemoved, paintingExists, removedPaintingIds } from '../src/storage/cleanupPaintings';

const known: ReadonlySet<string> = new Set(['sunny-kitten', 'cloud-mountain']);

describe('없어진 그림 가려내기', () => {
  it('목록에 있는 그림과 사진으로 만든 그림은 남는다', () => {
    expect(paintingExists('sunny-kitten', known)).toBe(true);
    expect(paintingExists('photo-172', known)).toBe(true);
    expect(paintingExists('swallows', known)).toBe(false);
  });

  it('지금 그림 목록의 그림은 모두 있는 것으로 본다', () => {
    for (const p of BUILTIN_PAINTINGS) expect([p.id, paintingExists(p.id)]).toEqual([p.id, true]);
  });

  it('없어진 이름표만, 같은 것은 한 번만 돌려준다', () => {
    expect(removedPaintingIds(['sunny-kitten', 'swallows', 'swallows', 'photo-1', 'duck-pond'], known)).toEqual(['swallows', 'duck-pond']);
    expect(removedPaintingIds([], known)).toEqual([]);
  });
});

describe('꾸밈에서 없어진 그림 빼기', () => {
  const decor = (extra: Partial<AtelierDecor>): AtelierDecor => ({ ...normalizeDecor(null), ...extra });
  const wall = (id: string, paintingId: string) => ({ id, paintingId, frame: 'wood' as const, z: 1, y: 2 });

  it('뺄 것이 없으면 null (쓸데없이 저장하지 않는다)', () => {
    expect(decorWithoutRemoved(decor({ wall: [wall('w1', 'sunny-kitten')] }), known)).toBeNull();
  });

  it('벽과 전시관에 건 없어진 작품을 내린다', () => {
    const next = decorWithoutRemoved(
      decor({ wall: [wall('w1', 'sunny-kitten'), wall('w2', 'swallows')], exhibit: [wall('e1', 'penguins')] }),
      known,
    );
    expect(next?.wall.map((w) => w.paintingId)).toEqual(['sunny-kitten']);
    expect(next?.exhibit).toBeUndefined();
  });

  it('액자에 끼운 없어진 그림은 처음 그림으로 되돌린다', () => {
    const next = decorWithoutRemoved(
      decor({ pictures: { ...DEFAULT_DECOR.pictures, 'door-far': { kind: 'painting', paintingId: 'swallows' } } }),
      known,
    );
    expect(next?.pictures['door-far']).toEqual(DEFAULT_DECOR.pictures['door-far']);
  });

  it('처음 그림마저 없어졌으면 벽에 걸린 그림으로 바꾼다', () => {
    // door-near 의 처음 그림은 색칠 그림이다. 그 그림까지 없으면 색칠 그림이 아닌 것을 건다.
    const next = decorWithoutRemoved(decor({}), new Set(['cloud-mountain']));
    expect(next?.pictures['door-near'].kind).toBe('builtin');
  });

  it('나머지 꾸밈(물감, 벽지, 물건 자리)은 그대로 둔다', () => {
    const before = decor({ wall: [wall('w1', 'swallows')], colors: ['#ABCDEF'], wallpaper: 'wall-mint', props: { crate: { x: 1, z: 2 } } });
    const next = decorWithoutRemoved(before, known);
    expect(next?.colors).toEqual(['#ABCDEF']);
    expect(next?.wallpaper).toBe('wall-mint');
    expect(next?.props).toEqual({ crate: { x: 1, z: 2 } });
  });
});

describe('없어진 그림의 포인트 기록', () => {
  it('없어진 그림에서 받은 횟수도 뺀다 (완성작을 지우면 그 포인트도 없어지므로)', () => {
    const decor = { ...normalizeDecor(null), earned: { 'sunny-kitten': 2, swallows: 3 } };
    expect(decorWithoutRemoved(decor, known)?.earned).toEqual({ 'sunny-kitten': 2 });
  });

  it('남은 그림의 횟수뿐이면 건드리지 않는다', () => {
    expect(decorWithoutRemoved({ ...normalizeDecor(null), earned: { 'sunny-kitten': 2 } }, known)).toBeNull();
  });

  it('모두 없어졌으면 기록을 비운다', () => {
    const next = decorWithoutRemoved({ ...normalizeDecor(null), earned: { swallows: 3 } }, known);
    expect(next?.earned).toBeUndefined();
  });
});

describe('없어진 그림의 숨결', () => {
  it('없어진 그림에 불어넣은 숨결도 뺀다', () => {
    const decor = { ...normalizeDecor(null), alive: ['sunny-kitten', 'swallows'] };
    expect(decorWithoutRemoved(decor, known)?.alive).toEqual(['sunny-kitten']);
    expect(decorWithoutRemoved({ ...normalizeDecor(null), alive: ['swallows'] }, known)?.alive).toBeUndefined();
  });

  it('남은 그림의 숨결뿐이면 건드리지 않는다', () => {
    expect(decorWithoutRemoved({ ...normalizeDecor(null), alive: ['sunny-kitten'] }, known)).toBeNull();
  });
});
