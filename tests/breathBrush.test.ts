import { afterEach, describe, expect, it } from 'vitest';
import { BRUSHES, chooseBrush, loadBrushChoice, ownedBrushes, previousBrush, saveBrushChoice } from '../src/coloring/brushes';
import {
  breathBrushesHeld,
  breathBrushPainting,
  breatheIntoPainting,
  buyBreathBrush,
  canBuyBreathBrush,
  canUseBreathBrushIn,
  isPaintingAlive,
  normalizeDecor,
  setPaintingAlive,
  startBreathBrush,
} from '../src/atelier3d/decor';
import { mergeDecor } from '../src/atelier3d/decorMerge';
import { BREATH_BRUSH_COST, summarizePoints } from '../src/progress/points';

describe('숨결의 붓', () => {
  afterEach(() => {
    delete (globalThis as { localStorage?: unknown }).localStorage;
  });

  it('한 번 쓰는 붓: 색칠 범위 2~4, 가진 것이 있을 때만 고를 수 있다', () => {
    expect(BRUSHES.breath.sizes).toEqual([2, 3, 4]);
    expect(BRUSHES.breath.consumable).toBe(true);
    expect(ownedBrushes([], 0)).toEqual(['basic']);
    expect(ownedBrushes(['brush-good'], 2)).toEqual(['basic', 'good', 'breath']);
  });

  it('하나에 50포인트: 산 개수로 셈하고, 다 써도 쓴 포인트는 그대로', () => {
    expect(BREATH_BRUSH_COST).toBe(50);
    expect(summarizePoints({}, [], 500, 3).spent).toBe(150);
    expect(summarizePoints({}, ['brush-good'], 500, 1).spent).toBe(100);
  });

  it('한 번에 하나만 가진다: 가진 것을 다 써야 또 산다', () => {
    let decor = normalizeDecor(null);
    expect(breathBrushesHeld(decor)).toBe(0);
    expect(canBuyBreathBrush(decor)).toBe(true);
    decor = buyBreathBrush(decor);
    expect(breathBrushesHeld(decor)).toBe(1);
    expect(canBuyBreathBrush(decor)).toBe(false);
    // 가지고 있으면 더 사지 않는다 (포인트도 쓰지 않는다)
    expect(buyBreathBrush(decor)).toBe(decor);
    decor = breatheIntoPainting(decor, 'sunny-kitten');
    expect(breathBrushesHeld(decor)).toBe(0);
    expect(canBuyBreathBrush(decor)).toBe(true);
    expect(buyBreathBrush(decor).breathBrushes).toEqual({ bought: 2, used: 1 });
  });

  it('칠하기 시작한 그림에 묶이고, 그 그림을 완성하면 붓을 쓰고 숨결이 깃든다', () => {
    let decor = normalizeDecor(null);
    // 가진 붓이 없으면 아무 일도 없다
    expect(startBreathBrush(decor, 'sunny-kitten')).toBe(decor);
    expect(breatheIntoPainting(decor, 'sunny-kitten')).toBe(decor);
    decor = buyBreathBrush(decor);
    // 아직 쓰지 않았으면 어느 그림에서나 쓸 수 있다
    expect(canUseBreathBrushIn(decor, 'sunny-kitten')).toBe(true);
    expect(canUseBreathBrushIn(decor, 'goldfish-bowl')).toBe(true);
    decor = startBreathBrush(decor, 'sunny-kitten');
    expect(breathBrushPainting(decor)).toBe('sunny-kitten');
    expect(startBreathBrush(decor, 'sunny-kitten')).toBe(decor);
    // 이제 그 그림에서만 쓴다: 다른 그림에 묶이지도, 다른 그림을 완성해 쓰이지도 않는다
    expect(canUseBreathBrushIn(decor, 'goldfish-bowl')).toBe(false);
    expect(startBreathBrush(decor, 'goldfish-bowl')).toBe(decor);
    expect(breatheIntoPainting(decor, 'goldfish-bowl')).toBe(decor);
    decor = breatheIntoPainting(decor, 'sunny-kitten');
    expect(isPaintingAlive(decor, 'sunny-kitten')).toBe(true);
    expect(decor.breathBrushes).toEqual({ bought: 1, used: 1 });
    expect(breathBrushPainting(decor)).toBeNull();
  });

  it('묶인 그림에 이미 숨결이 깃들었으면 붓을 쓰지 않고 풀어 준다', () => {
    const bound = startBreathBrush(buyBreathBrush(normalizeDecor(null)), 'sunny-kitten');
    const alive = setPaintingAlive(bound, 'sunny-kitten', true);
    const after = breatheIntoPainting(alive, 'sunny-kitten');
    expect(after.breathBrushes).toEqual({ bought: 1, used: 0 });
    expect(canUseBreathBrushIn(after, 'goldfish-bowl')).toBe(true);
  });

  it('저장한 값을 읽을 때 쓴 개수는 산 개수를 넘지 않는다', () => {
    expect(normalizeDecor({ breathBrushes: { bought: 2, used: 5 } }).breathBrushes).toEqual({ bought: 2, used: 2 });
    expect(normalizeDecor({ breathBrushes: { bought: 0, used: 0 } }).breathBrushes).toBeUndefined();
    expect(normalizeDecor({ breathBrushes: 'x' }).breathBrushes).toBeUndefined();
    // 묶인 그림은 남은 붓이 있을 때만 읽는다
    expect(normalizeDecor({ breathBrushes: { bought: 1, used: 0, painting: 'sunny-kitten' } }).breathBrushes).toEqual({ bought: 1, used: 0, painting: 'sunny-kitten' });
    expect(normalizeDecor({ breathBrushes: { bought: 1, used: 1, painting: 'sunny-kitten' } }).breathBrushes).toEqual({ bought: 1, used: 1 });
    expect(normalizeDecor({ breathBrushes: { bought: 1, used: 0, painting: '../x' } }).breathBrushes).toEqual({ bought: 1, used: 0 });
  });

  it('기기 사이에서는 산 개수와 쓴 개수를 각각 큰 값으로 합친다', () => {
    const a = { decor: { ...normalizeDecor(null), breathBrushes: { bought: 3, used: 1 } }, stamps: { changed: {}, removed: {} } };
    const b = { decor: { ...normalizeDecor(null), breathBrushes: { bought: 2, used: 2 } }, stamps: { changed: {}, removed: {} } };
    expect(mergeDecor(a, b, 'a').decor.breathBrushes).toEqual({ bought: 3, used: 2 });
    expect(mergeDecor(a, b, 'b').decor.breathBrushes).toEqual({ bought: 3, used: 2 });
  });

  it('기기 사이에서 묶인 그림은 남은 붓이 있을 때만 남는다', () => {
    const device = (breathBrushes: { bought: number; used: number; painting?: string }) => ({
      decor: { ...normalizeDecor(null), breathBrushes },
      stamps: { changed: {}, removed: {} },
    });
    const bound = device({ bought: 1, used: 0, painting: 'sunny-kitten' });
    const fresh = device({ bought: 1, used: 0 });
    const usedUp = device({ bought: 1, used: 1 });
    expect(mergeDecor(fresh, bound, 'a').decor.breathBrushes).toEqual({ bought: 1, used: 0, painting: 'sunny-kitten' });
    expect(mergeDecor(bound, usedUp, 'a').decor.breathBrushes).toEqual({ bought: 1, used: 1 });
  });

  it('숨결의 붓으로 바꾸면 쓰던 붓을 기억하고, 다 쓰면 그 붓으로 돌아간다', () => {
    const breath = chooseBrush({ brush: 'gogh', size: 5 }, 'breath');
    expect(breath).toEqual({ brush: 'breath', size: 4, previous: { brush: 'gogh', size: 5 } });
    // 숨결의 붓을 다시 골라도 처음 쓰던 붓을 잊지 않는다
    expect(chooseBrush(breath, 'breath').previous).toEqual({ brush: 'gogh', size: 5 });
    expect(previousBrush(breath, ['basic', 'gogh'])).toEqual({ brush: 'gogh', size: 5 });
    // 쓰던 붓을 이제 가지고 있지 않으면 기본 붓
    expect(previousBrush(breath, ['basic']).brush).toBe('basic');
    // 다른 붓으로 바꾸면 숨결의 붓은 그대로 두고(남아 있고) 기억만 지운다
    expect(chooseBrush(breath, 'good')).toEqual({ brush: 'good', size: 4 });
  });

  it('숨결의 붓을 골라 두었는데 남은 것이 없으면 쓰던 붓으로', () => {
    const store = new Map<string, string>();
    (globalThis as { localStorage?: unknown }).localStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
    };
    saveBrushChoice(chooseBrush({ brush: 'good', size: 1 }, 'breath'));
    expect(loadBrushChoice(['basic', 'good', 'breath'])).toEqual({ brush: 'breath', size: 2, previous: { brush: 'good', size: 1 } });
    expect(loadBrushChoice(['basic', 'good'])).toEqual({ brush: 'good', size: 1 });
    // 쓰던 붓이 없으면 (처음부터 숨결의 붓) 기본 붓으로
    saveBrushChoice({ brush: 'breath', size: 2 });
    expect(loadBrushChoice(['basic', 'good']).brush).toBe('basic');
  });
});
