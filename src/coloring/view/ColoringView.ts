import { Application, Assets, BlurFilter, Container, type Filter, Graphics, Sprite, Text, Texture } from 'pixi.js';
import { createAtelierScene } from '../../atelier/AtelierScene';
import { easelPlacement } from '../../atelier/geometry';
import type { AtelierLayout } from '../../atelier/scene';
import { PaintEngine, type Brush } from '../engine/PaintEngine';
import { finishedColors } from '../finishedColors';
import { createLowContrastOutline } from './lowContrastOutline';
import { isLowContrast } from '../contrast';
import type { HabitRecorder } from '../habits';
import type { LoadedPainting } from '../painting';
import { clampPlacement, clampZoom, EDGE_ROOM, fitScale, MAX_ZOOM, scaleAround, TOUCH_MAX_ZOOM, type Placement, type Rect } from './viewport';
import { isTouchDevice } from '../../app/device';

/** 붓이 칠하는 반지름 (화면 픽셀). 확대하면 그림 기준으로는 가늘어진다. */
/** 번호 글자를 만들어 둘 크기. 화면에서 보이는 크기는 배율로 맞춘다 */
const LABEL_BASE = 40;
/** 화면에서 번호가 읽히는 크기 (CSS 픽셀). 칸이 이보다 작게 보이면 번호를 그리지 않는다 */
const LABEL_SCREEN_PX = 13;

export const BRUSH_SCREEN_RADIUS = 18;
/** 그림 주변 여백 (화면 픽셀): 위쪽 HUD, 아래쪽 물감 바 자리. */
/** 그림을 놓을 때 비워 두는 화면 가장자리. 아래쪽은 물감 막대와 그 위의 색칠 범위 막대까지 */
const MARGIN = { top: 76, right: 24, bottom: 184, left: 24 };
/** 좁은 화면(물감 막대가 작아진다)에서 아래쪽 여백 */
const NARROW_BOTTOM = 150;
/** 더블클릭으로 확대할 때의 배율. */
const DOUBLE_TAP_ZOOM = 2.5;

/** 칠 레이어 조각의 크기 (픽셀) */
const TILE = 256;

export interface ColoringViewEvents {
  onProgress(filled: number, total: number): void;
  onZoom(zoom: number): void;
  onHistory(canUndo: boolean, canRedo: boolean): void;
  /** 칠이 바뀌었을 때 (스트로크 끝, 되돌리기, 처음부터). 자동 저장에 쓴다. */
  onChange(): void;
  /** 줌 100% 일 때 종이가 놓이는 화면 위 자리가 정해졌을 때. 캔버스 뒤 배경을 맞추는 데 쓴다. */
  onLayout?(paper: { x: number; y: number; width: number; height: number }, screenW: number, screenH: number): void;
  /**
   * 확대·축소하거나 옮겨서 종이가 화면에서 놓인 자리가 바뀌었을 때.
   * 3D 화실 배경이 이 자리에 이젤 판을 맞춰, 확대해도 종이가 이젤 위에 있게 한다.
   */
  onPaperMove?(paper: { x: number; y: number; width: number; height: number }, screenW: number, screenH: number): void;
  /**
   * 캔버스를 한 손가락(또는 마우스)으로 눌렀다·끌었다·뗐다. true 를 돌려주면 그 손가락은 칠하는 데 쓰고 화면을 옮기지 않는다.
   * 두 번째 손가락이 닿으면 칠하기를 끝내고(cancel) 확대·축소로 넘어간다.
   */
  onCanvasPointer?(phase: 'down' | 'move' | 'up' | 'cancel', clientX: number, clientY: number): boolean;
  /**
   * 캔버스를 한 손가락(또는 마우스)으로 끌지 않고 톡 눌렀다 뗐다 (끌면 그림을 옮긴다).
   * true 를 돌려주면 붓이 받은 것이다 (이어서 두 번 눌러 확대하기와 헷갈리지 않게 한다).
   */
  onCanvasTap?(clientX: number, clientY: number): boolean;
}

/** 이만큼 넘게 움직이면 톡 누르기가 아니라 끌기 (화면 픽셀) */
const TAP_SLOP = 8;

