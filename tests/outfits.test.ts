import { describe, expect, it } from 'vitest';
import { OUTFIT_ITEMS, OUTFIT_SLOTS, parseOutfit, wornItem } from '../src/atelier3d/outfits';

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
