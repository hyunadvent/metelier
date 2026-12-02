/**
 * 캐릭터 의상: 머리, 안경, 몸, 팔찌, 신발 다섯 칸. 칸마다 귀여운 의상 셋을 고를 수 있다.
 * 몸에는 처음부터 기본 원피스를 입고 있고, 나머지 칸은 비어 있다 (고르지 않으면 아무것도 쓰지 않는다).
 * 고른 의상은 화실 꾸밈(decor.outfit)에 남아 기기 사이에 같다.
 * 기본 원피스를 뺀 의상은 하나에 색칠 포인트 10점으로 산다 (산 것은 decor.unlocks 에 "outfit-<id>" 로 남는다).
 */
export const OUTFIT_SLOTS = ['head', 'glasses', 'body', 'bracelet', 'shoes'] as const;
export type OutfitSlot = (typeof OUTFIT_SLOTS)[number];

export const OUTFIT_SLOT_INFO: Record<OutfitSlot, { label: string; icon: string }> = {
  head: { label: '머리', icon: '🎀' },
  glasses: { label: '안경', icon: '👓' },
  body: { label: '몸', icon: '👗' },
  bracelet: { label: '팔찌', icon: '📿' },
  shoes: { label: '신발', icon: '👟' },
};

export interface OutfitItem {
  id: string;
  label: string;
  icon: string;
}

export const OUTFIT_ITEMS: Record<OutfitSlot, OutfitItem[]> = {
  head: [
    { id: 'ribbon', label: '큰 리본', icon: '🎀' },
    { id: 'flower-crown', label: '꽃 화관', icon: '🌼' },
    { id: 'beret', label: '화가 베레모', icon: '🎨' },
    { id: 'black-fedora', label: '블랙 중절모', icon: '🎩' },
    { id: 'santa-hat', label: '산타 모자', icon: '🎅' },
  ],
  glasses: [
    { id: 'round', label: '동그란 안경', icon: '👓' },
    { id: 'star', label: '별 선글라스', icon: '⭐' },
    { id: 'heart', label: '하트 선글라스', icon: '💗' },
    { id: 'black-shades', label: '블랙 선글라스', icon: '🕶️' },
    { id: 'santa-glasses', label: '산타 돋보기 안경', icon: '🧐' },
  ],
  body: [
    { id: 'apron', label: '기본 원피스', icon: '👗' },
    { id: 'raincoat', label: '노란 우비', icon: '🧥' },
    { id: 'sailor', label: '세일러복', icon: '⚓' },
    { id: 'strawberry', label: '딸기 원피스', icon: '🍓' },
    { id: 'black-tuxedo', label: '블랙 턱시도', icon: '🤵' },
    { id: 'overalls', label: '멜빵 청바지', icon: '👖' },
    { id: 'santa-suit', label: '산타 옷', icon: '🎁' },
  ],
  bracelet: [
    { id: 'pearl', label: '진주 팔찌', icon: '⚪' },
    { id: 'gold', label: '금팔찌', icon: '🟡' },
    { id: 'beads', label: '무지개 구슬 팔찌', icon: '🌈' },
    { id: 'black-leather', label: '블랙 가죽 팔찌', icon: '🖤' },
    { id: 'jingle-bells', label: '방울 팔찌', icon: '🔔' },
  ],
  shoes: [
    { id: 'mary-jane', label: '빨간 구두', icon: '👠' },
    { id: 'sneakers', label: '흰 운동화', icon: '👟' },
    { id: 'boots', label: '노란 장화', icon: '🥾' },
    { id: 'black-boots', label: '블랙 부츠', icon: '👢' },
    { id: 'santa-boots', label: '산타 부츠', icon: '🎄' },
  ],
};

/** 칸마다 입은 의상 (없으면 그 칸은 비어 있다. 몸은 없으면 기본 원피스) */
export type Outfit = Partial<Record<OutfitSlot, string>>;

export const DEFAULT_BODY = 'apron';

/** 저장된 값을 믿을 수 있는 의상으로 고친다 (모르는 의상은 뺀다, 기본 원피스는 적지 않는다) */
export function parseOutfit(raw: unknown): Outfit {
  if (typeof raw !== 'object' || raw === null) return {};
  const out: Outfit = {};
  for (const slot of OUTFIT_SLOTS) {
    const id = (raw as Record<string, unknown>)[slot];
    if (typeof id !== 'string' || !OUTFIT_ITEMS[slot].some((item) => item.id === id)) continue;
    if (slot === 'body' && id === DEFAULT_BODY) continue;
    out[slot] = id;
  }
  return out;
}

/** 그 칸에 입은 의상 */
export function wornItem(outfit: Outfit, slot: OutfitSlot): OutfitItem | null {
  const id = outfit[slot] ?? (slot === 'body' ? DEFAULT_BODY : undefined);
  return OUTFIT_ITEMS[slot].find((item) => item.id === id) ?? null;
}

/** 의상 하나의 값 (색칠 포인트) */
export const OUTFIT_COST = 10;

/** 산 의상을 화실 꾸밈의 unlocks 에 적는 이름 */
export type OutfitUnlockId = `outfit-${string}`;

export function outfitUnlockId(id: string): OutfitUnlockId {
  return `outfit-${id}`;
}

/** 사야 하는 의상 모두 (기본 원피스는 처음부터 있다) */
export const OUTFIT_UNLOCK_IDS: readonly OutfitUnlockId[] = OUTFIT_SLOTS.flatMap((slot) =>
  OUTFIT_ITEMS[slot].filter((item) => item.id !== DEFAULT_BODY).map((item) => outfitUnlockId(item.id)),
);

/** 이 의상을 가지고 있는가 */
export function ownsOutfit(id: string, unlocks: readonly string[]): boolean {
  return id === DEFAULT_BODY || unlocks.includes(outfitUnlockId(id));
}
