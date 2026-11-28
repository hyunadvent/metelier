import { describe, expect, it } from 'vitest';
import { absorb, bilateral, components, modeFilter, quantize, seededRandom, splitIntoNeighbours, toLab, upscaleLabels } from '../src/photo/imageOps';
import { closeHoles, featureLines, luminance, skinMask } from '../src/photo/faceLines';
import { fitSize, photoToPainting } from '../src/photo/photoToPainting';

const W = 120;
const H = 80;
const RED = [205, 60, 55];
const BLUE = [60, 90, 200];
const GREEN = [80, 170, 90];

/** 왼쪽 빨강, 오른쪽 파랑, 가운데 위에 초록 네모. 사진처럼 픽셀마다 조금씩 색이 흔들린다. */
function testPhoto(noise = 12): Uint8ClampedArray {
  const random = seededRandom(3);
  const rgba = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let color = x < 60 ? RED : BLUE;
      if (x >= 40 && x < 80 && y >= 10 && y < 45) color = GREEN;
      const o = (y * W + x) * 4;
      for (let c = 0; c < 3; c++) rgba[o + c] = color[c] + (random() - 0.5) * 2 * noise;
      rgba[o + 3] = 255;
    }
  }
  // 잡티: 빨간 면 한가운데의 2 x 2 흰 점
  for (const [x, y] of [[20, 60], [21, 60], [20, 61], [21, 61]]) rgba.set([250, 250, 250, 255], (y * W + x) * 4);
  return rgba;
}

const hexToRgb = (hex: string) => [1, 3, 5].map((o) => parseInt(hex.slice(o, o + 2), 16));
const near = (a: number[], b: number[], tolerance = 14) => a.every((v, k) => Math.abs(v - b[k]) <= tolerance);

describe('이미지 연산', () => {
  it('양방향 필터는 면을 평평하게 하되 경계는 남긴다', () => {
    const rgba = testPhoto(20);
    const out = bilateral(rgba, W, H, 4, 3, 28);
    const spread = (data: Uint8ClampedArray) => {
      // 빨간 면 안쪽의 색 흔들림
      let min = 255;
      let max = 0;
      for (let y = 20; y < 50; y++) {
        for (let x = 5; x < 30; x++) {
          const v = data[(y * W + x) * 4];
          min = Math.min(min, v);
          max = Math.max(max, v);
        }
      }
      return max - min;
    };
    expect(spread(out)).toBeLessThan(spread(rgba) / 2);
    // 빨강과 파랑의 경계 양쪽은 여전히 뚜렷이 다르다
    const left = out[(70 * W + 57) * 4];
    const right = out[(70 * W + 62) * 4];
    expect(left - right).toBeGreaterThan(100);
  });

  it('색을 주어진 수만큼의 묶음으로 나눈다', () => {
    const { labels, k } = quantize(toLab(bilateral(testPhoto(), W, H, 4, 3, 28)), 3);
    expect(k).toBe(3);
    const red = labels[70 * W + 10];
    const blue = labels[70 * W + 110];
    const green = labels[25 * W + 60];
    expect(new Set([red, blue, green]).size).toBe(3);
    expect(labels[5 * W + 5]).toBe(red);
  });

  it('주변과 다른 점은 주변 묶음으로 바뀐다', () => {
    const labels = new Uint8Array(100).fill(0);
    labels[55] = 1;
    expect(modeFilter(labels, 10, 10, 2, 2).every((v) => v === 0)).toBe(true);
  });

  it('묶음 지도를 늘려도 묶음의 종류와 큰 배치는 그대로다', () => {
    const labels = new Uint8Array(16 * 8);
    for (let y = 0; y < 8; y++) for (let x = 8; x < 16; x++) labels[y * 16 + x] = 1;
    const big = upscaleLabels(labels, 16, 8, 64, 32);
    expect(big.length).toBe(64 * 32);
    expect(big[10 * 64 + 5]).toBe(0);
    expect(big[10 * 64 + 60]).toBe(1);
    expect(new Set(big).size).toBe(2);
  });

  it('이어진 덩어리마다 칸이 되고, 작은 칸은 맞닿은 이웃에 합쳐진다', () => {
    const labels = new Uint8Array(10 * 10).fill(0);
    for (let y = 0; y < 10; y++) for (let x = 5; x < 10; x++) labels[y * 10 + x] = 1;
    labels[3 * 10 + 2] = 2; // 왼쪽 칸 안의 한 점
    const comp = components(labels, 10, 10);
    expect(comp.count).toBe(3);
    const speck = comp.ids[3 * 10 + 2];
    expect(comp.sizes[speck]).toBe(1);
    const selected = new Uint8Array(comp.count + 1);
    selected[speck] = 1;
    expect(absorb(labels, 10, 10, comp, selected)).toBe(1);
    expect(labels[3 * 10 + 2]).toBe(0);
    expect(components(labels, 10, 10).count).toBe(2);
  });
});

