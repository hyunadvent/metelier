import { describe, expect, it } from 'vitest';
import { emptyHabits, HabitRecorder, judgePainter, type HabitStats } from '../src/coloring/habits';
import { PAINTER_TYPES, type PainterCode } from '../src/coloring/painterTypes';

const painting = { regions: 20, colors: 5, id: 'hill-house' };

const make = (over: Partial<HabitStats>): HabitStats => ({ ...emptyHabits(), ...over });

describe('나는 어떤 화가?', () => {
  it('16 유형이 모두 있고 문구가 채워져 있다', () => {
    const codes = Object.keys(PAINTER_TYPES) as PainterCode[];
    expect(codes).toHaveLength(16);
    for (const code of codes) {
      const t = PAINTER_TYPES[code];
      expect(t.code).toBe(code);
      expect(t.name).toMatch(/세기 .+화가$/);
      expect(t.description).toMatch(/당신은/);
      expect(t.who.length).toBeGreaterThan(3);
    }
  });

  it('빠르고, 칸 안에 꼼꼼하고, 물감을 누르고, 색을 차례로 칠하면 ESTJ', () => {
    const stats = make({ activeMs: 20 * 4000, strokes: 30, samples: 1000, offSamples: 30, undos: 3, taps: 5, switches: 4, doneOrder: [1, 2, 3, 4, 5] });
    expect(judgePainter(stats, painting).type.code).toBe('ESTJ');
  });

  it('느리고, 자주 빗나가고, 붓으로 찍고, 색을 자주 바꾸면 INFP', () => {
    const stats = make({ activeMs: 20 * 40000, strokes: 80, samples: 1000, offSamples: 500, dips: 25, switches: 24, doneOrder: [4, 2, 5, 1, 3] });
    expect(judgePainter(stats, painting).type.code).toBe('INFP');
  });

  it('기록이 없어도 늘 같은 유형이 나온다 (그림 이름으로 정한다)', () => {
    const a = judgePainter(emptyHabits(), painting).type.code;
    const b = judgePainter(emptyHabits(), painting).type.code;
    expect(a).toBe(b);
  });

  it('기록기: 쉬는 시간은 빼고, 색을 바꾼 횟수를 센다', () => {
    let t = 1000;
    const rec = new HabitRecorder(emptyHabits(), () => t);
    rec.pick('dip', 1);
    t += 2000;
    rec.strokeStart({ erase: false, overpaint: false });
    rec.sample(false);
    rec.sample(true);
    t += 1000;
    rec.strokeEnd();
    t += 60_000; // 쉬었다
    rec.pick('tap', 2);
    rec.pick('tap', 'eraser');
    rec.pick('tap', 2);
    rec.colorDone(1);
    rec.colorDone(1);
    expect(rec.stats.activeMs).toBe(3000);
    expect(rec.stats.switches).toBe(1);
    expect(rec.stats.dips).toBe(1);
    expect(rec.stats.taps).toBe(3);
    expect(rec.stats.offSamples).toBe(1);
    expect(rec.stats.doneOrder).toEqual([1]);
  });
});

describe('받은 결과 기억', () => {
  it('처음 받은 결과를 저장하고, 다시 읽으면 같은 화가가 나온다', async () => {
    const store = new Map<string, string>();
    (globalThis as { localStorage?: unknown }).localStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    };
    const { loadHabits, saveHabits, savedPainter, emptyHabits: empty } = await import('../src/coloring/habits');
    expect(savedPainter(loadHabits('duck-pond'))).toBeNull();
    const stats = { ...empty(), result: { code: 'INFJ' as const, axes: { EI: -0.4, SN: 0.2, TF: -0.6, JP: 0.3 } } };
    saveHabits('duck-pond', stats);
    const again = savedPainter(loadHabits('duck-pond'));
    expect(again?.type.code).toBe('INFJ');
    expect(again?.axes.TF).toBeCloseTo(-0.6);
    // 이상한 값은 버린다
    store.set('metelier.habits.penguins', JSON.stringify({ ...empty(), result: { code: 'XXXX' } }));
    expect(savedPainter(loadHabits('penguins'))).toBeNull();
    delete (globalThis as { localStorage?: unknown }).localStorage;
  });
});
