import { describe, expect, it } from 'vitest';
import { safeFileName } from '../src/share/shareActions';

describe('내려받을 파일 이름', () => {
  it('파일 이름에 쓸 수 없는 글자는 빼고, 비면 대신할 이름을 쓴다', () => {
    expect(safeFileName('귀여운 토끼')).toBe('귀여운 토끼');
    expect(safeFileName('a/b:c*d?"e<f>g|h\\i')).toBe('abcdefghi');
    expect(safeFileName('  ')).toBe('metelier');
    expect(safeFileName('줄\n바꿈')).toBe('줄바꿈');
  });
});
