import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { PILL_CONFIGS } from './pills';
import { ARTIFACT_CONFIGS } from './artifacts';
import { TALISMAN_CONFIGS } from './talismans';
import { SHOP_ITEMS } from './shop';
import { TASKS } from './tasks';
import { GAME_EVENTS } from './events';
import { EXPLORATION_ENCOUNTERS } from './exploration';
import { SPECIAL_MATERIALS } from './specialMaterials';
import {
  BASIC_RESOURCE_IDS,
  MATERIAL_NAMES,
  RESOURCE_IDS,
  SPECIAL_RESOURCE_IDS,
} from '@/types/resource';
import type { ResourceId } from '@/types/resource';

/**
 * 阶段 0 红旗守卫 → 阶段 2 升级为「ResourceId 身份证」守卫：
 *  - 配方 / 商店 / 任务 / 事件 / 探索里引用的材料必须是 ResourceId 联合（编译器）且命中注册表（运行期）；
 *  - 注册表 ID 集合 = 配置表 ID 集合，中文名唯一且不混入旧别名；
 *  - 业务代码不得再把中文材料名当键（grep 守卫，归一表只允许住在 resourceMigration.ts）。
 */
const KNOWN_IDS = new Set<string>(RESOURCE_IDS);
const SPECIAL_IDS = new Set<string>(SPECIAL_RESOURCE_IDS);

interface HasMaterials {
  type: string;
  materials: { resourceId: ResourceId; amount: number }[];
}