describe('사진을 색칠 그림으로', () => {
  const options = { colors: 3, maxRegions: 50, outputSize: 240, workSize: 120, smoothing: 2, faceLines: false, thinLines: false, edgeMerge: 0, contours: 0, narrowStrip: 0, shadeMerge: 0, shortLineCut: 0 };

  it('면마다 칸이 되고, 칸의 번호는 원본 색을 가리킨다', async () => {
    const painting = await photoToPainting(testPhoto(), W, H, options);
    expect([painting.width, painting.height]).toEqual([240, 160]);
    expect(painting.regions).toHaveLength(3);
    expect(painting.palette).toHaveLength(3);

    // 결과 좌표는 원본의 두 배다
    const numberAt = (x: number, y: number) => painting.assignment[painting.seg.ids[y * 240 + x] - 1];
    const colorOf = (n: number) => hexToRgb(painting.palette.find((p) => p.number === n)!.color);
    expect(near(colorOf(numberAt(20, 140)), RED)).toBe(true);
    expect(near(colorOf(numberAt(220, 140)), BLUE)).toBe(true);
    expect(near(colorOf(numberAt(120, 50)), GREEN)).toBe(true);
    // 잡티(흰 점)는 빨간 칸에 합쳐졌다
    expect(numberAt(41, 121)).toBe(numberAt(20, 140));
  });

  it('모든 픽셀이 어느 칸에 속하고, 번호는 넓은 색부터 1 이다', async () => {
    const painting = await photoToPainting(testPhoto(), W, H, options);
    expect(painting.seg.ids.every((id) => id >= 1 && id <= painting.regions.length)).toBe(true);
    expect(painting.palette.map((p) => p.number)).toEqual([1, 2, 3]);
    expect(painting.assignment.every((n) => n >= 1 && n <= 3)).toBe(true);
    // 번호 자리는 그 칸 안이고 선 위가 아니다
    for (const r of painting.regions) {
      expect(painting.seg.ids[r.y * painting.width + r.x]).toBe(r.id);
      expect(painting.darkness[r.y * painting.width + r.x]).toBeLessThan(128);
    }
  });

  it('선은 칸의 경계에 있고 칸 안쪽에는 없다', async () => {
    const painting = await photoToPainting(testPhoto(), W, H, options);
    const { seg, darkness, width, height } = painting;
    let boundary = 0;
    let dark = 0;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width - 1; x++) {
        if (seg.ids[y * width + x] !== seg.ids[y * width + x + 1]) {
          boundary++;
          if (darkness[y * width + x] > 100 && darkness[y * width + x + 1] > 100) dark++;
        }
      }
    }
    expect(boundary).toBeGreaterThan(0);
    expect(dark).toBe(boundary);
    expect(darkness[140 * width + 20]).toBe(0); // 빨간 칸 한가운데
  });

  it('칸이 너무 많으면 작은 칸부터 합쳐 정한 수 이하로 줄인다', async () => {
    // 세로 줄무늬 24 개
    const rgba = new Uint8ClampedArray(W * H * 4);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const stripe = Math.floor(x / 5);
        rgba.set(stripe % 2 ? [230, 230, 230, 255] : [30, 30, 30, 255], (y * W + x) * 4);
      }
    }
    const many = await photoToPainting(rgba, W, H, { ...options, colors: 2, smoothing: 0, maxRegions: 50 });
    expect(many.regions.length).toBe(24);
    const few = await photoToPainting(rgba, W, H, { ...options, colors: 2, smoothing: 0, maxRegions: 8 });
    expect(few.regions.length).toBeLessThanOrEqual(8);
    expect(few.regions.length).toBeGreaterThanOrEqual(1);
  });

  it('긴 변을 기준으로 크기를 맞춘다', () => {
    expect(fitSize(4000, 3000, 2048)).toEqual({ width: 2048, height: 1536 });
    expect(fitSize(600, 900, 1024)).toEqual({ width: 683, height: 1024 });
  });
});

