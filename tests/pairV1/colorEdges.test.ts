import { describe, expect, it } from 'vitest';
import { addColorEdges } from '../../src/editor/pairV1/colorEdges';

/** 왼쪽 반은 초록, 오른쪽 반은 흰색인 색칠본. 선화에는 선이 없다 */
function scene(width: number, height: number) {
  const colored = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4;
      colored.set(x < width / 2 ? [60, 120, 60, 255] : [240, 245, 250, 255], o);
    }
  }
  return { darkness: new Uint8Array(width * height), colored };
}

describe('색칠본의 색 경계를 선으로 더하기', () => {
  const options = { threshold: 110, colors: 4, minPixels: 50, minDistance: 35, lineWidth: 3 };

  it('선화에 선이 없어도 색이 확연히 바뀌는 곳에 선을 긋는다', () => {
    const { darkness, colored } = scene(40, 20);
    const r = addColorEdges(darkness, colored, 40, 20, options);
    expect(r.added).toBeGreaterThan(0);
    // 경계(가운데)는 선, 양쪽 안쪽은 그대로
    expect(r.darkness[10 * 40 + 19]).toBeGreaterThanOrEqual(110);
    expect(r.darkness[10 * 40 + 5]).toBe(0);
    expect(r.darkness[10 * 40 + 35]).toBe(0);
  });

  it('색이 비슷하면 긋지 않는다', () => {
    const { darkness, colored } = scene(40, 20);
    // 왼쪽도 오른쪽과 거의 같은 흰색으로
    for (let i = 0; i < 40 * 20; i++) if (colored[i * 4] === 60) colored.set([235, 240, 246, 255], i * 4);
    expect(addColorEdges(darkness, colored, 40, 20, options).added).toBe(0);
  });

  /** 흰 바탕. 선화에는 x=30 에 세로선, 색칠본에는 그 선 오른쪽에 붙은 어두운 갈색 띠 (폭 band) */
  function stroke(band: number) {
    const w = 80;
    const h = 60;
    const darkness = new Uint8Array(w * h);
    const colored = new Uint8ClampedArray(w * h * 4).fill(250);
    for (let y = 0; y < h; y++) {
      darkness[y * w + 30] = 255;
      for (let x = 30; x < 30 + band; x++) colored.set([58, 40, 34, 255], (y * w + x) * 4);
    }
    return { w, h, darkness, colored };
  }

  it('선화의 선을 굵게 덧그린 어두운 띠에는 선을 긋지 않는다', () => {
    const { w, h, darkness, colored } = stroke(10);
    expect(addColorEdges(darkness, colored, w, h, { ...options, outlineReach: 16 }).added).toBe(0);
    // 이 값을 주지 않으면 띠의 가장자리에 선이 생긴다
    expect(addColorEdges(darkness, colored, w, h, options).added).toBeGreaterThan(0);
  });

  it('선 옆이라도 넓게 칠한 어두운 면에는 선을 긋는다', () => {
    const { w, h, darkness, colored } = stroke(40);
    expect(addColorEdges(darkness, colored, w, h, { ...options, outlineReach: 16 }).added).toBeGreaterThan(0);
  });
});
