/**
 * 같은 색 작은 칸 합치기.
 *
 * 돌담의 돌, 다리의 돌처럼 같은 물감 번호의 작은 칸이 선 하나를 사이에 두고 줄줄이 붙어 있으면
 * 같은 색을 몇십 번 칠해야 한다. 작은 칸(pixels < minPixels)은 맞닿은 같은 번호의 칸 가운데
 * 가장 길게 맞닿은 칸 하나에 들어간다. 작은 칸끼리는 줄줄이 이어져 묶일 수 있다.
 * 작은 칸 하나가 두 큰 칸 사이에 끼어 있어도 한쪽에만 들어가므로, 서로 떨어진 두 큰 칸이 그 작은 칸을 다리 삼아
 * 한 칸이 되지는 않는다 (한 묶음에 큰 칸은 많아야 하나).
 * 선은 지우지 않는다 (칸만 묶으므로 그림 모양은 그대로다).
 *
 * DOM 과 무관하다.
 */

export interface SameColorMergeResult {
  /** 픽셀마다 새 칸 ID (0 은 그대로 0: 선이나 칠하지 않는 곳) */
  ids: Uint16Array;
  /** 새 칸 수 */
  count: number;
  /** 새 칸마다 물감 번호 (index = 새 ID - 1) */
  numbers: number[];
  /** 옛 칸 ID → 새 칸 ID */
  remap: Uint16Array;
}

export interface SameColorMergeOptions {
  /** 이보다 작은 칸만 같은 색 이웃과 묶는다 (픽셀 수) */
  minPixels: number;
  /** 사이에 낀 선(칸이 없는 픽셀)이 이 길이 이하일 때만 맞닿은 것으로 본다 (픽셀) */
  maxGap: number;
}

/**
 * @param ids 픽셀마다 칸 ID (1..count, 0 은 칸이 아닌 곳)
 * @param numbers 칸마다 물감 번호 (index = ID - 1)
 * @param pixels 칸마다 픽셀 수 (index = ID - 1)
 */
export function mergeSameColorSmall(
  ids: Uint16Array,
  width: number,
  height: number,
  numbers: readonly number[],
  pixels: readonly number[],
  options: SameColorMergeOptions,
): SameColorMergeResult {
  const count = numbers.length;
  const parent = new Int32Array(count + 1);
  for (let i = 0; i <= count; i++) parent[i] = i;
  const find = (a: number): number => {
    while (parent[a] !== a) {
      parent[a] = parent[parent[a]];
      a = parent[a];
    }
    return a;
  };
  const small = (id: number) => (pixels[id - 1] ?? 0) < options.minPixels;
  /** 작은 칸마다 맞닿은 같은 번호 칸과 맞닿은 길이 */
  const contact = new Map<number, Map<number, number>>();
  const note = (a: number, b: number) => {
    if (!small(a)) return;
    let row = contact.get(a);
    if (!row) contact.set(a, (row = new Map()));
    row.set(b, (row.get(b) ?? 0) + 1);
  };
  const tryJoin = (a: number, b: number) => {
    if (a === 0 || b === 0 || a === b) return;
    if (numbers[a - 1] !== numbers[b - 1]) return;
    note(a, b);
    note(b, a);
  };
  // 가로·세로로 훑어 짧은 선(칸이 없는 픽셀의 줄) 양쪽의 칸을 본다
  const scan = (len: number, lines: number, at: (line: number, k: number) => number) => {
    for (let line = 0; line < lines; line++) {
      let last = 0;
      let gap = 0;
      for (let k = 0; k < len; k++) {
        const id = ids[at(line, k)];
        if (id === 0) {
          gap++;
          continue;
        }
        // 선 아래 픽셀도 가까운 칸에 속해 있으면 사이가 0 이다 (바로 맞닿음)
        if (last !== 0 && id !== last && gap <= options.maxGap) tryJoin(last, id);
        last = id;
        gap = 0;
      }
    }
  };
  scan(width, height, (y, x) => y * width + x);
  scan(height, width, (x, y) => y * width + x);

  // 작은 칸부터, 가장 길게 맞닿은 같은 번호 칸 하나에 넣는다
  const smallIds = [...contact.keys()].sort((a, b) => (pixels[a - 1] ?? 0) - (pixels[b - 1] ?? 0));
  for (const id of smallIds) {
    let best = 0;
    let bestLength = 0;
    for (const [other, length] of contact.get(id)!) {
      if (length > bestLength) {
        best = other;
        bestLength = length;
      }
    }
    if (!best) continue;
    const ra = find(id);
    const rb = find(best);
    if (ra !== rb) parent[ra] = rb;
  }

  // 묶음마다 새 ID
  const remap = new Uint16Array(count + 1);
  const rootId = new Map<number, number>();
  const newNumbers: number[] = [];
  for (let id = 1; id <= count; id++) {
    const r = find(id);
    let n = rootId.get(r);
    if (n === undefined) {
      n = newNumbers.length + 1;
      rootId.set(r, n);
      newNumbers.push(numbers[id - 1]);
    }
    remap[id] = n;
  }
  const out = new Uint16Array(ids.length);
  for (let i = 0; i < ids.length; i++) out[i] = remap[ids[i]];
  return { ids: out, count: newNumbers.length, numbers: newNumbers, remap };
}
