import { describe, it, expect } from 'vitest';
import { PILL_CONFIGS } from './pills';
import { ARTIFACT_CONFIGS } from './artifacts';
import { TALISMAN_CONFIGS } from './talismans';
import { SHOP_ITEMS } from './shop';
import { TASKS } from './tasks';
import { GAME_EVENTS } from './events';
import { EXPLORATION_ENCOUNTERS } from './exploration';
import {
  SPECIAL_MATERIALS,
  SPECIAL_MATERIAL_MAP,
  BASIC_MATERIALS,
  BASIC_MATERIAL_LABELS,
  getMaterialDisplayName,
} from './specialMaterials';

/**
 * 阶段 0 红旗守卫：配置里出现的材料名必须是材料表里真实存在的名字。
 * 材料名目前是裸字符串，写错一个字就会「材料不存在 / 价格为 0」静默失败，这里替编译器把关。
 * 阶段 2 材料 ID 化完成后，本文件改为校验 ResourceId。
 */
const SPECIAL_NAMES = new Set(SPECIAL_MATERIALS.map(m => m.name));
const BASIC_NAMES = new Set<string>(Object.values(BASIC_MATERIAL_LABELS));
const KNOWN_NAMES = new Set<string>([...SPECIAL_NAMES, ...BASIC_NAMES]);

function isKnownMaterial(name: string): boolean {
  return KNOWN_NAMES.has(getMaterialDisplayName(name));
}

interface HasMaterials {
  type: string;
  materials: { name: string; amount: number }[];
}

describe('材料引用一致性（红旗守卫）', () => {
  it('丹药 / 法器 / 符箓配方的材料都在材料表里，且数量为正', () => {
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
          if (!isKnownMaterial(m.name)) ghosts.push(`${kind}:${cfg.type}:${m.name}`);
          if (!(m.amount > 0)) badAmount.push(`${kind}:${cfg.type}:${m.name}:${m.amount}`);
        }
      }
    }
    expect(ghosts).toEqual([]);
    expect(badAmount).toEqual([]);
  });

  it('商店材料条目：materialName 命中材料表，且每种特殊材料恰好上架一次', () => {
    const materialItems = SHOP_ITEMS.filter(i => i.category === 'material');
    const missingName = materialItems.filter(i => !i.materialName).map(i => i.id);
    const ghosts = materialItems
      .filter(i => i.materialName && !isKnownMaterial(i.materialName))
      .map(i => `${i.id}:${i.materialName}`);
    expect(missingName).toEqual([]);
    expect(ghosts).toEqual([]);

    const counts = new Map<string, number>();
    for (const item of materialItems) {
      counts.set(item.materialName!, (counts.get(item.materialName!) ?? 0) + 1);
    }
    const duplicated = [...counts.entries()].filter(([, n]) => n > 1).map(([name]) => name);
    const unbought = SPECIAL_MATERIALS.filter(m => !counts.has(m.name)).map(m => m.name);
    expect(duplicated).toEqual([]);
    expect(unbought).toEqual([]);
  });

  it('任务奖励的 specialMaterials 都在特殊材料表中，且数量为正', () => {
    const ghosts: string[] = [];
    const badAmount: string[] = [];
    for (const task of TASKS) {
      for (const m of task.rewards.specialMaterials ?? []) {
        if (!SPECIAL_MATERIAL_MAP[m.name]) ghosts.push(`${task.id}:${m.name}`);
        if (!(m.amount > 0)) badAmount.push(`${task.id}:${m.name}:${m.amount}`);
      }
    }
    expect(ghosts).toEqual([]);
    expect(badAmount).toEqual([]);
  });

  it('事件效果（含豪赌成功/失败分支）的 specialMaterial 都在特殊材料表中', () => {
    const ghosts: string[] = [];
    const badAmount: string[] = [];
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
            if (!SPECIAL_MATERIAL_MAP[mat.name]) ghosts.push(`${ev.id}/${choice.id}:${mat.name}`);
            if (!(mat.amount > 0)) badAmount.push(`${ev.id}/${choice.id}:${mat.name}:${mat.amount}`);
          }
        }
      }
    }
    expect(ghosts).toEqual([]);
    expect(badAmount).toEqual([]);
  });

  it('探索遭遇的成功/失败奖励里 specialMaterials 都在特殊材料表中', () => {
    const ghosts: string[] = [];
    const badAmount: string[] = [];
    type DropOutcome = { specialMaterials?: { name: string; amount: number }[] };
    for (const enc of EXPLORATION_ENCOUNTERS) {
      for (const choice of enc.choices) {
        const outcomes = [choice.effects.success, choice.effects.failure] as DropOutcome[];
        for (const outcome of outcomes) {
          for (const m of outcome.specialMaterials ?? []) {
            if (!SPECIAL_MATERIAL_MAP[m.name]) ghosts.push(`${enc.id}:${m.name}`);
            if (!(m.amount > 0)) badAmount.push(`${enc.id}:${m.name}:${m.amount}`);
          }
        }
      }
    }
    expect(ghosts).toEqual([]);
    expect(badAmount).toEqual([]);
  });

  it('特殊材料表本身干净：不重名、不混入基础材料与旧别名', () => {
    const names = SPECIAL_MATERIALS.map(m => m.name);
    expect(new Set(names).size).toBe(names.length);

    const forbidden = new Set<string>([
      ...BASIC_NAMES,
      '灵铁', '矿石', '符纸',
    ]);
    const intruders = names.filter(n => forbidden.has(n));
    expect(intruders).toEqual([]);

    // 表内每个名字都必须是「归一后仍是自己」，否则说明它是某个东西的别名
    const unstable = names.filter(n => getMaterialDisplayName(n) !== n);
    expect(unstable).toEqual([]);
  });

  it('基础材料的旧别名都归一到唯一展示名', () => {
    for (const alias of BASIC_MATERIALS) {
      expect(KNOWN_NAMES.has(getMaterialDisplayName(alias))).toBe(true);
    }
    expect(getMaterialDisplayName('灵铁')).toBe('玄铁');
    expect(getMaterialDisplayName('矿石')).toBe('玄铁');
    expect(getMaterialDisplayName('符纸')).toBe('灵纸');
  });
});
