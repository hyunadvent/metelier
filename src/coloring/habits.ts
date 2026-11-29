import { PAINTER_AXES, PAINTER_TYPES, type PainterAxisKey, type PainterCode, type PainterType } from './painterTypes';

/**
 * 색칠하는 동안의 습관. "나는 어떤 화가?" 를 정하는 데 쓴다 (docs/PAINTER_TYPES.md).
 * 그림마다 이 브라우저에 저장한다 (작아서 진행 기록과 따로 둔다).
 */
export interface HabitStats {
  version: 1;
  /** 실제로 칠한 시간 (밀리초). 붓질 사이가 IDLE_GAP_MS 보다 길면 쉬었다고 보고 빼 둔다. */
  activeMs: number;
  /** 붓질 수 (칠하기와 지우기) */
  strokes: number;
  /** 붓질하며 붓 끝이 지나간 점의 수, 그 가운데 칠하던 칸 밖이었던 점의 수 */
  samples: number;
  offSamples: number;
  /** 이미 다 칠한 칸을 다시 칠한 붓질 (덧칠) */
  overpaints: number;
  /** 지우개 붓질, 되돌리기, 다시 하기 */
  erases: number;
  undos: number;
  redos: number;
  /** 물감을 고른 방법: 물감을 눌러서 / 붓을 옮겨 물감에 찍어서 */
  taps: number;
  dips: number;
  /** 칠하는 색을 바꾼 횟수 (지우개는 빼고) */
  switches: number;
  /** 다 칠한 물감 번호의 순서 */
  doneOrder: number[];
  /** "나는 어떤 화가?" 를 처음 열었을 때의 결과. 한 번 받은 결과는 바뀌지 않는다 (다시 열거나 공유할 때 같게). */
  result?: { code: PainterCode; axes: Record<PainterAxisKey, number> };
}

/** 붓질 사이가 이보다 길면 쉬었다고 본다 */
const IDLE_GAP_MS = 20_000;

export function emptyHabits(): HabitStats {
  return { version: 1, activeMs: 0, strokes: 0, samples: 0, offSamples: 0, overpaints: 0, erases: 0, undos: 0, redos: 0, taps: 0, dips: 0, switches: 0, doneOrder: [] };
}

/** 색칠 화면이 습관을 적어 넣는 곳 */
export class HabitRecorder {
  readonly stats: HabitStats;
  private lastActive = 0;
  private lastColor: string | number | null = null;

  constructor(stats: HabitStats = emptyHabits(), private readonly now: () => number = () => Date.now()) {
    this.stats = stats;
  }

  /** 무언가 했다 (칠한 시간을 센다) */
  private touch(): void {
    const t = this.now();
    if (this.lastActive > 0) {
      const gap = t - this.lastActive;
      if (gap > 0 && gap < IDLE_GAP_MS) this.stats.activeMs += gap;
    }
    this.lastActive = t;
  }

  strokeStart(kind: { erase: boolean; overpaint: boolean }): void {
    this.touch();
    this.stats.strokes++;
    if (kind.erase) this.stats.erases++;
    else if (kind.overpaint) this.stats.overpaints++;
  }

  /** 붓질 중의 한 점. off 면 칠하던 칸 밖이었다 */
  sample(off: boolean): void {
    this.stats.samples++;
    if (off) this.stats.offSamples++;
  }

  strokeEnd(): void {
    this.touch();
  }

  undo(): void {
    this.touch();
    this.stats.undos++;
  }

  redo(): void {
    this.touch();
    this.stats.redos++;
  }

  /** 물감(또는 지우개)을 골랐다 */
  pick(how: 'tap' | 'dip', color: string | number): void {
    this.touch();
    if (how === 'tap') this.stats.taps++;
    else this.stats.dips++;
    if (color === 'eraser') return;
    if (this.lastColor !== null && this.lastColor !== color) this.stats.switches++;
    this.lastColor = color;
  }

  /** 한 물감 번호의 칸을 모두 칠했다 */
  colorDone(number: number): void {
    if (!this.stats.doneOrder.includes(number)) this.stats.doneOrder.push(number);
  }
}

// ── 판정 ───────────────────────────────────────────

export interface PainterResult {
  type: PainterType;
  /** 축마다 -1 ~ 1. + 쪽이 앞 글자 (E, S, T, J) */
  axes: Record<PainterAxisKey, number>;
}

/** 이 정도 넓이면 "칸 하나를 칠하는 데 걸린 시간" 의 기준이 된다 (초). 짧으면 활발 */
const SECONDS_PER_REGION = 12;
/** 칸 밖으로 빗나간 점의 비율이 이보다 적으면 정교 쪽 */
const OFF_RATIO = 0.2;
/** 칸 10개마다 고친 횟수(되돌리기, 지우개, 덧칠)가 이보다 많으면 정교 쪽 */
const FIXES_PER_10 = 1;
/** 물감 하나에 색을 바꾼 횟수가 이보다 적으면 계획 쪽 */
const SWITCHES_PER_COLOR = 2;

const clamp = (v: number) => Math.max(-1, Math.min(1, v));

/** 같은 그림을 같은 습관으로 칠하면 같은 결과가 나오도록, 애매한 축은 그림 이름으로 정한다 */
function seedSign(seed: string, axis: number): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return (h >>> axis) & 1 ? 0.05 : -0.05;
}

