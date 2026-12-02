import { describe, expect, it } from 'vitest';
import { levelLocks, pointsFor, summarizePoints } from '../src/progress/points';

describe('색칠 포인트', () => {
  it('초급 10, 중급 20, 고급 40. 같은 그림은 한 번만, 사진 그림은 0', () => {
    expect(pointsFor('swallows')).toBe(10);
    expect(pointsFor('cloud-mountain')).toBe(20);
    expect(pointsFor('cypress-wheat')).toBe(40);
    // 고르는 창에서 뺀 예전 초급 그림도 초급으로 센다
    expect(pointsFor('duck-pond')).toBe(10);
    expect(pointsFor('photo-abc')).toBe(0);
    expect(summarizePoints(['swallows', 'swallows', 'cloud-mountain', 'photo-abc'])).toEqual({ earned: 30, spent: 0, points: 30 });
  });

  it('전시관을 열면 80 포인트를 쓴다', () => {
    const done = ['swallows', 'cute-bunny', 'cloud-mountain', 'flower-basket', 'cypress-wheat'];
    expect(summarizePoints(done)).toEqual({ earned: 100, spent: 0, points: 100 });
    expect(summarizePoints(done, ['exhibition'])).toEqual({ earned: 100, spent: 80, points: 20 });
    // 덤 포인트는 얻은 포인트에 더한다
    expect(summarizePoints(done, ['exhibition'], 300)).toEqual({ earned: 400, spent: 80, points: 320 });
  });
});

describe('난이도 열기', () => {
  const unlocked = (done: string[]) => levelLocks(done).map((l) => l.unlocked);

  it('처음에는 초급만 열려 있다', () => {
    expect(unlocked([])).toEqual([true, false, false]);
    expect(levelLocks([])[1]).toEqual({ level: 'normal', unlocked: false, previousLabel: '초급', remaining: 2 });
  });

  it('초급 2개를 완성하면 중급, 중급 2개를 완성하면 고급이 열린다', () => {
    expect(unlocked(['swallows'])).toEqual([true, false, false]);
    expect(unlocked(['swallows', 'cute-bunny'])).toEqual([true, true, false]);
    expect(levelLocks(['swallows', 'cute-bunny', 'cloud-mountain'])[2].remaining).toBe(1);
    expect(unlocked(['swallows', 'cute-bunny', 'cloud-mountain', 'bird-house'])).toEqual([true, true, true]);
  });
});