describe('얼굴의 눈·코·입을 선으로 남기기', () => {
  const FW = 200;
  const FH = 160;
  const SKIN = [226, 176, 148];
  const WALL = [206, 208, 212];
  const DARK = [52, 40, 36];

  /** 회색 벽 앞의 살색 얼굴(원)에 감은 눈 두 개와 입을 어두운 가는 선으로 그린다. 오른쪽에는 살색이 아닌 파란 원이 있다. */
  function facePhoto(): Uint8ClampedArray {
    const rgba = new Uint8ClampedArray(FW * FH * 4);
    for (let y = 0; y < FH; y++) {
      for (let x = 0; x < FW; x++) {
        let color = WALL;
        if (Math.hypot(x - 70, y - 80) < 46) color = SKIN;
        if (Math.hypot(x - 160, y - 80) < 26) color = [70, 110, 200];
        const eye = (y >= 68 && y < 71 && ((x >= 46 && x < 60) || (x >= 80 && x < 94))) || (y >= 100 && y < 103 && x >= 56 && x < 84);
        // 파란 원 안에도 같은 모양의 어두운 선을 둔다 (살색이 아니므로 선으로 남지 않아야 한다)
        const mark = y >= 79 && y < 82 && x >= 150 && x < 170;
        if (eye || mark) color = DARK;
        rgba.set([...color, 255], (y * FW + x) * 4);
      }
    }
    return rgba;
  }

  it('살색인 곳을 찾고, 그 안의 작은 구멍을 메운다', () => {
    const skin = skinMask(facePhoto());
    expect(skin[80 * FW + 70]).toBe(1); // 볼
    expect(skin[69 * FW + 50]).toBe(0); // 눈
    expect(skin[10 * FW + 10]).toBe(0); // 벽
    expect(skin[80 * FW + 160]).toBe(0); // 파란 원
    const closed = closeHoles(skin, FW, FH, 4);
    expect(closed[69 * FW + 50]).toBe(1); // 눈이 얼굴에 포함된다
    expect(closed[10 * FW + 10]).toBe(0);
  });

  it('살색 면 안의 어두운 가는 무늬만 선으로 뽑는다', () => {
    const photo = facePhoto();
    const mask = closeHoles(skinMask(photo), FW, FH, 4);
    const ink = featureLines(luminance(photo), FW, FH, mask, 1.2);
    expect(ink[69 * FW + 52]).toBeGreaterThan(0.8); // 눈
    expect(ink[101 * FW + 70]).toBeGreaterThan(0.8); // 입
    expect(ink[85 * FW + 70]).toBe(0); // 볼 한가운데
    expect(ink[10 * FW + 10]).toBe(0); // 벽
    expect(ink[80 * FW + 160]).toBe(0); // 파란 원 안의 어두운 줄: 살색이 아니므로 선이 되지 않는다
  });

  it('점처럼 작은 얼룩은 선으로 남기지 않는다', () => {
    const photo = facePhoto();
    // 볼에 2 x 2 짜리 어두운 점을 찍는다 (주근깨나 잡티)
    for (const [x, y] of [[40, 90], [41, 90], [40, 91], [41, 91]]) photo.set([60, 45, 40, 255], (y * FW + x) * 4);
    const mask = closeHoles(skinMask(photo), FW, FH, 4);
    const ink = featureLines(luminance(photo), FW, FH, mask, 1.6);
    expect(ink[90 * FW + 40]).toBe(0);
    expect(ink[69 * FW + 52]).toBeGreaterThan(0.8); // 눈은 그대로 남는다
  });

  it('눈과 입은 칸이 되지 않고 얼굴 칸 위의 선으로 남는다', async () => {
    const options = { colors: 4, maxRegions: 50, outputSize: 400, workSize: 200, smoothing: 1, faceLines: true, thinLines: false, edgeMerge: 0, contours: 0, narrowStrip: 0, shadeMerge: 0, shortLineCut: 0 };
    const painting = await photoToPainting(facePhoto(), FW, FH, options);
    const at = (x: number, y: number) => y * 2 * painting.width + x * 2; // 결과는 원본의 두 배 크기
    const face = painting.seg.ids[at(70, 85)];
    // 눈과 입 자리가 얼굴과 같은 칸이다
    expect(painting.seg.ids[at(52, 69)]).toBe(face);
    expect(painting.seg.ids[at(87, 69)]).toBe(face);
    expect(painting.seg.ids[at(70, 101)]).toBe(face);
    // 그 자리에 선이 그려져 있고, 볼에는 없다
    expect(painting.darkness[at(52, 69)]).toBeGreaterThan(200);
    expect(painting.darkness[at(87, 69)]).toBeGreaterThan(200);
    expect(painting.darkness[at(70, 101)]).toBeGreaterThan(200);
    expect(painting.darkness[at(70, 85)]).toBe(0);
    // 얼굴, 벽, 파란 원과 그 안의 표시: 얼굴의 눈·입은 칸 수에 들지 않는다
    expect(painting.regions.length).toBeLessThanOrEqual(4);
  });

  it('만화풍으로 다듬을 때 얼굴은 원본 그대로 둔다', async () => {
    // 사진처럼 픽셀마다 색이 조금씩 흔들리게 한다
    const photo = facePhoto();
    const random = seededRandom(9);
    for (let i = 0; i < photo.length; i += 4) {
      for (let c = 0; c < 3; c++) photo[i + c] = photo[i + c] + (random() - 0.5) * 24;
    }
    const options = { colors: 4, maxRegions: 50, outputSize: 400, workSize: 200, smoothing: 2, faceLines: true, thinLines: false, edgeMerge: 0, contours: 0, narrowStrip: 0, shadeMerge: 0, shortLineCut: 0 };
    const kept = (await photoToPainting(photo, FW, FH, options)).smoothed.rgba;
    const blurred = (await photoToPainting(photo, FW, FH, { ...options, faceLines: false, thinLines: false, edgeMerge: 0, contours: 0 })).smoothed.rgba;
    const same = (data: Uint8ClampedArray, x: number, y: number) => {
      const o = (y * FW + x) * 4;
      return data[o] === photo[o] && data[o + 1] === photo[o + 1] && data[o + 2] === photo[o + 2];
    };
    // 얼굴 안(볼, 눈, 입)은 원본과 픽셀 값이 같다
    for (const [x, y] of [[70, 85], [52, 69], [70, 101], [60, 60], [90, 95]]) expect(same(kept, x, y)).toBe(true);
    // 벽과 파란 원은 다듬어져 원본과 다르다
    let changedWall = 0;
    for (let x = 5; x < 25; x++) if (!same(kept, x, 10)) changedWall++;
    expect(changedWall).toBeGreaterThan(15);
    // 얼굴을 지키는 옵션을 끄면 얼굴도 다듬어진다
    let changedFace = 0;
    for (let x = 60; x < 80; x++) if (!same(blurred, x, 85)) changedFace++;
    expect(changedFace).toBeGreaterThan(15);
  });

  it('옵션을 끄면 눈과 입 자리에 선을 따로 그리지 않는다', async () => {
    const options = { colors: 4, maxRegions: 50, outputSize: 400, workSize: 200, smoothing: 1, faceLines: false, thinLines: false, edgeMerge: 0, contours: 0, narrowStrip: 0, shadeMerge: 0, shortLineCut: 0 };
    const off = await photoToPainting(facePhoto(), FW, FH, options);
    const on = await photoToPainting(facePhoto(), FW, FH, { ...options, faceLines: true, thinLines: false, edgeMerge: 0, contours: 0 });
    const inked = (d: Uint8Array) => d.reduce((n, v) => n + (v > 128 ? 1 : 0), 0);
    // 켰을 때는 눈과 입의 선이 온전히 남는다. 껐을 때 그 자리는 얼굴에 합쳐져 사라지거나 칸의 테두리만 남는다.
    expect(on.darkness[(69 * 2) * on.width + 52 * 2]).toBeGreaterThan(200);
    expect(inked(on.darkness)).not.toBe(inked(off.darkness));
  });
});

