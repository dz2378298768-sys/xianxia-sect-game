import type { Ambition, BackgroundStory, Personality, Realm, RealmStage } from '@/types/disciple';

/**
 * 开局 10 名具名弟子的专属档案。
 *
 * 设计目标：终结「全员炼气前期·杂役·100%·名字雷同」的克隆军团观感，
 * 让每位开局弟子一眼可辨——不同的姓名、境界梯队、天赋倾向、性格、来历、
 * 志向、年龄与初始满意度。
 *
 * 工程约束：
 * - 10 人仍全部是 servant 待遇档（从杂役组扣出的苗子），不改动月俸/治理收入口径。
 * - 大境界全部保持 qi（炼气期），与改动前一致——只在前/中/后期做梯队，
 *   避免抬高开局战力/声望基线，扰动长局与事件量。
 * - 满意度全部 > 60，避开离宗判定线；差异只体现在「更满意」的层次上。
 * - 数组按境界从高到低排列，让师承分配时师傅天然位于徒弟之前。
 */
export interface StartingDiscipleProfile {
  name: string;
  realm: Realm;
  realmStage: RealmStage;
  /** 四项天赋基准值：主导属性拉高，形成天才/巧手/铁骨/福星的可辨识差异 */
  talents: {
    rootBone: number;
    spiritRhythm: number;
    constitution: number;
    daoFate: number;
  };
  personality: Personality;
  background: BackgroundStory;
  ambition: Ambition;
  age: number;
  satisfaction: number;
  contributionPoints: number;
  avatarSeed: number;
}

export const STARTING_DISCIPLE_PROFILES: readonly StartingDiscipleProfile[] = [
  {
    name: '沈砚舟', realm: 'qi', realmStage: 'late',
    talents: { rootBone: 86, spiritRhythm: 62, constitution: 68, daoFate: 58 },
    personality: 'diligent', background: 'cultivation_family', ambition: 'dao',
    age: 28, satisfaction: 92, contributionPoints: 28, avatarSeed: 137,
  },
  {
    name: '苏清蘅', realm: 'qi', realmStage: 'late',
    talents: { rootBone: 58, spiritRhythm: 84, constitution: 55, daoFate: 72 },
    personality: 'peaceful', background: 'sect_orphan', ambition: 'protect',
    age: 22, satisfaction: 88, contributionPoints: 20, avatarSeed: 264,
  },
  {
    name: '陆惊鸿', realm: 'qi', realmStage: 'late',
    talents: { rootBone: 80, spiritRhythm: 52, constitution: 76, daoFate: 48 },
    personality: 'aggressive', background: 'wandering_scholar', ambition: 'revenge',
    age: 24, satisfaction: 78, contributionPoints: 15, avatarSeed: 391,
  },
  {
    name: '谢灵汐', realm: 'qi', realmStage: 'mid',
    talents: { rootBone: 50, spiritRhythm: 66, constitution: 52, daoFate: 86 },
    personality: 'friendly', background: 'ancient_heritage', ambition: 'dao',
    age: 19, satisfaction: 95, contributionPoints: 12, avatarSeed: 528,
  },
  {
    name: '裴铁山', realm: 'qi', realmStage: 'mid',
    talents: { rootBone: 70, spiritRhythm: 42, constitution: 92, daoFate: 46 },
    personality: 'generous', background: 'common_folk', ambition: 'protect',
    age: 26, satisfaction: 85, contributionPoints: 18, avatarSeed: 653,
  },
  {
    name: '温若瑾', realm: 'qi', realmStage: 'mid',
    talents: { rootBone: 55, spiritRhythm: 80, constitution: 60, daoFate: 68 },
    personality: 'diligent', background: 'artifact_artisan', ambition: 'longevity',
    age: 21, satisfaction: 90, contributionPoints: 10, avatarSeed: 786,
  },
  {
    name: '云无咎', realm: 'qi', realmStage: 'early',
    talents: { rootBone: 64, spiritRhythm: 48, constitution: 50, daoFate: 76 },
    personality: 'loner', background: 'fallen_noble', ambition: 'revenge',
    age: 23, satisfaction: 72, contributionPoints: 6, avatarSeed: 142,
  },
  {
    name: '唐小满', realm: 'qi', realmStage: 'early',
    talents: { rootBone: 48, spiritRhythm: 58, constitution: 74, daoFate: 70 },
    personality: 'peaceful', background: 'beast_tamer', ambition: 'kinship',
    age: 17, satisfaction: 93, contributionPoints: 8, avatarSeed: 319,
  },
  {
    name: '顾长风', realm: 'qi', realmStage: 'early',
    talents: { rootBone: 72, spiritRhythm: 46, constitution: 80, daoFate: 44 },
    personality: 'lazy', background: 'common_folk', ambition: 'longevity',
    age: 25, satisfaction: 80, contributionPoints: 5, avatarSeed: 874,
  },
  {
    name: '白芷汀', realm: 'qi', realmStage: 'early',
    talents: { rootBone: 46, spiritRhythm: 76, constitution: 52, daoFate: 80 },
    personality: 'greedy', background: 'cultivation_family', ambition: 'dao',
    age: 20, satisfaction: 84, contributionPoints: 9, avatarSeed: 951,
  },
];
