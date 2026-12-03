import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BUILTIN_PAINTINGS, levelFor } from '../src/coloring/builtinPaintings';

const dir = (id: string) => join(__dirname, '..', 'public', 'paintings', id);

describe('처음부터 들어 있는 그림', () => {
  it('그림마다 패키지 파일이 모두 있고, 제목과 ID 가 맞다', () => {
    for (const p of BUILTIN_PAINTINGS) {
      for (const file of ['meta.json', 'regions.png', 'lines.png', 'reference.png']) expect([p.id, file, existsSync(join(dir(p.id), file))]).toEqual([p.id, file, true]);
      const meta = JSON.parse(readFileSync(join(dir(p.id), 'meta.json'), 'utf8')) as { id: string; title: string; regions: unknown[]; palette: unknown[] };
      expect(meta.id).toBe(p.id);
      expect(meta.title).toBe(p.title);
      expect(meta.regions.length).toBeGreaterThan(0);
    }
  });

  it('적어 둔 칸 수가 패키지와 같고, 난이도는 그 칸 수로 정해진다', () => {
    const regionsOf = (id: string) => (JSON.parse(readFileSync(join(dir(id), 'meta.json'), 'utf8')) as { regions: unknown[] }).regions.length;
    for (const p of BUILTIN_PAINTINGS) {
      expect([p.id, p.cells]).toEqual([p.id, regionsOf(p.id)]);
      expect([p.id, p.level]).toEqual([p.id, levelFor(p.cells)]);
    }
    // 들어오자마자 칠할 수 있게 초급은 늘 한 장 이상 (가운데 난이도는 비어 있을 수 있다)
    expect(BUILTIN_PAINTINGS.some((p) => p.level === 'easy')).toBe(true);
  });

  it('칸 수로 난이도를 가른다: 100 이하 초급, 300 이하 중급, 500 이하 고급, 그 위는 전문가', () => {
    expect([levelFor(1), levelFor(100), levelFor(101), levelFor(300), levelFor(301), levelFor(500), levelFor(501), levelFor(5000)])
      .toEqual(['easy', 'easy', 'normal', 'normal', 'hard', 'hard', 'expert', 'expert']);
  });
});