/**
 * 습관으로 네 축을 정하고 16 유형 가운데 하나를 고른다.
 * @param painting 칸 수, 물감 수, 그림 이름 (애매할 때 쓰는 씨앗)
 */
export function judgePainter(stats: HabitStats, painting: { regions: number; colors: number; id: string }): PainterResult {
  const regions = Math.max(1, painting.regions);

  // E/I: 칸 하나를 칠하는 데 걸린 시간
  const secondsPerRegion = stats.activeMs / 1000 / regions;
  const ei = stats.activeMs > 0 ? clamp((SECONDS_PER_REGION - secondsPerRegion) / SECONDS_PER_REGION) : 0;

  // S/N: 칸 밖으로 빗나간 비율(적을수록 정교)과 고친 횟수(많을수록 정교)
  const offRatio = stats.samples > 0 ? stats.offSamples / stats.samples : OFF_RATIO;
  const fixes = ((stats.undos + stats.erases + stats.overpaints) / regions) * 10;
  const sn = stats.samples > 0 || fixes > 0 ? clamp(((OFF_RATIO - offRatio) / OFF_RATIO) * 0.6 + clamp((fixes - FIXES_PER_10) / FIXES_PER_10) * 0.4) : 0;

  // T/F: 물감을 누른 쪽이 많으면 효율, 붓으로 찍은 쪽이 많으면 감성
  const picks = stats.taps + stats.dips;
  const tf = picks > 0 ? clamp((stats.taps - stats.dips) / picks) : 0;

  // J/P: 색을 적게 바꾸고 번호 순서대로 끝냈으면 계획
  const used = Math.max(1, Math.min(painting.colors, stats.doneOrder.length || painting.colors));
  const switchesPerColor = stats.switches / used;
  let ordered = 0;
  for (let k = 1; k < stats.doneOrder.length; k++) if (stats.doneOrder[k] > stats.doneOrder[k - 1]) ordered++;
  const orderScore = stats.doneOrder.length > 1 ? ordered / (stats.doneOrder.length - 1) : 0.5;
  const jp = stats.strokes > 0 ? clamp(((SWITCHES_PER_COLOR - switchesPerColor) / SWITCHES_PER_COLOR) * 0.6 + (orderScore - 0.5) * 2 * 0.4) : 0;

  const axes: Record<PainterAxisKey, number> = { EI: ei, SN: sn, TF: tf, JP: jp };
  PAINTER_AXES.forEach((axis, k) => {
    if (Math.abs(axes[axis.key]) < 1e-6) axes[axis.key] = seedSign(painting.id, k);
  });
  const code = PAINTER_AXES.map((axis) => (axes[axis.key] > 0 ? axis.plus : axis.minus)).join('') as PainterCode;
  return { type: PAINTER_TYPES[code], axes };
}

// ── 저장 ───────────────────────────────────────────

const KEY = (paintingId: string) => `metelier.habits.${paintingId}`;

export function loadHabits(paintingId: string): HabitStats {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY(paintingId)) ?? 'null') as Partial<HabitStats> | null;
    if (!raw || raw.version !== 1) return emptyHabits();
    const base = emptyHabits();
    const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : d);
    return {
      version: 1,
      activeMs: num(raw.activeMs, 0),
      strokes: num(raw.strokes, 0),
      samples: num(raw.samples, 0),
      offSamples: num(raw.offSamples, 0),
      overpaints: num(raw.overpaints, 0),
      erases: num(raw.erases, 0),
      undos: num(raw.undos, 0),
      redos: num(raw.redos, 0),
      taps: num(raw.taps, 0),
      dips: num(raw.dips, 0),
      switches: num(raw.switches, 0),
      doneOrder: Array.isArray(raw.doneOrder) ? raw.doneOrder.filter((n): n is number => typeof n === 'number').slice(0, 64) : base.doneOrder,
      ...(parseResult(raw.result) ? { result: parseResult(raw.result)! } : {}),
    };
  } catch {
    return emptyHabits();
  }
}

function parseResult(raw: unknown): HabitStats['result'] | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const v = raw as { code?: unknown; axes?: unknown };
  if (typeof v.code !== 'string' || !(v.code in PAINTER_TYPES)) return null;
  const axes = {} as Record<PainterAxisKey, number>;
  for (const axis of PAINTER_AXES) {
    const n = (v.axes as Record<string, unknown> | undefined)?.[axis.key];
    axes[axis.key] = typeof n === 'number' && Number.isFinite(n) ? Math.max(-1, Math.min(1, n)) : 0;
  }
  return { code: v.code as PainterCode, axes };
}

/** 이미 받은 "나는 어떤 화가?" 결과. 아직 열어 보지 않았으면 null */
export function savedPainter(stats: HabitStats): PainterResult | null {
  return stats.result ? { type: PAINTER_TYPES[stats.result.code], axes: stats.result.axes } : null;
}

export function saveHabits(paintingId: string, stats: HabitStats): void {
  try {
    localStorage.setItem(KEY(paintingId), JSON.stringify(stats));
  } catch {
    // 저장이 안 되는 브라우저면 이번에만 기억한다.
  }
}

export function clearHabits(paintingId: string): void {
  try {
    localStorage.removeItem(KEY(paintingId));
  } catch {
    // 지울 수 없으면 그대로 둔다.
  }
}
