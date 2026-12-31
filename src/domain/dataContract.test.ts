import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DiscipleStatusNames } from '@/types/disciple';
import type { DiscipleStatus } from '@/types/disciple';
import { RESIDENCE_TYPES_WITH_CAVE } from '@/types/building';
import {
  ADULT_AGE,
  RESIDENCE_STATUS_MAP,
  RESIDENCE_TIER_ORDER,
  requiredResidenceTypeOf,
} from '@/utils/gameLogic';
import { RELATION_ADULT_AGE } from '@/domain/discipleRelations';

/**
 * 数据契约守卫（docs/DATA_CONTRACT_STANDARD.md）。
 * 只钉"能用断言表达"的契约：同一事实只能有一个主人；闭集映射必须全键。
 * 这里的每一条都对应过一个真实 bug（漏键 / 双份常量 / 手抄数组）。
 */

const SRC_ROOT = join(process.cwd(), 'src');

function collectSources(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      collectSources(full, out);
    } else if (/\.(ts|tsx)$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

const SOURCE_FILES = collectSources(SRC_ROOT).map(full => ({
  file: full.replace(/\\/g, '/'),
  content: readFileSync(full, 'utf8'),
}));

describe('数据契约：身份 → 居所闭集全键', () => {
  it('每一种弟子身份都能得到合法居所类型，映射表与身份表键完全一致', () => {
    const statuses = Object.keys(DiscipleStatusNames) as DiscipleStatus[];
    expect(statuses.length).toBe(6);
    expect(Object.keys(RESIDENCE_STATUS_MAP).sort()).toEqual([...statuses].sort());

    for (const status of statuses) {
      const type = requiredResidenceTypeOf(status);
      expect(RESIDENCE_TYPES_WITH_CAVE, `身份 ${status} 的居所类型不在居所集合内`).toContain(type);
      expect(RESIDENCE_TIER_ORDER, `身份 ${status} 的居所类型不在层级顺序内`).toContain(type);
    }
    expect(RESIDENCE_TIER_ORDER).toEqual(['outer_residence', 'inner_residence', 'core_residence', 'cave_mansion']);
  });
});

describe('数据契约：成年年龄单一主人', () => {
  it('人情往来的成年年龄直接引用 ADULT_AGE，不再另写字面量', () => {
    expect(RELATION_ADULT_AGE).toBe(ADULT_AGE);
  });

  it('全仓只允许一处把成年年龄写成数字字面量', () => {
    const hits = SOURCE_FILES.flatMap(({ file, content }) => {
      const matches = content.match(/(?:export\s+)?const\s+\w*ADULT_AGE\s*=\s*\d+/g) ?? [];
      return matches.map(m => `${file}: ${m}`);
    });
    expect(hits, '成年年龄出现了多份数字字面量定义，请引用唯一常量').toHaveLength(1);
    expect(hits[0]).toContain('ADULT_AGE = 16');
  });
});

describe('数据契约：居所类型数组单一主人', () => {
  it('除唯一常量定义处外，不再手写居所类型数组', () => {
    const hits = SOURCE_FILES.filter(
      ({ file, content }) =>
        !file.endsWith('src/types/building.ts') &&
        !file.endsWith('src/utils/gameLogic.ts') &&
        /'outer_residence',\s*'inner_residence'/.test(content),
    );
    expect(hits.map(h => h.file), '发现手写的居所类型数组，请改用 RESIDENCE_TYPES_WITH_CAVE / RESIDENCE_TIER_ORDER').toEqual([]);
  });
});
