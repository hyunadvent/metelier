import { describe, expect, it } from 'vitest';
import { DEFAULT_DECOR, isPaintingAlive, MAX_ALIVE, normalizeDecor, setPaintingAlive } from '../src/atelier3d/decor';

describe('숨결 상태', () => {
  it('불어넣으면 살아나고, 거두면 움직이지 않는 그림으로 돌아간다', () => {
    const breathed = setPaintingAlive(DEFAULT_DECOR, 'sunny-kitten', true);
    expect(isPaintingAlive(breathed, 'sunny-kitten')).toBe(true);
    expect(isPaintingAlive(breathed, 'cloud-mountain')).toBe(false);
    const taken = setPaintingAlive(breathed, 'sunny-kitten', false);
    expect(isPaintingAlive(taken, 'sunny-kitten')).toBe(false);
    // 다 거두면 기록 자체가 없어져 처음 꾸밈과 같다
    expect(taken).toEqual(DEFAULT_DECOR);
  });

  it('바뀐 것이 없으면 받은 꾸밈을 그대로 돌려준다', () => {
    const breathed = setPaintingAlive(DEFAULT_DECOR, 'sunny-kitten', true);
    expect(setPaintingAlive(breathed, 'sunny-kitten', true)).toBe(breathed);
    expect(setPaintingAlive(DEFAULT_DECOR, 'sunny-kitten', false)).toBe(DEFAULT_DECOR);
    expect(setPaintingAlive(DEFAULT_DECOR, 'Not An Id!', true)).toBe(DEFAULT_DECOR);
  });

  it('저장한 꾸밈을 읽을 때 이상한 값은 버리고 같은 그림은 한 번만 남긴다', () => {
    expect(normalizeDecor({ alive: ['sunny-kitten', 'sunny-kitten', 3, 'Bad Id', 'photo-1a2b'] }).alive).toEqual(['sunny-kitten', 'photo-1a2b']);
    expect(normalizeDecor({ alive: 'sunny-kitten' }).alive).toBeUndefined();
    expect(normalizeDecor({ alive: [] }).alive).toBeUndefined();
    const many = Array.from({ length: MAX_ALIVE + 5 }, (_, i) => `photo-${i}`);
    expect(normalizeDecor({ alive: many }).alive).toHaveLength(MAX_ALIVE);
  });
});