/**
 * 색칠 화면의 캔버스 부분: 종이 → 칠 레이어 → 선화 → 번호.
 * 배경은 투명이라 뒤에 놓인 화실 배경이 그대로 보인다.
 * 캔버스 위의 포인터 입력은 확대·축소·이동에만 쓰고, 칠하기는 붓(Brush)이 호출한다.
 */
export class ColoringView {
  /**
   * @param options.atelier 주면 화실 장면을 이젤 앞 시점으로 캔버스 뒤에 그린다 (R9).
   */
  static async create(
    host: HTMLElement,
    painting: LoadedPainting,
    events: ColoringViewEvents,
    options: { atelier?: AtelierLayout } = {},
  ): Promise<ColoringView> {
    const app = new Application();
    await app.init({
      resizeTo: host,
      backgroundAlpha: 0,
      antialias: true,
      autoDensity: true,
      resolution: Math.min(window.devicePixelRatio || 1, 2),
    });
    const linesTexture = await Assets.load<Texture>(painting.linesUrl);
    const atelier = options.atelier
      ? { layout: options.atelier, scene: await createAtelierScene(options.atelier) }
      : null;
    return new ColoringView(app, host, painting, linesTexture, events, atelier);
  }

  readonly engine: PaintEngine;
  private readonly world = new Container();
  /** 배경 위에 얇게 덮어 캔버스와 HUD 가 잘 보이게 하는 막 */
  private readonly veil = new Graphics();
  private readonly easel = new Graphics();
  private readonly paintCanvas: HTMLCanvasElement;
  private readonly paintCtx: CanvasRenderingContext2D;
  private readonly paintImage: ImageData;
  /**
   * 화면에 보이는 칠 레이어는 작은 조각(타일)으로 나눠 둔다.
   * 붓질 한 번에 그림 전체(2048 x 1639, 13MB)를 그래픽 카드로 다시 올리면 붓질이 끊기므로,
   * 바뀐 조각만 다시 올린다.
   */
  private readonly tiles: { x: number; y: number; w: number; h: number; ctx: CanvasRenderingContext2D; texture: Texture }[] = [];
  private readonly tileCols: number;
  /** 칠 레이어 (흰색처럼 잘 안 보이는 색으로 칠하는 동안 테두리 효과를 건다) */
  private paintLayer!: Container;
  /** 색칠 습관을 적는 곳 ("나는 어떤 화가?"). 없으면 적지 않는다. */
  habits: HabitRecorder | null = null;
  /** 지금 칠하고 있는 칸 (붓질 중이 아니면 0) */
  private strokeRegion = 0;
  /** 선화 그림 (칠하는 칸의 테두리는 이 바로 위에 그린다) */
  private linesSprite!: Sprite;
  /**
   * 칠하는 칸의 바깥 테두리를 금빛으로 반짝이게 보여 준다 (선으로는 나뉘어 보여도 한 칸인 곳이 어디까지인지 알게).
   * fadeAt: 붓을 뗀 때. 그 뒤로 서서히 사라진다.
   */
  private regionGlow: { region: number; sprite: Sprite; texture: Texture; fadeAt: number } | null = null;
  private erasing = false;
  /** 지금 붓의 색이 종이 위에서 잘 안 보이는가 */
  private lowContrast = false;
  /** 잘 안 보이는 색을 칠하는 동안 칠한 곳 둘레에 그리는 테두리 (WebGL 이 아니면 없다) */
  private outlineFilter: Filter | null = null;
  /** 붓 범위 배율 (색칠 버프가 걸리면 2) */
  private brushScale = 1;
  /** 다음 화면 그리기 전에 화면에 옮길 것이 있는가 (붓을 움직일 때마다가 아니라 한 프레임에 한 번만 옮긴다) */
  private flushPending = false;
  private readonly labels = new Map<number, Text>();
  /** 칸마다 번호가 테두리를 넘지 않는 글자 크기 한도 (그림 좌표) */
  private readonly labelFit = new Map<number, number>();
  private readonly pointers = new Map<number, { x: number; y: number }>();
  private labelsVisible = true;
  private linesBitmap: Promise<ImageBitmap> | null = null;
  private zoom = 1;
  /** 가장 크게 볼 수 있는 배율 (휴대폰 800%, 컴퓨터 700%) */
  private readonly maxZoom = isTouchDevice() ? TOUCH_MAX_ZOOM : MAX_ZOOM;
  private fit = 1;
  private lastFilled = -1;
  private layoutW = 0;
  private layoutH = 0;