describe('색칠 그림다운 선화로 다듬기', () => {
  const GW = 200;
  const GH = 120;
  const base = { colors: 5, maxRegions: 80, outputSize: 400, workSize: 200, smoothing: 0, faceLines: false, thinLines: false, edgeMerge: 0, contours: 0, narrowStrip: 0, shadeMerge: 0, shortLineCut: 0 };

  /** 왼쪽에서 오른쪽으로 서서히 어두워지는 회색 벽(조명 차이)에, 뚜렷한 빨간 동그라미 하나 */
  function gradientWall(): Uint8ClampedArray {
    const rgba = new Uint8ClampedArray(GW * GH * 4);
    for (let y = 0; y < GH; y++) {
      for (let x = 0; x < GW; x++) {
        const v = 215 - (x / GW) * 70;
        const red = Math.hypot(x - 100, y - 60) < 28;
        rgba.set(red ? [205, 60, 55, 255] : [v, v, v, 255], (y * GW + x) * 4);
      }
    }
    return rgba;
  }

  it('조명 때문에 서서히 변하는 면은 여러 칸으로 쪼개지지 않고 한 칸이 된다', async () => {
    const split = await photoToPainting(gradientWall(), GW, GH, base);
    const merged = await photoToPainting(gradientWall(), GW, GH, { ...base, edgeMerge: 0.7 });
    // 끄면 벽이 밝기에 따라 여러 띠로 나뉜다
    expect(split.regions.length).toBeGreaterThan(3);
    // 켜면 벽 하나와 빨간 동그라미 하나만 남는다
    expect(merged.regions.length).toBe(2);
    const at = (x: number, y: number) => merged.seg.ids[y * 2 * merged.width + x * 2];
    expect(at(10, 10)).toBe(at(190, 110)); // 벽의 왼쪽 위와 오른쪽 아래가 같은 칸
    expect(at(100, 60)).not.toBe(at(10, 10)); // 빨간 동그라미는 따로 남는다
  });

  it('뚜렷한 윤곽이 있는 경계는 합치지 않는다', async () => {
    // 밝은 회색과 그보다 조금 어두운 회색이 선명하게 맞닿아 있다 (흰 셔츠와 밝은 벽처럼)
    const rgba = new Uint8ClampedArray(GW * GH * 4);
    for (let y = 0; y < GH; y++) {
      for (let x = 0; x < GW; x++) {
        const v = x < 100 ? 232 : 200;
        rgba.set([v, v, v, 255], (y * GW + x) * 4);
      }
    }
    const p = await photoToPainting(rgba, GW, GH, { ...base, colors: 2, edgeMerge: 0.7 });
    expect(p.regions.length).toBe(2);
  });

  /** 빨간 면을 가로지르는 가는 검은 줄 두 개 */
  function stripedRed(): Uint8ClampedArray {
    const rgba = new Uint8ClampedArray(GW * GH * 4);
    for (let y = 0; y < GH; y++) {
      for (let x = 0; x < GW; x++) {
        const line = (y >= 40 && y < 42) || (y >= 80 && y < 82);
        rgba.set(line ? [45, 45, 45, 255] : [205, 60, 55, 255], (y * GW + x) * 4);
      }
    }
    return rgba;
  }

  it('가는 줄은 칸이 되지 않고 선으로 남는다', async () => {
    const p = await photoToPainting(stripedRed(), GW, GH, { ...base, colors: 3, thinLines: true });
    const at = (x: number, y: number) => y * 2 * p.width + x * 2;
    // 줄의 위, 사이, 아래가 모두 같은 한 칸이다: 줄이 면을 나누지 않는다
    expect(p.regions.length).toBe(1);
    expect(p.seg.ids[at(100, 20)]).toBe(p.seg.ids[at(100, 60)]);
    expect(p.seg.ids[at(100, 60)]).toBe(p.seg.ids[at(100, 100)]);
    // 줄이 있던 자리에는 선이 그려져 있고, 그 밖에는 없다
    expect(p.darkness[at(100, 41) + p.width]).toBeGreaterThan(200);
    expect(p.darkness[at(100, 81) + p.width]).toBeGreaterThan(200);
    expect(p.darkness[at(100, 60)]).toBe(0);
    // 물감은 빨강 하나뿐이다: 줄의 검정은 번호가 되지 않는다
    expect(p.palette).toHaveLength(1);
  });
});

