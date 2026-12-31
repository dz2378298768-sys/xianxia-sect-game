import { describe, it, expect } from 'vitest';
import {
  normalizeBackpackItems,
  normalizeMaterialRewardList,
  normalizeSavedSpecialMaterials,
  resolveLegacyResourceKey,
} from './resourceMigration';

describe('材料旧键规整层（阶段 2 读档映射）', () => {
  it('resolveLegacyResourceKey：新 ID 原样返回，中文名与旧别名归一，未知返回 null', () => {
    expect(resolveLegacyResourceKey('spirit_jade')).toBe('spirit_jade');
    expect(resolveLegacyResourceKey('灵玉')).toBe('spirit_jade');
    expect(resolveLegacyResourceKey('寿元花')).toBe('longevity_flower');
    expect(resolveLegacyResourceKey('万年玄铁')).toBe('eternal_iron');
    expect(resolveLegacyResourceKey('灵草')).toBe('herb');
    expect(resolveLegacyResourceKey('灵铁')).toBe('iron');
    expect(resolveLegacyResourceKey('矿石')).toBe('iron');
    expect(resolveLegacyResourceKey('符纸')).toBe('paper');
    expect(resolveLegacyResourceKey('spirit_herb')).toBe('herb');
    expect(resolveLegacyResourceKey('不存在的材料')).toBeNull();
    expect(resolveLegacyResourceKey('')).toBeNull();
  });

  it('normalizeSavedSpecialMaterials：旧档中文键映射为 ResourceId，特殊键归一、基础额外量单独返回', () => {
    const out = normalizeSavedSpecialMaterials({
      '寿元花': 3,
      '灵玉': 2,
      '七宝砂': 1,
      '灵铁': 4,
      '符纸': 2,
      '灵草': 1.9,
      '不存在': 5,
      '镜砂': -3,
      '冰晶': '很多',
    });
    expect(out.specialMaterials).toEqual({
      longevity_flower: 3,
      spirit_jade: 2,
      seven_treasure_sand: 1,
    });
    expect(out.basicExtras).toEqual({ herb: 1, iron: 4, paper: 2 });
  });

  it('normalizeSavedSpecialMaterials：已规整的新档原样保留，脏输入安全退化', () => {
    expect(normalizeSavedSpecialMaterials({ longevity_flower: 2, spirit_jade: 1 })).toEqual({
      specialMaterials: { longevity_flower: 2, spirit_jade: 1 },
      basicExtras: {},
    });
    expect(normalizeSavedSpecialMaterials(null)).toEqual({ specialMaterials: {}, basicExtras: {} });
    expect(normalizeSavedSpecialMaterials([1, 2, 3])).toEqual({ specialMaterials: {}, basicExtras: {} });
    expect(normalizeSavedSpecialMaterials('bad')).toEqual({ specialMaterials: {}, basicExtras: {} });
  });

  it('normalizeBackpackItems：旧档 material: 前缀材料升级为 kind=material + ResourceId，其余四类校验合并', () => {
    expect(normalizeBackpackItems([
      { kind: 'artifact', itemType: 'material:寿元花', quantity: 2 },
      { kind: 'artifact', itemType: 'material:灵铁', quantity: 1 },
      { kind: 'material', itemType: 'spirit_jade', quantity: 1 },
      { kind: 'material', itemType: 'material:spirit_jade', quantity: 2 }, // 新旧写法同物品合并
      { kind: 'pill', itemType: 'recovery_pill', quantity: 3 },
      { kind: 'talisman', itemType: 'fire_talisman', quantity: 2.9 },
      { kind: 'artifact', itemType: 'flying_sword', quantity: 1 },
      { kind: 'beast', itemType: 'spirit_fox', quantity: 1 },
    ])).toEqual([
      { kind: 'material', itemType: 'longevity_flower', quantity: 2 },
      { kind: 'material', itemType: 'iron', quantity: 1 },
      { kind: 'material', itemType: 'spirit_jade', quantity: 3 },
      { kind: 'pill', itemType: 'recovery_pill', quantity: 3 },
      { kind: 'talisman', itemType: 'fire_talisman', quantity: 2 },
      { kind: 'artifact', itemType: 'flying_sword', quantity: 1 },
      { kind: 'beast', itemType: 'spirit_fox', quantity: 1 },
    ]);
  });

  it('normalizeBackpackItems：未知材料键按灵草兜底；未知品类/脏条目丢弃；幂等', () => {
    expect(normalizeBackpackItems([
      { kind: 'artifact', itemType: 'material:不存在的材料', quantity: 2 },
      { kind: 'pill', itemType: 'not_a_pill', quantity: 1 },
      { kind: 'artifact', itemType: 'material:灵草', quantity: 0 },
      { kind: 'beast', itemType: 'spirit_fox', quantity: -3 },
      { kind: 'unknown_kind', itemType: 'x', quantity: 1 },
      { kind: 'pill', itemType: 'recovery_pill', quantity: '很多' },
      null,
      'bad',
    ])).toEqual([{ kind: 'material', itemType: 'herb', quantity: 2 }]);
    expect(normalizeBackpackItems('bad')).toEqual([]);
    expect(normalizeBackpackItems(undefined)).toEqual([]);
    const once = normalizeBackpackItems([
      { kind: 'artifact', itemType: 'material:寿元花', quantity: 2 },
      { kind: 'pill', itemType: 'recovery_pill', quantity: 1 },
    ]);
    expect(normalizeBackpackItems(once)).toEqual(once);
  });

  it('normalizeMaterialRewardList：旧 {name,amount} 与新 {resourceId,amount} 都收敛成 {resourceId,amount}', () => {
    expect(normalizeMaterialRewardList([
      { name: '灵玉', amount: 2 },
      { resourceId: 'void_stone', amount: 1 },
      { name: '灵铁', amount: 3 },
      { resourceId: 'ghost', amount: 1 },
      { name: '灵晶', amount: 0 },
      { name: '灵晶', amount: -1 },
      null,
      'bad',
    ])).toEqual([
      { resourceId: 'spirit_jade', amount: 2 },
      { resourceId: 'void_stone', amount: 1 },
      { resourceId: 'iron', amount: 3 },
    ]);
    expect(normalizeMaterialRewardList(undefined)).toEqual([]);
    expect(normalizeMaterialRewardList('bad')).toEqual([]);
  });
});
