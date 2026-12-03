/** 화면 좌표의 사각형. */
export interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** 그림의 배치: 화면 픽셀 = 그림 픽셀 * scale + (x, y). */
export interface Placement {
  scale: number;
  x: number;
  y: number;
}

/** 줌 배율. 1 = 그림 전체가 화면에 맞는 크기. */
export const MIN_ZOOM = 1;
/** 가장 크게 볼 수 있는 배율 (700%). 가는 칸을 칠할 때 더 크게 볼 수 있게 한다 */
export const MAX_ZOOM = 7;
/** 휴대폰(손가락)은 화면이 작아 더 크게 볼 수 있게 한다 (800%) */
export const TOUCH_MAX_ZOOM = 8;

export function clampZoom(zoom: number, max = MAX_ZOOM): number {
  return Math.min(max, Math.max(MIN_ZOOM, zoom));
}

/** 그림 전체가 avail 안에 들어오는 배율. */
export function fitScale(avail: Rect, width: number, height: number): number {
  const w = Math.max(1, avail.right - avail.left);
  const h = Math.max(1, avail.bottom - avail.top);
  return Math.min(w / width, h / height);
}

/**
 * 확대했을 때 그림 가장자리를 화면 안쪽으로 이만큼(영역 폭·높이에 대한 비율) 더 끌어 올 수 있다.
 * 가장자리가 화면 끝에 딱 붙어 있으면 손가락으로 끝의 칸을 칠하기 어렵다.
 */
export const EDGE_ROOM = 0.12;

function clampAxis(pos: number, size: number, lo: number, hi: number, overscroll: number): number {
  const room = hi - lo;
  // 그림이 더 작으면 가운데. 더 크면 가장자리가 안쪽으로 overscroll 넘게 들어오지 않게.
  if (size <= room) return lo + (room - size) / 2;
  const pad = room * overscroll;
  return Math.min(lo + pad, Math.max(hi - size - pad, pos));
}

/**
 * 그림이 avail 밖으로 벗어나 빈 공간이 생기지 않게 위치를 고친다.
 * overscroll: 확대했을 때 가장자리 밖에 둘 수 있는 여유 (영역에 대한 비율, 0 이면 여유 없음)
 */
export function clampPlacement(p: Placement, avail: Rect, width: number, height: number, overscroll = 0): Placement {
  return {
    scale: p.scale,
    x: clampAxis(p.x, width * p.scale, avail.left, avail.right, overscroll),
    y: clampAxis(p.y, height * p.scale, avail.top, avail.bottom, overscroll),
  };
}

/** 화면의 (anchorX, anchorY) 아래에 있는 그림 위치가 그대로 유지되도록 배율을 바꾼다. */
export function scaleAround(p: Placement, anchorX: number, anchorY: number, scale: number): Placement {
  const k = scale / p.scale;
  return {
    scale,
    x: anchorX - (anchorX - p.x) * k,
    y: anchorY - (anchorY - p.y) * k,
  };
}