describe('살색', () => {
  it('얼굴의 물감 색은 그늘이나 비슷한 색의 다른 물건에 끌려 어두워지지 않는다', async () => {
    // 회색 벽 앞의 얼굴. 얼굴의 오른쪽 1/4 은 그늘져 있고, 벽 아래에는 얼굴보다 어두운 갈색 가구가 넓게 있다.
    const w = 200;
    const h = 160;
    const LIT = [228, 180, 152];
    const SHADE = [176, 128, 104];
    const rgba = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let color = [206, 208, 212];
        if (y >= 118) color = [150, 104, 78];
        if (Math.hypot(x - 100, y - 62) < 30) color = x > 114 ? SHADE : LIT;
        rgba.set([...color, 255], (y * w + x) * 4);
      }
    }
    // 색을 적게 써서 얼굴, 그늘, 가구가 한 묶음으로 뭉치기 쉽게 한다
    const options = { colors: 3, maxRegions: 50, outputSize: 400, workSize: 200, smoothing: 1, faceLines: true, thinLines: false, edgeMerge: 0, contours: 0, narrowStrip: 0, shadeMerge: 0, shortLineCut: 0 };
    const p = await photoToPainting(rgba, w, h, options);
    const face = p.seg.ids[62 * 2 * p.width + 90 * 2];
    const color = p.palette.find((e) => e.number === p.assignment[face - 1])!.color;
    const rgb = [1, 3, 5].map((o) => parseInt(color.slice(o, o + 2), 16));
    // 빛을 받은 쪽의 살색을, 밝은 살구빛 쪽으로 35% 끌어올린 색에 가깝다 (사진의 피부는 실제 느낌보다 어둡게 찍힌다)
    const lifted = LIT.map((v, c) => v + ([255, 236, 222][c] - v) * 0.35);
    for (let c = 0; c < 3; c++) expect(Math.abs(rgb[c] - lifted[c])).toBeLessThan(10);
    expect(rgb.every((v, c) => v >= LIT[c])).toBe(true);
    // 그늘진 쪽도 같은 얼굴 칸이다
    expect(p.seg.ids[62 * 2 * p.width + 122 * 2]).toBe(face);
  });
});

