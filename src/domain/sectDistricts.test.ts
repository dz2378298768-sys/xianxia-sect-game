import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync, statSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { BUILDING_CONFIGS } from '@/data/buildings';
import { SECT_DISTRICTS, districtOfBuilding } from '@/domain/sectDistricts';
import { getBuildEligibility } from '@/domain/buildEligibility';
import type { BuildingType } from '@/types/building';

/** 收集 src 下所有 .ts/.tsx 源码（守卫测试用）。 */
function collectSources(dir: string, acc: { file: string; content: string }[] = []) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) collectSources(full, acc);
    else if (/\.(ts|tsx)$/.test(name)) acc.push({ file: full.replace(/\\/g, '/'), content: readFileSync(full, 'utf-8') });
  }
  return acc;
}

describe('阶段 11 · 去空间化：五片区登记与建造资格', () => {
  it('24 座建筑全部登记进五片区，且每座只属于一个片区', () => {
    const allTypes = Object.keys(BUILDING_CONFIGS) as BuildingType[];
    const mapped = SECT_DISTRICTS.flatMap(d => d.buildings);
    expect(allTypes).toHaveLength(24);
    expect(mapped).toHaveLength(24);
    expect(new Set(mapped).size).toBe(24);
    for (const type of allTypes) expect(districtOfBuilding(type), `${type} 未登记片区`).toBeDefined();
  });

  it('建造资格：唯一建筑已建则拦截，未解锁拦截，灵石不足拦截，全部满足放行', () => {
    const base = {
      sectLevel: 'founding' as const,
      reputation: 0,
      buildings: [{ type: 'mountain_gate' as BuildingType, level: 1 }],
      spiritStones: 999999,
    };
    expect(getBuildEligibility('mountain_gate', base).reason).toContain('仅可建造一座');
    expect(getBuildEligibility('skyscraper_tower', base).reason).toContain('尚未解锁');
    const poor = { ...base, spiritStones: 0 };
    const poorResult = getBuildEligibility('spirit_mine', poor);
    expect(poorResult.ok).toBe(false);
    expect(poorResult.reason).toContain('灵石不足');
    // 含造价的建筑在灵石充足时可建，且门槛通过
    const rich = getBuildEligibility('spirit_mine', base);
    expect(rich.ok).toBe(true);
  });
});

describe('阶段 11 · 去空间化：旧空间系统不得复活', () => {
  const sources = collectSources('src');
  const forbidden: Array<{ label: string; pattern: RegExp }> = [
    { label: 'sectSpace 状态字段', pattern: /\bsectSpace\b/ },
    { label: 'placeSectFacility', pattern: /\bplaceSectFacility\b/ },
    { label: 'unlockSectRegion', pattern: /\bunlockSectRegion\b/ },
    { label: 'placeSectRoad / removeSectRoad', pattern: /\b(placeSectRoad|removeSectRoad|isFacilityRoadConnected)\b/ },
    { label: 'placeSectDecoration / removeSectDecoration', pattern: /\b(placeSectDecoration|removeSectDecoration)\b/ },
    { label: 'spacePlanning 模块', pattern: /spacePlanning/ },
    { label: 'types/space 模块', pattern: /types\/space/ },
    { label: '3D 场景 / 模型', pattern: /SectThreeScene|sectFacilityModels|sectDecorModels|sectWalkerModel/ },
    { label: "three 依赖", pattern: /from ['"]three['"]/ },
  ];

  it('源码中不残留任何旧空间/3D 符号（仅允许本守卫文件自身提及）', () => {
    const hits: string[] = [];
    for (const { file, content } of sources) {
      if (file.endsWith('src/domain/sectDistricts.test.ts')) continue;
      for (const { label, pattern } of forbidden) {
        if (pattern.test(content)) hits.push(`${file}: ${label}`);
      }
    }
    expect(hits, '旧空间/3D 系统出现残留或复活').toEqual([]);
  });

  it('依赖与资产：package.json 不再声明 three，public/models 已移除，新底图就位', () => {
    const pkg = JSON.parse(readFileSync('package.json', 'utf-8')) as { dependencies?: Record<string, string>; devDependencies?: Record<string, string> };
    expect(pkg.dependencies?.three).toBeUndefined();
    expect(pkg.devDependencies?.['@types/three']).toBeUndefined();
    expect(existsSync('public/models')).toBe(false);
    expect(existsSync('public/maps/sect-base.webp')).toBe(true);
  });
});
