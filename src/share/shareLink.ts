import { BUILTIN_PAINTINGS } from '../coloring/builtinPaintings';
import { PAINTER_TYPES, type PainterCode } from '../coloring/painterTypes';

/**
 * 링크에 담는 화가 이름표. 안쪽에서 쓰는 네 글자 유형(MBTI 와 닮은)은 링크에도 드러내지 않는다:
 * 자기 MBTI 와 다르면 "엉터리" 로 보일 수 있어서다.
 */
const SLUG: Record<PainterCode, string> = {
  ISFJ: 'chardin',
  ISTJ: 'vermeer',
  INFJ: 'friedrich',
  INTJ: 'mondrian',
  ISTP: 'durer',
  ISFP: 'vangogh',
  INFP: 'chagall',
  INTP: 'davinci',
  ESTP: 'pollock',
  ESFP: 'warhol',
  ENFP: 'matisse',
  ENTP: 'picasso',
  ESTJ: 'david',
  ESFJ: 'bruegel',
  ENFJ: 'renoir',
  ENTJ: 'rubens',
};
const CODE_OF_SLUG = new Map(Object.entries(SLUG).map(([code, slug]) => [slug, code as PainterCode]));

/**
 * "나는 어떤 화가?" 결과를 담은 공유 링크.
 * 서버에 아무것도 올리지 않고, 결과(화가 이름표)와 그림 이름만 주소에 담는다. 로그인이 필요 없다.
 * 사진으로 만든 그림은 사적인 사진이므로 그림 이름을 담지 않는다 (받는 사람에게는 결과만 보인다).
 */
export interface SharedCard {
  code: PainterCode;
  /** 처음부터 들어 있는 그림이면 그 이름. 받는 사람에게 그 그림의 완성 예시를 보여 준다. */
  painting: string | null;
}

const isBuiltin = (id: string | null | undefined): id is string => !!id && BUILTIN_PAINTINGS.some((p) => p.id === id);

/** 공유할 주소. base 는 사이트 주소 (끝에 / 포함) */
export function buildShareUrl(base: string, code: PainterCode, paintingId: string | null): string {
  const url = new URL(base);
  url.search = '';
  url.hash = '';
  url.searchParams.set('card', SLUG[code]);
  if (isBuiltin(paintingId)) url.searchParams.set('p', paintingId);
  return url.toString();
}

/** 주소의 ?card=...&p=... 를 읽는다. 알 수 없는 값이면 null */
export function parseShare(search: string): SharedCard | null {
  const params = new URLSearchParams(search);
  const raw = params.get('card')?.toLowerCase();
  // 화가 이름표, 또는 예전 링크의 네 글자
  const code = raw ? (CODE_OF_SLUG.get(raw) ?? (raw.toUpperCase() in PAINTER_TYPES ? (raw.toUpperCase() as PainterCode) : null)) : null;
  if (!code) return null;
  const p = params.get('p');
  return { code, painting: isBuiltin(p) ? p : null };
}

/** 지금 사이트의 주소 (배포된 곳의 기본 경로까지) */
export function siteBase(): string {
  return new URL(import.meta.env.BASE_URL, location.origin).toString();
}

/** 공유할 때 함께 보내는 한 줄 */
export function shareText(code: PainterCode): string {
  const t = PAINTER_TYPES[code];
  return `🎨 나는 ${t.name}! 메틀리에에서 색칠하고 나는 어떤 화가인지 알아보세요`;
}