describe('살색 가려내기', () => {
  const isSkin = (r: number, g: number, b: number) => skinMask(new Uint8Array([r, g, b, 255]))[0] === 1;

  it('밝은 피부, 그늘진 피부, 어두운 피부를 살색으로 본다', () => {
    expect(isSkin(217, 168, 140)).toBe(true);
    expect(isSkin(229, 185, 158)).toBe(true);
    expect(isSkin(176, 128, 104)).toBe(true);
    expect(isSkin(120, 80, 60)).toBe(true);
  });

  it('노란 전등과 금색 장식은 살색이 아니다', () => {
    expect(isSkin(224, 211, 133)).toBe(false);
    expect(isSkin(245, 206, 128)).toBe(false);
    expect(isSkin(250, 220, 90)).toBe(false);
  });

  it('회색, 파랑, 선명한 빨강은 살색이 아니다', () => {
    expect(isSkin(200, 200, 200)).toBe(false);
    expect(isSkin(60, 110, 200)).toBe(false);
    expect(isSkin(254, 138, 134)).toBe(false);
  });
});

describe('같은 색 사이의 윤곽', () => {
  // 흰 바닥 위의 흰 원반과 진한 파란 상자. 색을 두 가지만 쓰면 원반과 바닥은 같은 묶음이 된다.
  const w = 300;
  const h = 240;
  const rgba = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let color = [232, 230, 226];
      if (Math.hypot(x - 110, y - 120) < 62) color = [254, 254, 252];
      if (x >= 230 && y >= 150) color = [40, 70, 160];
      rgba.set([...color, 255], (y * w + x) * 4);
    }
  }
  const base = { colors: 2, maxRegions: 50, outputSize: 600, workSize: 300, smoothing: 1, faceLines: false, thinLines: false, edgeMerge: 0.7, narrowStrip: 0, shadeMerge: 0, shortLineCut: 0 };
  const at = (p: { seg: { ids: Uint16Array | Uint32Array | Int32Array }; width: number }, x: number, y: number) => p.seg.ids[y * 2 * p.width + x * 2];

  it('끄면 흰 바닥 위의 흰 원반은 바닥과 한 칸이 된다', async () => {
    const p = await photoToPainting(rgba, w, h, { ...base, contours: 0 });
    expect(at(p, 110, 120)).toBe(at(p, 20, 20));
  });

  it('켜면 원반이 따로 칸이 되고, 두 칸의 물감 번호는 같다', async () => {
    const p = await photoToPainting(rgba, w, h, { ...base, contours: 1 });
    const disc = at(p, 110, 120);
    const floor = at(p, 20, 20);
    expect(disc).toBeGreaterThan(0);
    expect(floor).toBeGreaterThan(0);
    expect(disc).not.toBe(floor);
    expect(p.assignment[disc - 1]).toBe(p.assignment[floor - 1]);
  });
});