describe('材料引用一致性（ResourceId 卫士）', () => {
  it('注册表 ID 集合 = 配置表 ID 集合，中文名一一对应且不重名', () => {
    const basic = new Set<string>(BASIC_RESOURCE_IDS);
    const special = new Set<string>(SPECIAL_RESOURCE_IDS);
    expect(basic.size + special.size).toBe(RESOURCE_IDS.length);
    expect([...basic].filter(id => special.has(id))).toEqual([]);

    // 特殊材料配置表键 = 特殊资源 ID 集合（闭集全键）
    expect(Object.keys(SPECIAL_MATERIALS).sort()).toEqual([...SPECIAL_RESOURCE_IDS].sort());
    // 中文名覆盖全部 ResourceId 且无重复（一种材料只能有一个名字）
    expect(Object.keys(MATERIAL_NAMES).sort()).toEqual([...RESOURCE_IDS].sort());
    const names = Object.values(MATERIAL_NAMES);
    expect(new Set(names).size).toBe(names.length);

    // 旧别名不得混进正式名称表
    const forbidden = new Set(['灵铁', '矿石', '符纸', 'spirit_herb', 'spirit_iron', 'spirit_paper']);
    expect(names.filter(n => forbidden.has(n))).toEqual([]);
  });

  it('丹药 / 法器 / 符箓配方的材料都是合法 ResourceId，且数量为正', () => {
    const groups: { kind: string; configs: HasMaterials[] }[] = [
      { kind: 'pill', configs: Object.values(PILL_CONFIGS) },
      { kind: 'artifact', configs: Object.values(ARTIFACT_CONFIGS) },
      { kind: 'talisman', configs: Object.values(TALISMAN_CONFIGS) },
    ];
    const ghosts: string[] = [];
    const badAmount: string[] = [];
    for (const { kind, configs } of groups) {
      for (const cfg of configs) {
        for (const m of cfg.materials) {
          if (!KNOWN_IDS.has(m.resourceId)) ghosts.push(`${kind}:${cfg.type}:${String(m.resourceId)}`);
          if (!(m.amount > 0)) badAmount.push(`${kind}:${cfg.type}:${m.resourceId}:${m.amount}`);
        }
      }
    }
    expect(ghosts).toEqual([]);
    expect(badAmount).toEqual([]);
  });

  it('商店材料条目：materialId 命中注册表，且每种材料（基础+特殊）恰好上架一次', () => {
    const materialItems = SHOP_ITEMS.filter(i => i.category === 'material');
    const missingId = materialItems.filter(i => !i.materialId).map(i => i.id);
    const ghosts = materialItems
      .filter(i => i.materialId && !KNOWN_IDS.has(i.materialId))
      .map(i => `${i.id}:${String(i.materialId)}`);
    expect(missingId).toEqual([]);
    expect(ghosts).toEqual([]);

    const counts = new Map<string, number>();
    for (const item of materialItems) {
      counts.set(item.materialId!, (counts.get(item.materialId!) ?? 0) + 1);
    }
    const duplicated = [...counts.entries()].filter(([, n]) => n > 1).map(([id]) => id);
    const unlisted = RESOURCE_IDS.filter(id => !counts.has(id));
    expect(duplicated).toEqual([]);
    expect(unlisted).toEqual([]);
  });

  it('任务奖励、事件效果、探索奖励里的特殊材料都是合法 SpecialResourceId，且数量为正', () => {
    const ghosts: string[] = [];
    const badAmount: string[] = [];
    for (const task of TASKS) {
      for (const m of task.rewards.specialMaterials ?? []) {
        if (!SPECIAL_IDS.has(m.resourceId)) ghosts.push(`task:${task.id}:${String(m.resourceId)}`);
        if (!(m.amount > 0)) badAmount.push(`task:${task.id}:${m.resourceId}:${m.amount}`);
      }
    }
    for (const ev of GAME_EVENTS) {
      for (const choice of ev.choices) {
        const effectLists = [
          choice.effects,
          ...(choice.gamble ? [choice.gamble.successEffects, choice.gamble.failureEffects] : []),
        ];
        for (const list of effectLists) {
          for (const eff of list) {
            const mat = eff.specialMaterial;
            if (!mat) continue;
            if (!SPECIAL_IDS.has(mat.resourceId)) ghosts.push(`event:${ev.id}/${choice.id}:${String(mat.resourceId)}`);
            if (!(mat.amount > 0)) badAmount.push(`event:${ev.id}/${choice.id}:${mat.resourceId}:${mat.amount}`);
          }
        }
      }
    }
    type DropOutcome = { specialMaterials?: { resourceId: ResourceId; amount: number }[] };
    for (const enc of EXPLORATION_ENCOUNTERS) {
      for (const choice of enc.choices) {
        const outcomes = [choice.effects.success, choice.effects.failure] as DropOutcome[];
        for (const outcome of outcomes) {
          for (const m of outcome.specialMaterials ?? []) {
            if (!SPECIAL_IDS.has(m.resourceId)) ghosts.push(`explore:${enc.id}:${String(m.resourceId)}`);
            if (!(m.amount > 0)) badAmount.push(`explore:${enc.id}:${m.resourceId}:${m.amount}`);
          }
        }
      }
    }
    expect(ghosts).toEqual([]);
    expect(badAmount).toEqual([]);
  });

  it('业务代码不得再把中文材料名当键（下标 / 比较 / 配方写法）', () => {
    const names = Object.values(MATERIAL_NAMES);
    const aliases = ['灵铁', '矿石', '符纸'];
    const alt = [...names, ...aliases].join('|');
    // 用字符串拼正则，避免源码里出现「中文材料名当键」的写法被自己的守卫误伤
    const patterns: { label: string; re: RegExp }[] = [
      { label: '中文材料名作下标/键', re: new RegExp('\\[\\s*[\'"`](' + alt + ')[\'"`]\\s*\\]') },
      { label: '与中文材料名比较', re: new RegExp('(===|!==)\\s*[\'"`](' + alt + ')[\'"`]') },
      { label: '中文材料名比较在左侧', re: new RegExp('[\'"`](' + alt + ')[\'"`]\\s*(===|!==)') },
      { label: '旧配方材料写法', re: new RegExp('name\\s*:\\s*[\'"`](' + alt + ')[\'"`]') },
      { label: 'materialName 字段残留', re: /materialName\s*[?:]/ },
    ];
    const allowFiles = new Set([
      'src/types/resource.ts',          // 唯一中文名定义入口
      'src/domain/resourceMigration.ts', // 唯一旧键归一入口
    ]);
    const root = join(process.cwd(), 'src');
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir)) {
        const full = join(dir, entry);
        if (statSync(full).isDirectory()) walk(full);
        else if (/\.(ts|tsx)$/.test(entry) && !/\.test\.(ts|tsx)$/.test(entry)) files.push(full);
      }
    };
    walk(root);

    const hits: string[] = [];
    for (const full of files) {
      const rel = full.slice(process.cwd().length + 1).replace(/\\/g, '/');
      if (allowFiles.has(rel)) continue;
      const content = readFileSync(full, 'utf8');
      for (const { label, re } of patterns) {
        if (re.test(content)) hits.push(`${rel}: ${label}`);
      }
    }
    expect(hits).toEqual([]);
  });
});