  private constructor(
    private readonly app: Application,
    host: HTMLElement,
    private readonly painting: LoadedPainting,
    linesTexture: Texture,
    private readonly events: ColoringViewEvents,
    private readonly atelier: { layout: AtelierLayout; scene: Container } | null,
  ) {
    const { meta, regionIds, hidden } = painting;
    this.engine = new PaintEngine(meta.width, meta.height, regionIds, hidden);

    this.paintCanvas = document.createElement('canvas');
    this.paintCanvas.width = meta.width;
    this.paintCanvas.height = meta.height;
    const ctx = this.paintCanvas.getContext('2d');
    if (!ctx) throw new Error('2D 캔버스를 만들 수 없습니다.');
    this.paintCtx = ctx;
    this.paintImage = new ImageData(this.engine.pixels, meta.width, meta.height);
    this.tileCols = Math.ceil(meta.width / TILE);
    const paintLayer = new Container();
    for (let ty = 0; ty < meta.height; ty += TILE) {
      for (let tx = 0; tx < meta.width; tx += TILE) {
        const w = Math.min(TILE, meta.width - tx);
        const h = Math.min(TILE, meta.height - ty);
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const tileCtx = canvas.getContext('2d');
        if (!tileCtx) throw new Error('2D 캔버스를 만들 수 없습니다.');
        const texture = Texture.from(canvas);
        const sprite = new Sprite(texture);
        sprite.position.set(tx, ty);
        paintLayer.addChild(sprite);
        this.tiles.push({ x: tx, y: ty, w, h, ctx: tileCtx, texture });
      }
    }

    const paper = new Graphics()
      .rect(0, 0, meta.width, meta.height)
      .fill({ color: 0xfffdf8 })
      .stroke({ width: 6, color: 0xe6d3b8, alignment: 0 });
    this.linesSprite = new Sprite(linesTexture);
    this.world.addChild(paper, paintLayer, this.linesSprite);
    this.paintLayer = paintLayer;

    for (const region of meta.regions) {
      const label = new Text({
        text: String(region.number),
        resolution: 2,
        style: {
          fontFamily: 'system-ui, sans-serif',
          fontSize: LABEL_BASE,
          fontWeight: '700',
          fill: 0xa89f97,
        },
      });
      label.anchor.set(0.5);
      label.position.set(region.label.x, region.label.y);
      // 예전 그림에는 fit 이 없다: 그때는 번호 크기를 한도로 본다
      this.labelFit.set(region.id, region.label.fit ?? region.label.size);
      this.labels.set(region.id, label);
      this.world.addChild(label);
    }
    if (atelier) {
      // 화실은 캔버스 뒤 배경이므로 아주 살짝만 흐리게 해서 그림에 눈이 가게 한다.
      atelier.scene.filters = [new BlurFilter({ strength: 1.2 })];
      this.app.stage.addChild(atelier.scene, this.veil, this.easel);
    }
    this.app.stage.addChild(this.world);

    const canvas = this.app.canvas;
    canvas.style.touchAction = 'none';
    canvas.style.display = 'block';
    host.appendChild(canvas);
    canvas.addEventListener('pointerdown', this.onPointerDown);
    canvas.addEventListener('pointermove', this.onPointerMove);
    canvas.addEventListener('pointerup', this.onPointerUp);
    canvas.addEventListener('pointercancel', this.onPointerUp);
    canvas.addEventListener('dblclick', this.onDoubleClick);

    this.app.ticker.add(this.onTick);
    this.layout();
    this.reportProgress();
  }

  // ── 칠하기 (붓이 호출) ───────────────────────────────

  setBrush(brush: Brush | null): void {
    this.engine.setBrush(brush);
    this.lowContrast = brush?.kind === 'paint' && isLowContrast(brush.color);
    this.erasing = brush?.kind === 'erase';
  }

  /** 잘 안 보이는 색으로 칠하는 동안만 칠한 곳 둘레에 테두리를 보인다 */
  private showOutline(on: boolean): void {
    if (on && !this.outlineFilter && this.app.renderer.name === 'webgl') {
      try {
        this.outlineFilter = createLowContrastOutline();
      } catch (e) {
        console.warn('테두리 효과를 만들 수 없습니다.', e);
      }
    }
    this.paintLayer.filters = on && this.outlineFilter ? [this.outlineFilter] : [];
  }