describe('물감 색은 원본 그림의 색을 지킨다', () => {
  const hex = (color: string) => [1, 3, 5].map((o) => parseInt(color.slice(o, o + 2), 16));
  const colorAt = (p: Awaited<ReturnType<typeof photoToPainting>>, x: number, y: number) => {
    const id = p.seg.ids[y * 2 * p.width + x * 2];
    expect(id).toBeGreaterThan(0);
    return hex(p.palette.find((e) => e.number === p.assignment[id - 1])!.color);
  };
  const options = { colors: 8, maxRegions: 60, outputSize: 600, workSize: 300, smoothing: 3, faceLines: false, thinLines: true, edgeMerge: 0.7, contours: 1, narrowStrip: 0, shadeMerge: 0, shortLineCut: 0 };

  it('굵은 검은 테두리 안의 연노랑은 테두리 색에 섞여 탁해지지 않는다', async () => {
    const w = 300;
    const h = 240;
    const YELLOW = [255, 255, 173];
    const rgba = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const d = Math.hypot(x - 150, y - 120);
        const color = d < 70 ? YELLOW : d < 76 ? [0, 0, 0] : [255, 255, 255];
        rgba.set([...color, 255], (y * w + x) * 4);
      }
    }
    const p = await photoToPainting(rgba, w, h, options);
    const got = colorAt(p, 150, 120);
    for (let c = 0; c < 3; c++) expect(Math.abs(got[c] - YELLOW[c])).toBeLessThanOrEqual(4);
  });

  it('흰 바탕에 가장자리가 번진 연분홍 붓질은 흰 바탕에 합쳐지지 않는다', async () => {
    const w = 300;
    const h = 240;
    const PINK = [255, 229, 252];
    const rgba = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        // 가운데는 연분홍, 바깥으로 갈수록 서서히 흰색이 된다
        const t = Math.min(1, Math.max(0, (Math.hypot((x - 150) / 1.3, y - 120) - 60) / 40));
        const color = PINK.map((v) => Math.round(v + (255 - v) * t));
        rgba.set([...color, 255], (y * w + x) * 4);
      }
    }
    const p = await photoToPainting(rgba, w, h, options);
    const pink = colorAt(p, 150, 120);
    const white = colorAt(p, 5, 5);
    for (let c = 0; c < 3; c++) expect(Math.abs(pink[c] - PINK[c])).toBeLessThanOrEqual(6);
    expect(white).toEqual([255, 255, 255]);
  });
});

describe('좁은 띠를 선 한 줄로', () => {
  it('띠의 픽셀은 가까운 쪽 이웃으로 메워져, 경계가 띠 가운데에 온다', () => {
    const w = 24;
    const h = 6;
    const labels = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) labels[y * w + x] = x < 10 ? 1 : x < 14 ? 2 : 3;
    const comp = components(labels, w, h);
    const selected = new Uint8Array(comp.count + 1);
    selected[comp.ids[12]] = 1;
    expect(splitIntoNeighbours(labels, w, h, comp, selected)).toBe(4 * h);
    const row = Array.from(labels.slice(0, w));
    expect(row.slice(10, 12)).toEqual([1, 1]);
    expect(row.slice(12, 14)).toEqual([3, 3]);
  });

  it('두 면 사이의 가는 색 띠는 칸이 되지 않고, 켜지 않으면 칸이 된다', async () => {
    const w = 120;
    const h = 80;
    const rgba = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const color = x >= 58 && x < 62 ? GREEN : x < 60 ? RED : BLUE;
        rgba.set([...color, 255], (y * w + x) * 4);
      }
    }
    const base = { colors: 3, maxRegions: 50, outputSize: 240, workSize: 120, smoothing: 0, faceLines: false, thinLines: false, edgeMerge: 0, contours: 0, shadeMerge: 0, shortLineCut: 0 };
    const greenRegions = (p: Awaited<ReturnType<typeof photoToPainting>>) =>
      p.assignment.filter((n) => near(hexToRgb(p.palette.find((e) => e.number === n)!.color), GREEN, 30)).length;
    const off = await photoToPainting(rgba, w, h, { ...base, narrowStrip: 0 });
    const on = await photoToPainting(rgba, w, h, { ...base, narrowStrip: 1 / 40 });
    expect(greenRegions(off)).toBe(1);
    expect(greenRegions(on)).toBe(0);
    expect(on.regions.length).toBe(2);
  });
});

