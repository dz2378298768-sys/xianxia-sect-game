import type { SpecialResourceId } from '@/types/resource';
import type { Beast, BeastType } from '@/types/beast';
import { BeastTypeNames } from '@/types/beast';

export const BEAST_CONFIGS: Record<BeastType, Beast> = {
  spirit_fox: {
    type: 'spirit_fox',
    name: BeastTypeNames.spirit_fox,
    description: '通灵之狐，敏捷灵动，可助主人闪避与暴击。',
    tier: 2,
    combatPowerBonus: 30,
    sellPrice: 800,
    spiritStoneCost: 800,
  },
  mystic_turtle: {
    type: 'mystic_turtle',
    name: BeastTypeNames.mystic_turtle,
    description: '玄水之龟，甲壳坚厚，可为主人分担损伤。',
    tier: 2,
    combatPowerBonus: 40,
    sellPrice: 900,
    spiritStoneCost: 900,
  },
  fire_crow: {
    type: 'fire_crow',
    name: BeastTypeNames.fire_crow,
    description: '三足火鸦，烈焰焚敌，攻击凌厉。',
    tier: 3,
    combatPowerBonus: 70,
    sellPrice: 1800,
    spiritStoneCost: 1800,
  },
  jade_rabbit: {
    type: 'jade_rabbit',
    name: BeastTypeNames.jade_rabbit,
    description: '月宫玉兔，灵药伴生，装备后+50年寿命。',
    tier: 3,
    combatPowerBonus: 25,
    lifespanBonus: 50,
    sellPrice: 2200,
    spiritStoneCost: 2200,
  },
  golden_roc: {
    type: 'golden_roc',
    name: BeastTypeNames.golden_roc,
    description: '上古金鹏后裔，攻防兼备，万兽之王。',
    tier: 4,
    combatPowerBonus: 150,
    sellPrice: 6000,
    spiritStoneCost: 6000,
  },
  ice_serpent: {
    type: 'ice_serpent',
    name: BeastTypeNames.ice_serpent,
    description: '盘踞雪原的灵蛇，吐息凝冰，可冻滞敌身。',
    tier: 2,
    combatPowerBonus: 45,
    sellPrice: 1100,
    spiritStoneCost: 1100,
  },
  earth_bear: {
    type: 'earth_bear',
    name: BeastTypeNames.earth_bear,
    description: '山林之王，皮糙肉厚，力大无穷，可破阵冲阵。',
    tier: 3,
    combatPowerBonus: 90,
    sellPrice: 2000,
    spiritStoneCost: 2000,
  },
};

export const BEAST_HABITATS: Record<BeastType, {
  name: string; regionId: string; herbCost: number; minimumPower: number; foundMaterial?: SpecialResourceId;
}> = {
  spirit_fox: { name: '青丘林', regionId: 'outer', herbCost: 2, minimumPower: 0 },
  mystic_turtle: { name: '灵泉泽', regionId: 'outer', herbCost: 3, minimumPower: 40, foundMaterial: 'turtle_shell' },
  fire_crow: { name: '赤焰谷', regionId: 'forest', herbCost: 6, minimumPower: 200, foundMaterial: 'fire_crystal' },
  jade_rabbit: { name: '月桂坡', regionId: 'forest', herbCost: 5, minimumPower: 150, foundMaterial: 'clear_heart_lotus' },
  ice_serpent: { name: '寒潭', regionId: 'forest', herbCost: 5, minimumPower: 200, foundMaterial: 'ice_crystal' },
  earth_bear: { name: '石林', regionId: 'ruins', herbCost: 8, minimumPower: 800 },
  golden_roc: { name: '天风崖', regionId: 'secret', herbCost: 12, minimumPower: 3200, foundMaterial: 'wind_feather' },
};

export function beastCaptureChance(power: number, minimumPower: number): number {
  return power < minimumPower ? 0 : Math.min(0.9, 0.55 + (power - minimumPower) / 1200);
}

export const BEAST_LIST: Beast[] = Object.values(BEAST_CONFIGS);

// 按品阶分组（供商店按品阶陈列）
export const BEASTS_BY_TIER: Record<number, Beast[]> = BEAST_LIST.reduce(
  (acc, b) => {
    (acc[b.tier] = acc[b.tier] || []).push(b);
    return acc;
  },
  {} as Record<number, Beast[]>,
);
