/**
 * 색칠 버프: 창가에서 차를 마시고 잠시 쉬면 걸린다. 걸려 있는 동안 칸을 반만 칠해도 나머지가 저절로 채워진다.
 * 화실과 색칠 화면이 함께 보는 값이라 이 파일 안에 둔다 (새로 접속하면 사라진다).
 */

/** 차를 이만큼 마시면 버프가 걸린다 (초) */
export const TEA_BUFF_AFTER_S = 5;
/** 버프가 유지되는 시간 (밀리초) */
export const PAINT_BUFF_MS = 60_000;
/** 버프가 걸려 있을 때: 칸을 이만큼 칠하면 남은 곳을 채운다 (평소에는 거의 다 칠해야 채운다) */
export const PAINT_BUFF_AUTOFILL = 0.5;

let until = 0;
const listeners = new Set<() => void>();

/** 버프를 건다. 이미 걸려 있으면 지금부터 다시 1분이다. */
export function grantPaintBuff(now = Date.now()): void {
  until = now + PAINT_BUFF_MS;
  listeners.forEach((fn) => fn());
}

/** 버프가 남은 시간 (밀리초). 걸려 있지 않으면 0. */
export function paintBuffLeft(now = Date.now()): number {
  return Math.max(0, until - now);
}

/** 지금 칸을 채워 주는 비율. 버프가 걸려 있지 않으면 null (평소대로) */
export function buffAutofill(now = Date.now()): number | null {
  return paintBuffLeft(now) > 0 ? PAINT_BUFF_AUTOFILL : null;
}

/** 버프가 새로 걸렸을 때 알린다. 돌려주는 함수로 그만 듣는다. */
export function onPaintBuff(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** 시험용 */
export function clearPaintBuff(): void {
  until = 0;
}

/**
 * 차를 마신 시간이 이번 프레임에 기준을 넘었는가 (한 번 앉아서 마시는 동안 한 번만 참이다).
 * @param before 이번 프레임 전까지 마신 시간 (초)
 * @param after 이번 프레임까지 마신 시간 (초)
 */
export function teaBuffReached(before: number, after: number, threshold = TEA_BUFF_AFTER_S): boolean {
  return before < threshold && after >= threshold;
}