describe('음영 합치기', () => {
  const w = 120;
  const h = 80;
  const YELLOW = [246, 222, 110];
  const SHADE = [205, 170, 70];
  /** 노란 면의 아래쪽에 또렷한 그늘 띠, 오른쪽에는 빨간 면. line 이면 그늘 위에 검은 윤곽선을 긋는다 */
  const picture = (line: boolean) => {
    const rgba = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let color = x >= 80 ? RED : y >= 50 ? SHADE : YELLOW;
        if (line && x < 80 && (y === 49 || y === 50)) color = [30, 25, 20];
        rgba.set([...color, 255], (y * w + x) * 4);
      }
    }
    return rgba;
  };
  const base = { colors: 4, maxRegions: 50, outputSize: 240, workSize: 120, smoothing: 0, faceLines: false, edgeMerge: 0, contours: 0, narrowStrip: 0, shortLineCut: 0 };

  it('색조가 같고 밝기만 다른 그늘은 한 칸이 되고, 그 칸은 본래(선명한) 색으로 칠한다', async () => {
    const off = await photoToPainting(picture(false), w, h, { ...base, thinLines: false, shadeMerge: 0 });
    const on = await photoToPainting(picture(false), w, h, { ...base, thinLines: false, shadeMerge: 1 });
    expect(off.regions.length).toBe(3);
    expect(on.regions.length).toBe(2);
    const colors = on.assignment.map((n) => hexToRgb(on.palette.find((e) => e.number === n)!.color));
    expect(colors.some((c) => near(c, YELLOW, 30))).toBe(true);
    expect(colors.some((c) => near(c, RED, 30))).toBe(true);
  });

  it('그늘과의 사이에 검은 윤곽선이 있으면 다른 물건으로 보고 합치지 않는다', async () => {
    const on = await photoToPainting(picture(true), w, h, { ...base, thinLines: true, shadeMerge: 1 });
    expect(on.regions.length).toBe(3);
  });
});

describe('어두운 색과 잔선', () => {
  const w = 160;
  const h = 100;
  const base = { colors: 4, maxRegions: 50, outputSize: 320, workSize: 160, smoothing: 0, faceLines: false, edgeMerge: 0, contours: 0, narrowStrip: 0 };

  it('남색 옷과 짙은 회색 배경은 밝기가 비슷해도 합치지 않는다', async () => {
    const rgba = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < w * h; i++) rgba.set([...(i % w < 80 ? [75, 76, 74] : [73, 84, 110]), 255], i * 4);
    const p = await photoToPainting(rgba, w, h, { ...base, thinLines: false, shadeMerge: 1, shortLineCut: 0 });
    expect(p.regions.length).toBe(2);
  });

  it('어두운 천 위의 짧은 주름은 지우고, 밝은 바탕 위의 짧은 글씨 획은 남긴다', async () => {
    const rgba = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let color = x < 80 ? [232, 232, 228] : [70, 82, 120];
        // 길이 12 픽셀의 짧은 획: 왼쪽은 밝은 벽 위의 검은 글씨, 오른쪽은 남색 천의 짙은 주름
        if (y >= 49 && y <= 50 && ((x >= 34 && x < 46) || (x >= 114 && x < 126))) color = x < 80 ? [20, 20, 20] : [25, 28, 45];
        rgba.set([...color, 255], (y * w + x) * 4);
      }
    }
    const p = await photoToPainting(rgba, w, h, { ...base, thinLines: true, shadeMerge: 0, shortLineCut: 0.15 });
    const at = (x: number, y: number) => p.darkness[y * 2 * p.width + x * 2];
    expect(at(40, 49)).toBeGreaterThan(100);
    expect(at(120, 49)).toBeLessThan(60);
  });
});

describe('흰 벽 앞의 흰 옷', () => {
  it('옆에 회색 그림자가 져도 흰 물건은 벽과 합쳐지지 않고 따로 칸이 된다', async () => {
    const w = 160;
    const h = 120;
    const rgba = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let color = [222, 222, 220];
        // 벽에 진 그림자 (흰 물건 오른쪽)
        if (x >= 90 && x < 120 && y >= 30 && y < 95) color = [190, 190, 188];
        // 흰 옷
        if (x >= 50 && x < 92 && y >= 30 && y < 90) color = [250, 250, 248];
        rgba.set([...color, 255], (y * w + x) * 4);
      }
    }
    const options = { colors: 4, maxRegions: 50, outputSize: 320, workSize: 160, smoothing: 0, faceLines: false, thinLines: true, edgeMerge: 0.7, contours: 1, narrowStrip: 0, shadeMerge: 1, shortLineCut: 0 };
    const p = await photoToPainting(rgba, w, h, options);
    const id = (x: number, y: number) => p.seg.ids[y * 2 * p.width + x * 2];
    // 옷 가운데와 벽은 다른 칸이다
    expect(id(70, 60)).not.toBe(0);
    expect(id(70, 60)).not.toBe(id(20, 20));
  });
});
