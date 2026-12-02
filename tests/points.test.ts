import { describe, expect, it } from 'vitest';
import { BUILTIN_PAINTINGS } from '../src/coloring/builtinPaintings';
import { LEVEL_UNLOCK_COUNT, levelLocks, pointsFor, summarizePoints, unlockCountFor } from '../src/progress/points';

describe('색칠 포인트', () => {
  it('초급 10, 중급 20, 고급 40. 같은 그림은 한 번만, 사진 그림은 0', () => {
    expect(pointsFor('sunny-kitten')).toBe(10);
    expect(pointsFor('cloud-mountain')).toBe(20);
    expect(pointsFor('cypress-wheat')).toBe(40);
    expect(pointsFor('photo-abc')).toBe(0);
    // 파일까지 지운 그림은 포인트도 없다 (그 기록은 들어올 때 치워진다)
    expect(pointsFor('duck-pond')).toBe(0);
    expect(summarizePoints(['sunny-kitten', 'sunny-kitten', 'cloud-mountain', 'photo-abc'])).toEqual({ earned: 30, spent: 0, points: 30 });
  });

  it('전시관을 열면 80 포인트를 쓴다', () => {
    const done = BUILTIN_PAINTINGS.map((p) => p.id);
    expect(summarizePoints(done)).toEqual({ earned: 70, spent: 0, points: 70 });
    // 덤 포인트는 얻은 포인트에 더한다
    expect(summarizePoints(done, ['exhibition'], 300)).toEqual({ earned: 370, spent: 80, points: 290 });
    // 쓴 것이 더 많아도 0 아래로는 내려가지 않는다 (그림이 줄어 얻은 포인트가 깎였을 때)
    expect(summarizePoints(done, ['exhibition'])).toEqual({ earned: 70, spent: 80, points: 0 });
  });
});

describe('난이도 열기', () => {
  const unlocked = (done: string[]) => levelLocks(done).map((l) => l.unlocked);

  it('앞 난이도에 그림이 2개보다 적으면 있는 만큼만 완성하면 된다', () => {
    expect(LEVEL_UNLOCK_COUNT).toBe(2);
    // 지금은 난이도마다 한 장씩이다
    expect(unlockCountFor('easy')).toBe(1);
    expect(unlockCountFor('normal')).toBe(1);
  });

  it('처음에는 초급만 열려 있다', () => {
    expect(unlocked([])).toEqual([true, false, false]);
    expect(levelLocks([])[1]).toEqual({ level: 'normal', unlocked: false, previousLabel: '초급', remaining: 1 });
  });

  it('앞 난이도를 다 완성하면 다음 난이도가 열린다', () => {
    expect(unlocked(['sunny-kitten'])).toEqual([true, true, false]);
    expect(levelLocks(['sunny-kitten'])[2].remaining).toBe(1);
    expect(unlocked(['sunny-kitten', 'cloud-mountain'])).toEqual([true, true, true]);
    // 사진으로 만든 그림은 난이도가 없어 열리지 않는다
    expect(unlocked(['photo-abc'])).toEqual([true, false, false]);
  });
});
