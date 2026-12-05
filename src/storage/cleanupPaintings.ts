import { BUILTIN_PICTURES, DEFAULT_DECOR, loadDecor, PICTURE_SLOTS, saveDecor, type AtelierDecor } from '../atelier3d/decor';
import { BUILTIN_PAINTINGS, RETIRED_PAINTINGS } from '../coloring/builtinPaintings';
import { isPhotoPaintingId } from '../coloring/painting';
import { clearPickedPainting, loadPickedPainting } from '../coloring/settings';
import { deleteGalleryItem, deleteProgress, listGalleryIds, listProgressIds } from './db';

/**
 * 없어진 그림의 기록을 계정에서 지운다.
 *
 * 그림을 다시 만들 때 예전 그림 파일을 지우면, 그 그림을 칠하던 기록과 완성작이 계정에 남는다.
 * 그림 파일이 없으니 열 수도, 벽에 제대로 보일 수도 없다. 그래서 들어올 때와 동기화할 때
 * 그런 기록을 찾아 지운다. 지운 기록(tombstone)으로 남으므로 서버와 다른 기기에서도 함께 지워진다.
 *
 * 사진으로 만든 그림은 파일이 이 브라우저 안에 있으므로 없어진 그림이 아니다.
 */

/** 지금 있는 그림들 (고르는 창의 그림과, 목록에서만 뺀 그림) */
const KNOWN: ReadonlySet<string> = new Set([...BUILTIN_PAINTINGS.map((p) => p.id), ...RETIRED_PAINTINGS]);

/** 아직 그림 파일이 있는가 */
export function paintingExists(id: string, known: ReadonlySet<string> = KNOWN): boolean {
  return isPhotoPaintingId(id) || known.has(id);
}

/** 없어진 그림의 이름표만 (같은 것은 한 번만) */
export function removedPaintingIds(ids: Iterable<string>, known: ReadonlySet<string> = KNOWN): string[] {
  const out = new Set<string>();
  for (const id of ids) if (!paintingExists(id, known)) out.add(id);
  return [...out];
}

/** 없어진 그림을 가리키는 액자 자리를 처음 그림으로 되돌린다 */
function pictureFor(slot: (typeof PICTURE_SLOTS)[number], known: ReadonlySet<string>) {
  const fallback = DEFAULT_DECOR.pictures[slot];
  if (fallback.kind === 'painting' && !paintingExists(fallback.paintingId, known)) {
    return { kind: 'builtin', id: BUILTIN_PICTURES[0] } as const;
  }
  return fallback;
}

/**
 * 꾸밈에서 없어진 그림을 뺀다 (벽에 건 작품, 전시관 작품, 액자에 끼운 그림, 포인트 횟수, 숨결).
 * @returns 뺀 것이 있으면 새 꾸밈, 없으면 null
 */
export function decorWithoutRemoved(decor: AtelierDecor, known: ReadonlySet<string> = KNOWN): AtelierDecor | null {
  let changed = false;
  const keep = (picture: { paintingId: string }) => {
    if (paintingExists(picture.paintingId, known)) return true;
    changed = true;
    return false;
  };
  const wall = decor.wall.filter(keep);
  const exhibit = decor.exhibit?.filter(keep);
  const pictures = { ...decor.pictures };
  for (const slot of PICTURE_SLOTS) {
    const picture = pictures[slot];
    if (picture.kind === 'painting' && !paintingExists(picture.paintingId, known)) {
      pictures[slot] = pictureFor(slot, known);
      changed = true;
    }
  }
  // 포인트를 받은 횟수도 지운다 (완성작을 지우면 그 포인트도 없어지므로 함께 맞춘다)
  const earned = Object.fromEntries(Object.entries(decor.earned ?? {}).filter(([id]) => paintingExists(id, known)));
  if (Object.keys(earned).length !== Object.keys(decor.earned ?? {}).length) changed = true;
  // 숨결을 불어넣은 기록도 지운다
  const alive = (decor.alive ?? []).filter((id) => paintingExists(id, known));
  if (alive.length !== (decor.alive ?? []).length) changed = true;
  if (!changed) return null;
  const next: AtelierDecor = { ...decor, pictures, wall };
  if (Object.keys(earned).length > 0) next.earned = earned;
  else delete next.earned;
  if (alive.length > 0) next.alive = alive;
  else delete next.alive;
  if (exhibit && exhibit.length > 0) next.exhibit = exhibit;
  else delete next.exhibit;
  return next;
}

export interface CleanupResult {
  /** 지운 "칠하던 그림" 의 이름표 */
  progress: string[];
  /** 지운 완성작의 이름표 */
  gallery: string[];
  /** 꾸밈에서도 뺐는가 */
  decor: boolean;
  /** 이젤에 올려 둔 그림을 내렸는가 */
  picked: boolean;
}

/** 없어진 그림의 기록을 모두 지운다. 지울 것이 없으면 아무것도 쓰지 않는다. */
export async function cleanupRemovedPaintings(known: ReadonlySet<string> = KNOWN): Promise<CleanupResult> {
  const [progressIds, galleryIds] = await Promise.all([
    listProgressIds().catch(() => [] as string[]),
    listGalleryIds().catch(() => [] as string[]),
  ]);
  const progress = removedPaintingIds(progressIds, known);
  const gallery = removedPaintingIds(galleryIds, known);
  for (const id of progress) await deleteProgress(id);
  for (const id of gallery) await deleteGalleryItem(id);

  let decor = false;
  try {
    const next = decorWithoutRemoved(loadDecor(), known);
    if (next) {
      saveDecor(next);
      decor = true;
    }
  } catch {
    // 꾸밈을 읽거나 쓸 수 없는 환경이면 그냥 넘어간다
  }

  let picked = false;
  const pick = loadPickedPainting();
  if (pick && !paintingExists(pick, known)) {
    clearPickedPainting();
    picked = true;
  }
  return { progress, gallery, decor, picked };
}
