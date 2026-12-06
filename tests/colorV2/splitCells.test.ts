import { describe, expect, it } from 'vitest';
import { cutAcross, inkCuts } from '../../src/editor/colorV2/splitCells';

describe('넓은 칸을 둘로 나누는 선', () => {
  it('옆으로 긴 칸은 가운데를 세로로 가로질러, 칸의 위에서 아래까지 긋는다', () => {
    const width = 40;
    const height = 12;
    const ids = new Uint16Array(width * height).fill(1);
    // 칸 2: x 4..35, y 3..8 의 옆으로 긴 띠
    for (let y = 3; y <= 8; y++) for (let x = 4; x <= 35; x++) ids[y * width + x] = 2;
    const cut = cutAcross(ids, width, height, 2, 3);
    const xs = [...cut].map((i) => i % width);
    const ys = [...cut].map((i) => Math.floor(i / width));
    expect(Math.min(...ys)).toBe(3);
    expect(Math.max(...ys)).toBe(8);
    // 띠의 가운데(x 19.5) 둘레 3 픽셀 안
    expect(Math.min(...xs)).toBeGreaterThanOrEqual(18);
    expect(Math.max(...xs)).toBeLessThanOrEqual(21);
    for (const i of cut) expect(ids[i]).toBe(2);
  });

  it('선이 칸을 두 번 지나면 무게 중심에 가까운 한 토막에만 긋는다', () => {
    const width = 30;
    const height = 30;
    const ids = new Uint16Array(width * height).fill(1);
    // 칸 2: ㄷ 을 눕힌 모양. 위 가로대(y 4..7)가 길고 굵어 무게 중심이 위쪽에 있다
    for (let y = 4; y <= 9; y++) for (let x = 2; x <= 27; x++) ids[y * width + x] = 2;
    for (let y = 10; y <= 24; y++) for (let x = 2; x <= 4; x++) ids[y * width + x] = 2;
    for (let y = 10; y <= 24; y++) for (let x = 25; x <= 27; x++) ids[y * width + x] = 2;
    const cut = cutAcross(ids, width, height, 2, 3);
    expect(cut.length).toBeGreaterThan(0);
    // 한 토막이다: 위 가로대만 가로지른다
    for (const i of cut) expect(Math.floor(i / width)).toBeLessThanOrEqual(9);
  });

  it('없는 칸은 빈 선, 덧그리면 그 자리만 검게 바뀐다', () => {
    const ids = new Uint16Array(16).fill(1);
    expect(cutAcross(ids, 4, 4, 9).length).toBe(0);
    const colored = new Uint8ClampedArray(16 * 4).fill(200);
    const out = inkCuts(colored, [Int32Array.from([5])]);
    expect([out[20], out[21], out[22], out[23]]).toEqual([0, 0, 0, 200]);
    expect(out[0]).toBe(200);
    expect(colored[20]).toBe(200);
  });
});
