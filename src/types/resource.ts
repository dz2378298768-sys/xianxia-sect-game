/**
 * 材料资源身份证（第四册 / 路线图阶段 2）。
 *
 * 契约：业务代码里原材料一律用 ResourceId，不再用中文名当键。
 * 中文名只在 MATERIAL_NAMES 定义一次，展示时查它；旧存档中文键的归一放在
 * `src/domain/resourceMigration.ts`（只给读档/迁移用）。
 */

/** 基础材料：由生产建筑产出，库存住 GameState 的标量字段（herbInventory / ironInventory / paperInventory） */
export const BASIC_RESOURCE_IDS = ['herb', 'iron', 'paper'] as const;
export type BasicResourceId = (typeof BASIC_RESOURCE_IDS)[number];

/** 特殊材料：商店购买或试炼/探索/妖物掉落，库存住 GameState.specialMaterials */
export const SPECIAL_RESOURCE_IDS = [
  'longevity_flower',      // 寿元花
  'clear_heart_lotus',     // 清心莲
  'spirit_crystal',        // 灵晶
  'iron_powder',           // 玄铁粉
  'turtle_shell',          // 龟甲
  'fire_crystal',          // 火晶石
  'refined_steel',         // 精钢
  'spirit_jade',           // 灵玉
  'spirit_essence',        // 灵液
  'void_stone',            // 空冥石
  'eternal_ice',           // 万年玄冰
  'thunder_stone',         // 雷泽石
  'mirror_sand',           // 镜砂
  'seven_treasure_sand',   // 七宝砂
  'eternal_iron',          // 万年玄铁
  'ice_crystal',           // 冰晶
  'stealth_herb',          // 隐灵草
  'cinnabar',              // 朱砂
  'sword_herb',            // 剑意草
  'wind_feather',          // 风灵羽
] as const;
export type SpecialResourceId = (typeof SPECIAL_RESOURCE_IDS)[number];

export const RESOURCE_IDS = [...BASIC_RESOURCE_IDS, ...SPECIAL_RESOURCE_IDS] as const;
export type ResourceId = BasicResourceId | SpecialResourceId;

/** 唯一的一处「ID → 中文名」名称映射（展示与旧档迁移都从这里取） */
export const MATERIAL_NAMES: Record<ResourceId, string> = {
  herb: '灵草',
  iron: '玄铁',
  paper: '灵纸',
  longevity_flower: '寿元花',
  clear_heart_lotus: '清心莲',
  spirit_crystal: '灵晶',
  iron_powder: '玄铁粉',
  turtle_shell: '龟甲',
  fire_crystal: '火晶石',
  refined_steel: '精钢',
  spirit_jade: '灵玉',
  spirit_essence: '灵液',
  void_stone: '空冥石',
  eternal_ice: '万年玄冰',
  thunder_stone: '雷泽石',
  mirror_sand: '镜砂',
  seven_treasure_sand: '七宝砂',
  eternal_iron: '万年玄铁',
  ice_crystal: '冰晶',
  stealth_herb: '隐灵草',
  cinnabar: '朱砂',
  sword_herb: '剑意草',
  wind_feather: '风灵羽',
};

/** 配方等可消耗基础或特殊材料的条目 */
export interface MaterialAmount {
  resourceId: ResourceId;
  amount: number;
}

/** 只可能掉落特殊材料的奖励条目（任务 / 事件 / 探索 / 妖物） */
export interface SpecialMaterialAmount {
  resourceId: SpecialResourceId;
  amount: number;
}

export function isBasicResourceId(id: ResourceId): id is BasicResourceId {
  return (BASIC_RESOURCE_IDS as readonly string[]).includes(id);
}

const RESOURCE_ID_SET: ReadonlySet<string> = new Set<string>(RESOURCE_IDS);

/** 运行时判定字符串是否为合法 ResourceId（背包/存档等 string 入口收口用） */
export function isResourceId(id: string): id is ResourceId {
  return RESOURCE_ID_SET.has(id);
}

export function getMaterialName(id: ResourceId): string {
  return MATERIAL_NAMES[id];
}
