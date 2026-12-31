/**
 * 藏经阁功法 / 战技体系配置（Books）：书种、品阶、属性、学习消耗、加成、初始藏书与讲经堂配置。
 * 从 data/buildings.ts 拆出：建筑文件只管建筑，书只归书。
 */
// 藏经阁配置 - 功法和战技
export type BookType = 'technique' | 'battle'; // 功法/战技
export type BookTier = 'qi' | 'foundation' | 'golden' | 'nascent'; // 炼气/筑基/金丹/元婴
export type BookAttribute = 'gold' | 'wood' | 'water' | 'fire' | 'earth' | 'thunder' | 'wind' | 'ice' | 'universal'; // 属性

export const BookAttributeNames: Record<BookAttribute, string> = {
  gold: '金',
  wood: '木',
  water: '水',
  fire: '火',
  earth: '土',
  thunder: '雷',
  wind: '风',
  ice: '冰',
  universal: '通用',
};

export interface BookConfig {
  id: string;
  type: BookType;
  tier: BookTier;
  attribute: BookAttribute; // 功法属性
  name: string;
  description: string;
  cultivationBonus: number;     // 修炼速度加成（功法用）
  combatBonus: number;          // 战斗力加成（两者都用）
  quality: number;              // 品质 0-100，决定加成高低
  learnDays: number;            // 学习所需月数
}

export const BookTierNames: Record<BookTier, string> = {
  qi: '炼气',
  foundation: '筑基',
  golden: '金丹',
  nascent: '元婴',
};

export const BookTypeNames: Record<BookType, string> = {
  technique: '功法',
  battle: '战技',
};

// 各层功法/战技学习消耗（贡献点/本）和购买价格（灵石/本）
export const BOOK_TIER_COSTS: Record<BookTier, { learnCost: number; buyPrice: number }> = {
  qi: { learnCost: 100, buyPrice: 500 },
  foundation: { learnCost: 300, buyPrice: 1500 },
  golden: { learnCost: 800, buyPrice: 4000 },
  nascent: { learnCost: 2000, buyPrice: 10000 },
};

// 各层功法基础修炼速度加成（功法用）和战力加成（战技用）
export const BOOK_TIER_BONUSES: Record<BookTier, { cultivation: number; combat: number }> = {
  qi: { cultivation: 10, combat: 15 },
  foundation: { cultivation: 20, combat: 25 },
  golden: { cultivation: 35, combat: 40 },
  nascent: { cultivation: 50, combat: 60 },
};

// 根骨决定功法/战技/居所/讲经堂/秘籍等一切「修炼增幅」的发挥比例（2026-08-04 非线性，强化天赋差异）
//   根骨 20 → 0.15（差天赋仅发挥 15% buff 效果——学了功法也基本没用）
//   根骨 40 → 0.40
//   根骨 50 → 0.57 （普通弟子：buff 只能拿到 ~57%）
//   根骨 60 → 0.73
//   根骨 80 → 1.00 （刚好 100%）
//   根骨 100→ 1.25 （溢出，强天赋能「超额发挥」功法效果）
export function getRootBoneEffectiveness(rootBone: number): number {
  // 曲线：0.15 + ((rb-20)/80)^1.8 × 0.95
  // 根骨 20→0.15, 40→0.23, 60→0.42, 80→0.70, 100→1.05
  const t = Math.max(0, (rootBone - 20) / 80);
  return Math.round((0.15 + Math.pow(t, 1.8) * 0.95) * 100) / 100;
}

// 初始通用功法/战技定义（每层1本通用功法 + 1本通用战技）
export const INITIAL_LIBRARY_BOOKS: { tier: BookTier; type: BookType; name: string; description: string; cultivationBonus: number; combatBonus: number }[] = [
  { tier: 'qi', type: 'technique', name: '引气诀', description: '炼气期通用功法，引导天地灵气入体', cultivationBonus: 10, combatBonus: 0 },
  { tier: 'qi', type: 'battle', name: '基础剑术', description: '炼气期通用战技，最基础的剑法', cultivationBonus: 0, combatBonus: 15 },
  { tier: 'foundation', type: 'technique', name: '凝元功', description: '筑基期通用功法，凝聚天地元气', cultivationBonus: 20, combatBonus: 0 },
  { tier: 'foundation', type: 'battle', name: '御风剑法', description: '筑基期通用战技，御风行剑', cultivationBonus: 0, combatBonus: 25 },
  { tier: 'golden', type: 'technique', name: '金丹心经', description: '金丹期通用功法，凝练金丹之道', cultivationBonus: 35, combatBonus: 0 },
  { tier: 'golden', type: 'battle', name: '天罡战诀', description: '金丹期通用战技，天罡战气', cultivationBonus: 0, combatBonus: 40 },
  { tier: 'nascent', type: 'technique', name: '元婴化神录', description: '元婴期通用功法，元婴化神之道', cultivationBonus: 50, combatBonus: 0 },
  { tier: 'nascent', type: 'battle', name: '太虚神诀', description: '元婴期通用战技，太虚神力', cultivationBonus: 0, combatBonus: 60 },
];

// 讲经堂配置
export const LECTURE_CONFIG = {
  // 听讲消耗
  lectureCost: 5,      // 每次听讲消耗贡献点
  baseLectureBonus: 10, // 基础修炼速度加成（百分比）
  lectureDuration: 1,   // 加成持续月数

  // 讲师要求
  lecturerMinStatus: 'inner',  // 至少内门弟子才能担任讲师

  // 讲师收益
  lecturerBonusPerStudent: 5,  // 每个听讲学生给讲师带来的贡献点
};
