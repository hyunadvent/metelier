import { BUILTIN_PAINTINGS } from '../../coloring/builtinPaintings';
import { buildPackage, savePackage } from '../exportPainting';
import { alignColored } from '../pairV1/alignColored';
import { toDarkness } from '../segment';
import { buildFromColored, LINE_THRESHOLD } from './buildFromColored';
import { inkOverColored } from './withLineart';
import { COLOR_RECIPES, LONG_SIDE } from './recipes';
import { CUT_WIDTH, cutAcross, inkCuts } from './splitCells';

/** 칸 수를 맞추려고 다시 만들어 보는 횟수의 한도 */
const SPLIT_ROUNDS = 8;

/**
 * 색칠본 한 장에서 그림을 만든다 (개발 서버의 그림 제작 도구에서만 쓴다).
 * 그림 제작 도구(/editor.html)의 개발자 콘솔에서:
 *   await metelier.buildV2(['twin-houses'])                       // 만들어 저장
 *   await metelier.buildV2(['twin-houses'], { saveAs: 'photo-test' })  // 다른 이름으로 저장 (미리 보기)
 *   await metelier.buildV2(undefined, { save: false })            // 저장하지 않고 재기만
 */
export interface ColorReport {
  id: string;
  width: number;
  height: number;
  cells: number;
  paints: number;
  /** 번호가 들어가지 않지만 합칠 같은 색 이웃이 없어 남은 칸 수 */
  smallCells: number;
  addedLineWidth: number;
  /** 색칠본과 색이 다른 픽셀 비율 (%) */
  mismatch: number;
  seconds: number;
  saved: string | null;
}

export async function buildV2(ids?: string[], options: { save?: boolean; saveAs?: string } = {}): Promise<ColorReport[]> {
  const reports: ColorReport[] = [];
  for (const recipe of COLOR_RECIPES) {
    if (ids && !ids.includes(recipe.id)) continue;
    // Image.decode() 는 화면에 보이지 않는 탭에서 끝나지 않을 때가 있다: 받아서 바로 비트맵으로 푼다
    const load = async (path: string) => createImageBitmap(await (await fetch(`${import.meta.env.BASE_URL}${path}`)).blob());
    const img = await load(recipe.colored);
    const lineart = recipe.lineart ? await load(recipe.lineart) : null;
    // 선화가 있으면 선화의 크기와 비율을 따른다 (색칠본은 선화에 맞춰 늘여 그린다)
    const base = lineart ?? img;
    const k = LONG_SIDE / Math.max(base.width, base.height);
    const width = Math.round(base.width * k);
    const height = Math.round(base.height * k);
    const draw = (source: ImageBitmap) => {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, width, height);
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(source, 0, 0, width, height);
      return ctx.getImageData(0, 0, width, height).data;
    };
    let colored: Uint8ClampedArray | Uint8Array = draw(img);
    if (lineart) {
      // 색칠본을 선화에 맞춘 뒤 (크기·자리가 조금 다를 수 있다) 선화의 선을 검은 테두리로 겹친다
      const lines = toDarkness(draw(lineart));
      colored = inkOverColored(alignColored(lines, colored, width, height, LINE_THRESHOLD).colored, lines);
    }
    const started = performance.now();
    let result = buildFromColored(colored, width, height);
    if (recipe.cells && result.cells < recipe.cells) {
      // 칸 수 늘리기: 가장 넓은 칸부터 가운데를 가로질러 선을 긋고 처음부터 다시 만든다.
      // 선 하나에 칸이 꼭 하나씩 늘지는 않으므로 (작은 조각은 합쳐지고, 굽은 칸은 셋이 되기도 한다) 맞을 때까지 되풀이한다
      const base = colored;
      const cuts: Int32Array[] = [];
      const lineWidth = Math.max(3, Math.round((CUT_WIDTH * Math.max(width, height)) / LONG_SIDE));
      for (let round = 0; round < SPLIT_ROUNDS && result.cells !== recipe.cells; round++) {
        if (result.cells < recipe.cells) {
          const widest = [...result.painting.regions].sort((a, b) => b.pixels - a.pixels).slice(0, recipe.cells - result.cells);
          for (const region of widest) cuts.push(cutAcross(result.painting.seg.ids, width, height, region.id, lineWidth));
        } else {
          cuts.length = Math.max(0, cuts.length - (result.cells - recipe.cells));
        }
        result = buildFromColored(inkCuts(base, cuts), width, height);
      }
    }
    const seconds = Math.round((performance.now() - started) / 100) / 10;
    const target = options.save === false ? null : (options.saveAs ?? recipe.id);
    if (target) {
      const title = BUILTIN_PAINTINGS.find((p) => p.id === recipe.id)?.title ?? recipe.id;
      await savePackage(target, buildPackage({ id: target, title, ...result.painting }));
    }
    reports.push({ id: recipe.id, width, height, cells: result.cells, paints: result.paints, smallCells: result.smallCells, addedLineWidth: result.addedLineWidth, mismatch: result.mismatch, seconds, saved: target });
  }
  return reports;
}
