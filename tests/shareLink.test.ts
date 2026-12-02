import { describe, expect, it } from 'vitest';
import { buildShareUrl, parseShare, shareText } from '../src/share/shareLink';

const BASE = 'https://hyunadvent.github.io/metelier/';

describe('공유 링크', () => {
  it('결과와 그림 이름을 주소에 담고 다시 읽는다', () => {
    const url = buildShareUrl(BASE, 'INFJ', 'sunny-kitten');
    // 링크에는 네 글자 유형 대신 화가 이름표가 들어간다
    expect(url).toBe('https://hyunadvent.github.io/metelier/?card=friedrich&p=sunny-kitten');
    expect(parseShare(new URL(url).search)).toEqual({ code: 'INFJ', painting: 'sunny-kitten' });
  });

  it('사진으로 만든 그림은 그림 이름을 담지 않는다', () => {
    const url = buildShareUrl(BASE, 'ENFP', 'photo-abc123');
    expect(url).toBe('https://hyunadvent.github.io/metelier/?card=matisse');
    expect(parseShare('?card=matisse&p=photo-abc123')).toEqual({ code: 'ENFP', painting: null });
  });

  it('모르는 유형이나 이상한 값은 무시한다', () => {
    expect(parseShare('?card=ABCD')).toBeNull();
    expect(parseShare('?painting=hill-house')).toBeNull();
    // 예전 링크(네 글자)도 읽는다
    expect(parseShare('?card=infj')).toEqual({ code: 'INFJ', painting: null });
  });

  it('함께 보내는 문구에 유형 이름이 들어간다', () => {
    expect(shareText('INFJ')).toContain('19세기 낭만주의 화가');
    expect(shareText('INFJ')).not.toMatch(/INFJ/);
  });
});

describe('앱 안의 브라우저', () => {
  it('카카오톡 안의 브라우저를 알아본다', async () => {
    const { isInAppBrowser } = await import('../src/share/ShareButtons');
    expect(isInAppBrowser('Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36 KAKAOTALK 10.4.5')).toBe(true);
    expect(isInAppBrowser('Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36')).toBe(false);
  });
});
