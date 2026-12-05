import { BUILTIN_PAINTINGS } from '../../coloring/builtinPaintings';
import { buildPackage, savePackage } from '../exportPainting';
import { buildFromColored } from './buildFromColored';
import { COLOR_RECIPES, LONG_SIDE } from './recipes';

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
    const img = await createImageBitmap(await (await fetch(`${import.meta.env.BASE_URL}${recipe.colored}`)).blob());
    const k = LONG_SIDE / Math.max(img.width, img.height);
    const width = Math.round(img.width * k);
    const height = Math.round(img.height * k);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, width, height);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, width, height);
    const started = performance.now();
    const result = buildFromColored(ctx.getImageData(0, 0, width, height).data, width, height);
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
