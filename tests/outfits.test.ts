import { describe, expect, it } from 'vitest';
import { DEFAULT_BODY, OUTFIT_ITEMS, OUTFIT_SLOTS, OUTFIT_UNLOCK_IDS, outfitUnlockId, ownsOutfit, parseOutfit, wornItem } from '../src/atelier3d/outfits';
import { exhibitExpandedOf, normalizeDecor } from '../src/atelier3d/decor';
import { summarizePoints, UNLOCK_COST } from '../src/progress/points';

describe('캐릭터 의상', () => {
  it('머리·안경·팔찌·신발 칸마다 의상이 다섯, 몸은 기본 원피스까지 일곱', () => {
    for (const slot of OUTFIT_SLOTS) expect(OUTFIT_ITEMS[slot].length).toBe(slot === 'body' ? 7 : 5);
    // 산타 복장은 칸마다 하나씩
    for (const slot of OUTFIT_SLOTS) expect(OUTFIT_ITEMS[slot].some((item) => item.id.startsWith('santa') || item.id === 'jingle-bells')).toBe(true);
  });

  it('처음에는 몸에 기본 원피스만 입고 나머지 칸은 비어 있다', () => {
    expect(wornItem({}, 'body')?.id).toBe('apron');
    expect(wornItem({}, 'head')).toBeNull();
  });

  it('모르는 의상과 기본 원피스는 저장하지 않는다', () => {
    expect(parseOutfit({ head: 'ribbon', glasses: 'nope', body: 'apron', shoes: 'boots' })).toEqual({ head: 'ribbon', shoes: 'boots' });
    expect(parseOutfit(null)).toEqual({});
  });
});

describe('의상 값', () => {
  it('기본 원피스를 뺀 의상은 모두 10포인트로 산다', () => {
    const all = OUTFIT_SLOTS.flatMap((slot) => OUTFIT_ITEMS[slot]).filter((item) => item.id !== DEFAULT_BODY);
    expect(OUTFIT_UNLOCK_IDS).toHaveLength(all.length);
    for (const id of OUTFIT_UNLOCK_IDS) expect(UNLOCK_COST[id]).toBe(10);
    expect(ownsOutfit(DEFAULT_BODY, [])).toBe(true);
    expect(ownsOutfit('ribbon', [])).toBe(false);
    expect(ownsOutfit('ribbon', [outfitUnlockId('ribbon')])).toBe(true);
  });

  it('산 의상은 꾸밈에 남고 포인트에서 빠진다', () => {
    const decor = normalizeDecor({ version: 1, unlocks: ['outfit-ribbon', 'outfit-nope', 'brush-good'] });
    expect(decor.unlocks).toEqual(['brush-good', 'outfit-ribbon']);
    expect(summarizePoints({}, decor.unlocks).spent).toBe(20);
  });
});

describe('전시관 크기', () => {
  it('확장을 샀어도 줄여 두면 처음 크기', () => {
    expect(exhibitExpandedOf({ unlocks: ['exhibit-expand'] })).toBe(true);
    expect(exhibitExpandedOf(normalizeDecor({ version: 1, unlocks: ['exhibit-expand'], exhibitSmall: true }))).toBe(false);
    expect(exhibitExpandedOf({})).toBe(false);
    expect(UNLOCK_COST['exhibit-expand']).toBe(100);
  });
});

describe('덤 포인트', () => {
  it('DB 에 넣은 덤 포인트를 읽고, 이상한 값은 버린다', () => {
    expect(normalizeDecor({ version: 1, bonusPoints: 300 }).bonusPoints).toBe(300);
    expect(normalizeDecor({ version: 1, bonusPoints: -5 }).bonusPoints).toBeUndefined();
    expect(normalizeDecor({ version: 1, bonusPoints: '300' }).bonusPoints).toBeUndefined();
  });
});
