import { BUILTIN_PAINTINGS } from '../../coloring/builtinPaintings';
import { alignColored, type Alignment } from './alignColored';
import { buildFromPair, colorMismatch, DEFAULT_BUILD } from './buildPainting';
import { buildPackage, hexToRgb, savePackage } from '../exportPainting';
import { PAINTING_RECIPES, type PaintingRecipe } from './paintingRecipes';
import { toDarkness } from '../segment';

/**
 * 등록된 그림을 원본에서 다시 만든다 (개발 서버의 그림 제작 도구에서만 쓴다: 그림 패키지를 저장하는 곳이 개발 서버다).
 * 그림 제작 도구(/editor.html)의 개발자 콘솔에서:
 *   await metelier.rebuild()                 // 모두 다시 만들고 저장, 그림마다 측정값을 돌려준다
 *   await metelier.rebuild(['winter-cabin'], { save: false })  // 저장하지 않고 재기만
 */
export interface RebuildReport {
  id: string;
  cells: number;
  paints: number;
  /** 색칠본과 색이 다른 픽셀 비율 (%) */
  mismatch: number;
  /** 색칠본을 선화에 어떻게 맞췄는가 */
  alignment: Alignment;
  saved: boolean;
}

const base = () => import.meta.env.BASE_URL;
const fresh = () => `?t=${Date.now()}`;

async function loadImage(src: string): Promise<HTMLImageElement> {
  const img = new Image();
  img.src = src;
  await img.decode();
  return img;
}

/** 흰 바탕에 그림 크기로 늘여 그린 RGBA */
function rasterize(img: HTMLImageElement, width: number, height: number): Uint8ClampedArray {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, width, height);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, width, height);
  return ctx.getImageData(0, 0, width, height).data;
}

/** 원본 선화와 색칠본 (원본이 없으면 그림 패키지의 선 그림과 완성 그림) */
async function loadSources(recipe: PaintingRecipe): Promise<{ lines: Uint8ClampedArray; colored: Uint8ClampedArray }> {
  const { width, height } = recipe;
  if (recipe.source === 'package') {
    const dir = `${base()}paintings/${recipe.id}/`;
    // 패키지의 선 그림은 갈색 선의 투명도로 그려져 있다: 투명도를 검은 선의 진하기로 바꾼다
    const raw = document.createElement('canvas');
    raw.width = width;
    raw.height = height;
    const rctx = raw.getContext('2d')!;
    rctx.drawImage(await loadImage(`${dir}lines.png${fresh()}`), 0, 0, width, height);
    const alpha = rctx.getImageData(0, 0, width, height).data;
    const rgba = new Uint8ClampedArray(width * height * 4);
    for (let i = 0; i < width * height; i++) {
      const v = 255 - alpha[i * 4 + 3];
      rgba[i * 4] = v;
      rgba[i * 4 + 1] = v;
      rgba[i * 4 + 2] = v;
      rgba[i * 4 + 3] = 255;
    }
    return { lines: rgba, colored: rasterize(await loadImage(`${dir}reference.png${fresh()}`), width, height) };
  }
  const lines = rasterize(await loadImage(`${base()}${recipe.source.lineart}`), width, height);
  const colored = rasterize(await loadImage(`${base()}${recipe.source.colored}`), width, height);
  return { lines, colored };
}

/** 지금 저장된 그림 패키지가 색칠본과 얼마나 다른지 잰다 (다시 만들기 전과 비교할 때) */
export async function measure(ids?: string[]): Promise<{ id: string; cells: number; mismatch: number }[]> {
  const out: { id: string; cells: number; mismatch: number }[] = [];
  for (const recipe of PAINTING_RECIPES) {
    if (ids && !ids.includes(recipe.id)) continue;
    const { width, height } = recipe;
    const dir = `${base()}paintings/${recipe.id}/`;
    const meta = (await (await fetch(`${dir}meta.json${fresh()}`)).json()) as { regions: { id: number; number: number }[]; palette: { number: number; color: string }[] };
    const read = async (file: string) => {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d')!;
      ctx.drawImage(await loadImage(`${dir}${file}${fresh()}`), 0, 0);
      return ctx.getImageData(0, 0, width, height).data;
    };
    const regionsPng = await read('regions.png');
    const linesPng = await read('lines.png');
    const ids16 = new Uint16Array(width * height);
    const darkness = new Uint8Array(width * height);
    for (let i = 0; i < width * height; i++) {
      ids16[i] = regionsPng[i * 4] + regionsPng[i * 4 + 1] * 256;
      darkness[i] = linesPng[i * 4 + 3];
    }
    const color = new Map(meta.palette.map((e) => [e.number, hexToRgb(e.color)]));
    const numberOf = new Map(meta.regions.map((r) => [r.id, r.number]));
    // 만들 때와 같은 방법으로 색칠본을 선화에 맞춘 뒤 잰다
    const sources = await loadSources(recipe);
    const { colored } = alignColored(toDarkness(sources.lines), sources.colored, width, height, DEFAULT_BUILD.threshold);
    out.push({ id: recipe.id, cells: meta.regions.length, mismatch: colorMismatch(ids16, (id) => color.get(numberOf.get(id) ?? -1), darkness, colored, width, height) });
  }
  return out;
}

export async function rebuild(ids?: string[], options: { save?: boolean } = {}): Promise<RebuildReport[]> {
  const save = options.save ?? true;
  const reports: RebuildReport[] = [];
  for (const recipe of PAINTING_RECIPES) {
    if (ids && !ids.includes(recipe.id)) continue;
    const title = BUILTIN_PAINTINGS.find((p) => p.id === recipe.id)?.title ?? recipe.id;
    const { lines, colored } = await loadSources(recipe);
    const result = buildFromPair(lines, colored, recipe.width, recipe.height, { ...DEFAULT_BUILD, ...recipe.settings });
    if (save) await savePackage(recipe.id, buildPackage({ id: recipe.id, title, ...result.painting }));
    reports.push({ id: recipe.id, cells: result.cells, paints: result.paints, mismatch: result.mismatch, alignment: result.alignment, saved: save });
  }
  return reports;
}
