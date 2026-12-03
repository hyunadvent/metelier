import { goghIndex, goghPalette } from './goghStrokes';
export type Rgb = readonly [number, number, number];

/** 칠하는 붓. style 'gogh': 한 색이어도 고흐 그림처럼 짧은 붓자국 무늬로 칠한다 (goghStrokes.ts) */
export type Brush = { kind: 'paint'; color: Rgb; style?: 'gogh' } | { kind: 'erase' };

export interface DirtyRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** 이 알파 이상인 픽셀을 칠해진 것으로 본다. */
const COVERED_ALPHA = 128;

/**
 * 칸을 이만큼 넘게 칠하면, 스트로크가 끝날 때 남은 곳을 가까이 칠한 색으로 메워 칸을 끝낸다.
 * 마지막 한두 군데를 찾아 헤매지 않게 한다.
 */
const REGION_AUTOFILL = 0.95;
// 그림 전체를 대신 채워 끝내는 일은 하지 않는다: 그림은 모든 칸을 칠해야 완성된다.

/** 되돌릴 수 있는 스트로크 수와, 기록 전체가 담을 수 있는 픽셀 수의 상한. */
const MAX_HISTORY_STROKES = 30;
const MAX_HISTORY_PIXELS = 6_000_000;

/** 한 스트로크가 바꾼 픽셀들과, 바뀌기 전(되돌린 뒤에는 바뀐 후)의 값. */
interface StrokeRecord {
  indices: Uint32Array;
  values: Uint32Array;
}

/**
 * 칠 레이어를 CPU 버퍼로 관리하는 칠하기 엔진. DOM 과 무관하다.
 *
 * - 스트로크는 시작한 칸에 고정되며 그 칸 밖의 픽셀은 건드리지 않는다.
 * - 색은 불투명 단색으로 덮어쓴다. 여러 번 지나가도 진해지지 않고, 다른 색이면 교체된다.
 * - 칸은 보이는 픽셀이 모두 칠해져야 "칠한 칸"이 된다. 선에 가려진 픽셀은 세지 않는다.
 * - 좌표는 그림 픽셀 단위이고 (0, 0) 은 왼쪽 위 모서리다.
 */
export class PaintEngine {
  /** RGBA (비 프리멀티플라이). ImageData 로 그대로 쓸 수 있다. */
  readonly pixels: Uint8ClampedArray<ArrayBuffer>;
  /** 칸 ID → 칠해야 하는 (선에 가려지지 않은) 픽셀 수. 인덱스 0 은 쓰지 않는다. */
  readonly regionSize: Uint32Array;
  /** 가장 큰 칸 ID. */
  readonly regionCount: number;
  /** 칠해야 하는 픽셀이 하나라도 있는 칸의 수. */
  readonly fillableCount: number;

  /** 진행도에 세는 픽셀 (칸에 속하고 선에 가려지지 않음). */
  private readonly countable: Uint8Array;
  private readonly covered: Uint8Array;
  private readonly coveredCount: Uint32Array;
  /** 칸 ID → 경계 상자 [minX, minY, maxX, maxY]. */
  private readonly regionBox: Int32Array;
  /** pixels 를 픽셀당 32비트로 보는 뷰. 되돌리기 기록에 쓴다. */
  private readonly pixels32: Uint32Array;
  /** 현재 스트로크에서 이미 기록한 픽셀 표시. */
  private readonly touched: Uint8Array;
  private logIdx = new Uint32Array(4096);
  private logVal = new Uint32Array(4096);
  private logLen = 0;
  private undoStack: StrokeRecord[] = [];
  private redoStack: StrokeRecord[] = [];
  private brush: Brush | null = null;
  /** 고흐의 붓 무늬의 배율: 큰 그림일수록 붓자국을 키워 화면에서 비슷한 크기로 보이게 한다 */
  private get goghScale(): number {
    return Math.max(1, Math.max(this.width, this.height) / 600);
  }
  /** 칸마다의 번호 색. 그림을 거의 다 칠했을 때 아직 칠하지 않은 칸을 채우는 데 쓴다. */
  private radius = 16;
  /**
   * 테두리 가까이에서 붓이 더 닿는 거리 (그림 픽셀). 0 이면 쓰지 않는다.
   * 붓이 테두리에서 이만큼 안쪽까지 오면, 붓에서 테두리까지 사이를 이어서 칠한다:
   * 좁은 화면에서 테두리 끝까지 칠하기 어려운 것을 돕는다 (칸 밖으로는 여전히 나가지 않는다).
   */
  private edgeReach = 0;
  /** 픽셀마다 같은 칸의 테두리까지 거리 (3 = 1픽셀, 처음 쓸 때 만든다) */
  private edgeDist: Uint16Array | null = null;
  private activeRegion = 0;
  private lastX = 0;
  private lastY = 0;
  private dirtyMinX = Infinity;
  private dirtyMinY = Infinity;
  private dirtyMaxX = -Infinity;
  private dirtyMaxY = -Infinity;

