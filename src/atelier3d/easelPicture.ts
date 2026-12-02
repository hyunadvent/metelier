import * as THREE from 'three';
import { loadPaintingLook } from '../coloring/painting';
import { RETIRED_PAINTINGS } from '../coloring/builtinPaintings';
import { loadPickedPainting } from '../coloring/settings';
import { listProgress, type ProgressRecord } from '../storage/db';
import { unpackPixels } from '../storage/pixelStore';

/** 이젤에 올려 둘 그림: 칠하던 그림을 그때까지 칠한 모습으로 */
export interface EaselPicture {
  paintingId: string;
  texture: THREE.Texture;
  aspect: number;
}

/** 이젤의 캔버스는 멀리서 보므로 이 크기로 줄여 그린다. */
const MAX_SIZE = 1024;

/**
 * 이젤에 올릴 그림을 고른다: 마지막으로 칠한 그림 (다 칠한 것도).
 * 다만 그림 벽에 건 그림은 이젤에서 내려간 것으로 보고, 그다음으로 최근에 칠한 그림을 올린다.
 * @param hung 그림 벽에 걸린 그림들
 */
export function pickEaselProgress(
  records: Pick<ProgressRecord, 'paintingId' | 'updatedAt'>[],
  hung: ReadonlySet<string> = new Set(),
): string | null {
  let best: (typeof records)[number] | null = null;
  for (const r of records) if (!hung.has(r.paintingId) && (!best || r.updatedAt > best.updatedAt)) best = r;
  return best?.paintingId ?? null;
}

/**
 * 이젤에 올릴 그림: 마지막으로 고른 그림을 먼저 올린다 (아직 한 번도 칠하지 않았어도).
 * 고른 그림이 없거나 벽에 걸렸으면, 마지막으로 칠한 그림을 올린다.
 * @param picked 마지막으로 고른 그림 (없으면 null)
 * @param hung 그림 벽에 걸린 그림들 (이젤에서 내려간 것으로 본다)
 */
export function pickEaselPainting(
  picked: string | null,
  records: Pick<ProgressRecord, 'paintingId' | 'updatedAt'>[],
  hung: ReadonlySet<string> = new Set(),
): string | null {
  if (picked && !hung.has(picked)) return picked;
  return pickEaselProgress(records, hung);
}

/**
 * 이젤에 올릴 그림을 만든다: 마지막으로 고른 그림을, 그때까지 칠한 모습으로.
 * 아직 한 번도 칠하지 않은 그림이면 빈 선화만 올린다. 올릴 그림이 없으면 null
 */
export async function loadEaselPicture(hung: ReadonlySet<string> = new Set()): Promise<EaselPicture | null> {
  const records = await listProgress();
  // 더는 고를 수 없게 뺀 그림은 이젤에 올리지 않는다
  const skip = new Set([...hung, ...RETIRED_PAINTINGS]);
  // 마지막으로 고른 그림을 먼저, 그 그림이 사라졌으면(사진으로 만든 그림을 지운 경우 등) 마지막으로 칠한 그림을
  const candidates = [...new Set([pickEaselPainting(loadPickedPainting(), records, skip), pickEaselProgress(records, skip)])];
  let paintingId: string | null = null;
  let look: Awaited<ReturnType<typeof loadPaintingLook>> = null;
  for (const id of candidates) {
    if (!id) continue;
    look = await loadPaintingLook(id);
    if (look) {
      paintingId = id;
      break;
    }
  }
  if (!paintingId || !look) return null;

  // 칠한 것 (칠하지 않은 곳은 투명). 아직 칠한 적이 없으면 없다.
  const record = records.find((r) => r.paintingId === paintingId);
  const sameSize = record && look.width === record.width && look.height === record.height;
  const pixels = sameSize ? await unpackPixels(record) : null;
  let full: HTMLCanvasElement | null = null;
  if (pixels && pixels.length === look.width * look.height * 4) {
    full = document.createElement('canvas');
    full.width = look.width;
    full.height = look.height;
    full.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(pixels), look.width, look.height), 0, 0);
  }

  // 종이 → 칠한 것 → 선화 (작품을 만들 때와 같은 차례)
  const scale = Math.min(1, MAX_SIZE / Math.max(look.width, look.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(look.width * scale));
  canvas.height = Math.max(1, Math.round(look.height * scale));
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  ctx.fillStyle = '#fffdf8';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  if (full) ctx.drawImage(full, 0, 0, canvas.width, canvas.height);
  const lines = await createImageBitmap(await (await fetch(look.linesUrl)).blob());
  ctx.drawImage(lines, 0, 0, canvas.width, canvas.height);
  lines.close();

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return { paintingId, texture, aspect: look.width / look.height };
}
