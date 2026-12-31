// 材料配置：炼制丹药/法器/符箓所需的稀有原料。
// 基础材料（灵草/玄铁/灵纸）由生产建筑产出，特殊材料需通过商店购买或秘境试炼掉落获得。
// 阶段 2：所有材料以 ResourceId 为键；中文名只住在 types/resource.ts 的 MATERIAL_NAMES。
import type { IconName } from '@/components/icons/SectIcons';
import type { BasicResourceId, MaterialAmount, ResourceId, SpecialResourceId } from '@/types/resource';
import { isBasicResourceId } from '@/types/resource';

export interface SpecialMaterialConfig {
  description: string;   // 描述
  price: number;         // 商店购买价（灵石）；出售价 = floor(price * 0.5)
  rarity: 'common' | 'uncommon' | 'rare' | 'epic'; // 稀有度
  iconName: IconName;    // 图标
  source: string;        // 主要获取渠道描述
}

// 20 种特殊材料（与 PILL/ARTIFACT/TALISMAN_CONFIGS 配方中出现的特殊材料一一对应）
export const SPECIAL_MATERIALS: Record<SpecialResourceId, SpecialMaterialConfig> = {
  // —— 丹药专用 ——
  longevity_flower: { description: '蕴含寿元之力的奇花，炼制增寿丹的核心材料', price: 200, rarity: 'rare', iconName: 'herb', source: '秘境试炼掉落' },
  clear_heart_lotus: { description: '生于灵泉之畔，可清心定神，炼制清心丹所需', price: 80, rarity: 'uncommon', iconName: 'herb', source: '秘境试炼掉落' },
  spirit_crystal: { description: '凝结天地灵气的晶石，炼制聚气丹所需', price: 120, rarity: 'uncommon', iconName: 'gem', source: '秘境试炼掉落' },
  iron_powder: { description: '玄铁研磨而成的细粉，炼制锻骨丹所需', price: 60, rarity: 'common', iconName: 'crystal', source: '商店购买/秘境' },
  // —— 法器专用 ——
  turtle_shell: { description: '千年玄龟的甲壳，坚硬异常，炼制玄龟盾所需', price: 90, rarity: 'uncommon', iconName: 'crystal', source: '妖物/秘境试炼掉落' },
  fire_crystal: { description: '蕴含烈焰之力的矿石，炼制赤焰刀所需', price: 150, rarity: 'rare', iconName: 'crystal', source: '妖物/秘境试炼掉落' },
  refined_steel: { description: '百炼成钢的优质金属，炼制赤焰刀所需', price: 50, rarity: 'common', iconName: 'crystal', source: '商店购买/妖物/秘境试炼' },
  spirit_jade: { description: '温润灵秀的玉石，炼制聚灵瓶/八卦玄光镜所需', price: 180, rarity: 'rare', iconName: 'gem', source: '秘境试炼掉落' },
  spirit_essence: { description: '灵泉凝练的液态灵气，炼制聚灵瓶所需', price: 100, rarity: 'uncommon', iconName: 'steam', source: '秘境试炼掉落' },
  void_stone: { description: '蕴含空间之力的奇石，炼制须弥戒/传送符所需', price: 300, rarity: 'epic', iconName: 'crystal', source: '秘境试炼掉落' },
  eternal_ice: { description: '万载不化的玄冰，炼制须弥戒所需', price: 250, rarity: 'epic', iconName: 'crystal', source: '秘境试炼掉落' },
  thunder_stone: { description: '雷泽中诞生的雷属性矿石，炼制九霄雷珠/惊雷符所需', price: 200, rarity: 'rare', iconName: 'crystal', source: '妖物/秘境试炼掉落' },
  mirror_sand: { description: '可反光的特殊砂矿，炼制八卦玄光镜所需', price: 120, rarity: 'uncommon', iconName: 'crystal', source: '商店购买/秘境试炼' },
  seven_treasure_sand: { description: '七种灵材熔炼而成的神砂，炼制七宝镇妖塔所需', price: 500, rarity: 'epic', iconName: 'gem', source: '秘境试炼掉落' },
  eternal_iron: { description: '万年地火淬炼的玄铁，炼制七宝镇妖塔所需', price: 400, rarity: 'epic', iconName: 'crystal', source: '秘境试炼掉落' },
  // —— 符箓专用 ——
  ice_crystal: { description: '极寒之地的冰之结晶，炼制寒冰符所需', price: 70, rarity: 'uncommon', iconName: 'crystal', source: '商店购买/秘境' },
  stealth_herb: { description: '可隐匿气息的灵草，炼制隐身符所需', price: 90, rarity: 'uncommon', iconName: 'herb', source: '秘境试炼掉落' },
  cinnabar: { description: '镇邪驱煞的红色矿石，炼制镇宅符所需', price: 40, rarity: 'common', iconName: 'crystal', source: '商店购买/妖物/秘境试炼' },
  sword_herb: { description: '蕴含剑意的灵草，炼制剑气符所需', price: 110, rarity: 'rare', iconName: 'herb', source: '秘境试炼掉落' },
  wind_feather: { description: '风灵鸟的羽毛，炼制神行符所需', price: 130, rarity: 'rare', iconName: 'scrollText', source: '秘境试炼掉落' },
};

/** 判断资源是否特殊材料 */
export function isSpecialMaterial(id: ResourceId): id is SpecialResourceId {
  return !isBasicResourceId(id);
}

/** 获取特殊材料商店售价（未知返回 0） */
export function getSpecialMaterialPrice(id: SpecialResourceId): number {
  return SPECIAL_MATERIALS[id]?.price ?? 0;
}

// ===== 原材料贡献兑换价表 =====
// 基础材料固定贡献价；特殊材料 = floor(商店灵石价 × 0.5)
// 弟子每月自动从宗门仓库兑换原材料用于炼制，贡献值自动扣除。
export const BASIC_MATERIAL_CONTRIBUTION: Record<BasicResourceId, number> = {
  herb: 5,
  iron: 8,
  paper: 4,
};

/** 获取原材料贡献兑换价（每件） */
export function getMaterialContributionCost(id: ResourceId): number {
  if (isBasicResourceId(id)) return BASIC_MATERIAL_CONTRIBUTION[id];
  return Math.floor(SPECIAL_MATERIALS[id].price * 0.5);
}

/** 计算一组配方材料的总贡献值（每件成品所需原材料的贡献总和） */
export function calcRecipeMaterialContribution(materials: readonly MaterialAmount[]): number {
  return materials.reduce((sum, m) => sum + getMaterialContributionCost(m.resourceId) * m.amount, 0);
}

/** 稀有度展示标签 */
export const RARITY_LABEL: Record<string, string> = {
  common: '凡品',
  uncommon: '灵品',
  rare: '珍品',
  epic: '仙品',
};

/** 稀有度对应颜色 */
export const RARITY_COLOR: Record<string, string> = {
  common: 'text-sect-jade/70',
  uncommon: 'text-green-400',
  rare: 'text-blue-300',
  epic: 'text-amber-300',
};