  /** 화면 좌표에서 스트로크를 시작한다. 칠할 칸이 없으면 false. */
  beginStrokeAt(clientX: number, clientY: number): boolean {
    const p = this.toWorld(clientX, clientY);
    const under = this.engine.regionAt(p.x, p.y);
    const wasFilled = under !== 0 && this.engine.isFilled(under);
    const started = this.engine.beginStroke(p.x, p.y) !== 0;
    if (started) {
      this.strokeRegion = under;
      this.showRegionGlow(under);
      this.habits?.strokeStart({ erase: this.erasing, overpaint: wasFilled });
      this.flush();
      if (this.lowContrast) this.showOutline(true);
    }
    return started;
  }

  strokeToClient(clientX: number, clientY: number): void {
    const p = this.toWorld(clientX, clientY);
    this.engine.strokeTo(p.x, p.y);
    if (this.habits && this.strokeRegion !== 0) {
      // 칠하던 칸 밖으로 붓 끝이 나갔는가 (선 위는 빼고 센다)
      const here = this.engine.regionAt(p.x, p.y);
      this.habits.sample(here !== 0 && here !== this.strokeRegion);
    }
  }

  /**
   * strokeToClient 를 여러 번 부른 뒤 호출해 화면에 반영한다.
   * 포인터는 1초에 백 번 넘게 움직일 수 있으므로, 실제로 옮기는 일은 다음 화면 그리기 직전에 한 번만 한다.
   */
  commitStroke(): void {
    this.flushPending = true;
  }

  endStroke(): void {
    if (this.regionGlow) this.regionGlow.fadeAt = performance.now();
    if (this.strokeRegion !== 0) this.habits?.strokeEnd();
    this.strokeRegion = 0;
    this.engine.endStroke();
    this.flush();
    this.showOutline(false);
    this.notifyChange();
  }

  clear(): void {
    this.engine.clear();
    this.flush();
    this.notifyChange();
  }

  undo(): void {
    if (!this.engine.undo()) return;
    this.habits?.undo();
    this.flush();
    this.notifyChange();
  }

  redo(): void {
    if (!this.engine.redo()) return;
    this.habits?.redo();
    this.flush();
    this.notifyChange();
  }

  /** 저장해 둔 칠을 불러온다. */
  restore(pixels: Uint8ClampedArray): void {
    this.engine.loadPixels(pixels);
    this.flush();
    this.events.onHistory(false, false);
  }

  setLabelsVisible(visible: boolean): void {
    this.labelsVisible = visible;
    this.updateLabels();
  }

