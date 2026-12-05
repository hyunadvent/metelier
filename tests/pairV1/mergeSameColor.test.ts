import { describe, expect, it } from 'vitest';
import { mergeSameColorSmall } from '../../src/editor/pairV1/mergeSameColor';

/** 한 줄짜리 그림: 칸 ID 를 문자로 (0 은 선) */
function row(s: string) {
  const ids = Uint16Array.from([...s].map((c) => Number(c)));
  return { ids, width: s.length, height: 1 };
}

describe('같은 색 작은 칸 합치기', () => {
  it('선 너머 같은 번호의 작은 칸끼리 줄줄이 묶는다', () => {
    const { ids, width, height } = row('1110222033304444');
    // 1·2·3 은 같은 번호(5)의 작은 칸, 4 는 다른 번호
    const r = mergeSameColorSmall(ids, width, height, [5, 5, 5, 7], [3, 3, 3, 4], { minPixels: 10, maxGap: 2 });
    expect(r.count).toBe(2);
    expect(r.remap[1]).toBe(r.remap[2]);
    expect(r.remap[2]).toBe(r.remap[3]);
    expect(r.remap[4]).not.toBe(r.remap[1]);
    expect(r.numbers).toEqual([5, 7]);
    // 선은 그대로 0
    expect(r.ids[3]).toBe(0);
  });

  it('큰 칸끼리, 선이 두꺼운 곳, 다른 번호는 묶지 않는다', () => {
    const { ids, width, height } = row('11100000222');
    expect(mergeSameColorSmall(ids, width, height, [5, 5], [3, 3], { minPixels: 10, maxGap: 2 }).count).toBe(2);
    const near = row('1102');
    expect(mergeSameColorSmall(near.ids, near.width, near.height, [5, 5], [30, 30], { minPixels: 10, maxGap: 2 }).count).toBe(2);
    expect(mergeSameColorSmall(near.ids, near.width, near.height, [5, 6], [3, 3], { minPixels: 10, maxGap: 2 }).count).toBe(2);
  });

  it('작은 칸은 맞닿은 큰 같은 색 칸에 들어간다', () => {
    const { ids, width, height } = row('12');
    expect(mergeSameColorSmall(ids, width, height, [5, 5], [3, 300], { minPixels: 10, maxGap: 2 }).count).toBe(1);
  });
});

describe('같은 색 작은 칸 합치기: 다리가 되지 않기', () => {
  it('두 큰 칸 사이에 낀 작은 칸은 한쪽에만 들어가, 큰 두 칸이 한 칸이 되지 않는다', () => {
    // 1(큰) 0 2(작은) 0 3(큰), 모두 같은 번호. 2 는 1 과 더 길게 맞닿게 두 줄로 만든다
    const width = 9;
    const height = 2;
    const ids = Uint16Array.from([1, 1, 1, 0, 2, 0, 3, 3, 3, 1, 1, 1, 0, 2, 2, 3, 3, 3]);
    const r = mergeSameColorSmall(ids, width, height, [5, 5, 5], [60, 3, 60], { minPixels: 10, maxGap: 2 });
    expect(r.count).toBe(2);
    expect(r.remap[1]).not.toBe(r.remap[3]);
  });
});
