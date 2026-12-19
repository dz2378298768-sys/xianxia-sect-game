import type { ArtifactType } from '@/types/artifact';
import type { BeastType } from '@/types/beast';
import type { TalismanType } from '@/types/talisman';

/**
 * 炼制与御兽的专属效果表。
 *
 * 这里只记录「能落到现有探索 / 遭遇结算里的效果」：
 * 成功率、免伤、灵草与灵石收益、满意度恢复。
 * 不写范围伤害、反弹、传送等当前系统没有兑现的纸面能力。
 */
export interface EncounterEffect {
  /** 探索遭遇成功率加成（百分点，0.1 = 10%） */
  successChance?: number;
  /** 失败时免除受伤结果的概率 */
  injuryReduction?: number;
  /** 成功时额外灵草 */
  herbBonus?: number;
  /** 成功时额外灵石 */
  spiritStoneBonus?: number;
  /** 失败时最少保留的满意度补偿 */
  satisfactionRestore?: number;
  /** 给玩家看的效果说明 */
  label: string;
}

const TALISMAN_TACTICS: Record<TalismanType, EncounterEffect> = {
  fire_talisman: {
    successChance: 0.05,
    label: '护体灵光，成功率+5%',
  },
  ice_talisman: {
    successChance: 0.03,
    injuryReduction: 0.25,
    label: '寒意牵制，成功率+3%、免伤25%',
  },
  thunder_talisman: {
    successChance: 0.15,
    label: '雷霆破敌，成功率+15%',
  },
  heal_talisman: {
    injuryReduction: 0.5,
    satisfactionRestore: 10,
    label: '生机回护，免伤50%、少掉10满意度',
  },
  teleport_talisman: {
    injuryReduction: 0.6,
    spiritStoneBonus: 30,
    label: '遁地脱身，免伤60%、成功灵石+30',
  },
  stealth_talisman: {
    successChance: 0.1,
    label: '隐匿身形，成功率+10%',
  },
  ward_talisman: {
    injuryReduction: 0.4,
    label: '镇宅护身，免伤40%',
  },
  sword_talisman: {
    successChance: 0.12,
    label: '剑气斩敌，成功率+12%',
  },
  divine_talisman: {
    successChance: 0.1,
    label: '神行探路，成功率+10%',
  },
};

const ARTIFACT_EFFECTS: Record<ArtifactType, EncounterEffect> = {
  flying_sword: { successChance: 0.03, label: '飞剑探路，成功率+3%' },
  defensive_shield: { injuryReduction: 0.2, label: '玄龟盾守御，免伤20%' },
  attack_talisman: { successChance: 0.08, label: '精钢攻坚，成功率+8%' },
  spirit_bottle: { herbBonus: 3, label: '聚灵瓶采药，成功灵草+3' },
  space_ring: { spiritStoneBonus: 50, label: '储物戒搜刮，成功灵石+50' },
  thunder_pearl: { successChance: 0.1, label: '雷霆试探，成功率+10%' },
  bagua_mirror: { injuryReduction: 0.2, label: '八卦镜护体，免伤20%' },
  demon_pagoda: { successChance: 0.12, injuryReduction: 0.1, label: '镇妖塔压阵，成功率+12%、免伤10%' },
};

const BEAST_EFFECTS: Record<BeastType, EncounterEffect> = {
  spirit_fox: { successChance: 0.05, label: '灵狐引路，成功率+5%' },
  mystic_turtle: { injuryReduction: 0.15, label: '玄龟替主，免伤15%' },
  fire_crow: { successChance: 0.08, label: '火鸦焚径，成功率+8%' },
  jade_rabbit: { herbBonus: 5, label: '玉兔识药，成功灵草+5' },
  ice_serpent: { injuryReduction: 0.1, label: '寒蛇冻结，免伤10%' },
  earth_bear: { successChance: 0.06, injuryReduction: 0.08, label: '巨力熊破阵，成功率+6%、免伤8%' },
  golden_roc: { successChance: 0.1, injuryReduction: 0.1, label: '金鹏巡天，成功率+10%、免伤10%' },
};

export function getTalismanTactic(type: TalismanType): EncounterEffect {
  return TALISMAN_TACTICS[type];
}

export function getArtifactEncounterEffect(type: ArtifactType): EncounterEffect {
  return ARTIFACT_EFFECTS[type];
}

export function getBeastEncounterEffect(type: BeastType): EncounterEffect {
  return BEAST_EFFECTS[type];
}

/** 把多个来源的效果合并成一份可结算的加成 */
export function mergeEncounterEffects(...effects: (EncounterEffect | undefined)[]): EncounterEffect {
  return effects.reduce<EncounterEffect>(
    (acc, effect) => {
      if (!effect) return acc;
      return {
        label: acc.label === '' ? effect.label : `${acc.label}；${effect.label}`,
        successChance: (acc.successChance ?? 0) + (effect.successChance ?? 0),
        injuryReduction: (acc.injuryReduction ?? 0) + (effect.injuryReduction ?? 0),
        herbBonus: (acc.herbBonus ?? 0) + (effect.herbBonus ?? 0),
        spiritStoneBonus: (acc.spiritStoneBonus ?? 0) + (effect.spiritStoneBonus ?? 0),
        satisfactionRestore: (acc.satisfactionRestore ?? 0) + (effect.satisfactionRestore ?? 0),
      };
    },
    { label: '' },
  );
}

export function describeEncounterEffect(effect: EncounterEffect | undefined): string {
  return effect?.label || '无额外效果';
}
