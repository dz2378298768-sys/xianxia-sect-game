/**
 * 宗门等级门槛 / 解锁 / 上限 / 声望增长数值表。
 * 第三册契约：数值表属于 L1 配置，住 src/data/；src/types 只留类型与名称映射。
 */
import type { SectLevel, SectLevelRequirements } from '@/types/game';

export const SectLevelRequirementsMap: Record<SectLevel, SectLevelRequirements> = {
  founding: { 
    reputation: 0, 
    spiritStones: 0, 
    promotionCost: 0,
  },
  known: { 
    reputation: 100, 
    spiritStones: 500, 
    discipleCount: 10,
    promotionCost: 300,
  },
  famous: { 
    reputation: 300, 
    spiritStones: 2000, 
    level2Buildings: 2, 
    promotionCost: 1000,
  },
  dominant: { 
    reputation: 800, 
    spiritStones: 5000, 
    level3Buildings: 1, 
    elderCount: 3,
    promotionCost: 3000,
  },
  eternal: { 
    reputation: 2000, 
    spiritStones: 20000, 
    allLevel2: true, 
    elderCount: 5,
    promotionCost: 10000,
  },
};

// 各等级解锁的建筑类型
export const SectLevelUnlockBuildings: Record<SectLevel, string[]> = {
  founding: ['mountain_gate', 'lecture_hall', 'servant_hall', 'outer_residence', 'secret_library'],
  known: ['inner_residence', 'pill_hall'],
  famous: ['core_residence', 'forge_hall', 'talisman_hall', 'array_hall'],
  dominant: ['cave_mansion', 'spirit_beast_garden'],
  eternal: ['skyscraper_tower'],
};

// 各等级解锁的功能
export const SectLevelUnlockFeatures: Record<SectLevel, string[]> = {
  founding: ['基础修炼', '弟子劳作'],
  known: ['公开招募弟子', '择优录取'],
  famous: ['秘境探索（初级）', '驻守凡人城池'],
  dominant: ['秘境探索（中高级）', '宗门外交'],
  eternal: ['飞升试炼', '上古秘境探索'],
};

// 各等级的弟子上限（null表示无上限）
export const SectLevelDiscipleCap: Record<SectLevel, number | null> = {
  founding: 20,
  known: 40,
  famous: 100,
  dominant: 200,
  eternal: null,
};

// 各等级的声望上限（null表示无上限）
export const SectLevelReputationCap: Record<SectLevel, number | null> = {
  founding: 100,
  known: 300,
  famous: 800,
  dominant: 2000,
  eternal: null,
};

// 声望增长配置
export const ReputationGrowthConfig = {
  baseGrowth: 1,           // 基础每月增长
  discipleWeight: 0.3,     // 每名弟子增加的系数（百分比）
  combatWeight: 0.0001,    // 每点战力增加的系数
  maxMultiplier: 2.0,      // 最大系数加成（200%）
};
