import { describe, expect, it } from 'vitest';
import { buildShotUrl, isShotId, newShotId, parseShot } from '../src/share/shotShare';

describe('화실 스크린샷 공유 링크', () => {
  it('사진 이름은 20글자 영소문자·숫자이고, 매번 다르다', () => {
    const a = newShotId();
    const b = newShotId();
    expect(isShotId(a)).toBe(true);
    expect(a).not.toBe(b);
    expect(newShotId((n) => new Uint8Array(n).fill(37))).toBe('b'.repeat(20));
  });

  it('링크에 사진 이름을 담고 다시 읽는다', () => {
    const id = 'abcdefghij0123456789';
    const url = buildShotUrl('https://hyunadvent.github.io/metelier/?card=x#y', id);
    expect(url).toBe(`https://hyunadvent.github.io/metelier/?shot=${id}`);
    expect(parseShot(new URL(url).search)).toBe(id);
  });

  it('알 수 없는 사진 이름은 읽지 않는다 (다른 경로로 새지 않게)', () => {
    expect(parseShot('')).toBeNull();
    expect(parseShot('?shot=../secret')).toBeNull();
    expect(parseShot('?shot=ABCDEFGHIJ0123456789')).toBeNull();
    expect(parseShot('?shot=short')).toBeNull();
  });
});
