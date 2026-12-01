import { afterEach, describe, expect, it } from 'vitest';
import { closeTopPopup, openPopupCount, registerPopup } from '../src/app/popups';

describe('뒤로 가기로 팝업 닫기', () => {
  const cleanup: (() => void)[] = [];
  const open = (close: () => void) => {
    const off = registerPopup(close);
    cleanup.push(off);
    return off;
  };

  afterEach(() => {
    while (cleanup.length) cleanup.pop()!();
  });

  it('떠 있는 팝업이 없으면 닫지 않는다', () => {
    expect(openPopupCount()).toBe(0);
    expect(closeTopPopup()).toBe(false);
  });

  it('나중에 연 팝업부터 닫는다', () => {
    const closed: string[] = [];
    open(() => closed.push('첫째'));
    open(() => closed.push('둘째'));
    expect(openPopupCount()).toBe(2);
    expect(closeTopPopup()).toBe(true);
    expect(closed).toEqual(['둘째']);
  });

  it('닫힌 팝업은 등록에서 빠진다', () => {
    const off = open(() => {});
    expect(openPopupCount()).toBe(1);
    off();
    expect(openPopupCount()).toBe(0);
    expect(closeTopPopup()).toBe(false);
  });
});
