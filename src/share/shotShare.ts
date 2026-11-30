import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * 화실 스크린샷 공유.
 * 찍은 사진을 공개 저장소(metelier-shots)에 맞히기 어려운 이름으로 올리고, 그 이름을 ?shot=... 링크에 담는다.
 * 링크를 받은 사람은 로그인하지 않아도 사진을 본다. 올리는 것은 로그인한 사람만 한다 (supabase/schema.sql).
 */
export const SHOT_BUCKET = 'metelier-shots';

const SHOT_ID = /^[a-z0-9]{20}$/;
const ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';

/** 맞히기 어려운 사진 이름 (20글자: 36^20) */
export function newShotId(random: (n: number) => Uint8Array = (n) => crypto.getRandomValues(new Uint8Array(n))): string {
  const bytes = random(20);
  let id = '';
  // 256 을 36 으로 나눈 나머지라 앞 글자가 아주 조금 더 자주 나오지만, 맞히기 어려운 데는 지장이 없다
  for (let i = 0; i < 20; i++) id += ALPHABET[bytes[i] % 36];
  return id;
}

export function isShotId(id: string | null | undefined): id is string {
  return !!id && SHOT_ID.test(id);
}

/** 공유할 주소. base 는 사이트 주소 (끝에 / 포함) */
export function buildShotUrl(base: string, id: string): string {
  const url = new URL(base);
  url.search = '';
  url.hash = '';
  url.searchParams.set('shot', id);
  return url.toString();
}

/** 주소의 ?shot=... 를 읽는다. 알 수 없는 값이면 null */
export function parseShot(search: string): string | null {
  const id = new URLSearchParams(search).get('shot');
  return isShotId(id) ? id : null;
}

/** 사진을 올리고 그 이름을 돌려준다 (로그인해 있어야 한다) */
export async function uploadShot(client: SupabaseClient, image: Blob): Promise<string> {
  const id = newShotId();
  const { error } = await client.storage.from(SHOT_BUCKET).upload(`${id}.jpg`, image, { contentType: 'image/jpeg', upsert: false });
  if (error) throw error;
  return id;
}

/** 올린 사진의 공개 주소 */
export function shotImageUrl(client: SupabaseClient, id: string): string {
  return client.storage.from(SHOT_BUCKET).getPublicUrl(`${id}.jpg`).data.publicUrl;
}

/** 공유할 때 함께 보내는 한 줄 */
export const SHOT_TEXT = '🐰 내 화실을 구경해 보세요! 메틀리에에서 색칠하고 화실을 꾸며요';
