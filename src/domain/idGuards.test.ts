import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { newId } from '@/utils/random';

/**
 * 阶段 5c「ID 规范」守卫：
 * 1) 运行时实体 ID 统一走 newId(prefix)（random.ts 唯一出口，内部 generateId 不再导出，tsc 兜底）；
 * 2) 业务代码不得再用 Date.now() / 手拼随机串生成实体 ID（时间戳字段 timestamp 不在此列）；
 * 3) newId 形如 `<prefix>:<随机>`，且同前缀连续调用不重复。
 */

const SRC_ROOT = join(process.cwd(), 'src');

function collectSources(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) collectSources(full, out);
    else if (/\.(ts|tsx)$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name)) out.push(full);
  }
  return out;
}

const SOURCE_FILES = collectSources(SRC_ROOT).map(full => {
  const file = full.replace(/\\/g, '/');
  return { rel: file.slice(file.indexOf('/src/') + 5), content: readFileSync(full, 'utf8') };
});

describe('5c ID 规范守卫', () => {
  it('newId(prefix) 产出 `<prefix>:<随机>` 且连续调用不重复', () => {
    const ids = Array.from({ length: 20 }, () => newId('trial'));
    for (const id of ids) expect(id).toMatch(/^trial:[a-z0-9]{1,9}$/);
    expect(new Set(ids).size).toBe(ids.length);
    expect(newId(`facility:blueprint-1`)).toMatch(/^facility:blueprint-1:[a-z0-9]{1,9}$/);
  });

  it('业务代码不得直接用 generateId()：唯一出现处是 random.ts 的 newId 定义', () => {
    const offenders = SOURCE_FILES
      .filter(f => f.rel !== 'utils/random.ts')
      .filter(f => /\bgenerateId\s*\(/.test(f.content))
      .map(f => f.rel);
    expect(offenders).toEqual([]);
  });

  it('generateId 不再导出（tsc 兜底：只有 random.ts 能用它）', () => {
    const randomSource = SOURCE_FILES.find(f => f.rel === 'utils/random.ts')?.content ?? '';
    expect(randomSource).toContain('export function newId(prefix: string)');
    expect(/export\s+(function|const)\s+generateId\b/.test(randomSource)).toBe(false);
  });

  it('业务代码不得用 Date.now() 手拼实体 ID（时间戳字段 timestamp 不在此列）', () => {
    const offenders: string[] = [];
    for (const file of SOURCE_FILES) {
      if (file.rel === 'utils/random.ts') continue;
      file.content.split('\n').forEach((line, idx) => {
        if (!/Date\.now\(\)/.test(line)) return;
        const isIdLine = /\b(id|Id)\s*[:=]/.test(line) || /(Id|id)\s*\+?\s*`/.test(line);
        if (isIdLine) offenders.push(`${file.rel}:${idx + 1}: ${line.trim()}`);
      });
    }
    expect(offenders).toEqual([]);
  });

  it('SectMapPanel 不再出现道路/设施/装饰的 ID 拼接（阶段 11 去空间化），建造走唯一入口', () => {
    const map = SOURCE_FILES.find(f => f.rel === 'components/SectMapPanel.tsx')?.content ?? '';
    const store = SOURCE_FILES.find(f => f.rel === 'store/gameStore.ts')?.content ?? '';
    expect(map.includes('Date.now()')).toBe(false);
    expect(map).not.toContain("newId('road')");
    expect(map).not.toContain('newId(`facility:');
    expect(map).toContain('constructBuilding');
    // 装饰系统已随空间规划一并移除
    expect(store).not.toContain('newId(`decor:');
    expect(store).toContain('constructBuilding: input =>');
  });
});
