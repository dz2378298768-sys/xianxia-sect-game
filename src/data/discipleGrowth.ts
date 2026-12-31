/**
 * 弟子成长数值表（性格倍率 / 背景效果 / 志向效果 / 突破数据）。
 * 第三册契约：数值表属于 L1 配置，住 src/data/；src/types 只留类型与名称映射。
 */
import type {
  Personality, BackgroundStory, BackgroundEffects, Ambition, AmbitionEffects, Realm, BreakthroughInfo,
} from '@/types/disciple';

/** 性格对修炼速度的倍率修正 */
export const PERSONALITY_CULTIVATION_MULT: Record<Personality, number> = {
  diligent: 1.05,
  lazy: 0.95,
  aggressive: 1.0,
  peaceful: 1.0,
  greedy: 1.0,
  generous: 1.0,
  loner: 1.0,
  friendly: 1.0,
};

/** 性格对满意度变化的修正 */
export const PERSONALITY_SATISFACTION_MOD: Record<Personality, number> = {
  diligent: 1.0,
  lazy: 1.0,
  aggressive: 1.2,   // 好斗：满意度变化更剧烈
  peaceful: 0.8,     // 平和：满意度更稳定
  greedy: 1.3,       // 贪婪：对灵石奖励更敏感
  generous: 0.9,
  loner: 1.1,
  friendly: 0.9,
};

/** 性格对叛逃概率的修正倍率 */
export const PERSONALITY_DEFECTION_MULT: Record<Personality, number> = {
  diligent: 0.7,
  lazy: 1.3,
  aggressive: 1.1,
  peaceful: 0.6,
  greedy: 1.2,
  generous: 0.8,
  loner: 1.5,
  friendly: 0.7,
};

/** 性格对交友概率的修正倍率 */
export const PERSONALITY_FRIEND_MULT: Record<Personality, number> = {
  diligent: 1.0,
  lazy: 1.0,
  aggressive: 0.7,
  peaceful: 1.2,
  greedy: 0.8,
  generous: 1.3,
  loner: 0.4,
  friendly: 1.5,
};

export const BACKGROUND_EFFECTS: Record<BackgroundStory, BackgroundEffects> = {
  common_folk: { description: '无特殊加成' },
  cultivation_family: { rootBoneBonus: 5, spiritRhythmBonus: 5, description: '根骨+5，灵韵+5' },
  wandering_scholar: { daoFateBonus: 10, description: '命数+10' },
  sect_orphan: { cultivationSpeedBonus: 3, description: '修炼速度+3%' },
  fallen_noble: { rootBoneBonus: 8, description: '根骨+8' },
  ancient_heritage: { daoFateBonus: 15, cultivationSpeedBonus: 5, description: '命数+15，修炼速度+5%' },
  beast_tamer: { constitutionBonus: 8, description: '体质+8' },
  artifact_artisan: { spiritRhythmBonus: 8, description: '灵韵+8' },
};

export const AMBITION_EFFECTS: Record<Ambition, AmbitionEffects> = {
  dao:       { cultivationMult: 1.06, breakthroughBonus: 6, combatMult: 1.00, satisfactionLossMult: 1.10, favoredBuildings: ['forge_hall', 'lecture_hall'] },
  revenge:   { cultivationMult: 1.00, breakthroughBonus: 2, combatMult: 1.10, satisfactionLossMult: 1.15, favoredBuildings: ['mountain_gate', 'talisman_hall'] },
  protect:   { cultivationMult: 1.00, breakthroughBonus: 1, combatMult: 1.05, satisfactionLossMult: 0.70, favoredBuildings: ['mountain_gate', 'servant_hall'] },
  kinship:   { cultivationMult: 1.00, breakthroughBonus: 1, combatMult: 1.00, satisfactionLossMult: 0.85, favoredBuildings: ['spirit_beast_garden', 'lecture_hall'] },
  longevity: { cultivationMult: 1.03, breakthroughBonus: 4, combatMult: 1.00, satisfactionLossMult: 0.90, favoredBuildings: ['pill_hall', 'forge_hall'] },
};

export const BreakthroughData: Record<Realm, BreakthroughInfo> = {
  mortal: { realm: 'mortal', baseSuccessRate: 100, failureBonus: 0, pillBonus: 0, regressPercent: 0 },
  qi: { realm: 'qi', baseSuccessRate: 100, failureBonus: 0, pillBonus: 0, regressPercent: 0 },
  foundation: { realm: 'foundation', baseSuccessRate: 80, failureBonus: 5, pillBonus: 15, regressPercent: 5 },
  golden: { realm: 'golden', baseSuccessRate: 60, failureBonus: 8, pillBonus: 20, regressPercent: 5 },
  nascent: { realm: 'nascent', baseSuccessRate: 40, failureBonus: 10, pillBonus: 25, regressPercent: 8 },
  spirit: { realm: 'spirit', baseSuccessRate: 20, failureBonus: 12, pillBonus: 30, regressPercent: 8 },
};
