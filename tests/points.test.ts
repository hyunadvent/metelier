import { describe, expect, it } from 'vitest';
import { addEarned, normalizeDecor, MAX_EARNED_IDS, MAX_EARNED_TIMES } from '../src/atelier3d/decor';
import { BUILTIN_PAINTINGS } from '../src/coloring/builtinPaintings';
import { earnedTimes, LEVEL_POINTS, LEVEL_UNLOCK_COUNT, levelLocks, pointsFor, summarizePoints, unlockCountFor } from '../src/progress/points';

describe('색칠 포인트', () => {
  it('초급 10, 중급 20, 고급 40, 전문가 80. 사진 그림은 0', () => {
    expect(LEVEL_POINTS).toEqual({ easy: 10, normal: 20, hard: 40, expert: 80 });
    expect(pointsFor('sunny-kitten')).toBe(10);
    expect(pointsFor('rose-bouquet')).toBe(40);
    expect(pointsFor('twin-houses')).toBe(80);
    expect(pointsFor('photo-abc')).toBe(0);
    // 파일까지 지운 그림은 포인트도 없다 (그 기록은 들어올 때 치워진다)
    expect(pointsFor('duck-pond')).toBe(0);
  });

  it('완성할 때마다 쌓인다 (같은 그림을 다시 칠해도)', () => {
    expect(summarizePoints({ 'sunny-kitten': 1 }).earned).toBe(10);
    expect(summarizePoints({ 'sunny-kitten': 3 }).earned).toBe(30);
    expect(summarizePoints({ 'sunny-kitten': 2, 'cypress-wheat': 1, 'photo-abc': 5 }).earned).toBe(60);
  });

  it('전시관을 열면 80 포인트를 쓴다', () => {
    const done = Object.fromEntries(BUILTIN_PAINTINGS.map((p) => [p.id, 1]));
    const all = BUILTIN_PAINTINGS.reduce((sum, p) => sum + pointsFor(p.id), 0);
    expect(summarizePoints(done)).toEqual({ earned: all, spent: 0, points: all });
    // 덤 포인트는 얻은 포인트에 더한다
    expect(summarizePoints(done, ['exhibition'], 300)).toEqual({ earned: all + 300, spent: 80, points: all + 220 });
    // 쓴 것이 더 많아도 0 아래로는 내려가지 않는다
    expect(summarizePoints({ 'sunny-kitten': 1 }, ['exhibition'])).toEqual({ earned: 10, spent: 80, points: 0 });
  });
});

describe('포인트를 받은 횟수', () => {
  it('적어 둔 횟수가 없으면 작품집에 있는 그림을 한 번으로 본다', () => {
    expect(earnedTimes(undefined, ['sunny-kitten'])).toEqual({ 'sunny-kitten': 1 });
    expect(earnedTimes({}, [])).toEqual({});
  });

  it('적어 둔 횟수가 더 많으면 그것을 따른다', () => {
    expect(earnedTimes({ 'sunny-kitten': 3 }, ['sunny-kitten'])).toEqual({ 'sunny-kitten': 3 });
    // 작품집에서 뺀(벽에 건 뒤 지운) 그림의 횟수도 그대로 남는다
    expect(earnedTimes({ 'cloud-mountain': 2 }, [])).toEqual({ 'cloud-mountain': 2 });
  });

  it('완성할 때마다 한 번씩 는다', () => {
    const once = addEarned(normalizeDecor(null), 'sunny-kitten');
    expect(once.earned).toEqual({ 'sunny-kitten': 1 });
    expect(addEarned(once, 'sunny-kitten').earned).toEqual({ 'sunny-kitten': 2 });
    expect(addEarned(once, 'cloud-mountain').earned).toEqual({ 'sunny-kitten': 1, 'cloud-mountain': 1 });
    // 횟수를 적기 전에 완성해 작품집에 있던 그림을 다시 완성하면 두 번째로 센다 (한 번은 이미 받았다)
    expect(addEarned(normalizeDecor(null), 'rose-bouquet', 1).earned).toEqual({ 'rose-bouquet': 2 });
    expect(summarizePoints(earnedTimes(addEarned(normalizeDecor(null), 'rose-bouquet', 1).earned, ['rose-bouquet'])).earned).toBe(80);
  });

  it('끝없이 늘지 않는다', () => {
    const many = Object.fromEntries(Array.from({ length: MAX_EARNED_IDS }, (_, i) => [`p${i}`, 1]));
    const decor = { ...normalizeDecor(null), earned: many };
    // 적어 둘 자리가 다 찼으면 새 그림은 적지 않고, 이미 있는 그림은 그대로 센다
    expect(addEarned(decor, 'sunny-kitten').earned?.['sunny-kitten']).toBeUndefined();
    expect(addEarned(decor, 'p0').earned?.p0).toBe(2);
    expect(addEarned({ ...decor, earned: { p0: MAX_EARNED_TIMES } }, 'p0').earned?.p0).toBe(MAX_EARNED_TIMES);
  });

  it('저장된 값을 읽을 때 이상한 것은 거른다', () => {
    const decor = normalizeDecor({ version: 1, earned: { 'sunny-kitten': 2.7, 'cloud-mountain': 0, '나쁜 이름': 3, 'cypress-wheat': '5' } });
    expect(decor.earned).toEqual({ 'sunny-kitten': 2 });
  });
});

describe('난이도 열기', () => {
  const unlocked = (done: string[]) => levelLocks(done).map((l) => l.unlocked);
  /** 난이도마다 그림이 있는 것 가운데 앞에서 둘 */
  const twoOf = (level: 'easy' | 'normal' | 'hard' | 'expert') => BUILTIN_PAINTINGS.filter((p) => p.level === level).slice(0, 2).map((p) => p.id);

  it('앞 난이도에 그림이 2개보다 적으면 있는 만큼만, 한 장도 없으면 막지 않는다', () => {
    expect(LEVEL_UNLOCK_COUNT).toBe(2);
    for (const level of ['easy', 'normal', 'hard', 'expert'] as const) {
      const n = BUILTIN_PAINTINGS.filter((p) => p.level === level).length;
      expect([level, unlockCountFor(level)]).toEqual([level, n === 0 ? 0 : Math.max(1, Math.min(2, n))]);
    }
  });

  it('처음에는 초급만 열려 있다', () => {
    const locks = levelLocks([]);
    expect(locks.map((l) => l.unlocked)).toEqual([true, false, false, false]);
    expect(locks[1]).toEqual({ level: 'normal', unlocked: false, previousLabel: '초급', remaining: unlockCountFor('easy') });
  });

  it('앞 난이도를 다 완성하면 다음 난이도가 열린다 (같은 그림을 다시 칠해도 한 장으로 센다)', () => {
    const easy = twoOf('easy');
    expect(unlocked([easy[0]])).toEqual([true, false, false, false]);
    expect(unlocked([easy[0], easy[0]])).toEqual([true, false, false, false]);
    expect(unlocked(easy)).toEqual([true, true, false, false]);
    // 난이도를 하나씩 마치면 그 다음이 열린다 (그림이 없는 난이도는 건너뛴다)
    expect(unlocked([...easy, ...twoOf('normal')])).toEqual([true, true, true, false]);
    expect(unlocked([...easy, ...twoOf('normal'), ...twoOf('hard')])).toEqual([true, true, true, true]);
    // 사진으로 만든 그림은 난이도가 없어 열리지 않는다
    expect(unlocked(['photo-abc'])).toEqual([true, false, false, false]);
  });
});