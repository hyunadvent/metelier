import { describe, expect, it } from 'vitest';
import { firstPaintingId } from '../src/app/preload';
import { BUILTIN_PAINTINGS, RETIRED_PAINTINGS } from '../src/coloring/builtinPaintings';

describe('처음 들어올 때 미리 받을 그림', () => {
  const retired = [...RETIRED_PAINTINGS][0];

  it('칠하던 그림이 없으면 목록의 첫 그림', () => {
    expect(firstPaintingId([])).toBe(BUILTIN_PAINTINGS[0].id);
  });

  it('마지막으로 칠한 그림을 고른다 (이젤에 올라가는 그림과 같다)', () => {
    const records = [
      { paintingId: 'sunny-kitten', updatedAt: 10 },
      { paintingId: 'cute-bunny', updatedAt: 30 },
    ];
    expect(firstPaintingId(records)).toBe('cute-bunny');
  });

  it('목록에서 뺀 그림은 고르지 않는다', () => {
    const records = [
      { paintingId: 'cute-bunny', updatedAt: 10 },
      { paintingId: retired, updatedAt: 99 },
    ];
    expect(firstPaintingId(records)).toBe('cute-bunny');
  });

  it('주소로 바로 연 그림이 있으면 그것이 먼저다', () => {
    const records = [{ paintingId: 'cute-bunny', updatedAt: 30 }];
    expect(firstPaintingId(records, 'daisy-garden')).toBe('daisy-garden');
  });
});