  /**
   * @param hidden 선에 가려져 보이지 않는 픽셀 표시 (0 이 아니면 가려짐). 칠할 수는 있지만 진행도에는 세지 않는다.
   */
  constructor(
    readonly width: number,
    readonly height: number,
    private readonly regionIds: Uint16Array,
    hidden?: Uint8Array,
  ) {
    const count = width * height;
    if (regionIds.length !== count) {
      throw new Error(`칸 ID 맵 크기가 맞지 않습니다: ${regionIds.length} != ${width} x ${height}`);
    }
    if (hidden && hidden.length !== count) {
      throw new Error(`선 마스크 크기가 맞지 않습니다: ${hidden.length} != ${width} x ${height}`);
    }
    let maxId = 0;
    for (let i = 0; i < count; i++) if (regionIds[i] > maxId) maxId = regionIds[i];
    this.regionCount = maxId;
    this.regionSize = new Uint32Array(maxId + 1);
    this.regionBox = new Int32Array((maxId + 1) * 4);
    for (let id = 0; id <= maxId; id++) {
      this.regionBox[id * 4] = width;
      this.regionBox[id * 4 + 1] = height;
      this.regionBox[id * 4 + 2] = -1;
      this.regionBox[id * 4 + 3] = -1;
    }
    this.countable = new Uint8Array(count);
    for (let i = 0; i < count; i++) {
      const id = regionIds[i];
      if (id === 0 || (hidden && hidden[i])) continue;
      this.countable[i] = 1;
      this.regionSize[id]++;
      const x = i % width;
      const y = (i - x) / width;
      const b = id * 4;
      if (x < this.regionBox[b]) this.regionBox[b] = x;
      if (y < this.regionBox[b + 1]) this.regionBox[b + 1] = y;
      if (x > this.regionBox[b + 2]) this.regionBox[b + 2] = x;
      if (y > this.regionBox[b + 3]) this.regionBox[b + 3] = y;
    }
    let fillable = 0;
    for (let id = 1; id <= maxId; id++) if (this.regionSize[id] > 0) fillable++;
    this.fillableCount = fillable;

    this.coveredCount = new Uint32Array(maxId + 1);
    this.covered = new Uint8Array(count);
    this.pixels = new Uint8ClampedArray(count * 4);
    this.pixels32 = new Uint32Array(this.pixels.buffer);
    this.touched = new Uint8Array(count);
  }

  /** 그림 전체에서 칠한 비율 (0~1). 선에 가려진 픽셀은 세지 않는다. */
  totalCoverage(): number {
    let size = 0;
    let covered = 0;
    for (let id = 1; id <= this.regionCount; id++) {
      size += this.regionSize[id];
      covered += this.coveredCount[id];
    }
    return size ? covered / size : 0;
  }

  setBrush(brush: Brush | null): void {
    this.brush = brush;
  }

  /** 붓 반지름 (그림 픽셀 단위). */
  setRadius(radius: number): void {
    this.radius = Math.max(0.5, radius);
  }

  /** 테두리 가까이에서 붓이 더 닿는 거리 (그림 픽셀). 0 이면 끈다. */
  setEdgeReach(px: number): void {
    this.edgeReach = Math.max(0, px);
  }

