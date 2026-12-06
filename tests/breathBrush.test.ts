import { afterEach, describe, expect, it } from 'vitest';
import { BRUSHES, chooseBrush, loadBrushChoice, ownedBrushes, previousBrush, saveBrushChoice } from '../src/coloring/brushes';
import { breathBrushesHeld, breatheIntoPainting, buyBreathBrush, isPaintingAlive, normalizeDecor } from '../src/atelier3d/decor';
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

  it('사면 하나 늘고, 숨결을 불어넣으면 하나 줄며 그림에 숨결이 깃든다', () => {
    let decor = normalizeDecor(null);
    expect(breathBrushesHeld(decor)).toBe(0);
    // 가진 붓이 없으면 아무 일도 없다
    expect(breatheIntoPainting(decor, 'sunny-kitten')).toBe(decor);
    decor = buyBreathBrush(buyBreathBrush(decor));
    expect(breathBrushesHeld(decor)).toBe(2);
    decor = breatheIntoPainting(decor, 'sunny-kitten');
    expect(isPaintingAlive(decor, 'sunny-kitten')).toBe(true);
    expect(breathBrushesHeld(decor)).toBe(1);
    expect(decor.breathBrushes).toEqual({ bought: 2, used: 1 });
    // 이미 숨결이 깃든 그림에는 붓을 쓰지 않는다
    expect(breatheIntoPainting(decor, 'sunny-kitten')).toBe(decor);
  });

  it('저장한 값을 읽을 때 쓴 개수는 산 개수를 넘지 않는다', () => {
    expect(normalizeDecor({ breathBrushes: { bought: 2, used: 5 } }).breathBrushes).toEqual({ bought: 2, used: 2 });
    expect(normalizeDecor({ breathBrushes: { bought: 0, used: 0 } }).breathBrushes).toBeUndefined();
    expect(normalizeDecor({ breathBrushes: 'x' }).breathBrushes).toBeUndefined();
  });

  it('기기 사이에서는 산 개수와 쓴 개수를 각각 큰 값으로 합친다', () => {
    const a = { decor: { ...normalizeDecor(null), breathBrushes: { bought: 3, used: 1 } }, stamps: { changed: {}, removed: {} } };
    const b = { decor: { ...normalizeDecor(null), breathBrushes: { bought: 2, used: 2 } }, stamps: { changed: {}, removed: {} } };
    expect(mergeDecor(a, b, 'a').decor.breathBrushes).toEqual({ bought: 3, used: 2 });
    expect(mergeDecor(a, b, 'b').decor.breathBrushes).toEqual({ bought: 3, used: 2 });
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
  });
});
