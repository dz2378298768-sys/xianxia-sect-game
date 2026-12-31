import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PILL_CONFIGS } from '@/data/pills';
import { RealmOrder } from '@/types/disciple';

/**
 * 阶段 3「认人」守卫：
 * 1) 业务代码（非测试）不得再访问旧关系字段（.master / .friends / .daoPartner / .rival / .parents），
 *    旧字段只允许出现在读档规整层 discipleMigration.ts；
 * 2) Disciple 类型的关系字段必须是 ID 命名（masterId / friendIds / daoPartnerId / rivalId / parentIds）；
 * 3) 政务投影不再按姓名反查角色（buildDiscipleNameIndex / nameToId 绝迹）；
 * 4) 弱类型收口：丹药 targetRealm 为 Realm 且配置值合法；建筑/区域解锁条件 sectLevel 为 SectLevel。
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

const SOURCE_FILES = collectSources(SRC_ROOT).map(full => {
  const file = full.replace(/\\/g, '/');
  return { file, rel: file.slice(file.indexOf('/src/') + 1), content: readFileSync(full, 'utf8') };
});

const readSource = (suffix: string) => SOURCE_FILES.find(f => f.rel === suffix)?.content ?? '';

/** 唯一允许读取旧关系字段名的规整层。 */
const LEGACY_RELATION_WHITELIST = ['src/domain/discipleMigration.ts'];

describe('阶段 3 守卫：人物关系一律按 ID 认人', () => {
  it('业务代码不得再访问旧关系字段（.master / .friends / .daoPartner / .rival / .parents）', () => {
    const offenders: string[] = [];
    const pattern = /\.(master|friends|daoPartner|rival|parents)\b/;
    for (const { rel, content } of SOURCE_FILES) {
      if (LEGACY_RELATION_WHITELIST.includes(rel)) continue;
      const lines = content.split(/\r?\n/);
      lines.forEach((line, i) => {
        if (pattern.test(line)) offenders.push(`${rel}:${i + 1}: ${line.trim()}`);
      });
    }
    expect(offenders).toEqual([]);
  });

  it('Disciple 类型只暴露 ID 关系字段，不再有姓名关系字段', () => {
    const typeSrc = readSource('src/types/disciple.ts');
    expect(typeSrc).toMatch(/masterId:\s*string\s*\|\s*null;/);
    expect(typeSrc).toMatch(/friendIds:\s*string\[\];/);
    expect(typeSrc).toMatch(/daoPartnerId:\s*string\s*\|\s*null;/);
    expect(typeSrc).toMatch(/rivalId:\s*string\s*\|\s*null;/);
    expect(typeSrc).toMatch(/parentIds\?:\s*string\[\];/);
    expect(typeSrc).not.toMatch(/^\s*master:\s*string\s*\|\s*null;/m);
    expect(typeSrc).not.toMatch(/^\s*friends:\s*string\[\];/m);
  });

  it('政务投影与业务代码不再按姓名反查角色（buildDiscipleNameIndex / nameToId 绝迹）', () => {
    const all = SOURCE_FILES.map(f => f.content).join('\n');
    expect(all).not.toContain('buildDiscipleNameIndex');
    expect(readSource('src/domain/reform/characters.ts')).not.toMatch(/\bnameToId\b/);
  });

  it('读档规整层是唯一出现旧字段名的地方，且把全部五个旧字段剥离', () => {
    const migration = readSource('src/domain/discipleMigration.ts');
    for (const legacy of ['master', 'friends', 'daoPartner', 'rival', 'parents']) {
      expect(migration).toContain(`delete next.${legacy};`);
    }
  });
});

describe('阶段 3 守卫：弱类型收口', () => {
  it('丹药 targetRealm 类型为 Realm，配置值全部合法', () => {
    expect(readSource('src/types/pill.ts')).toMatch(/targetRealm\?:\s*Realm;/);
    for (const pill of Object.values(PILL_CONFIGS)) {
      if (pill.targetRealm !== undefined) {
        expect(RealmOrder).toContain(pill.targetRealm);
      }
    }
  });

  it('建筑 / 区域解锁条件的 sectLevel 为 SectLevel，建造条件判断不再 as never', () => {
    const buildingTypes = readSource('src/types/building.ts');
    expect(buildingTypes).toContain('sectLevel?: SectLevel;');
    expect(readSource('src/types/space.ts')).toMatch(/sectLevel:\s*SectLevel;/);
    const req = readSource('src/domain/buildRequirements.ts');
    expect(req).not.toContain('as never');
    expect(req).toMatch(/sectLevel\?:\s*SectLevel;/);
    expect(req).toMatch(/sectLevel:\s*SectLevel;/);
  });
});