  /**
   * 픽셀마다 자기 칸의 테두리(다른 칸이나 선과 맞닿은 곳)까지의 거리를 구한다.
   * 가로세로 3, 대각선 4 로 두 번 훑는 근사 거리 (3 이 1픽셀).
   */
  private edgeDistances(): Uint16Array {
    if (this.edgeDist) return this.edgeDist;
    const { width: w, height: h, regionIds: ids } = this;
    const d = new Uint16Array(w * h);
    const FAR = 65535;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        const id = ids[i];
        const edge =
          x === 0 || y === 0 || x === w - 1 || y === h - 1 || ids[i - 1] !== id || ids[i + 1] !== id || ids[i - w] !== id || ids[i + w] !== id;
        d[i] = edge ? 0 : FAR;
      }
    }
    const relax = (i: number, j: number, cost: number) => {
      const v = d[j] + cost;
      if (v < d[i]) d[i] = v;
    };
    for (let y = 1; y < h; y++) {
      for (let x = 1; x < w - 1; x++) {
        const i = y * w + x;
        relax(i, i - 1, 3);
        relax(i, i - w, 3);
        relax(i, i - w - 1, 4);
        relax(i, i - w + 1, 4);
      }
    }
    for (let y = h - 2; y >= 0; y--) {
      for (let x = w - 2; x >= 1; x--) {
        const i = y * w + x;
        relax(i, i + 1, 3);
        relax(i, i + w, 3);
        relax(i, i + w + 1, 4);
        relax(i, i + w - 1, 4);
      }
    }
    this.edgeDist = d;
    return d;
  }

  /**
   * 칸의 바깥 테두리: 칸을 둘러싼 상자와, 상자 안에서 다른 칸(또는 그림 끝)과 맞닿은 칸의 픽셀 (1 이면 테두리).
   * 칠하는 칸이 어디까지인지 보여 줄 때 쓴다. 칸이 없으면 null.
   */
  regionOutline(id: number): { x: number; y: number; w: number; h: number; mask: Uint8Array } | null {
    const b = id * 4;
    if (id <= 0 || b + 3 >= this.regionBox.length || this.regionBox[b + 2] < 0) return null;
    const { width, height, regionIds } = this;
    // 칸 상자는 선 밑(숨긴 픽셀)을 빼고 잰 것이라, 선 한가운데를 지나는 테두리가 상자 밖에 있다.
    // 선 굵기만큼 넉넉히 넓혀서 본다 (안 넓히면 상자 끝에 닿은 테두리가 잘려 끊겨 보인다)
    const M = 48;
    const x0 = Math.max(0, this.regionBox[b] - M);
    const y0 = Math.max(0, this.regionBox[b + 1] - M);
    const w = Math.min(width - 1, this.regionBox[b + 2] + M) - x0 + 1;
    const h = Math.min(height - 1, this.regionBox[b + 3] + M) - y0 + 1;
    const mask = new Uint8Array(w * h);
    const other = (x: number, y: number) => x < 0 || y < 0 || x >= width || y >= height || regionIds[y * width + x] !== id;
    for (let y = 0; y < h; y++) {
      const gy = y0 + y;
      for (let x = 0; x < w; x++) {
        const gx = x0 + x;
        if (regionIds[gy * width + gx] !== id) continue;
        if (other(gx - 1, gy) || other(gx + 1, gy) || other(gx, gy - 1) || other(gx, gy + 1)) mask[y * w + x] = 1;
      }
    }
    return { x: x0, y: y0, w, h, mask };
  }

  /** 해당 좌표의 칸 ID. 칸이 없거나 그림 밖이면 0. */
  regionAt(x: number, y: number): number {
    const px = Math.floor(x);
    const py = Math.floor(y);
    if (px < 0 || py < 0 || px >= this.width || py >= this.height) return 0;
    return this.regionIds[py * this.width + px];
  }

  /** 스트로크를 시작하고 대상 칸 ID 를 돌려준다. 칠할 수 없으면 0. */
  beginStroke(x: number, y: number): number {
    this.endStroke();
    if (!this.brush) return 0;
    const region = this.regionAt(x, y);
    if (region === 0) return 0;
    this.activeRegion = region;
    this.lastX = x;
    this.lastY = y;
    this.paintSegment(x, y, x, y);
    this.autofillActive();
    return region;
  }

  strokeTo(x: number, y: number): void {
    if (this.activeRegion === 0) return;
    this.paintSegment(this.lastX, this.lastY, x, y);
    this.lastX = x;
    this.lastY = y;
    this.autofillActive();
  }

  /**
   * 칠하는 중에 칸이 거의(95%) 다 칠해지면 바로 남은 곳을 채운다.
   * 붓을 떼기를 기다리지 않아야, 다 칠한 순간 번호가 사라지고 효과음이 난다.
   */
  private autofillActive(): void {
    const region = this.activeRegion;
    if (region === 0 || this.brush?.kind !== 'paint' || this.isFilled(region)) return;
    if (this.coverage(region) >= REGION_AUTOFILL) this.fillRemaining(region);
  }

  /**
   * 칸들을 한 색으로 가득 채운다 (그림을 거의 다 칠해 완성할 때 남은 칸을 마무리한다).
   * 한 번의 되돌리기 기록으로 남는다.
   */
  fillRegionsSolid(entries: { region: number; color: Rgb }[]): void {
    this.endStroke();
    const { width, regionIds, pixels } = this;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const { region, color } of entries) {
      const b = region * 4;
      const x0 = this.regionBox[b];
      const y0 = this.regionBox[b + 1];
      const x1 = this.regionBox[b + 2];
      const y1 = this.regionBox[b + 3];
      if (x1 < x0) continue;
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          const i = y * width + x;
          if (regionIds[i] !== region) continue;
          this.remember(i);
          pixels[i * 4] = color[0];
          pixels[i * 4 + 1] = color[1];
          pixels[i * 4 + 2] = color[2];
          pixels[i * 4 + 3] = 255;
          this.updateCovered(i);
        }
      }
      minX = Math.min(minX, x0);
      minY = Math.min(minY, y0);
      maxX = Math.max(maxX, x1);
      maxY = Math.max(maxY, y1);
    }
    if (maxX >= minX) this.markDirty(minX, minY, maxX, maxY);
    this.endStroke();
  }

  /** 스트로크를 끝내고, 바뀐 픽셀이 있으면 되돌리기 기록에 남긴다. */
  endStroke(): void {
    const region = this.activeRegion;
    this.activeRegion = 0;
    // 붓을 떼면, 거의 다 칠한 칸은 남은 곳과 반투명한 붓 가장자리까지 빈틈없이 채운다.
    // 붓으로 끝까지 문질러 이미 "다 칠한" 칸이어도 한다 (반 넘게 진하면 칠한 것으로 쳐서, 옅은 가장자리가 남는다)
    if (region !== 0 && this.brush?.kind === 'paint' && this.coverage(region) >= REGION_AUTOFILL) this.fillRemaining(region);

    const len = this.logLen;
    if (len === 0) return;
    const indices = this.logIdx.slice(0, len);
    const values = this.logVal.slice(0, len);
    for (let k = 0; k < len; k++) this.touched[indices[k]] = 0;
    this.logLen = 0;
    this.undoStack.push({ indices, values });
    this.redoStack.length = 0;

    let total = 0;
    for (const r of this.undoStack) total += r.indices.length;
    while (this.undoStack.length > 1 && (this.undoStack.length > MAX_HISTORY_STROKES || total > MAX_HISTORY_PIXELS)) {
      total -= this.undoStack.shift()!.indices.length;
    }
  }

  get isStroking(): boolean {
    return this.activeRegion !== 0;
  }

  get canUndo(): boolean {
    return this.undoStack.length > 0;
  }

  get canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  /** 마지막 스트로크를 되돌린다. */
  undo(): boolean {
    if (this.isStroking) return false;
    const record = this.undoStack.pop();
    if (!record) return false;
    this.swap(record);
    this.redoStack.push(record);
    return true;
  }

  /** 되돌린 스트로크를 다시 적용한다. */
  redo(): boolean {
    if (this.isStroking) return false;
    const record = this.redoStack.pop();
    if (!record) return false;
    this.swap(record);
    this.undoStack.push(record);
    return true;
  }

  /** 저장해 둔 칠을 불러온다. 진행도를 다시 계산하고 되돌리기 기록은 비운다. */
  loadPixels(rgba: Uint8ClampedArray | Uint8Array): void {
    if (rgba.length !== this.pixels.length) {
      throw new Error(`저장된 칠의 크기가 그림과 맞지 않습니다: ${rgba.length} != ${this.pixels.length}`);
    }
    this.pixels.set(rgba);
    this.coveredCount.fill(0);
    for (let i = 0; i < this.covered.length; i++) {
      const now = this.pixels[i * 4 + 3] >= COVERED_ALPHA ? 1 : 0;
      this.covered[i] = now;
      if (now && this.countable[i]) this.coveredCount[this.regionIds[i]]++;
    }
    this.resetHistory();
    this.markDirty(0, 0, this.width - 1, this.height - 1);
  }

  /** 칸이 칠해진 비율 (0~1). */
  coverage(region: number): number {
    const size = this.regionSize[region];
    return size ? this.coveredCount[region] / size : 0;
  }

  /** 칸의 보이는 픽셀이 모두 칠해졌는가. */
  isFilled(region: number): boolean {
    const size = this.regionSize[region];
    return size > 0 && this.coveredCount[region] === size;
  }

  filledCount(): number {
    let n = 0;
    for (let id = 1; id <= this.regionCount; id++) if (this.isFilled(id)) n++;
    return n;
  }

  clear(): void {
    this.pixels.fill(0);
    this.covered.fill(0);
    this.coveredCount.fill(0);
    this.resetHistory();
    this.markDirty(0, 0, this.width - 1, this.height - 1);
  }

  /** 마지막 호출 이후 바뀐 영역을 돌려주고 초기화한다. 바뀐 게 없으면 null. */
  takeDirty(): DirtyRect | null {
    if (this.dirtyMaxX < this.dirtyMinX) return null;
    const rect = {
      x: this.dirtyMinX,
      y: this.dirtyMinY,
      width: this.dirtyMaxX - this.dirtyMinX + 1,
      height: this.dirtyMaxY - this.dirtyMinY + 1,
    };
    this.dirtyMinX = this.dirtyMinY = Infinity;
    this.dirtyMaxX = this.dirtyMaxY = -Infinity;
    return rect;
  }

  private resetHistory(): void {
    this.activeRegion = 0;
    this.touched.fill(0);
    this.logLen = 0;
    this.undoStack = [];
    this.redoStack = [];
  }

  /** 현재 스트로크의 되돌리기 기록에 픽셀의 지금 값을 남긴다 (스트로크당 한 번). */
  private remember(i: number): void {
    if (this.touched[i] !== 0) return;
    this.touched[i] = 1;
    if (this.logLen === this.logIdx.length) {
      const idx = new Uint32Array(this.logIdx.length * 2);
      const val = new Uint32Array(this.logVal.length * 2);
      idx.set(this.logIdx);
      val.set(this.logVal);
      this.logIdx = idx;
      this.logVal = val;
    }
    this.logIdx[this.logLen] = i;
    this.logVal[this.logLen++] = this.pixels32[i];
  }

  /** 픽셀의 알파가 바뀐 뒤 칠해짐 여부와 칸의 진행도를 맞춘다. */
  private updateCovered(i: number): void {
    const now = this.pixels[i * 4 + 3] >= COVERED_ALPHA ? 1 : 0;
    if (now === this.covered[i]) return;
    this.covered[i] = now;
    if (this.countable[i]) this.coveredCount[this.regionIds[i]] += now ? 1 : -1;
  }

  /** 기록된 픽셀 값과 현재 값을 맞바꾼다. 같은 기록으로 되돌리기와 다시 하기를 모두 한다. */
  private swap(record: StrokeRecord): void {
    const { indices, values } = record;
    const { width, pixels32 } = this;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (let k = 0; k < indices.length; k++) {
      const i = indices[k];
      const current = pixels32[i];
      pixels32[i] = values[k];
      values[k] = current;
      this.updateCovered(i);
      const x = i % width;
      const y = (i - x) / width;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    if (maxX >= minX) this.markDirty(minX, minY, maxX, maxY);
  }

  /**
   * 칸의 남은 곳을 가까이 칠한 색으로 채운다 (칠한 곳에서 바깥으로 번져 가며).
   * 선에 가려진 픽셀도 함께 채워 칸이 깔끔하게 보이게 한다. 바뀐 픽셀은 지금 스트로크의 기록에 들어간다.
   * @returns 칠한 곳이 하나도 없어 채우지 못했으면 false
   */
  private fillRemaining(region: number): boolean {
    const { width, height, regionIds, pixels } = this;
    const b = region * 4;
    if (this.regionBox[b + 2] < this.regionBox[b]) return false;
    // 칸 상자는 선 밑(숨긴 픽셀)을 빼고 잰 것이라, 선 밑까지 채우도록 넉넉히 넓힌다 (선의 옅은 가장자리로 종이가 비치지 않게)
    const M = 48;
    const x0 = Math.max(0, this.regionBox[b] - M);
    const y0 = Math.max(0, this.regionBox[b + 1] - M);
    const x1 = Math.min(width - 1, this.regionBox[b + 2] + M);
    const y1 = Math.min(height - 1, this.regionBox[b + 3] + M);
    // 다 칠하지 않은 픽셀: 비었거나, 붓 가장자리처럼 반투명하게 칠해진 곳 (남겨 두면 붓질 사이가 옅은 실선으로 보인다)
    const solid = (i: number) => pixels[i * 4 + 3] === 255;

    // 칠한 곳 가운데 빈 곳과 맞닿은 픽셀(가장자리)에서 시작해, 빈 곳으로만 번져 간다
    const bw = x1 - x0 + 1;
    const done = new Uint8Array(bw * (y1 - y0 + 1));
    let queue = new Int32Array(1024);
    let tail = 0;
    const push = (i: number) => {
      if (tail === queue.length) {
        const bigger = new Int32Array(queue.length * 2);
        bigger.set(queue);
        queue = bigger;
      }
      queue[tail++] = i;
    };
    const empty = (x: number, y: number) => {
      if (x < x0 || x > x1 || y < y0 || y > y1) return false;
      const i = y * width + x;
      return regionIds[i] === region && !solid(i);
    };
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const i = y * width + x;
        if (regionIds[i] !== region || !solid(i)) continue;
        if (empty(x - 1, y) || empty(x + 1, y) || empty(x, y - 1) || empty(x, y + 1)) {
          done[(y - y0) * bw + (x - x0)] = 1;
          push(i);
        }
      }
    }
    if (tail === 0) return false;

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    // 고흐의 붓: 물감 색의 붓자국 색 표를 한 번만 만든다
    const fillBrush = this.brush;
    const goghTable = fillBrush?.kind === 'paint' && fillBrush.style === 'gogh' ? goghPalette(fillBrush.color) : null;
    const goghScale = this.goghScale;
    const spread = (from: number, nx: number, ny: number) => {
      if (nx < x0 || nx > x1 || ny < y0 || ny > y1) return;
      const i = ny * width + nx;
      const d = (ny - y0) * bw + (nx - x0);
      if (done[d] || regionIds[i] !== region || solid(i)) return;
      done[d] = 1;
      this.remember(i);
      const brush = this.brush;
      if (brush?.kind === 'paint' && brush.style === 'gogh') {
        // 고흐의 붓: 남은 곳도 붓자국 무늬로 채운다 (옆 픽셀 색을 그대로 번지게 하면 무늬가 뭉개진다)
        const k = goghIndex(Math.floor(nx / goghScale), Math.floor(ny / goghScale)) * 3;
        pixels[i * 4] = goghTable![k];
        pixels[i * 4 + 1] = goghTable![k + 1];
        pixels[i * 4 + 2] = goghTable![k + 2];
      } else {
        pixels[i * 4] = pixels[from * 4];
        pixels[i * 4 + 1] = pixels[from * 4 + 1];
        pixels[i * 4 + 2] = pixels[from * 4 + 2];
      }
      pixels[i * 4 + 3] = 255;
      this.updateCovered(i);
      if (nx < minX) minX = nx;
      if (nx > maxX) maxX = nx;
      if (ny < minY) minY = ny;
      if (ny > maxY) maxY = ny;
      push(i);
    };
    for (let head = 0; head < tail; head++) {
      const from = queue[head];
      const fx = from % width;
      const fy = (from - fx) / width;
      spread(from, fx - 1, fy);
      spread(from, fx + 1, fy);
      spread(from, fx, fy - 1);
      spread(from, fx, fy + 1);
    }
    if (maxX >= minX) this.markDirty(minX, minY, maxX, maxY);
    return true;
  }

  private markDirty(x0: number, y0: number, x1: number, y1: number): void {
    if (x0 < this.dirtyMinX) this.dirtyMinX = x0;
    if (y0 < this.dirtyMinY) this.dirtyMinY = y0;
    if (x1 > this.dirtyMaxX) this.dirtyMaxX = x1;
    if (y1 > this.dirtyMaxY) this.dirtyMaxY = y1;
  }

  /** 선분 (x0,y0)-(x1,y1) 을 붓 굵기의 캡슐 모양으로 칠한다. 고정된 칸 안에서만. */
  private paintSegment(x0: number, y0: number, x1: number, y1: number): void {
    const brush = this.brush;
    if (!brush) return;
    const { width, height, regionIds, pixels } = this;
    const region = this.activeRegion;
    const reach = this.radius + 0.5;
    const reachSq = reach * reach;
    // 테두리 가까운 픽셀은 이만큼 더 멀리까지 칠한다
    const extra = this.edgeReach;
    const edge = extra > 0 ? this.edgeDistances() : null;
    const farReach = reach + extra;
    const farSq = farReach * farReach;
    const box = reach + extra;

    const minX = Math.max(0, Math.floor(Math.min(x0, x1) - box));
    const maxX = Math.min(width - 1, Math.ceil(Math.max(x0, x1) + box));
    const minY = Math.max(0, Math.floor(Math.min(y0, y1) - box));
    const maxY = Math.min(height - 1, Math.ceil(Math.max(y0, y1) + box));
    if (minX > maxX || minY > maxY) return;

    const dx = x1 - x0;
    const dy = y1 - y0;
    const lenSq = dx * dx + dy * dy;
    const erase = brush.kind === 'erase';
    const gogh = brush.kind === 'paint' && brush.style === 'gogh';
    // 픽셀마다 색을 계산하지 않고, 물감 색마다 한 번 만든 붓자국 색 표에서 찾는다 (큰 붓에서도 버벅이지 않게)
    const goghTable = brush.kind === 'paint' && gogh ? goghPalette(brush.color) : null;
    const goghScale = this.goghScale;
    const br = erase ? 0 : brush.color[0];
    const bg = erase ? 0 : brush.color[1];
    const bb = erase ? 0 : brush.color[2];
    let cr = br;
    let cg = bg;
    let cb = bb;

    let tMinX = Infinity;
    let tMinY = Infinity;
    let tMaxX = -Infinity;
    let tMaxY = -Infinity;

    for (let py = minY; py <= maxY; py++) {
      const cy = py + 0.5;
      const row = py * width;
      for (let px = minX; px <= maxX; px++) {
        const i = row + px;
        if (regionIds[i] !== region) continue;
        const cx = px + 0.5;
        let t = lenSq > 0 ? ((cx - x0) * dx + (cy - y0) * dy) / lenSq : 0;
        if (t < 0) t = 0;
        else if (t > 1) t = 1;
        const ex = cx - (x0 + t * dx);
        const ey = cy - (y0 + t * dy);
        const distSq = ex * ex + ey * ey;
        let a: number;
        if (distSq < reachSq) {
          // 붓 가장자리 1px 만 부드럽게, 안쪽은 완전 불투명.
          a = Math.min(1, reach - Math.sqrt(distSq));
        } else if (edge && distSq < farSq) {
          // 붓 밖의 픽셀: 붓에서 이 픽셀을 지나 테두리까지 가는 길이가 붓이 더 닿는 거리 안이면 칠한다.
          // 붓과 테두리 사이를 빈틈없이 잇는다 (테두리 띠만 따로 칠해져 고리가 생기지 않게)
          const through = Math.sqrt(distSq) + edge[i] / 3;
          if (through >= farReach) continue;
          a = Math.min(1, farReach - through);
        } else continue;

        this.remember(i);

        if (gogh) {
          // 붓자국 무늬: 픽셀마다 같은 색을 조금씩 밝히거나 어둡게
          const k = goghIndex(Math.floor(px / goghScale), Math.floor(py / goghScale)) * 3;
          cr = goghTable![k];
          cg = goghTable![k + 1];
          cb = goghTable![k + 2];
        }
        const o = i * 4;
        if (erase) {
          pixels[o + 3] = pixels[o + 3] * (1 - a);
        } else if (a >= 1) {
          pixels[o] = cr;
          pixels[o + 1] = cg;
          pixels[o + 2] = cb;
          pixels[o + 3] = 255;
        } else {
          const keep = (pixels[o + 3] / 255) * (1 - a);
          const outA = a + keep;
          pixels[o] = (cr * a + pixels[o] * keep) / outA;
          pixels[o + 1] = (cg * a + pixels[o + 1] * keep) / outA;
          pixels[o + 2] = (cb * a + pixels[o + 2] * keep) / outA;
          pixels[o + 3] = outA * 255;
        }
        this.updateCovered(i);

        if (px < tMinX) tMinX = px;
        if (px > tMaxX) tMaxX = px;
        if (py < tMinY) tMinY = py;
        if (py > tMaxY) tMaxY = py;
      }
    }

    if (tMaxX >= tMinX) this.markDirty(tMinX, tMinY, tMaxX, tMaxY);
  }
}
