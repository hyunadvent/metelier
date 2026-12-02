import { Application } from 'pixi.js';
import { pickEaselProgress } from '../atelier3d/easelPicture';
import { BUILTIN_PAINTINGS, builtinThumbnail, RETIRED_PAINTINGS } from '../coloring/builtinPaintings';
import { isPhotoPaintingId, loadPainting, type PaintingMeta } from '../coloring/painting';
import { cleanupRemovedPaintings } from '../storage/cleanupPaintings';
import { listProgress } from '../storage/db';

/**
 * 처음 들어올 때 미리 받아 두는 것들.
 * 예전에는 화실이 바로 열리는 대신, 그림 고르기나 색칠하기를 누른 뒤에야 큰 파일을 받기 시작해
 * 그때 한참 기다려야 했다. 기다림을 처음 한 번으로 모아 로딩 화면에서 끝낸다.
 */

/** 미리 받기 진행 상황 */
export interface BootProgress {
  /** 얼마나 했는지 (0~1) */
  ratio: number;
  /** 지금 하고 있는 일 (로딩 화면에 보여 준다) */
  label: string;
}

/** 이만큼 지나면 다 받지 못했어도 화실을 연다 (느리거나 막힌 네트워크에서 갇히지 않게). */
export const BOOT_TIMEOUT_MS = 12000;

/**
 * 진행 막대에서 섬네일이 차지하는 몫. 나머지는 그림 파일 몫이다.
 * 섬네일은 다 합쳐도 수백 KB 지만 그림 한 장은 몇 MB 라, 시간이 걸리는 쪽에 막대를 더 준다.
 */
const THUMB_SHARE = 0.25;

/**
 * 처음 열게 될 그림. 이 그림만 미리 받아 두면 "이어서 칠하기" 가 기다림 없이 열린다.
 * @param records 칠하던 그림들
 * @param launchPainting 주소로 바로 연 그림 (?painting=...). 있으면 그것이 먼저다.
 */
export function firstPaintingId(
  records: { paintingId: string; updatedAt: number }[],
  launchPainting: string | null = null,
): string {
  if (launchPainting) return launchPainting;
  // 이젤에 올라가는 그림과 같은 기준으로 고른다 (목록에서 뺀 그림은 올라가지 않는다)
  return pickEaselProgress(records, RETIRED_PAINTINGS) ?? BUILTIN_PAINTINGS[0].id;
}

/** 브라우저 캐시에 받아 둔다. 실패해도 그냥 넘어간다 (들어가는 것을 막지 않는다). */
async function warm(url: string): Promise<void> {
  try {
    const response = await fetch(url);
    await response.blob();
  } catch {
    // 못 받으면 쓸 때 다시 받는다
  }
}

/**
 * 파일들을 받으면서 전체 진행률(0~1)을 알려 준다.
 * 먼저 응답 머리를 모두 받아 전체 크기를 알아낸 뒤 몸통을 읽는다 (그래야 막대가 튀지 않는다).
 * 크기를 알려 주지 않는 서버에서는 다 받을 때까지 막대가 멈춰 있다.
 */
async function warmAllWithProgress(urls: string[], onRatio: (ratio: number) => void): Promise<void> {
  const responses = await Promise.all(urls.map((url) => fetch(url).catch(() => null)));
  const total = responses.reduce((sum, r) => sum + Number(r?.headers.get('content-length') ?? 0), 0);
  let received = 0;
  await Promise.all(
    responses.map(async (response) => {
      if (!response) return;
      try {
        if (!response.body) {
          await response.blob();
          return;
        }
        const reader = response.body.getReader();
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          received += value.byteLength;
          // 다 받아도 1 이 되지는 않게 (그림을 푸는 몫을 조금 남겨 둔다)
          if (total > 0) onRatio(Math.min(0.95, received / total));
        }
      } catch {
        // 못 받으면 쓸 때 다시 받는다
      }
    }),
  );
  onRatio(0.95);
}

/**
 * 색칠 화면이 쓰는 그림판(PIXI)을 미리 한 번 깨웠다 치운다.
 * 그림판은 처음 만들 때 그리기 조각(렌더러)을 따로 내려받고 그래픽 카드를 준비하는데,
 * 그 일을 색칠을 누른 뒤가 아니라 여기서 끝낸다.
 */
async function warmRenderer(): Promise<void> {
  try {
    const app = new Application();
    await app.init({ width: 1, height: 1, backgroundAlpha: 0, antialias: true });
    app.destroy(true);
  } catch {
    // 못 깨워도 색칠 화면에서 다시 만든다
  }
}

/** 그림 한 장에서 큰 파일들(칸 지도와 선화) 주소. 사진으로 만든 그림은 이 브라우저에 있으므로 받을 것이 없다. */
async function bigFilesOf(id: string): Promise<string[]> {
  if (isPhotoPaintingId(id)) return [];
  const baseUrl = `${import.meta.env.BASE_URL}paintings/${id}/`;
  try {
    const response = await fetch(`${baseUrl}meta.json`);
    if (!response.ok) return [];
    const meta = (await response.json()) as PaintingMeta;
    return [baseUrl + meta.files.regions, baseUrl + meta.files.lines];
  } catch {
    return [];
  }
}

/**
 * 화실을 열기 전에 미리 받는다: 그림 고르기의 섬네일, 그리고 처음 열게 될 그림.
 * 받는 동안 onProgress 로 알려 준다.
 */
export async function preloadForStart(
  launchPainting: string | null,
  onProgress: (progress: BootProgress) => void,
): Promise<void> {
  const thumbs = BUILTIN_PAINTINGS.map((p) => builtinThumbnail(p.id));
  let thumbsDone = 0;
  let paintingRatio = 0;
  let label = '그림 목록을 준비하고 있어요';
  const tick = () =>
    onProgress({
      ratio: Math.min(1, THUMB_SHARE * (thumbsDone / Math.max(1, thumbs.length)) + (1 - THUMB_SHARE) * paintingRatio),
      label,
    });

  tick();
  // 없어진 그림(다시 만들면서 지운 예전 그림)의 기록을 먼저 치운다. 이젤이 그런 그림을 고르지 않게.
  await cleanupRemovedPaintings().catch(() => null);
  await Promise.all(
    thumbs.map(async (url) => {
      await warm(url);
      thumbsDone++;
      tick();
    }),
  );

  const records = await listProgress().catch(() => []);
  const id = firstPaintingId(records, launchPainting);
  label = records.length > 0 ? '칠하던 그림을 준비하고 있어요' : '첫 그림을 준비하고 있어요';
  tick();

  // 큰 파일(칸 지도와 선화)을 받으면서 막대를 채운다
  await warmAllWithProgress(await bigFilesOf(id), (ratio) => {
    paintingRatio = ratio;
    tick();
  });

  try {
    // 받아 둔 파일에서 바로 풀린다. 색칠 화면은 이것을 그대로 쓴다.
    await loadPainting(id);
  } catch {
    // 그림을 못 받아도 들어는 간다 (색칠 화면이 다시 받으며 알려 준다)
  }
  label = '붓과 종이를 꺼내고 있어요';
  tick();
  await warmRenderer();
  paintingRatio = 1;
  label = '다 됐어요';
  tick();
}
