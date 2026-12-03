import { describe, expect, it } from 'vitest';
import { addColorEdges } from '../src/editor/colorEdges';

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
});
