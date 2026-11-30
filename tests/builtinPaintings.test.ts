import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BUILTIN_PAINTINGS, PAINTING_LEVELS } from '../src/coloring/builtinPaintings';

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

  it('초급 · 중급 · 고급이 모두 있고, 고급이 칸이 가장 많다', () => {
    const regionsOf = (id: string) => (JSON.parse(readFileSync(join(dir(id), 'meta.json'), 'utf8')) as { regions: unknown[] }).regions.length;
    const most = PAINTING_LEVELS.map((level) => {
      const list = BUILTIN_PAINTINGS.filter((p) => p.level === level.id);
      expect([level.id, list.length > 0]).toEqual([level.id, true]);
      return Math.max(...list.map((p) => regionsOf(p.id)));
    });
    // 중급은 칸 수보다 색이 비슷한 칸(구름의 음영)이 많아 어렵다
    expect(most[2]).toBeGreaterThan(Math.max(most[0], most[1]));
  });
});