  /** 종이 + 칠 + 선화를 합친 작품 이미지 (PNG). 갤러리와 완성 화면에 쓴다. */
  async renderArtwork(maxWidth = 1280): Promise<Blob> {
    const { width, height } = this.painting.meta;
    const scale = Math.min(1, maxWidth / width);
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('2D 캔버스를 만들 수 없습니다.');
    ctx.fillStyle = '#fffdf8';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(this.paintCanvas, 0, 0, canvas.width, canvas.height);
    this.linesBitmap ??= fetch(this.painting.linesUrl)
      .then((r) => r.blob())
      .then((b) => createImageBitmap(b));
    ctx.drawImage(await this.linesBitmap, 0, 0, canvas.width, canvas.height);
    return new Promise((resolve, reject) => {
      canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('작품 이미지를 만들지 못했습니다.'))), 'image/png');
    });
  }

  // ── 확대·축소·이동 ───────────────────────────────────

  /** 화면의 한 점을 기준으로 확대·축소한다. */
  zoomAt(clientX: number, clientY: number, factor: number): void {
    const zoom = clampZoom(this.zoom * factor, this.maxZoom);
    if (zoom === this.zoom) return;
    const rect = this.app.canvas.getBoundingClientRect();
    this.zoom = zoom;
    this.place(scaleAround(this.placement(), clientX - rect.left, clientY - rect.top, this.fit * zoom));
  }

  /** 그림 영역의 가운데를 기준으로 확대·축소한다 (버튼용). */
  zoomBy(factor: number): void {
    const rect = this.app.canvas.getBoundingClientRect();
    const avail = this.avail();
    this.zoomAt(rect.left + (avail.left + avail.right) / 2, rect.top + (avail.top + avail.bottom) / 2, factor);
  }

  /** 붓이 칠하는 범위의 배율을 바꾼다 (색칠 버프) */
  /**
   * 붓 굵기를 그림 픽셀로 바꿔 엔진에 알린다 (화면 배율이 바뀌어도 화면 위 굵기는 같다).
   * 어느 기기에서든 붓 굵기만큼의 원으로 칠한다 (테두리 가까이에서 더 넓게 칠하지 않는다).
   */
  private applyBrushRadius(scale: number): void {
    const radius = (BRUSH_SCREEN_RADIUS * this.brushScale) / scale;
    this.engine.setRadius(radius);
    this.engine.setEdgeReach(0);
  }

  setBrushScale(scale: number): void {
    if (scale === this.brushScale) return;
    this.brushScale = scale;
    this.applyBrushRadius(this.placement().scale);
  }

  resetZoom(): void {
    this.zoom = 1;
    this.place({ scale: this.fit, x: 0, y: 0 });
  }

  panBy(dx: number, dy: number): void {
    const p = this.placement();
    this.place({ scale: p.scale, x: p.x + dx, y: p.y + dy });
  }

  destroy(): void {
    const canvas = this.app.canvas;
    canvas.removeEventListener('pointerdown', this.onPointerDown);
    canvas.removeEventListener('pointermove', this.onPointerMove);
    canvas.removeEventListener('pointerup', this.onPointerUp);
    canvas.removeEventListener('pointercancel', this.onPointerUp);
    canvas.removeEventListener('dblclick', this.onDoubleClick);
    this.app.ticker.remove(this.onTick);
    this.clearRegionGlow();
    for (const tile of this.tiles) tile.texture.destroy(true);
    this.outlineFilter?.destroy();
    void Assets.unload(this.painting.linesUrl);
    // WebGL 연결을 바로 돌려준다: 화실과 색칠 화면을 오갈 때마다 쌓이면 브라우저가 느려진다
    const gl = (this.app.renderer as unknown as { gl?: WebGLRenderingContext }).gl;
    this.app.destroy(true, { children: true });
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
  }

  private avail(): Rect {
    const { width, height } = this.app.screen;
    // 휴대폰 세로 화면: 위쪽 HUD 가 두 줄이 되고(coloring.css), 양옆 여백은 줄인다
    const portraitPhone = width <= 600 && height > width;
    const top = portraitPhone ? 124 : MARGIN.top;
    const side = portraitPhone ? 10 : MARGIN.left;
    return {
      left: side,
      top,
      right: Math.max(side + 1, width - side),
      bottom: Math.max(top + 1, height - (width <= 760 ? NARROW_BOTTOM : MARGIN.bottom)),
    };
  }

  private placement(): Placement {
    return { scale: this.world.scale.x, x: this.world.position.x, y: this.world.position.y };
  }

  private place(p: Placement): void {
    const { width, height } = this.painting.meta;
    // 확대했을 때는 가장자리 밖에 조금 여유를 두어 끝의 칸도 손가락으로 칠하기 쉽게 한다
    const next = clampPlacement(p, this.avail(), width, height, EDGE_ROOM);
    this.world.scale.set(next.scale);
    this.world.position.set(next.x, next.y);
    this.applyBrushRadius(next.scale);
    this.events.onPaperMove?.(
      { x: next.x, y: next.y, width: width * next.scale, height: height * next.scale },
      this.app.screen.width,
      this.app.screen.height,
    );
    this.updateLabels();
    this.app.canvas.style.cursor = this.zoom > 1 ? 'grab' : 'default';
    this.events.onZoom(this.zoom);
  }

  /** 화면 크기가 바뀌면 보고 있던 가운데 지점을 유지한 채 다시 맞춘다. */
  private layout(): void {
    const { width: sw, height: sh } = this.app.screen;
    const { width, height } = this.painting.meta;
    const old = this.placement();
    const hadLayout = this.layoutW > 0;
    const focusX = (this.layoutW / 2 - old.x) / old.scale;
    const focusY = (this.layoutH / 2 - old.y) / old.scale;
    this.layoutW = sw;
    this.layoutH = sh;
    this.fit = fitScale(this.avail(), width, height);
    this.layoutBackdrop();
    const scale = this.fit * this.zoom;
    this.place(
      hadLayout
        ? { scale, x: sw / 2 - focusX * scale, y: sh / 2 - focusY * scale }
        : { scale, x: 0, y: 0 },
    );
  }

  /**
   * 화실 배경과 이젤을 줌 100% 일 때의 종이 자리에 맞춘다.
   * 확대·축소와 무관하게 고정되므로, 확대하면 캔버스만 커진다.
   */
  private layoutBackdrop(): void {
    const { width: sw, height: sh } = this.app.screen;
    const { width, height } = this.painting.meta;
    const fitted = clampPlacement({ scale: this.fit, x: 0, y: 0 }, this.avail(), width, height);
    const paper = { x: fitted.x, y: fitted.y, width: width * this.fit, height: height * this.fit };
    this.events.onLayout?.(paper, sw, sh);
    if (!this.atelier) return;

    const { layout, scene } = this.atelier;
    const p = easelPlacement(layout.width, layout.height, layout.easelFocus, paper, sw, sh);
    scene.scale.set(p.scale);
    scene.position.set(p.x, p.y);
    this.veil.clear().rect(0, 0, sw, sh).fill({ color: 0xfff3e2, alpha: 0.22 });

    // 임시 이젤: 기둥, 위쪽 집게, 종이를 받치는 선반, 다리
    const wood = 0xd9a56c;
    const woodDark = 0xb9793f;
    const edge = { width: 3, color: 0x8a5a2c };
    const cx = paper.x + paper.width / 2;
    const bottom = paper.y + paper.height;
    const ledgeH = Math.max(14, Math.min(26, paper.height * 0.045));
    this.easel
      .clear()
      .rect(cx - 17, paper.y - 46, 34, bottom - paper.y + 46)
      .fill(woodDark)
      .poly([paper.x + paper.width * 0.12, bottom, paper.x + paper.width * 0.2, bottom, paper.x + paper.width * 0.12, sh + 20, paper.x + paper.width * 0.02, sh + 20])
      .fill(woodDark)
      .stroke(edge)
      .poly([paper.x + paper.width * 0.8, bottom, paper.x + paper.width * 0.88, bottom, paper.x + paper.width * 0.98, sh + 20, paper.x + paper.width * 0.88, sh + 20])
      .fill(woodDark)
      .stroke(edge)
      .roundRect(cx - paper.width * 0.16, paper.y - 30, paper.width * 0.32, 32, 6)
      .fill(wood)
      .stroke(edge)
      .roundRect(paper.x - 26, bottom - 3, paper.width + 52, ledgeH, 6)
      .fill(wood)
      .stroke(edge)
      .rect(paper.x + 6, paper.y + 8, paper.width, paper.height)
      .fill({ color: 0x5b4636, alpha: 0.18 });
  }

  /** 화면의 한 점이 그림 안인가 (칠했든 안 칠했든, 선 위여도) */
  isOnPicture(clientX: number, clientY: number): boolean {
    const p = this.toWorld(clientX, clientY);
    return p.x >= 0 && p.y >= 0 && p.x < this.engine.width && p.y < this.engine.height;
  }

  private toWorld(clientX: number, clientY: number): { x: number; y: number } {
    const rect = this.app.canvas.getBoundingClientRect();
    return {
      x: (clientX - rect.left - this.world.position.x) / this.world.scale.x,
      y: (clientY - rect.top - this.world.position.y) / this.world.scale.y,
    };
  }

  private onTick = (): void => {
    if (this.app.screen.width !== this.layoutW || this.app.screen.height !== this.layoutH) this.layout();
    if (this.flushPending) this.flush();
    this.tickRegionGlow();
  };

  /** 칠하기 시작한 칸의 바깥 테두리를 반짝이게 띄운다 (같은 칸이면 다시 만들지 않는다) */
  private showRegionGlow(region: number): void {
    if (region === 0) return;
    if (this.regionGlow?.region === region) {
      this.regionGlow.fadeAt = 0;
      return;
    }
    this.clearRegionGlow();
    const outline = this.engine.regionOutline(region);
    if (!outline) return;
    // 화면에서 3px 쯤 되는 굵기 (그림 픽셀로)
    const scale = Math.max(0.0001, this.placement().scale);
    const t = Math.max(2, Math.round(3 / scale));
    const pad = Math.ceil(t / 2) + 1;
    const canvas = document.createElement('canvas');
    canvas.width = outline.w + pad * 2;
    canvas.height = outline.h + pad * 2;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#ffc93c';
    const { w, h, mask } = outline;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) if (mask[y * w + x]) ctx.fillRect(x + pad - t / 2, y + pad - t / 2, t, t);
    }
    const texture = Texture.from(canvas);
    const sprite = new Sprite(texture);
    sprite.position.set(outline.x - pad, outline.y - pad);
    this.world.addChildAt(sprite, this.world.getChildIndex(this.linesSprite) + 1);
    this.regionGlow = { region, sprite, texture, fadeAt: 0 };
  }

  private clearRegionGlow(): void {
    const g = this.regionGlow;
    if (!g) return;
    this.regionGlow = null;
    g.sprite.destroy();
    g.texture.destroy(true);
  }

  /** 반짝임: 천천히 밝아졌다 어두워지기를 되풀이하고, 붓을 떼면 0.6초 동안 사라진다 */
  private tickRegionGlow(): void {
    const g = this.regionGlow;
    if (!g) return;
    const now = performance.now();
    let alpha = 0.55 + 0.45 * Math.sin(now / 140);
    if (g.fadeAt) {
      const k = 1 - (now - g.fadeAt) / 600;
      if (k <= 0) {
        this.clearRegionGlow();
        return;
      }
      alpha *= k;
    }
    g.sprite.alpha = alpha;
  }

  /** 캔버스를 눌러 칠하고 있는 포인터 (없으면 -1) */
  private paintPointer = -1;
  /** 마지막으로 캔버스를 눌러 붓을 옮긴 때 (두 번 눌러 확대하기와 헷갈리지 않게) */
  private lastPaintAt = 0;

  /** 끌지 않고 누르고 있는 한 손가락 (톡 누르기인지 보려고). 끌거나 다른 손가락이 닿으면 null */
  private tap: { pointer: number; x: number; y: number } | null = null;

  private onPointerDown = (e: PointerEvent): void => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    this.tap = this.pointers.size === 0 ? { pointer: e.pointerId, x: e.clientX, y: e.clientY } : null;
    if (this.pointers.size === 0) {
      if (this.events.onCanvasPointer?.('down', e.clientX, e.clientY)) {
        this.paintPointer = e.pointerId;
        this.lastPaintAt = performance.now();
      }
    } else if (this.paintPointer !== -1) {
      // 두 번째 손가락: 칠하기를 끝내고 확대·축소로
      this.events.onCanvasPointer?.('cancel', e.clientX, e.clientY);
      this.paintPointer = -1;
    }
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try {
      this.app.canvas.setPointerCapture(e.pointerId);
    } catch {
      // 캡처가 안 되는 포인터여도 이동은 계속한다.
    }
  };

  private onPointerMove = (e: PointerEvent): void => {
    const prev = this.pointers.get(e.pointerId);
    if (!prev) return;
    const next = { x: e.clientX, y: e.clientY };
    if (this.tap && this.tap.pointer === e.pointerId && Math.hypot(next.x - this.tap.x, next.y - this.tap.y) > TAP_SLOP) this.tap = null;
    if (e.pointerId === this.paintPointer) {
      // 빠르게 움직여도 끊기지 않게 프레임 사이의 중간 좌표까지 넘긴다
      const samples = e.getCoalescedEvents?.() ?? [];
      for (const s of samples.length ? samples : [e]) this.events.onCanvasPointer?.('move', s.clientX, s.clientY);
      this.pointers.set(e.pointerId, next);
      return;
    }

    if (this.pointers.size === 1) {
      // 한 손가락(또는 마우스) 드래그: 이동
      this.panBy(next.x - prev.x, next.y - prev.y);
    } else if (this.pointers.size === 2) {
      // 두 손가락: 벌리면 확대, 함께 움직이면 이동
      const other = [...this.pointers.entries()].find(([id]) => id !== e.pointerId)![1];
      const before = Math.hypot(prev.x - other.x, prev.y - other.y);
      const after = Math.hypot(next.x - other.x, next.y - other.y);
      const midX = (next.x + other.x) / 2;
      const midY = (next.y + other.y) / 2;
      this.panBy((next.x - prev.x) / 2, (next.y - prev.y) / 2);
      if (before > 0) this.zoomAt(midX, midY, after / before);
    }
    this.pointers.set(e.pointerId, next);
  };

  private onPointerUp = (e: PointerEvent): void => {
    if (e.pointerId === this.paintPointer) {
      this.events.onCanvasPointer?.(e.type === 'pointercancel' ? 'cancel' : 'up', e.clientX, e.clientY);
      this.paintPointer = -1;
    }
    // 끌지 않고 뗐으면 톡 누르기
    const tapped = this.tap?.pointer === e.pointerId && e.type !== 'pointercancel';
    this.tap = null;
    this.pointers.delete(e.pointerId);
    if (tapped && this.events.onCanvasTap?.(e.clientX, e.clientY)) this.lastPaintAt = performance.now();
  };

  private onDoubleClick = (e: MouseEvent): void => {
    // 칸을 눌러 붓을 옮기던 중의 두 번 누르기는 확대가 아니다
    if (performance.now() - this.lastPaintAt < 600) return;
    if (this.zoom > 1) this.resetZoom();
    else this.zoomAt(e.clientX, e.clientY, DOUBLE_TAP_ZOOM);
  };

  /** 엔진에서 바뀐 부분만 캔버스에 옮기고 텍스처를 갱신한다. */
  private flush(): void {
    this.flushPending = false;
    const dirty = this.engine.takeDirty();
    if (!dirty) return;
    // 작품 이미지를 만들 때 쓰는 전체 캔버스 (그래픽 카드로는 올리지 않는다)
    this.paintCtx.putImageData(this.paintImage, 0, 0, dirty.x, dirty.y, dirty.width, dirty.height);
    // 바뀐 곳에 걸친 조각만 고쳐서 올린다
    const c0 = Math.floor(dirty.x / TILE);
    const c1 = Math.floor((dirty.x + dirty.width - 1) / TILE);
    const r0 = Math.floor(dirty.y / TILE);
    const r1 = Math.floor((dirty.y + dirty.height - 1) / TILE);
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        const tile = this.tiles[r * this.tileCols + c];
        if (!tile) continue;
        const x0 = Math.max(dirty.x, tile.x);
        const y0 = Math.max(dirty.y, tile.y);
        const x1 = Math.min(dirty.x + dirty.width, tile.x + tile.w);
        const y1 = Math.min(dirty.y + dirty.height, tile.y + tile.h);
        if (x1 <= x0 || y1 <= y0) continue;
        tile.ctx.putImageData(this.paintImage, -tile.x, -tile.y, x0, y0, x1 - x0, y1 - y0);
        tile.texture.source.update();
      }
    }
    this.reportProgress();
  }

  private notifyChange(): void {
    this.events.onHistory(this.engine.canUndo, this.engine.canRedo);
    this.events.onChange();
  }

  /**
   * 번호는 칸 테두리를 넘지 않을 때만 그린다.
   * 화면에서 읽히는 크기(LABEL_SCREEN_PX)를 그림 좌표로 바꿔, 그 크기가 칸의 한도 안에 들어오면 보여 준다.
   * 확대하면 같은 칸이라도 한도 안에 들어와 번호가 나타난다.
   */
  private updateLabels(): void {
    const scale = Math.max(0.0001, this.placement().scale);
    const wanted = LABEL_SCREEN_PX / scale;
    // 가장 크게 확대했을 때는 칸에 다 들어가지 않는 번호도 모두 보인다 (작은 칸의 번호를 찾을 수 있게)
    const all = this.zoom >= this.maxZoom - 1e-6;
    for (const [id, label] of this.labels) {
      const show = this.labelsVisible && !this.engine.isFilled(id) && (all || wanted <= (this.labelFit.get(id) ?? 0));
      label.visible = show;
      if (show) label.scale.set(wanted / LABEL_BASE);
    }
  }

  /** 필요한 곳을 모두 칠한 물감 번호 */
  finishedColors(): Set<number> {
    const e = this.engine;
    return finishedColors(this.painting.meta.regions, (id) => e.regionSize[id] ?? 0, (id) => e.isFilled(id));
  }

  private reportProgress(): void {
    this.updateLabels();
    const filled = this.engine.filledCount();
    if (filled === this.lastFilled) return;
    this.lastFilled = filled;
    this.events.onProgress(filled, this.engine.fillableCount);
  }
}
