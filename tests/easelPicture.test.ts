import { describe, expect, it } from 'vitest';
import { pickEaselPainting, pickEaselProgress } from '../src/atelier3d/easelPicture';

describe('이젤에 올릴 그림', () => {
  const records = [
    { paintingId: 'old', updatedAt: 10 },
    { paintingId: 'recent', updatedAt: 30 },
    { paintingId: 'done', updatedAt: 50 },
  ];

  it('마지막으로 칠한 그림을 올린다 (다 칠한 것도)', () => {
    expect(pickEaselProgress(records)).toBe('done');
  });

  it('그림 벽에 건 그림은 내리고, 그다음으로 최근에 칠한 그림을 올린다', () => {
    expect(pickEaselProgress(records, new Set(['done']))).toBe('recent');
    expect(pickEaselProgress(records, new Set(['done', 'recent', 'old']))).toBeNull();
  });

  it('칠한 그림이 없으면 비워 둔다', () => {
    expect(pickEaselProgress([])).toBeNull();
  });

  describe('마지막으로 고른 그림', () => {
    it('아직 한 번도 칠하지 않았어도 고른 그림을 올린다', () => {
      expect(pickEaselPainting('fresh', records)).toBe('fresh');
      expect(pickEaselPainting('fresh', [])).toBe('fresh');
    });

    it('고른 그림이 없으면 마지막으로 칠한 그림을 올린다', () => {
      expect(pickEaselPainting(null, records)).toBe('done');
      expect(pickEaselPainting(null, [])).toBeNull();
    });

    it('고른 그림이 벽에 걸려 있으면 마지막으로 칠한 그림을 올린다', () => {
      expect(pickEaselPainting('hungOne', records, new Set(['hungOne']))).toBe('done');
      expect(pickEaselPainting('hungOne', records, new Set(['hungOne', 'done']))).toBe('recent');
    });
  });
});
