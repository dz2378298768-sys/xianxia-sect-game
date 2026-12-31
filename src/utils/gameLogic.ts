import type { Disciple, HiddenTalents, Realm, DiscipleStatus, PromotionRules, RealmStage, DeducingBook, DiscipleBackpackItem, Personality, BackgroundStory, DisciplePreference } from '@/types/disciple';
import type { FallenDisciple } from '@/types/enshrinement';
import { getEnshrinementBonus } from '@/domain/enshrinement';
import type { SectSchool } from '@/types/game';
import { SCHOOL_TALENT_TREES, SectLevelOrder, ReputationGrowthConfig } from '@/types/game';
import type { CombatPowerBreakdown, SectCombatSummary } from '@/types/combat';
import { RealmOrder, RealmStageOrder, DiscipleStatusNames, BreakthroughData, RealmNames, PERSONALITY_CULTIVATION_MULT, PERSONALITY_DEFECTION_MULT, PERSONALITY_FRIEND_MULT, BACKGROUND_EFFECTS, AMBITION_EFFECTS } from '@/types/disciple';
import type { Ambition } from '@/types/disciple';
import type { Building, BuildingType } from '@/types/building';
import { RESIDENCE_TYPES_WITH_CAVE } from '@/types/building';
import { BUILDING_CONFIGS, INITIAL_BUILDING_TYPES, getRootBoneEffectiveness, BOOK_TIER_BONUSES } from '@/data/buildings';
import { laborCapacityOf } from '@/domain/laborPool';
import type { BookConfig, BookTier, BookType, BookAttribute } from '@/data/buildings';
import { getRandomConstitution, CONSTITUTIONS } from '@/data/constitutions';
import { generateId, generateDiscipleName, generateChildName, randomInt, randomFloat, clamp } from '@/utils/random';
import { generateTalentDisplay, calculateLifespan, generateSpiritRoots } from '@/utils/calculations';
import { canLearnBook, generateRandomBook } from '@/utils/bookGenerator';
import type { MonthlyReport, GameDate, Notification, SectHistoryEntry, SectHistoryType, BuildingEvent, ChoiceEvent, ChainEvent, PendingChainEvent, CalamityEvent, SectLevel, Trial, SectActiveEffect } from '@/types/game';
import { computeBuildingOutput, computeMaintenance, recomputeCultivationSpeed, computeMonthlyContribution, MAINTENANCE_MONTHLY_SCALE } from '@/domain/balance';
import { ARTIFACT_CONFIGS } from '@/data/artifacts';
import { TALISMAN_CONFIGS } from '@/data/talismans';
import { BEAST_CONFIGS } from '@/data/beasts';
import type { PillInventory, PillType } from '@/types/pill';
import type { ArtifactInventory, ArtifactType } from '@/types/artifact';
import type { TalismanInventory, TalismanType } from '@/types/talisman';
import type { BeastInventory, BeastType } from '@/types/beast';
import { SPECIAL_MATERIALS } from '@/data/specialMaterials';
import { getDiscipleSpecialty, specialtyMatchesBuilding } from '@/domain/specialty';
import { deriveIdentityFromStatus } from '@/domain/identityAuthority';

/** 成年年龄：未满此岁的弟子（主要是道侣子嗣）只修炼、不劳作 */
export const ADULT_AGE = 16;

/** 启蒙年龄：未满此岁的稚子尚未开蒙，不增长修为 */
export const CULTIVATION_START_AGE = 6;

export function autoAssignBuilding(disciple: Disciple, buildings: Building[]): { buildingId: string | null; newBuildings: Building[] } {
  // 稚子不安排工作，等成年后由月度重分配自动上岗
  if (disciple.age < ADULT_AGE) {
    return { buildingId: null, newBuildings: buildings };
  }

  const statusOrder: DiscipleStatus[] = ['mortal', 'servant', 'outer', 'inner', 'core', 'elder'];
  const discipleIndex = statusOrder.indexOf(disciple.status as DiscipleStatus);
  const realmIndex = RealmOrder.indexOf(disciple.realm);

  const availableBuildings = buildings.filter(b => {
    if (b.status !== 'active') return false;
    if (b.discipleCapacity <= 0) return false;
    if (b.assignedDisciples.length >= b.discipleCapacity) return false;

    // 跳过居所类建筑（居所由专门的函数分配）
    if (RESIDENCE_TYPES_WITH_CAVE.includes(b.type)) return false;

    // 跳过藏经阁（学习场所，弟子通过 learnBook 主动学习，不参与自动工作分配）
    if (b.type === 'secret_library') return false;

    // 检查准入条件
    if (b.minDiscipleStatus) {
      const buildingMinIndex = statusOrder.indexOf(b.minDiscipleStatus);
      if (discipleIndex < buildingMinIndex) return false;
    }

    return true;
  });

  if (availableBuildings.length === 0) {
    return { buildingId: null, newBuildings: buildings };
  }

  // 生产工作堂集合：弟子应优先填入这些堂口为宗门生产物资，
  // 而非堆在山门(防御驻守)或讲经堂(听讲)等非生产场所。
  const WORK_HALL_TYPES = new Set([
    'servant_hall', 'pill_hall', 'forge_hall', 'talisman_hall', 'array_hall', 'spirit_beast_garden',
    // 细分生产建筑（丹道/器道专精适配），与中间代灵田/灵矿一并纳入生产优先级
    'herb_garden', 'material_workshop', 'spirit_farm', 'spirit_mine',
  ]);

  // 按建筑类型计算单名弟子的天赋匹配度（越高越适合在该堂工作）
  const talentScoreFor = (type: string): number => {
    const { rootBone, spiritRhythm, daoFate } = disciple.hiddenTalents;
    switch (type) {
      case 'servant_hall':        return spiritRhythm * 0.8 + 20;
      case 'pill_hall':           return spiritRhythm * 1.5;
      case 'forge_hall':          return spiritRhythm * 1.0 + rootBone * 0.6;
      case 'talisman_hall':       return spiritRhythm * 0.8 + daoFate * 0.7;
      case 'array_hall':          return rootBone * 0.6 + spiritRhythm * 0.4 + 15;
      case 'spirit_beast_garden': return daoFate * 1.0 + rootBone * 0.3;
      case 'herb_garden':         return spiritRhythm * 1.3 + 10;
      case 'spirit_farm':         return spiritRhythm * 1.1 + 15;
      case 'material_workshop':   return rootBone * 0.7 + spiritRhythm * 0.6 + 10;
      case 'spirit_mine':         return rootBone * 1.2 + 10;
      case 'mountain_gate':       return daoFate * 0.5 + 10;
      case 'lecture_hall':        return spiritRhythm * 0.6 + rootBone * 0.4 + 15;
      default:                    return 30;
    }
  };

  // 专精：由天赋/性格/背景推导，匹配堂口时优先安排
  const specialty = getDiscipleSpecialty(disciple);

  const buildingScores: { building: Building; score: number }[] = availableBuildings.map(building => {
    // 1. 天赋匹配度（主因素）：弟子应进入其天赋最能发挥的堂口
    const talent = talentScoreFor(building.type);

    // 2. 生产优先级：生产工作堂 ×1.3，非生产(山门/讲经) ×1.0，避免弟子堆在非生产场所
    const productionPriority = WORK_HALL_TYPES.has(building.type) ? 1.3 : 1.0;

    // 3. 空缺系数：越空的堂越优先(0.5 + 空闲比例)，鼓励弟子分散到多座生产堂，
    //    而非全部堆进同一座得分最高的堂。空堂=1.5，半满=1.0，将满=0.6。
    const freeRatio = building.discipleCapacity > 0
      ? (building.discipleCapacity - building.assignedDisciples.length) / building.discipleCapacity
      : 0;
    const fillFactor = 0.5 + freeRatio;

    // 4. 修为加成：高境界弟子权重略高（经验更丰富）
    const realmBonus = 1 + realmIndex * 0.15;

    // 贡献优先级：弟子贡献越低，越倾向去高贡献产出的工作建筑赚贡献
    // 高贡献建筑（如丹堂/炼器堂）monthlyContributionCost 高，意味着贡献产出高
    const buildingContributionYield = building.monthlyContributionCost ?? 0;
    const discipleNeedContribution = disciple.contributionPoints < 100 ? 1 : 0; // 贡献不足100视为需要赚贡献
    const contributionPriority = 1 + discipleNeedContribution * (buildingContributionYield / 20);

    // 志向偏好：弟子更愿意去符合自身志向的堂口
    const ambition = getAmbitionEffects(disciple.ambition);
    const ambitionPriority = ambition?.favoredBuildings.includes(building.type) ? 1.35 : 1;

    // 专精偏好：专精与堂口匹配时最优先，与志向加成叠乘
    const specialtyPriority = specialtyMatchesBuilding(specialty, building.type) ? 1.5 : 1;

    const score = talent * productionPriority * fillFactor * realmBonus * contributionPriority * ambitionPriority * specialtyPriority;
    return { building, score };
  });

  buildingScores.sort((a, b) => b.score - a.score);

  const bestBuilding = buildingScores[0].building;

  const newBuildings = buildings.map(b =>
    b.id === bestBuilding.id
      ? { ...b, assignedDisciples: [...b.assignedDisciples, disciple.id] }
      : b
  );

  return { buildingId: bestBuilding.id, newBuildings };
}

/** 单名师傅最多同时收的徒弟数 */
export const MAX_APPRENTICES_PER_MASTER = 3;

/**
 * 每月自动收徒：为尚无师承的外门/内门弟子指派师傅。
 *
 * 规则：
 *  - 师傅须为核心弟子或长老、已成年，且境界至少高出徒弟 1 个大境界；
 *  - 每名师傅最多 3 名徒弟，道侣之间不结师徒；
 *  - 优先同堂口，其次徒弟少、境界高者。
 *  - 未成年稚子、杂役与凡人不在收徒范围内。
 *
 * 以 disciple.master（师傅名称）为唯一数据源，同时维护师傅的 apprenticeIds 便于展示。
 */
export function autoAssignMasters(disciples: Disciple[]): Disciple[] {
  const masters = disciples.filter(d =>
    (d.status === 'core' || d.status === 'elder') && d.age >= ADULT_AGE,
  );
  if (masters.length === 0) return disciples;

  const result = disciples.map(d => ({ ...d }));
  const byId = new Map(result.map(d => [d.id, d]));
  const existingNames = new Set(result.map(d => d.name));

  // 师傅已离宗/身故：解除陈旧师承，本月经脉可另投名师
  for (const d of result) {
    if (d.master && !existingNames.has(d.master)) d.master = null;
  }

  // 现有徒弟数（按师傅名称统计）
  const apprenticeCount = new Map<string, number>();
  for (const d of result) {
    if (d.master) apprenticeCount.set(d.master, (apprenticeCount.get(d.master) || 0) + 1);
  }

  // 待收徒弟子：高境界优先，便于强者先拜入名师
  const candidates = result
    .filter(d => !d.master && d.age >= ADULT_AGE && (d.status === 'outer' || d.status === 'inner'))
    .sort((a, b) => RealmOrder.indexOf(b.realm) - RealmOrder.indexOf(a.realm));

  for (const apprentice of candidates) {
    const apprenticeRealmIndex = RealmOrder.indexOf(apprentice.realm);
    const available = masters
      .map(m => byId.get(m.id)!)
      .filter(m =>
        m.id !== apprentice.id &&
        m.daoPartner !== apprentice.name &&
        apprentice.daoPartner !== m.name &&
        RealmOrder.indexOf(m.realm) >= apprenticeRealmIndex + 1 &&
        (apprenticeCount.get(m.name) || 0) < MAX_APPRENTICES_PER_MASTER,
      );
    if (available.length === 0) continue;

    available.sort((a, b) => {
      const aSame = a.assignedBuilding && a.assignedBuilding === apprentice.assignedBuilding ? 1 : 0;
      const bSame = b.assignedBuilding && b.assignedBuilding === apprentice.assignedBuilding ? 1 : 0;
      if (aSame !== bSame) return bSame - aSame;
      const aCount = apprenticeCount.get(a.name) || 0;
      const bCount = apprenticeCount.get(b.name) || 0;
      if (aCount !== bCount) return aCount - bCount;
      return RealmOrder.indexOf(b.realm) - RealmOrder.indexOf(a.realm);
    });

    const master = available[0];
    apprentice.master = master.name;
    master.apprenticeIds = [...(master.apprenticeIds || []), apprentice.id];
    apprenticeCount.set(master.name, (apprenticeCount.get(master.name) || 0) + 1);
  }

  return result;
}

/**
 * 各身份对应的"应住居所"类型——唯一来源（闭集全键映射，漏一种身份 TS 直接报错；
 * 见 docs/DATA_CONTRACT_STANDARD.md §二.2）。
 * 杂役/凡人同样要占床位（睡外门居所通铺），否则宗门可以无限招收杂役刷灵石。
 */
export const RESIDENCE_STATUS_MAP: Record<DiscipleStatus, BuildingType> = {
  mortal: 'outer_residence',
  servant: 'outer_residence',
  outer: 'outer_residence',
  inner: 'inner_residence',
  core: 'core_residence',
  elder: 'cave_mansion',
};

/** 居所等级从低到高的唯一顺序（满意度判定与自动分配共用，不要在别处手抄）。 */
export const RESIDENCE_TIER_ORDER: readonly BuildingType[] = [
  'outer_residence',
  'inner_residence',
  'core_residence',
  'cave_mansion',
] as const;

/** 某身份应住的居所类型（唯一入口）。 */
export function requiredResidenceTypeOf(status: DiscipleStatus): BuildingType {
  return RESIDENCE_STATUS_MAP[status];
}

export function autoAssignResidence(disciple: Disciple, buildings: Building[]): { buildingId: string | null; newBuildings: Building[] } {
  // 局部有序数组：cave_mansion→core→inner→outer（降序），用于"从弟子身份对应居所往低级居所回退查找空位"
  const RESIDENCE_ORDERED: readonly BuildingType[] = [...RESIDENCE_TIER_ORDER].reverse();

  const targetType = RESIDENCE_STATUS_MAP[disciple.status];
  if (!targetType) {
    return { buildingId: null, newBuildings: buildings };
  }
  const targetIndex = RESIDENCE_ORDERED.indexOf(targetType);

  // 只从居所类建筑中移除弟子，不影响工作建筑
  let buildingsWithoutDisciple = buildings.map(b => ({
    ...b,
    assignedDisciples: RESIDENCE_TYPES_WITH_CAVE.includes(b.type)
      ? b.assignedDisciples.filter(id => id !== disciple.id)
      : b.assignedDisciples,
  }));

  for (let i = targetIndex; i < RESIDENCE_ORDERED.length; i++) {
    const type = RESIDENCE_ORDERED[i];
    let available = buildingsWithoutDisciple.find(b =>
      b.type === type &&
      b.status === 'active' &&
      b.assignedDisciples.length < b.discipleCapacity
    );

    if (!available && i === targetIndex) {
      const closedResidence = buildingsWithoutDisciple.find(b =>
        b.type === type &&
        b.status === 'closed' &&
        // 复活前必须确认真的有床位：满员的关闭居所一旦复活，下一个人就会被硬塞进去，
        // 造成「外门居所 14/10」这种超编永远消化不掉。
        b.assignedDisciples.length < b.discipleCapacity
      );
      if (closedResidence) {
        buildingsWithoutDisciple = buildingsWithoutDisciple.map(b =>
          b.id === closedResidence.id ? { ...b, status: 'active' } : b
        );
        available = buildingsWithoutDisciple.find(b => b.id === closedResidence.id);
      }
    }

    if (available) {
      const newBuildings = buildingsWithoutDisciple.map(b =>
        b.id === available.id
          ? {
              ...b,
              assignedDisciples: b.assignedDisciples.includes(disciple.id)
                ? b.assignedDisciples
                : [...b.assignedDisciples, disciple.id],
            }
          : b
      );
      return { buildingId: available.id, newBuildings };
    }
  }

  return { buildingId: null, newBuildings: buildingsWithoutDisciple };
}

/**
 * 每月自动任命堂主：为每座工作堂口选出堂内身份最高的弟子担任堂主。
 *
 * 任命优先级：身份(elder>core>inner>outer>servant>mortal) > 境界 > 贡献点。
 * 每月重算：高身份弟子加入后自动顶替原堂主，原堂主卸任。
 * 一名弟子至多管理一座堂；居所/藏经阁不任命堂主。
 *
 * 玩家无需手动分配堂主。
 */
export function autoAssignManagers(
  disciples: Disciple[],
  buildings: Building[],
): { disciples: Disciple[]; buildings: Building[] } {
  const RESIDENCE_TYPES_SET = new Set<string>(RESIDENCE_TYPES_WITH_CAVE);
  const SKIP_TYPES = new Set(['secret_library']); // 学习场所不任命堂主

  const statusRank: Record<DiscipleStatus, number> = {
    mortal: 0, servant: 1, outer: 2, inner: 3, core: 4, elder: 5,
  };

  // 堂主任命规则：必须金丹期（golden）及以上
  const goldenIndex = RealmOrder.indexOf('golden');

  // 先保留玩家手动锁定的 manager（managerLocked 为 true）：
  //  - managerId 与 managingBuilding 关系直接沿用，不再被覆盖。
  //  - 若堂主不在 assignedDisciples 中，加入 assignedDisciples（确保归属此堂生产）。
  let newBuildings = buildings.map(b => ({ ...b, assignedDisciples: [...b.assignedDisciples] }));
  let newDisciples = disciples.map(d => ({ ...d }));
  const managedDiscipleIds = new Set<string>();

  // ========== 先处理锁定的堂主 ==========
  for (const b of newBuildings) {
    if (b.managerLocked && b.managerId) {
      const m = newDisciples.find(d => d.id === b.managerId);
      if (!m || RealmOrder.indexOf(m.realm) < goldenIndex) {
        // 修为已不足，解除锁定并降级为自动
        b.managerLocked = false;
      } else {
        // 登记该弟子已担任此堂主：managingBuilding 设为此建筑，加入 assignedDisciples，移出他堂
        if (!b.assignedDisciples.includes(b.managerId)) {
          if (b.assignedDisciples.length < b.discipleCapacity) {
            b.assignedDisciples.push(b.managerId);
          } else {
            // 容量不足：仍锁定，但无法将堂主加入 assignedDisciples——跳过以免覆盖他堂
          }
        }
        // 从其他堂 assignedDisciples 移出（防止他同时出现在两堂），但保留居所
        for (const other of newBuildings) {
          if (other.id === b.id) continue;
          if (RESIDENCE_TYPES_SET.has(other.type)) continue;
          if (other.assignedDisciples.includes(b.managerId)) {
            other.assignedDisciples = other.assignedDisciples.filter(id => id !== b.managerId);
          }
        }
        m.managingBuilding = b.id;
        managedDiscipleIds.add(b.managerId);
      }
    }
  }

  // ========== 再处理未锁定的堂主 ==========
  newBuildings = newBuildings.map(b => {
    if (b.status !== 'active') return { ...b, managerId: b.managerLocked ? b.managerId : null };
    if (b.discipleCapacity <= 0) return { ...b, managerId: b.managerLocked ? b.managerId : null };
    if (RESIDENCE_TYPES_SET.has(b.type)) return { ...b, managerId: b.managerLocked ? b.managerId : null };
    if (SKIP_TYPES.has(b.type)) return { ...b, managerId: b.managerLocked ? b.managerId : null };
    if (b.managerLocked) return b; // 已在上面处理

    // 候选 = 当前在堂内 + 修为金丹期及以上的弟子
    const candidates = newDisciples.filter(d =>
      b.assignedDisciples.includes(d.id) &&
      RealmOrder.indexOf(d.realm) >= goldenIndex,
    );
    if (candidates.length === 0) return { ...b, managerId: null };

    // 排序：专精匹配该堂 > 身份 > 境界 > 贡献点
    candidates.sort((a, c) => {
      const aMatch = specialtyMatchesBuilding(getDiscipleSpecialty(a), b.type) ? 1 : 0;
      const cMatch = specialtyMatchesBuilding(getDiscipleSpecialty(c), b.type) ? 1 : 0;
      if (aMatch !== cMatch) return cMatch - aMatch;
      const sr = (statusRank[c.status] || 0) - (statusRank[a.status] || 0);
      if (sr !== 0) return sr;
      const rr = RealmOrder.indexOf(c.realm) - RealmOrder.indexOf(a.realm);
      if (rr !== 0) return rr;
      return (c.contributionPoints || 0) - (a.contributionPoints || 0);
    });

    // 一名弟子至多管理一座堂：优先选尚未管理他堂的候选
    const chosen = candidates.find(c => !managedDiscipleIds.has(c.id));
    if (!chosen) return { ...b, managerId: null };

    managedDiscipleIds.add(chosen.id);
    newDisciples = newDisciples.map(d =>
      d.id === chosen.id ? { ...d, managingBuilding: b.id } : d
    );

    return { ...b, managerId: chosen.id };
  });

  // 对非当前管理的弟子，清空 managingBuilding（保留锁定堂的）
  newDisciples = newDisciples.map(d => {
    if (d.managingBuilding && !managedDiscipleIds.has(d.id)) {
      return { ...d, managingBuilding: null };
    }
    return d;
  });

  return { disciples: newDisciples, buildings: newBuildings };
}

/**
 * 每月重新分配：为没有工作的弟子分配建筑，为居所不匹配的弟子重新分配居所
 * 同时处理新入门弟子和晋升后弟子未分配的问题。
 *
 * 玩家分配保护：
 *  - 若 Disciple.assignedBuilding 非空，视为玩家手动指定；除非该建筑已关闭/不存在/身份不匹配/满员，
 *    否则坚持让该弟子留在 assignedBuilding。
 *  - 堂主 (managingBuilding 非空)：若在其管理堂 assignedDisciples 中就保留。
 */
export function monthlyReassign(
  disciples: Disciple[],
  buildings: Building[],
): { disciples: Disciple[]; buildings: Building[] } {
  let currentBuildings = buildings.map(b => ({ ...b, assignedDisciples: [...b.assignedDisciples] }));
  const currentDisciples = disciples.map(d => ({ ...d }));

  // 存量自愈：历史 bug（如「复活满员关闭居所」）会让居所超编，或让同一弟子在同一建筑里重复登记。
  // 每月同步时先按容量裁剪：保留先登记者，多出来的床位下一轮由 autoAssignResidence 重新争抢，
  // 避免超编数字一直挂在界面上、也无法通过正常操作消化。
  currentBuildings = currentBuildings.map(b => {
    const deduped = Array.from(new Set(b.assignedDisciples));
    if (deduped.length > b.discipleCapacity) {
      return { ...b, assignedDisciples: deduped.slice(0, Math.max(0, b.discipleCapacity)) };
    }
    return deduped.length === b.assignedDisciples.length ? b : { ...b, assignedDisciples: deduped };
  });

  const RESIDENCE_TYPES_SET = new Set<string>(RESIDENCE_TYPES_WITH_CAVE);
  const statusOrder: DiscipleStatus[] = ['mortal', 'servant', 'outer', 'inner', 'core', 'elder'];

  for (const disciple of currentDisciples) {
    // 跳过凡人和长老
    if (disciple.status === 'mortal' || disciple.status === 'elder') continue;

    // 稚子只修炼不劳作：床位在出生时已分配，成年后自然进入下方分配流程
    if (disciple.age < ADULT_AGE) {
      disciple.assignedBuilding = null;
      continue;
    }

    // ========== 玩家手动分配：assignedBuilding 优先 ==========
    let assignedOk = false;
    if (disciple.assignedBuilding) {
      const target = currentBuildings.find(b => b.id === disciple.assignedBuilding);
      if (target && target.status === 'active' && !RESIDENCE_TYPES_SET.has(target.type)) {
        // 身份门槛
        const minIdx = target.minDiscipleStatus ? statusOrder.indexOf(target.minDiscipleStatus) : 0;
        const myIdx = statusOrder.indexOf(disciple.status as DiscipleStatus);
        if (myIdx >= minIdx) {
          // 若不在 assignedDisciples 中且未满，加入
          if (!target.assignedDisciples.includes(disciple.id) &&
              target.assignedDisciples.length < target.discipleCapacity) {
            target.assignedDisciples.push(disciple.id);
          }
          // 若此时仍不在该堂（可能满员），就不强行，继续下一个逻辑
          if (target.assignedDisciples.includes(disciple.id)) {
            assignedOk = true;
          }
        }
      }
      if (!assignedOk) {
        // assignedBuilding 无效：清零
        disciple.assignedBuilding = null;
      }
    }

    // ========== 堂主：保证留在管理堂（未被手动 assignedBuilding 覆盖） ==========
    if (!assignedOk && disciple.managingBuilding) {
      const mgrTarget = currentBuildings.find(b => b.id === disciple.managingBuilding);
      if (mgrTarget && mgrTarget.status === 'active' && !RESIDENCE_TYPES_SET.has(mgrTarget.type)) {
        if (!mgrTarget.assignedDisciples.includes(disciple.id) &&
            mgrTarget.assignedDisciples.length < mgrTarget.discipleCapacity) {
          mgrTarget.assignedDisciples.push(disciple.id);
        }
        if (mgrTarget.assignedDisciples.includes(disciple.id)) {
          disciple.assignedBuilding = mgrTarget.id;
          assignedOk = true;
        }
      }
    }

    if (assignedOk) {
      // 已是有效分配：不需要再分配工作，直接跳到居所检查
    } else {
      // 1. 检查工作建筑：是否已分配、建筑是否存在、建筑是否活跃、是否满员
      const workBuilding = currentBuildings.find(b => b.assignedDisciples.includes(disciple.id) && !RESIDENCE_TYPES_SET.has(b.type));
      const hasValidWork = workBuilding && workBuilding.status === 'active';

      if (!hasValidWork) {
        // 从无效工作建筑中移除
        if (workBuilding) {
          currentBuildings = currentBuildings.map(b =>
            b.id === workBuilding.id
              ? { ...b, assignedDisciples: b.assignedDisciples.filter(id => id !== disciple.id) }
              : b
          );
        }
        // 尝试重新分配工作
        const result = autoAssignBuilding(disciple, currentBuildings);
        if (result.buildingId) {
          currentBuildings = result.newBuildings;
          disciple.assignedBuilding = result.buildingId;
        } else {
          disciple.assignedBuilding = null;
        }
      } else {
        // 已在工作堂：同步 assignedBuilding
        disciple.assignedBuilding = workBuilding!.id;
      }
    }

    // 2. 检查居所：杂役同样要占外门床位，与 autoAssignResidence 口径一致
    const currentResidence = currentBuildings.find(b =>
      RESIDENCE_TYPES_SET.has(b.type) && b.assignedDisciples.includes(disciple.id)
    );
    // 身份→居所口径唯一来源（循环开头已跳过凡人身份）
    const requiredType = requiredResidenceTypeOf(disciple.status);
    const requiredIdx = RESIDENCE_TIER_ORDER.indexOf(requiredType);
    const actualIdx = currentResidence ? RESIDENCE_TIER_ORDER.indexOf(currentResidence.type) : -1;

    // 居所不匹配或没有居所，尝试重新分配
    if (actualIdx < requiredIdx) {
      const result = autoAssignResidence(disciple, currentBuildings);
      currentBuildings = result.newBuildings;
    }
  }

  return { disciples: currentDisciples, buildings: currentBuildings };
}

export function getResidenceUpgradeCost(building: Building): { spiritStones: number; reputation: number } | null {
  const config = BUILDING_CONFIGS[building.type];
  if (!config) return null;

  // 预定义内的等级直接查配置表
  if (config.upgradeCosts && config.upgradeCosts.length > 0 && building.level <= config.upgradeCosts.length) {
    const cost = config.upgradeCosts[building.level - 1];
    if (cost) {
      return {
        spiritStones: cost.spiritStones,
        reputation: 0,
      };
    }
  }

  // 超过预定义等级后使用公式递增
  const level = building.level;
  const spiritStones = Math.round(200 * Math.pow(level, 1.6));
  return { spiritStones, reputation: 0 };
}

// 居所修炼加成（百分比）：
//  - 外门+10%、内门+20%、核心+30%
//  - 洞府为最高级居所：Lv1 +35%，每级 +5%，最高 Lv5 +55%
export function getResidenceCultivationBonus(type: string, level: number): number {
  if (type === 'cave_mansion') {
    return Math.min(55, 30 + Math.max(0, level) * 5);
  }
  const map: Record<string, number> = {
    outer_residence: 10,
    inner_residence: 20,
    core_residence: 30,
  };
  return map[type] ?? 0;
}

// 居所容量公式：
//  - 普通居所：每级10人（Lv1=10, Lv2=20, Lv3=30...）无上限
//  - 洞府（cave_mansion）：Lv1=1 人，每级+2 人（Lv2=3, Lv3=5, Lv4=7, Lv5=9），最高 5 级
export function getResidenceCapacityByLevel(type: string, level: number): number {
  if (type === 'cave_mansion') {
    if (level <= 0) return 0;
    const cappedLevel = Math.min(level, 5);
    return 1 + (cappedLevel - 1) * 2;
  }
  return level * 10;
}

/**
 * 旧档开局居所补床：早期新档把起始外门居所放在 Lv1（10 床），后来标准新局改为 Lv10（100 床）覆盖全宗百人。
 * 读档时只对尚未补过的开局外门居所（id=outer_residence_0、等级或床位低于百人口径）一次性补到 Lv10/100 床，
 * 并写入 starterBedsGranted 标记：玩家之后再主动降级不会被读档反复补回，避免刷退款。
 */
export function migrateLegacyStarterResidence<
  T extends { id: string; type: string; level?: number; discipleCapacity?: number; starterBedsGranted?: boolean },
>(buildings: T[]): T[] {
  return buildings.map(b => {
    if (b.id !== 'outer_residence_0' || b.type !== 'outer_residence' || b.starterBedsGranted) return b;
    const level = b.level ?? 1;
    const capacity = b.discipleCapacity ?? 0;
    const fullBeds = getResidenceCapacityByLevel('outer_residence', 10);
    // 已是新局口径（Lv10 或 100 床）只补标记，不改数值
    if (level >= 10 || capacity >= fullBeds) return { ...b, starterBedsGranted: true };
    return { ...b, level: 10, discipleCapacity: fullBeds, starterBedsGranted: true };
  });
}

/** 「换一批」候选的灵石费用：随宗门等级上调，避免后期刷候选零成本 */
const RECRUIT_REFRESH_COST_BY_LEVEL: Record<SectLevel, number> = {
  founding: 50,
  known: 100,
  famous: 200,
  dominant: 400,
  eternal: 800,
};

export function getRecruitRefreshCost(sectLevel: SectLevel): number {
  return RECRUIT_REFRESH_COST_BY_LEVEL[sectLevel] ?? 50;
}

/**
 * 招收一名候选弟子的费用：按其最高天赋定价（主天赋越高越贵）。
 * 主天赋 20 → 约 47 灵石；60 → 80 灵石；100 → 113 灵石。
 */
export function calculateRecruitCost(disciple: Disciple): number {
  const t = disciple.hiddenTalents;
  const mainTalent = Math.max(t.rootBone, t.spiritRhythm, t.constitution, t.daoFate);
  return Math.round(50 * (0.6 + mainTalent / 60));
}

// 演武场容量：Lv1=5, Lv2=8, Lv3=12
export function getTrainingGroundCapacityByLevel(level: number): number {
  if (level <= 0) return 0;
  const TABLE = [5, 8, 12];
  const idx = Math.min(level - 1, TABLE.length - 1);
  return TABLE[idx];
}

// 洞府专属升级费用（因其 maxLevel=5，不参与普通居所通用 3 级递增表）
export function getCaveMansionUpgradeCost(currentLevel: number): { spiritStones: number } | null {
  const COSTS: Record<number, number> = {
    1: 800,   // Lv1 → Lv2
    2: 1800,  // Lv2 → Lv3
    3: 3600,  // Lv3 → Lv4
    4: 6400,  // Lv4 → Lv5
  };
  const cost = COSTS[currentLevel];
  return cost ? { spiritStones: cost } : null;
}

// 建筑维护费按等级递增表
export const MAINTENANCE_COST_TABLE: Record<string, number[]> = {
  mountain_gate: [15, 30, 60, 100, 150, 220, 300, 400, 550, 750],
  lecture_hall: [15, 35, 70],
  servant_hall: [15, 25, 40, 55, 75, 100, 130, 165, 205, 250],
  // 灵田/灵矿（中间代自建生产建筑）：首项 = 配置 baseMaintenanceCost，此前漏表导致月维护恒为 0
  spirit_farm: [15, 30, 60, 105, 165],
  spirit_mine: [20, 40, 80, 140, 220],
  // 外门居所：百人开局需要 Lv10 容量，原表仅 3 档会把 Lv10 外推到月维护 60，
  // 超过开局全部劳务收入（约 38），导致开局连续赤字。补齐 L4-L10 的温和档位，
  // 保留前三档与「升级有成本」的设计，只消除外推失控造成的开局窒息。
  outer_residence: [10, 20, 40, 48, 56, 64, 72, 80, 88, 96],
  inner_residence: [15, 30, 60],
  core_residence: [20, 40, 80],
  secret_library: [45, 90, 180, 300],
  pill_hall: [60, 120, 240],
  forge_hall: [75, 150, 300],
  talisman_hall: [45, 90, 180],
  array_hall: [30, 60, 120],
  spirit_beast_garden: [60, 120, 240],
  training_ground: [40, 80, 160],
  cave_mansion: [30, 60, 120, 240, 400],
  enshrinement_hall: [30, 60, 120],
  skyscraper_tower: [0, 0, 0, 0, 0, 0, 0, 0, 0],
  // 第二步：五类职能新建筑的维护表（首项与 baseMaintenanceCost 对齐）
  herb_garden: [12, 28, 56, 100, 160],
  material_workshop: [16, 36, 76, 136, 216],
  logistics_hall: [10, 24, 52, 92, 144],
  // 第三阶段：三座机制型建筑（3 级封顶）
  observatory: [30, 60, 110],
  herb_cottage: [20, 40, 75],
  recruit_hall: [25, 50, 95],
};

export function getMaintenanceCostByLevel(type: string, level: number): number {
  const table = MAINTENANCE_COST_TABLE[type];
  if (!table) return 0;
  let raw: number;
  if (level <= table.length) {
    raw = table[level - 1] || 0;
  } else {
    // 超过表范围：以末两级差值线性递增
    const last = table[table.length - 1];
    const prev = table.length >= 2 ? table[table.length - 2] : last;
    const step = Math.max(last - prev, 1);
    raw = last + step * (level - table.length);
  }
  return Math.round(raw * MAINTENANCE_MONTHLY_SCALE);
}

export function getResidenceLevelForStatus(status: DiscipleStatus): number {
  const map: Record<DiscipleStatus, number> = {
    mortal: 0,
    servant: 1,
    outer: 2,
    inner: 3,
    core: 4,
    elder: 5,
  };
  return map[status] || 0;
}

const ALL_PERSONALITIES: Personality[] = ['diligent', 'lazy', 'aggressive', 'peaceful', 'greedy', 'generous', 'loner', 'friendly'];
const ALL_BACKGROUNDS: BackgroundStory[] = ['common_folk', 'cultivation_family', 'wandering_scholar', 'sect_orphan', 'fallen_noble', 'ancient_heritage', 'beast_tamer', 'artifact_artisan'];

/** 随机生成弟子性格 */
export function generatePersonality(random: () => number = Math.random): Personality {
  return ALL_PERSONALITIES[Math.floor(random() * ALL_PERSONALITIES.length)];
}

/** 随机生成弟子背景故事 */
export function generateBackground(random: () => number = Math.random): BackgroundStory {
  return ALL_BACKGROUNDS[Math.floor(random() * ALL_BACKGROUNDS.length)];
}

const ALL_AMBITIONS: Ambition[] = ['dao', 'revenge', 'protect', 'kinship', 'longevity'];

/** 随机生成弟子志向 */
export function generateAmbition(random: () => number = Math.random): Ambition {
  return ALL_AMBITIONS[Math.floor(random() * ALL_AMBITIONS.length)];
}

/** 读取志向效果；老存档无志向时返回空效果 */
export function getAmbitionEffects(ambition?: Ambition) {
  return ambition ? AMBITION_EFFECTS[ambition] : null;
}

/** 生成弟子喜好（基于背景和性格推荐） */
export function generatePreferences(personality: Personality, background: BackgroundStory): DisciplePreference {
  const prefs: DisciplePreference = {};
  // 炼器世家出身的弟子喜欢法器
  if (background === 'artifact_artisan') {
    prefs.likedTechniqueTypes = ['artifact'];
  }
  // 远古传承的弟子对丹药更敏感
  if (background === 'ancient_heritage') {
    prefs.likedPillTypes = ['qi_gathering_pill', 'foundation_pill'];
  }
  // 贪婪弟子喜欢高价值丹药
  if (personality === 'greedy') {
    prefs.likedPillTypes = [...(prefs.likedPillTypes || []), 'golden_pill', 'nascent_pill'];
  }
  return prefs;
}

// ===== 宗门等级影响弟子天赋概率 =====
// 天赋等级：废材(1-20) 愚钝(21-35) 平庸(36-50) 中上(51-65) 优秀(66-80) 出类拔萃(81-90) 天才(91-100)
const TALENT_TIER_PROB: Record<SectLevel, number[]> = {
  founding: [10, 25, 40, 20, 5, 0, 0],
  known:    [ 5, 15, 35, 30, 13, 2, 0],
  famous:   [ 2,  8, 25, 35, 25, 4.8, 0.2],
  dominant: [ 0,  3, 15, 32, 40, 9.5, 0.5],
  eternal:  [ 0,  1,  8, 25, 49, 16, 1],
};
const TALENT_TIER_RANGES = [
  { min: 1, max: 20 },
  { min: 21, max: 35 },
  { min: 36, max: 50 },
  { min: 51, max: 65 },
  { min: 66, max: 80 },
  { min: 81, max: 90 },
  { min: 91, max: 100 },
];
function generateTalentBySectLevel(sectLevel: SectLevel): number {
  const probs = TALENT_TIER_PROB[sectLevel] || TALENT_TIER_PROB.founding;
  const roll = Math.random() * 100;
  let cumulative = 0;
  for (let i = 0; i < probs.length; i++) {
    cumulative += probs[i];
    if (roll < cumulative) {
      const range = TALENT_TIER_RANGES[i];
      return randomInt(range.min, range.max);
    }
  }
  return randomInt(1, 20);
}

export function assistantRiskMultiplier(assistant?: Disciple, gathering = false): number {
  if (!assistant) return 1;
  const specialty = getDiscipleSpecialty(assistant);
  const suited = specialty === 'combat' || (gathering && specialty === 'alchemy');
  return (suited ? 0.65 : 0.85) - Math.min(100, assistant.combatExperience ?? 0) / 500;
}

export function applyBackground(d: Disciple): Disciple {
  if (!d.background || d.backgroundApplied || !d.hiddenTalents) return d;
  const effect = BACKGROUND_EFFECTS[d.background];
  if (!effect) return d;
  const talents = { ...d.hiddenTalents };
  for (const key of ['rootBone', 'spiritRhythm', 'constitution', 'daoFate'] as const) {
    const bonus = effect[`${key}Bonus`];
    if (bonus) talents[key] = Math.min(100, talents[key] + bonus);
  }
  const updated = { ...d, inheritedTalents: { ...d.hiddenTalents }, backgroundApplied: true, hiddenTalents: talents, talentDisplay: generateTalentDisplay(talents) };
  return { ...updated, cultivationSpeed: recomputeCultivationSpeed(updated) };
}

export function characterCultivationMultiplier(d: Disciple): number {
  const personality = d.personality ? PERSONALITY_CULTIVATION_MULT[d.personality] : 1;
  const background = d.background ? BACKGROUND_EFFECTS[d.background]?.cultivationSpeedBonus ?? 0 : 0;
  return personality * (1 + background / 100);
}

/**
 * 创建一个初始弟子。
 *
 * 前四个参数保持原有语义（大量既有测试与调用点依赖），第五个 profile 仅用于
 * 开局 10 名具名弟子的差异化档案。传入 profile 时仍会走完全部随机调用，
 * 再用档案值覆盖结果——这样不会扰动共享随机流，长局数值基线不受影响。
 */
export function createInitialDisciple(
  status: DiscipleStatus = 'servant',
  realm: Realm = 'mortal',
  sectLevel: SectLevel = 'founding',
  rootBone?: number,
  profile?: import('@/data/startingDisciples').StartingDiscipleProfile,
): Disciple {
  const spiritRoots = generateSpiritRoots();
  const constitution = getRandomConstitution();

  // 精确复刻原有随机调用次数：rootBone 参数存在时原本跳过第一次抽取。
  // 开局 profile 分支不传 rootBone，因此仍走满四次；档案值只覆盖结果，不动随机流。
  const rolledRootBone = rootBone === undefined ? generateTalentBySectLevel(sectLevel) : rootBone;
  const rolledSpiritRhythm = generateTalentBySectLevel(sectLevel);
  const rolledConstitution = generateTalentBySectLevel(sectLevel);
  const rolledDaoFate = generateTalentBySectLevel(sectLevel);
  const hiddenTalents: HiddenTalents = {
    rootBone: profile ? profile.talents.rootBone : rolledRootBone,
    spiritRhythm: profile ? profile.talents.spiritRhythm : rolledSpiritRhythm,
    constitution: profile ? profile.talents.constitution : rolledConstitution,
    daoFate: profile ? profile.talents.daoFate : rolledDaoFate,
    spiritRoots,
  };
  
  const talentDisplay = generateTalentDisplay(hiddenTalents);
  const realmIndex = RealmOrder.indexOf(realm);
  const baseLifespan = 60 + Math.floor(hiddenTalents.constitution * 0.4) + (constitution.effects.lifespanBonus || 0);
  const maxAge = calculateLifespan(baseLifespan, realmIndex);

  // 以下随机值与原本在对象字面量内各消费一次，提前取出以维持随机流总量不变；
  // 开局档案存在时只覆盖结果，不影响后续月结的随机序列。
  const rolledName = generateDiscipleName();
  const rolledAge = status === 'mortal' ? randomInt(12, 18) : randomInt(16, 30);
  const rolledContribution = randomInt(0, 30);
  const rolledAvatarSeed = randomInt(1, 1000);

  const disciple: Disciple = {
    id: generateId(),
    name: profile ? profile.name : rolledName,
    age: profile ? profile.age : rolledAge,
    maxAge,
    status,
    // 身份权威层：社会身份默认派生自待遇阶位，与 status/realm 三者独立存储。
    identity: deriveIdentityFromStatus(status),
    identityHistory: [],
    tenures: [],
    realm,
    realmStage: profile ? profile.realmStage : 'early',
    // 2026-08-04：凡人初始进度从"直接满"改为 0，使其需 6 个月修炼后才能突破
    // 其他境界仍按原设计保留 0~50% 随机初始进度（模拟已有修炼经历的弟子）
    // 档案弟子按其阶段上限取初始进度，让"炼气后期"的马师姐确实已修到后期边缘。
    realmProgress: realm === 'mortal'
      ? 0
      : randomInt(0, Math.floor(getStageBreakthroughRequired(realm, profile?.realmStage ?? 'early') * 0.5)),
    cultivationSpeed: 0, // 由 recomputeCultivationSpeed 按当前境界/根骨/灵根/体质重算
    hiddenTalents,
    talentDisplay,
    contributionPoints: profile ? profile.contributionPoints : rolledContribution,
    // 工作岗位只能指向真实存在的工作建筑；开局尚未派岗时留空，
    // 不能再写死类型名 'servant_hall'（它不是任何建筑的 id，会让统计误以为已分配岗位）。
    assignedBuilding: null,
    managingBuilding: null,
    joinDate: { year: 1, month: 1 },
    milestones: [{ id: `joined-${generateId()}`, date: { year: 1, month: 1 }, type: 'joined', title: '拜入宗门', description: '正式成为宗门一员。' }],
    breakthroughAttempts: 0,
    breakthroughBonus: 0,
    rootScar: 0,
    isBreakingThrough: false,
    isAttendingLecture: false,
    isLecturing: false,
    isLearningSecret: false,
    learnedSecrets: [],
    learnedTechnique: null,
    learnedBattles: [],
    learningBook: null,
    deducingBook: null,
    buffs: [],
    avatarSeed: profile ? profile.avatarSeed : rolledAvatarSeed,
    constitutionId: constitution.id,
    // 满意度系统 - 开局档案弟子有差异（均 > 60，避开离宗线），其余沿用初始 100%
    satisfaction: profile ? profile.satisfaction : 100,
    maxSatisfactionLossWork: 0,
    maxSatisfactionLossResidence: 0,
    // 战斗属性 - 基础值根据根骨、体质和境界计算
    attack: Math.floor(10 + hiddenTalents.rootBone * 0.5 + realmIndex * 20 + (constitution.effects.attackBonus || 0)),
    defense: Math.floor(5 + hiddenTalents.constitution * 0.3 + realmIndex * 15 + (constitution.effects.defenseBonus || 0)),
    dodge: Math.floor(2 + hiddenTalents.daoFate * 0.1 + realmIndex * 2 + (constitution.effects.dodgeBonus || 0)),
    crit: Math.floor(2 + hiddenTalents.spiritRhythm * 0.05 + realmIndex * 1 + (constitution.effects.critBonus || 0)),
    maxHp: Math.floor(100 + hiddenTalents.constitution * 5 + realmIndex * 50 + (constitution.effects.hpBonus || 0)),
    // 人物经历
    master: null,
    friends: [],
    daoPartner: null,
    rival: null,
    apprenticeIds: [],
    tournamentHistory: [],
    // 自动推演默认关闭，避免藏经阁爆库
    disableAutoDeduce: true,
    // 战力经验初始为0
    combatExperience: 0,
  };

  // 生成弟子个性化数据：先消费三次随机（维持随机流总量），档案弟子再覆盖结果。
  const rolledPersonality = generatePersonality();
  const rolledBackground = generateBackground();
  const rolledAmbition = generateAmbition();
  const personality = profile ? profile.personality : rolledPersonality;
  const background = profile ? profile.background : rolledBackground;
  disciple.personality = personality;
  disciple.background = background;
  disciple.preferences = generatePreferences(personality, background);
  disciple.ambition = profile ? profile.ambition : rolledAmbition;

  // 凡人基础速度由 0 改为 30（在引擎内），使其能累积修为突破到炼气。
  disciple.cultivationSpeed = recomputeCultivationSpeed(disciple);
  const withBackground = applyBackground(disciple);
  if (!profile) return withBackground;

  // 档案弟子的四项天赋是设计稿的确定值：背景经历用于叙述与性格，
  // 不再叠加随机背景加成，避免把「铁骨」「福星」等辨识标签冲平。
  const restoredTalents: HiddenTalents = { ...hiddenTalents, spiritRoots: withBackground.hiddenTalents.spiritRoots };
  const restored = {
    ...withBackground,
    hiddenTalents: restoredTalents,
    talentDisplay: generateTalentDisplay(restoredTalents),
  };
  restored.cultivationSpeed = recomputeCultivationSpeed(restored);
  return restored;
}

// ==================== 血脉系统：道侣子嗣 ====================

/** 每对道侣每月诞生子嗣的概率（2%），并限制每月全宗最多 1 名新生儿 */
export const LINEAGE_BIRTH_CHANCE = 0.02;

/** 天赋融合：取双亲均值并带 ±8 波动 */
function blendTalent(a: number, b: number, random: () => number): number {
  return clamp(Math.round((a + b) / 2 + (random() - 0.5) * 16), 1, 100);
}

/**
 * 由两名道侣生成一名新生儿。
 * 天赋取双亲均值并加入波动，灵根/体质随机继承一方；新生弟子 0 岁、凡人境，成年后才劳作。
 */
export function createChildDisciple(
  parentA: Disciple, parentB: Disciple, gameDate: GameDate,
  sectLevel: SectLevel, random: () => number = Math.random,
): Disciple {
  const child = createInitialDisciple('servant', 'mortal', sectLevel);

  const ta = parentA.inheritedTalents ?? parentA.hiddenTalents;
  const tb = parentB.inheritedTalents ?? parentB.hiddenTalents;
  const rootSource = random() < 0.5 ? ta : tb;
  const hiddenTalents: HiddenTalents = {
    rootBone: blendTalent(ta.rootBone, tb.rootBone, random),
    spiritRhythm: blendTalent(ta.spiritRhythm, tb.spiritRhythm, random),
    constitution: blendTalent(ta.constitution, tb.constitution, random),
    daoFate: blendTalent(ta.daoFate, tb.daoFate, random),
    spiritRoots: rootSource.spiritRoots.map(r => ({
      type: r.type,
      quality: clamp(Math.round(r.quality + (random() - 0.5) * 10), 0, 100),
    })),
  };
  const constitution = CONSTITUTIONS.find(c => c.id === (random() < 0.5 ? parentA : parentB).constitutionId)
    ?? getRandomConstitution();

  child.name = generateChildName([parentA.name, parentB.name]);
  child.age = 0;
  child.hiddenTalents = hiddenTalents;
  child.talentDisplay = generateTalentDisplay(hiddenTalents);
  child.constitutionId = constitution.id;
  child.maxAge = calculateLifespan(
    60 + Math.floor(hiddenTalents.constitution * 0.4) + (constitution.effects.lifespanBonus || 0),
    0,
  );
  child.realm = 'mortal';
  child.realmStage = 'early';
  child.realmProgress = 0;
  child.contributionPoints = 0;
  child.assignedBuilding = null;
  child.managingBuilding = null;
  child.joinDate = { ...gameDate };
  child.parents = [parentA.name, parentB.name];
  child.generation = Math.max(parentA.generation ?? 1, parentB.generation ?? 1) + 1;
  child.background = 'cultivation_family';
  // 志向随机继承父母一方；父母均无志向时随机生成
  child.ambition = (random() < 0.5 ? parentA : parentB).ambition ?? generateAmbition(random);
  child.satisfaction = 100;
  child.maxSatisfactionLossWork = 0;
  child.attack = Math.floor(10 + hiddenTalents.rootBone * 0.5 + (constitution.effects.attackBonus || 0));
  child.defense = Math.floor(5 + hiddenTalents.constitution * 0.3 + (constitution.effects.defenseBonus || 0));
  child.dodge = Math.floor(2 + hiddenTalents.daoFate * 0.1 + (constitution.effects.dodgeBonus || 0));
  child.crit = Math.floor(2 + hiddenTalents.spiritRhythm * 0.05 + (constitution.effects.critBonus || 0));
  child.maxHp = Math.floor(100 + hiddenTalents.constitution * 5 + (constitution.effects.hpBonus || 0));
  child.cultivationSpeed = recomputeCultivationSpeed(child);
  return applyBackground({ ...child, backgroundApplied: false });
}

export interface LineageResult {
  newborns: Disciple[];
  buildings: Building[];
  notifications: Notification[];
}

/**
 * 月度血脉结算：道侣有概率诞下子嗣。
 * 受以下条件约束：
 *  - 宗门开启「鼓励道侣生育」政策；
 *  - 未达到宗门弟子上限；
 *  - 外门居所尚有床位（子嗣与杂役一样需要住处）。
 * 每月最多 1 名新生儿，避免人口爆炸。
 */
export function processMonthlyLineage(
  disciples: Disciple[], buildings: Building[],
  options: {
    enabled: boolean;
    discipleCap: number | null;
    sectLevel: SectLevel;
    gameDate: GameDate;
    createNotification: (type: 'info' | 'success' | 'warning' | 'danger', title: string, content: string, date: GameDate) => Notification;
    random?: () => number;
  },
): LineageResult {
  const { enabled, discipleCap, sectLevel, gameDate, createNotification, random = Math.random } = options;
  const result: LineageResult = { newborns: [], buildings, notifications: [] };
  if (!enabled) return result;
  if (discipleCap !== null && disciples.length >= discipleCap) return result;

  // 收集互为道侣的成对弟子（按姓名去重，只处理一次）
  const byName = new Map(disciples.map(d => [d.name, d]));
  const couples: [Disciple, Disciple][] = [];
  for (const d of disciples) {
    if (!d.daoPartner || d.age < 18) continue;
    const p = byName.get(d.daoPartner);
    if (!p || p.daoPartner !== d.name || p.age < 18) continue;
    if (d.name > p.name) continue;
    couples.push([d, p]);
  }
  if (couples.length === 0) return result;

  const lucky = couples.filter(() => random() < LINEAGE_BIRTH_CHANCE);
  if (lucky.length === 0) return result;

  // 外门床位不足时暂缓生育（每年正月提示一次，避免刷屏）
  const freeOuterBeds = buildings
    .filter(b => b.type === 'outer_residence')
    .reduce((sum, b) => sum + Math.max(0, b.discipleCapacity - b.assignedDisciples.length), 0);
  if (freeOuterBeds <= 0) {
    if (gameDate.month === 1) {
      const [a, b] = lucky[0];
      result.notifications.push(createNotification(
        'warning', '血脉暂缓',
        `${a.name}与${b.name}欲添子嗣，但外门居所已满，只得暂缓。扩建居所后自会开枝散叶。`,
        gameDate,
      ));
    }
    return result;
  }

  const [parentA, parentB] = lucky[Math.floor(random() * lucky.length)];
  const child = createChildDisciple(parentA, parentB, gameDate, sectLevel, random);
  const { buildingId, newBuildings } = autoAssignResidence(child, buildings);
  if (!buildingId) return result;

  const maxTalent = Math.max(
    child.hiddenTalents.rootBone, child.hiddenTalents.spiritRhythm,
    child.hiddenTalents.constitution, child.hiddenTalents.daoFate,
  );
  const talentDesc = maxTalent >= 80 ? '天资卓绝' : maxTalent >= 60 ? '资质上佳' : '资质平平';

  result.newborns.push(child);
  result.buildings = newBuildings;
  result.notifications.push(createNotification(
    'success', '宗门添丁',
    `${parentA.name}与${parentB.name}喜得子嗣${child.name}（第${child.generation}代嫡传，${talentDesc}），已录入名册。成年后方可承担宗门事务。`,
    gameDate,
  ));
  return result;
}

export function createInitialBuildings(): Building[] {
  const buildings: Building[] = [];
  
  INITIAL_BUILDING_TYPES.forEach((type, index) => {
    const config = BUILDING_CONFIGS[type];
    buildings.push({
      id: `${type}_${index}`,
      type,
      name: config.name,
      level: 1,
      maxLevel: config.maxLevel,
      status: 'active',
      baseOutput: { ...config.baseOutput },
      baseMaintenanceCost: config.baseMaintenanceCost,
      upgradeCosts: config.upgradeCosts,
      elderBonus: 0,
      discipleCapacity: config.discipleCapacity,
      assignedDisciples: [],
      laborSlots: laborCapacityOf(type),
      assignedLabor: 0,
      managerId: null,
      description: config.description,
      category: config.category,
      primaryOutput: config.primaryOutput,
      buildCost: config.buildCost,
      minDiscipleStatus: config.minDiscipleStatus,
      monthlyContributionCost: config.monthlyContributionCost,
      unlockRequirement: config.unlockRequirement,
    });
  });

  // 初始藏经阁
  const libraryConfig = BUILDING_CONFIGS['secret_library'];
  buildings.push({
    id: 'secret_library_0',
    type: 'secret_library',
    name: '藏经阁',
    level: 1,
    maxLevel: libraryConfig.maxLevel,
    status: 'active',
    baseOutput: { ...libraryConfig.baseOutput },
    baseMaintenanceCost: libraryConfig.baseMaintenanceCost,
    upgradeCosts: libraryConfig.upgradeCosts,
    elderBonus: 0,
    discipleCapacity: libraryConfig.discipleCapacity,
    assignedDisciples: [],
    laborSlots: laborCapacityOf('secret_library'),
    assignedLabor: 0,
    managerId: null,
    description: libraryConfig.description,
    category: libraryConfig.category,
    primaryOutput: libraryConfig.primaryOutput,
    buildCost: libraryConfig.buildCost,
    minDiscipleStatus: libraryConfig.minDiscipleStatus,
    monthlyContributionCost: libraryConfig.monthlyContributionCost,
    unlockRequirement: libraryConfig.unlockRequirement,
  });
  
  // 初始1个外门居所（开局即开放：新手村要有能住人的地方，具名弟子开局就有床位）
  const outerResConfig = BUILDING_CONFIGS['outer_residence'];
  buildings.push({
    id: 'outer_residence_0',
    type: 'outer_residence',
    name: '外门居所',
    level: 10,
    maxLevel: outerResConfig.maxLevel,
    status: 'active',
    baseOutput: { ...outerResConfig.baseOutput },
    baseMaintenanceCost: outerResConfig.baseMaintenanceCost,
    upgradeCosts: outerResConfig.upgradeCosts,
    elderBonus: 0,
    // 开局普通成员九十人 + 十名具名苗子共一百人；床位先提供满人口容量。
    discipleCapacity: getResidenceCapacityByLevel('outer_residence', 10),
    // 新局自带百人床位并打标：读档迁移只处理旧档一次性补床，不影响玩家之后主动降级。
    starterBedsGranted: true,
    assignedDisciples: [],
    laborSlots: laborCapacityOf('outer_residence'),
    assignedLabor: 0,
    managerId: null,
    description: outerResConfig.description,
    category: outerResConfig.category,
    primaryOutput: outerResConfig.primaryOutput,
    buildCost: outerResConfig.buildCost,
    minDiscipleStatus: outerResConfig.minDiscipleStatus,
    monthlyContributionCost: outerResConfig.monthlyContributionCost,
    unlockRequirement: outerResConfig.unlockRequirement,
  });
  
  return buildings;
}

export function getDefaultPromotionRules(): PromotionRules {
  return {
    recruitment: {
      minRootBone: 60,        // 默认根骨要求
      minSpiritRhythm: 60,    // 默认灵根要求
      minConstitution: 60,     // 默认体质要求
      minDaoFate: 60,         // 默认道心要求
      exceptionalThreshold: 80, // 破例招收阈值（任一属性达标即可）
    },
    servantToOuter: {
      minContribution: 50,
      minRootBone: 40,
      enableExceptional: false,  // 关闭破格录取
      exceptionalThreshold: 80,
    },
    outerToInner: {
      minRealm: 'foundation',
      minContribution: 100,
      minSkill: 30,
    },
    innerToCore: {
      minRealm: 'golden',
      minContribution: 500,
    },
    coreToElder: {
      minRealm: 'nascent',
      minContribution: 1000,
    },
  };
}

export function calculateBuildingMaintenance(building: Building): number {
  // 委托给数值引擎（单一来源：按建筑类型+等级查表，消除旧实现的双重计费）。
  return computeMaintenance(building.type, building.level);
}

export interface OutputBreakdown {
  levelBonus: number;
  managerBonus: number;
  managerName?: string;
  talentBonus: number;
  capacityRatio: number;
  workerCount: number;
  totalMultiplier: number;
}

export function calculateBuildingOutput(building: Building, disciples: Disciple[]): {
  spiritStones: number;
  herbs: number;
  iron: number;
  paper: number;
  reputation: number;
  pills: number;
  artifacts: number;
  talismans: number;
  beasts: number;
  breakdown: OutputBreakdown;
} {
  // 委托给数值引擎。新公式修复了"升级即降产"：
  //  天赋乘数按工人数量归一（不再按建筑容量），扩容不稀释现有工人；
  //  每名工人贡献固定份额，受当前容量封顶。
  return computeBuildingOutput(
    {
      id: building.id,
      type: building.type,
      level: building.level,
      status: building.status,
      capacity: building.discipleCapacity,
      managerId: building.managerId,
      baseOutput: building.baseOutput,
    },
    disciples,
  );
}

/** 按临时效果倍率折算建筑产出（UI 展示用，与月末结算同一口径） */
export function scaleBuildingOutput<T extends {
  spiritStones: number; herbs: number; iron: number; paper: number; reputation: number;
  pills: number; artifacts: number; talismans: number; beasts: number;
}>(output: T, mul: number): T {
  if (mul === 1) return output;
  const scale = (n: number) => Math.round(n * mul);
  return {
    ...output,
    spiritStones: scale(output.spiritStones),
    herbs: scale(output.herbs),
    iron: scale(output.iron),
    paper: scale(output.paper),
    reputation: scale(output.reputation),
    pills: scale(output.pills),
    artifacts: scale(output.artifacts),
    talismans: scale(output.talismans),
    beasts: scale(output.beasts),
  };
}

/**
 * 建筑变故 / 天灾的产出倍率：同类型相乘，并做上下限保护，
 * 避免多个减产事件叠加成 0.1 倍把建筑直接打死。
 */
export function getBuildingEffectMultiplier(effects: SectActiveEffect[] | undefined, buildingType: string): number {
  if (!effects || effects.length === 0) return 1;
  let mul = 1;
  for (const e of effects) {
    if (e.buildingType && e.buildingType !== buildingType) continue;
    mul *= e.outputMultiplier;
  }
  return Math.max(0.25, Math.min(3, mul));
}

/** 修炼加成：'all' 全宗 +20%，'inner' 仅内门及以上 +30%，同类相加 */
export const EFFECT_CULTIVATION_BONUS_ALL = 20;
export const EFFECT_CULTIVATION_BONUS_INNER = 30;

export function getCultivationEffectBonus(effects: SectActiveEffect[] | undefined, status: DiscipleStatus): number {
  if (!effects || effects.length === 0) return 0;
  let bonus = 0;
  for (const e of effects) {
    if (e.cultivationScope === 'all') bonus += e.cultivationBonus;
    else if (e.cultivationScope === 'inner'
      && (status === 'inner' || status === 'core' || status === 'elder')) bonus += e.cultivationBonus;
  }
  return bonus;
}

// 各境界突破所需累计修为（2026-08-04 重新校准）
// 按普通天赋设计节奏（仅基础修炼，无任何 buff/居所/功法/讲经堂/秘籍时）
//   凡人 6 月、炼气 6 月/阶段、筑基 12 月/阶段、金丹 18 月/阶段、元婴 24 月/阶段
// 50% 弟子在寿命耗尽前到不了化神：通过放大天赋差异（根骨/灵根非线性）+ buff 加法抑制叠加实现
export const REALM_BREAKTHROUGH_REQUIRED: Record<string, number> = {
  mortal: 54,       // 凡人→炼气（单阶段=54，base 5 × 0.9根骨效率 × 2凡人加速 × 6 月）
  qi: 730,          // 炼气→筑基（3 阶段 × 243/阶段）base 45 × 0.9 × 6 月 = 243
  foundation: 3600, // 筑基→金丹（3 阶段 × 1200/阶段）base 110 × 0.9 × 12 月 ≈ 1188 取 1200
  golden: 11400,    // 金丹→元婴（3 阶段 × 3800/阶段）base 170 × 0.9 × 18 月 ≈ 2754 + 讲经堂/功法约 40% 放大后取 3800
  nascent: 37800,   // 元婴→化神（3 阶段 × 12600/阶段）base 260 × 0.9 × 24 月 ≈ 5616 + 多层buff取 12600
  spirit: 999999,   // 化神（已满级）
};

export function getRealmBreakthroughRequired(realm: Realm): number {
  return REALM_BREAKTHROUGH_REQUIRED[realm] || 100;
}

// 当前境界阶段突破所需修为：将整境界总需求均分为三格
export function getStageBreakthroughRequired(realm: Realm, _stage: RealmStage): number {
  return Math.ceil(REALM_BREAKTHROUGH_REQUIRED[realm] / 3);
}

export function canAttemptBreakthrough(disciple: Disciple): boolean {
  const required = getStageBreakthroughRequired(disciple.realm, disciple.realmStage);
  if (disciple.realmProgress < required) return false;
  // 化神期后期为最高阶，无法继续突破
  if (disciple.realm === 'spirit' && disciple.realmStage === 'late') return false;
  if (disciple.isBreakingThrough) return false;
  return true;
}

/**
 * 预估本次突破成功率（0-100），与 attemptBreakthrough 使用同一公式。
 * 用于弟子详情展示，让玩家知道「还差多少 / 吃丹值不值」。
 */
export function getBreakthroughSuccessRate(
  disciple: Disciple,
  hasPill: boolean = false,
  pillBonus: number = 0,
): number {
  const isRealmAdvance = disciple.realmStage === 'late';
  // 跨境界突破取下一境界数据；同境界进阶取当前境界数据
  const realmIndex = RealmOrder.indexOf(disciple.realm);
  const targetRealm = isRealmAdvance ? RealmOrder[realmIndex + 1] : disciple.realm;
  const breakthroughData = BreakthroughData[targetRealm as Realm] ?? BreakthroughData[disciple.realm];
  if (!breakthroughData) return 0;

  let successRate = breakthroughData.baseSuccessRate;
  successRate += disciple.breakthroughAttempts * breakthroughData.failureBonus;
  successRate += disciple.breakthroughBonus;

  // 丹药仅在跨境界突破时生效
  if (hasPill && isRealmAdvance) {
    successRate += pillBonus > 0 ? pillBonus : breakthroughData.pillBonus;
  }

  successRate += (disciple.hiddenTalents.rootBone - 50) * 0.2;

  const ambition = getAmbitionEffects(disciple.ambition);
  if (ambition) successRate += ambition.breakthroughBonus;

  return clamp(successRate, 5, 95);
}

export function attemptBreakthrough(disciple: Disciple, hasPill: boolean = false, pillBonus: number = 0): {
  success: boolean;
  newRealm: Realm;
  newStage: RealmStage;
  newProgress: number;
  /** 失败代价（specs/05 §3）：仅失败时非 0；成功时全为 0 */
  scarDelta: number;
  lifespanCost: number;
  hpCostPercent: number;
  healedScar: number;
} {
  const currentStageIdx = RealmStageOrder.indexOf(disciple.realmStage);
  const isRealmAdvance = disciple.realmStage === 'late';

  // 计算突破后的目标境界与阶段
  let newRealm: Realm = disciple.realm;
  let newStage: RealmStage = disciple.realmStage;
  if (isRealmAdvance) {
    const currentIndex = RealmOrder.indexOf(disciple.realm);
    const nextRealm = RealmOrder[currentIndex + 1];
    if (!nextRealm) {
      return { success: false, newRealm: disciple.realm, newStage: disciple.realmStage, newProgress: disciple.realmProgress, scarDelta: 0, lifespanCost: 0, hpCostPercent: 0, healedScar: 0 };
    }
    newRealm = nextRealm;
    newStage = 'early';
  } else {
    newStage = RealmStageOrder[currentStageIdx + 1] || disciple.realmStage;
  }

  // 成功率：跨境界突破取下一境界数据；同境界进阶取当前境界数据（更温和）
  const breakthroughData = BreakthroughData[isRealmAdvance ? newRealm : disciple.realm];
  const successRate = getBreakthroughSuccessRate(disciple, hasPill, pillBonus);

  const roll = randomFloat(0, 100);
  const success = roll < successRate;

  if (success) {
    // 成功突破会洗去一部分旧伤，但不会一次清零（伤是真实的历史代价）
    const healedScar = Math.min(20, disciple.rootScar ?? 0);
    return {
      success: true,
      newRealm,
      newStage,
      newProgress: 0,
      scarDelta: 0,
      lifespanCost: 0,
      hpCostPercent: 0,
      healedScar,
    };
  }

  // 失败代价（specs/05 §3）：进度回退 + 根基伤 + 寿元/健康代价。
  // 跨境界（大关）代价明显更重；同境界小进阶只留轻伤，避免每月都在掉寿元。
  const regressAmount = disciple.realmProgress * (breakthroughData.regressPercent / 100);
  const newProgress = Math.max(0, disciple.realmProgress - regressAmount);
  const scarDelta = isRealmAdvance ? 18 : 8;
  const lifespanCost = isRealmAdvance ? 2 : 0;
  const hpCostPercent = isRealmAdvance ? 10 : 4;
  return {
    success: false,
    newRealm: disciple.realm,
    newStage: disciple.realmStage,
    newProgress,
    scarDelta,
    lifespanCost,
    hpCostPercent,
    healedScar: 0,
  };
}

export function processMonthlyCultivation(disciple: Disciple): Disciple {
  // 稚子未开蒙，修为不增长
  if (disciple.age < CULTIVATION_START_AGE) return disciple;

  if (disciple.realm === 'mortal') {
    const required = getStageBreakthroughRequired('mortal', disciple.realmStage);
    return {
      ...disciple,
      realmProgress: Math.min(required, disciple.realmProgress + Math.max(1, Math.round(disciple.cultivationSpeed * 2))),
    };
  }

  if (disciple.isBreakingThrough) {
    return disciple;
  }

  // 2026-08-04 重写：所有百分比加成先累加，再一次性乘到 base。
  // 旧实现逐项乘法（1+a)(1+b)(1+c)... 在多 buff 下指数放大，导致极端弟子修炼过快。
  // 新实现：合并加成 = Σ(buff值 + 功法值 + Σ秘籍值)，最终 speed = base × (1 + 合并加成/100)。
  // 同时通过 getRootBoneEffectiveness 非线性放大根骨差异（天赋好才能发挥功法/居所/讲经堂 100% 效果）。
  const rootBoneEff = getRootBoneEffectiveness(disciple.hiddenTalents.rootBone);

  let totalBonusPercent = 0;

  // (1) 居所/洞府/讲经堂等月度 buff：根骨决定发挥比例
  for (const buff of disciple.buffs) {
    if (buff.type === 'cultivation') {
      totalBonusPercent += buff.value * rootBoneEff;
    }
  }

  // (2) 功法修炼速度加成：根骨决定发挥比例
  if (disciple.learnedTechnique) {
    const techniqueBonus = disciple.learnedTechnique.isLearned
      ? disciple.learnedTechnique.cultivationBonus
      : disciple.learnedTechnique.cultivationBonus * (disciple.learnedTechnique.progress / 100);
    totalBonusPercent += techniqueBonus * rootBoneEff;
  }

  // (3) 旧秘籍系统加成：同样受根骨发挥比例约束
  for (const secret of disciple.learnedSecrets) {
    totalBonusPercent += secret.cultivationBonus * rootBoneEff;
  }

  // clamp：避免负加成（极端 buff 时）导致进度倒退；最高加成上限 250%（= 3.5 倍速度，约当 2 本高阶功法 + 讲经堂满配 + 洞府）
  const clampedBonus = Math.max(-50, Math.min(250, totalBonusPercent));

  const speed = disciple.cultivationSpeed * characterCultivationMultiplier(disciple)
    * (getAmbitionEffects(disciple.ambition)?.cultivationMult ?? 1)
    * (1 + clampedBonus / 100);

  const required = getStageBreakthroughRequired(disciple.realm, disciple.realmStage);
  const newProgress = Math.min(required, disciple.realmProgress + Math.max(1, Math.round(speed)));

  return {
    ...disciple,
    realmProgress: newProgress,
  };
}

export function processMonthlyWork(disciple: Disciple, building: Building | null): number {
  // 委托给数值引擎：所有生产建筑都给正贡献加成，杜绝"进入反扣"。
  return computeMonthlyContribution(disciple, building);
}

// 讲经堂修炼加成表（按建筑等级）
export const LECTURE_HALL_BONUS_BY_LEVEL: Record<number, number> = {
  1: 20,   // Lv1: +20%
  2: 35,   // Lv2: +35%
  3: 55,   // Lv3: +55%
};

// 演武场逐级贡献消耗与战力经验收益（UI 与结算共用同一份数据）
export const TRAINING_GROUND_LEVEL_TABLE: Record<number, { cost: number; gain: number }> = {
  1: { cost: 20, gain: 5 },
  2: { cost: 18, gain: 7 },
  3: { cost: 15, gain: 10 },
};

export function calculateLectureBonus(lecturer: Disciple | null, lectureHallLevel: number = 1): number {
  const baseBonus = LECTURE_HALL_BONUS_BY_LEVEL[lectureHallLevel] || 20;

  if (!lecturer) {
    return baseBonus;
  }

  // 讲师修炼效率越高，额外加成越高
  const lecturerBonus = Math.floor(lecturer.cultivationSpeed * 0.1);
  return baseBonus + lecturerBonus;
}

export function generateMonthlyReport(
  date: GameDate,
  spiritStoneIncome: { source: string; amount: number }[],
  spiritStoneExpense: { source: string; amount: number }[],
  breakthroughs: { discipleId: string; discipleName: string; from: string; to: string; success: boolean }[],
  promotions: { discipleId: string; discipleName: string; from: string; to: string }[],
  newDisciples: { id: string; name: string; status: string }[],
  reputationChange: number,
  departures: { name: string; status: string; reason: 'death' | 'defect' | 'resign'; detail: string }[] = [],
  events: string[] = [],
  food?: MonthlyReport['food'],
  governanceDeviation?: string | null
): MonthlyReport {
  return {
    date,
    spiritStoneIncome,
    spiritStoneExpense,
    breakthroughs,
    promotions,
    newDisciples,
    departures,
    events,
    reputationChange,
    ...(food ? { food } : {}),
    ...(governanceDeviation ? { governanceDeviation } : {}),
  };
}

export function processMonthlyLearning(disciple: Disciple): Disciple {
  if (!disciple.learningBook) return disciple;
  
  const book = disciple.learningBook;
  const progressPerMonth = 100 / book.totalDays;
  const newProgress = Math.min(100, book.progress + progressPerMonth);
  
  const updatedBook = {
    ...book,
    progress: newProgress,
    isLearned: newProgress >= 100,
  };
  
  // 如果学完了，放入对应的已学列表
  if (newProgress >= 100) {
    if (updatedBook.type === 'technique') {
      return {
        ...disciple,
        learningBook: null,
        learnedTechnique: updatedBook,
        isLearningSecret: false,
      };
    } else {
      return {
        ...disciple,
        learningBook: null,
        learnedBattles: [...disciple.learnedBattles, updatedBook],
        isLearningSecret: false,
      };
    }
  }
  
  // 还在学习中，更新当前学习的书的进度
  return {
    ...disciple,
    learningBook: updatedBook,
  };
}

// 境界 → 藏经阁功法层级映射（凡人/化神无对应层级，不自动学）
const REALM_TO_BOOK_TIER: Record<Realm, BookTier | null> = {
  mortal: null,
  qi: 'qi',
  foundation: 'foundation',
  golden: 'golden',
  nascent: 'nascent',
  spirit: null,
};

/**
 * 突破后自动去藏经阁学习更优秀的功法/战技（可替换低级）。
 *
 * 行为：
 *  - 已在学习中则不打断。
 *  - 优先选 功法 (technique)，按 cultivationBonus 最高者；
 *  - 若功法没有更优，再看战技 (battle) 有更优（或未满槽）则挑最好的学，
 *    已满两本时淘汰最弱那本（由调用方 forget）。
 *
 * 返回：{ disciple, learned?: { type: 'technique' | 'battle', book: BookConfig } }
 *  - learned 存在时：调用方需要处理贡献扣费、战技槽淘汰等额外动作（本函数是纯工具，不扣贡献）
 */
export function autoLearnTechniqueOnBreakthrough(
  disciple: Disciple,
  libraryBooks: BookConfig[],
): Disciple {
  const res = pickUpgradeBook(disciple, libraryBooks);
  if (!res) return disciple;
  return {
    ...disciple,
    learningBook: res.learningBook,
    isLearningSecret: true,
    learnedTechnique: res.forgetTechnique ? null : disciple.learnedTechnique,
    learnedBattles: res.forgetBattleBookId
      ? disciple.learnedBattles.filter(b => b.bookId !== res.forgetBattleBookId)
      : disciple.learnedBattles,
  };
}

/**
 * 挑一本可升级的功法/战技（供自动学习使用）。
 * 不会扣贡献；返回构造好的 LearningBook 与需要忘掉的旧书 id。
 * 找不到更优则返回 null。
 */
export function pickUpgradeBook(
  disciple: Disciple,
  libraryBooks: BookConfig[],
): {
  learningBook: NonNullable<Disciple['learningBook']>;
  pickType: 'technique' | 'battle';
  pickBook: BookConfig;
  forgetTechnique: boolean;
  forgetBattleBookId?: string;
} | null {
  // 已在学习中，不打断当前学习
  if (disciple.learningBook) return null;

  const targetTier = REALM_TO_BOOK_TIER[disciple.realm];
  if (!targetTier) return null;

  // ========== 功法 ==========
  const techCandidates = libraryBooks.filter(b =>
    b.type === 'technique' &&
    b.tier === targetTier &&
    canLearnBook(disciple.hiddenTalents.spiritRoots || [], b),
  );
  if (techCandidates.length > 0) {
    techCandidates.sort((a, b) => b.cultivationBonus - a.cultivationBonus || b.combatBonus - a.combatBonus);
    const bestTech = techCandidates[0];
    const curTech = disciple.learnedTechnique;
    if (!curTech || curTech.cultivationBonus < bestTech.cultivationBonus) {
      return {
        pickType: 'technique',
        pickBook: bestTech,
        // 旧功法暂留：学成时由 processMonthlyLearning 用新功法覆盖 learnedTechnique，
        // 避免开始学习的瞬间清空旧功法，造成突破后几天的功法加成空窗期。
        forgetTechnique: false,
        learningBook: {
          bookId: bestTech.id, name: bestTech.name, type: 'technique', tier: bestTech.tier,
          attribute: bestTech.attribute, cultivationBonus: bestTech.cultivationBonus,
          combatBonus: bestTech.combatBonus, progress: 0, totalDays: bestTech.learnDays, isLearned: false,
        },
      };
    }
  }

  // ========== 战技 ==========
  const battleCandidates = libraryBooks.filter(b =>
    b.type === 'battle' &&
    b.tier === targetTier &&
    canLearnBook(disciple.hiddenTalents.spiritRoots || [], b),
  );
  if (battleCandidates.length > 0) {
    battleCandidates.sort((a, b) => b.combatBonus - a.combatBonus);
    const bestBattle = battleCandidates[0];
    const battles = disciple.learnedBattles || [];
    if (battles.length < 2) {
      // 未满 2 本且没有更差的 → 直接学
      return {
        pickType: 'battle',
        pickBook: bestBattle,
        forgetTechnique: false,
        learningBook: {
          bookId: bestBattle.id, name: bestBattle.name, type: 'battle', tier: bestBattle.tier,
          attribute: bestBattle.attribute, cultivationBonus: bestBattle.cultivationBonus,
          combatBonus: bestBattle.combatBonus, progress: 0, totalDays: bestBattle.learnDays, isLearned: false,
        },
      };
    }
    // 满 2 本：比最弱的强就换
    const sorted = [...battles].sort((a, b) => a.combatBonus - b.combatBonus);
    const weakest = sorted[0];
    if (weakest && bestBattle.combatBonus > weakest.combatBonus) {
      return {
        pickType: 'battle',
        pickBook: bestBattle,
        forgetTechnique: false,
        forgetBattleBookId: weakest.bookId,
        learningBook: {
          bookId: bestBattle.id, name: bestBattle.name, type: 'battle', tier: bestBattle.tier,
          attribute: bestBattle.attribute, cultivationBonus: bestBattle.cultivationBonus,
          combatBonus: bestBattle.combatBonus, progress: 0, totalDays: bestBattle.learnDays, isLearned: false,
        },
      };
    }
  }

  return null;
}

export function createNotification(
  type: Notification['type'],
  title: string,
  content: string,
  date: GameDate
): Notification {
  return {
    id: generateId(),
    type,
    title,
    content,
    read: false,
    timestamp: date,
  };
}

// 境界战力基础值
const RealmCombatPower: Record<string, number> = {
  mortal: 10,
  qi: 50,
  foundation: 200,
  golden: 800,
  nascent: 3200,
  spirit: 12800,
};

// 通天塔战力：弟子战力达到此值方可挑战，挑战成功即飞升
export const SKYSCRAPER_TOWER_COMBAT_POWER = 200000;
/** 飞升遗泽：胜利飞升后留在宗门的灵石（建筑文案「留下 500 灵石」的唯一来源） */
export const SKYSCRAPER_ASCENSION_STONES = 500;

/** 战后磨损对应的装备战力发挥比例：0～3 级分别为 100% / 95% / 85% / 70% */
export const EQUIPMENT_WEAR_MULTIPLIERS = [1, 0.95, 0.85, 0.7];

export function getEquipmentWearMultiplier(wear?: number): number {
  const level = Math.max(0, Math.min(3, Math.floor(wear ?? 0)));
  return EQUIPMENT_WEAR_MULTIPLIERS[level];
}

// 计算弟子战力
export function calculateDiscipleCombatPower(disciple: Disciple): number {
  // 境界基础战力
  const realmPower = RealmCombatPower[disciple.realm] || 10;
  
  // 天赋加成：根骨决定防御、灵韵决定攻击、道缘决定暴击
  const talentBonus = 
    disciple.hiddenTalents.rootBone * 0.5 +
    disciple.hiddenTalents.spiritRhythm * 0.3 +
    disciple.hiddenTalents.daoFate * 0.2;
  
  // 身份加成
  const statusBonus: Record<string, number> = {
    mortal: 0,
    servant: 0.5,
    outer: 1.0,
    inner: 1.5,
    core: 2.0,
    elder: 3.0,
  };
  const statusMultiplier = 1 + (statusBonus[disciple.status] || 0);
  
  // 计算最终战力
  const basePower = realmPower * (1 + talentBonus / 100) * statusMultiplier;
  
  // 秘籍加成（旧系统）
  let secretBonus = 0;
  for (const secret of disciple.learnedSecrets) {
    secretBonus += secret.cultivationBonus * 0.5;
  }
  
  // 功法战力加成（按熟练度计算，根骨决定发挥比例）
  const combatRootBoneEff = getRootBoneEffectiveness(disciple.hiddenTalents.rootBone);
  let techniqueBonus = 0;
  if (disciple.learnedTechnique && disciple.learnedTechnique.isLearned) {
    techniqueBonus += disciple.learnedTechnique.combatBonus * combatRootBoneEff;
  } else if (disciple.learnedTechnique) {
    // 未学成，按进度获得部分加成
    techniqueBonus += disciple.learnedTechnique.combatBonus * (disciple.learnedTechnique.progress / 100) * combatRootBoneEff;
  }
  
  // 战技战力加成（按熟练度计算，根骨决定发挥比例）
  let battleBonus = 0;
  for (const battle of disciple.learnedBattles) {
    if (battle.isLearned) {
      battleBonus += battle.combatBonus * combatRootBoneEff;
    } else {
      battleBonus += battle.combatBonus * (battle.progress / 100) * combatRootBoneEff;
    }
  }
  
  const totalBookBonus = secretBonus + techniqueBonus + battleBonus;

  // 装备加成
  let equipmentBonus = 0;
  if (disciple.equippedArtifact) {
    const cfg = ARTIFACT_CONFIGS[disciple.equippedArtifact];
    const refinement = Math.min(5, Math.max(0, Math.floor(disciple.artifactRefinements?.[disciple.equippedArtifact] ?? 0)));
    if (cfg?.combatPowerBonus) {
      equipmentBonus += Math.floor(cfg.combatPowerBonus * (1 + refinement * 0.1) * getEquipmentWearMultiplier(disciple.equipmentWear?.artifact));
    }
  }
  if (disciple.equippedTalisman) {
    const cfg = TALISMAN_CONFIGS[disciple.equippedTalisman];
    const insight = Math.min(5, Math.max(0, Math.floor(disciple.talismanInsights?.[disciple.equippedTalisman] ?? 0)));
    // 符箓 defenseBonus 转化为战力：每 1 防御 = 0.5 战力
    if (cfg?.defenseBonus) {
      equipmentBonus += Math.floor(cfg.defenseBonus * (1 + insight * 0.1) * getEquipmentWearMultiplier(disciple.equipmentWear?.talisman)) * 0.5;
    }
  }
  if (disciple.equippedBeast) {
    const cfg = BEAST_CONFIGS[disciple.equippedBeast];
    const bondLevel = Math.min(5, Math.max(0, Math.floor(disciple.beastBonds?.[disciple.equippedBeast] ?? 0)));
    if (cfg?.combatPowerBonus) {
      equipmentBonus += Math.floor(cfg.combatPowerBonus * (1 + bondLevel * 0.1) * getEquipmentWearMultiplier(disciple.equipmentWear?.beast));
    }
  }

  // 战力经验加成：满经验100 → +5%战力（线性缩放）
  const combatExpBonus = ((disciple.combatExperience || 0) / 100) * 5;

  // 志向加成：复仇/护宗等志向令弟子战力更强
  const ambitionMult = getAmbitionEffects(disciple.ambition)?.combatMult ?? 1;

  // 专精加成：斗法专精弟子更擅攻伐
  const specialtyMult = getDiscipleSpecialty(disciple) === 'combat' ? 1.08 : 1;

  return Math.floor(
    (basePower * (1 + totalBookBonus / 100 + combatExpBonus / 100) + equipmentBonus) * ambitionMult * specialtyMult * (disciple.personality === 'aggressive' ? 1.05 : 1),
  );
}

// ===== 战力构成明细（带回源） =====

/** 计算弟子战力构成明细 */
export function calculateDiscipleCombatPowerBreakdown(disciple: Disciple): CombatPowerBreakdown {
  const realmPower = RealmCombatPower[disciple.realm] || 10;

  const talentBonus =
    disciple.hiddenTalents.rootBone * 0.5 +
    disciple.hiddenTalents.spiritRhythm * 0.3 +
    disciple.hiddenTalents.daoFate * 0.2;

  const statusBonusMap: Record<string, number> = {
    mortal: 0, servant: 0.5, outer: 1.0, inner: 1.5, core: 2.0, elder: 3.0,
  };
  const statusMultiplier = 1 + (statusBonusMap[disciple.status] || 0);
  const basePower = realmPower * (1 + talentBonus / 100) * statusMultiplier;

  // 秘籍（旧系统）
  let secretBonus = 0;
  for (const secret of disciple.learnedSecrets) {
    secretBonus += secret.cultivationBonus * 0.5;
  }

  // 功法
  const combatRootBoneEff = getRootBoneEffectiveness(disciple.hiddenTalents.rootBone);
  let techniqueBonus = 0;
  if (disciple.learnedTechnique && disciple.learnedTechnique.isLearned) {
    techniqueBonus += disciple.learnedTechnique.combatBonus * combatRootBoneEff;
  } else if (disciple.learnedTechnique) {
    techniqueBonus += disciple.learnedTechnique.combatBonus * (disciple.learnedTechnique.progress / 100) * combatRootBoneEff;
  }

  // 战技
  let battleBonus = 0;
  for (const battle of disciple.learnedBattles) {
    if (battle.isLearned) {
      battleBonus += battle.combatBonus * combatRootBoneEff;
    } else {
      battleBonus += battle.combatBonus * (battle.progress / 100) * combatRootBoneEff;
    }
  }
  const bookBonusTotal = secretBonus + techniqueBonus + battleBonus;

  // 装备
  let artifactBonus = 0;
  if (disciple.equippedArtifact) {
    const cfg = ARTIFACT_CONFIGS[disciple.equippedArtifact];
    const refinement = Math.min(5, Math.max(0, Math.floor(disciple.artifactRefinements?.[disciple.equippedArtifact] ?? 0)));
    if (cfg?.combatPowerBonus) {
      artifactBonus = Math.floor(cfg.combatPowerBonus * (1 + refinement * 0.1) * getEquipmentWearMultiplier(disciple.equipmentWear?.artifact));
    }
  }
  let talismanBonus = 0;
  if (disciple.equippedTalisman) {
    const cfg = TALISMAN_CONFIGS[disciple.equippedTalisman];
    const insight = Math.min(5, Math.max(0, Math.floor(disciple.talismanInsights?.[disciple.equippedTalisman] ?? 0)));
    if (cfg?.defenseBonus) {
      talismanBonus = Math.floor(cfg.defenseBonus * (1 + insight * 0.1) * getEquipmentWearMultiplier(disciple.equipmentWear?.talisman)) * 0.5;
    }
  }
  let beastBonus = 0;
  if (disciple.equippedBeast) {
    const cfg = BEAST_CONFIGS[disciple.equippedBeast];
    const bondLevel = Math.min(5, Math.max(0, Math.floor(disciple.beastBonds?.[disciple.equippedBeast] ?? 0)));
    if (cfg?.combatPowerBonus) {
      beastBonus = Math.floor(cfg.combatPowerBonus * (1 + bondLevel * 0.1) * getEquipmentWearMultiplier(disciple.equipmentWear?.beast));
    }
  }
  const equipmentBonus = artifactBonus + talismanBonus + beastBonus;
  // 志向加成：与 calculateDiscipleCombatPower 保持一致
  const ambitionMultiplier = getAmbitionEffects(disciple.ambition)?.combatMult ?? 1;
  // 专精加成：斗法专精 ×1.08
  const specialtyMultiplier = getDiscipleSpecialty(disciple) === 'combat' ? 1.08 : 1;
  const total = Math.floor((basePower * (1 + bookBonusTotal / 100) + equipmentBonus) * ambitionMultiplier * specialtyMultiplier * (disciple.personality === 'aggressive' ? 1.05 : 1));

  return {
    realmBase: realmPower,
    talentBonus,
    statusMultiplier,
    basePower,
    secretBonus,
    techniqueBonus,
    battleBonus,
    bookBonusTotal,
    artifactBonus,
    talismanBonus,
    beastBonus,
    equipmentBonus,
    ambitionMultiplier,
    specialtyMultiplier,
    total,
  };
}

/** 每月自然声望增长（与 nextMonth 结算同一公式，上限 2/月） */
export function calculateMonthlyReputationGrowth(disciples: Disciple[], totalCombatPower: number): number {
  const discipleBonus = disciples.length * ReputationGrowthConfig.discipleWeight;
  const combatBonus = totalCombatPower * ReputationGrowthConfig.combatWeight;
  const growthMultiplier = Math.min(1 + discipleBonus + combatBonus, ReputationGrowthConfig.maxMultiplier);
  return Math.floor(ReputationGrowthConfig.baseGrowth * growthMultiplier);
}

/**
 * 声望的「可预期月增」构成（与 nextMonth 结算同源）。
 * 月结真实声望 = 自然增长 + 建筑声望 + 订单交付 + 英灵祠庇佑 + 异闻/天灾等一次性注入。
 * 这里只算前三项中「每月稳定产生」的三路：自然增长、建筑声望、英灵祠；
 * 订单交付与异闻/天灾不可提前预知，面板上另行注明，避免把不可预期的加成算进去。
 */
export interface ReputationGrowthBreakdown {
  natural: number;      // 自然增长（人数 + 战力，封顶 2/月）
  building: number;     // 声望建筑产出（讲经堂/藏经阁/山门等 + 通天塔每级）
  enshrinement: number; // 英灵祠庇佑
  stableTotal: number;  // 三路合计：每月可预期的稳定增长下限
}

export function estimateReputationGrowth(input: {
  disciples: Disciple[];
  buildings: Building[];
  fallenDisciples: FallenDisciple[];
  schoolBonuses: Record<string, number>;
}): ReputationGrowthBreakdown {
  const { disciples, buildings, fallenDisciples, schoolBonuses } = input;
  const combat = calculateSectCombatPower(disciples, buildings, schoolBonuses).totalPower;
  const natural = calculateMonthlyReputationGrowth(disciples, combat);

  let building = 0;
  buildings.forEach(b => {
    if (b.status !== 'active') return;
    const assigned = disciples.filter(d => b.assignedDisciples.includes(d.id));
    const output = calculateBuildingOutput(b, assigned);
    if (output.reputation > 0) building += Math.floor(output.reputation);
    if (b.type === 'skyscraper_tower') building += b.level;
  });

  const hall = buildings.find(b => b.type === 'enshrinement_hall');
  const enshrinement = getEnshrinementBonus(
    fallenDisciples,
    hall?.level ?? 0,
    hall?.status === 'active',
  ).reputationPerMonth;

  return { natural, building, enshrinement, stableTotal: natural + building + enshrinement };
}

/**
 * 试炼成功率预估（0-1），与月末结算使用同一公式：
 * 弟子战力 / 建议战力 的比值越高，失败率越低；未知弟子时返回基础成功率。
 */
export function estimateTrialSuccessRate(trial: Trial, disciple: Disciple | null): number {
  if (!disciple) return Math.max(0, 1 - trial.riskRate);
  const powerRatio = calculateDiscipleCombatPower(disciple) / Math.max(1, trial.requiredPower);
  const adjustedRisk = Math.max(0.02, trial.riskRate * (1 / Math.max(0.5, powerRatio)));
  return 1 - adjustedRisk;
}

/** 计算宗门战力汇总 */
export function computeSectCombatSummary(
  disciples: Disciple[],
  buildings: Building[],
  schoolBonuses?: Record<string, number>,
): SectCombatSummary {
  // 弟子战力
  const disciplePowers = disciples.map(d => ({
    disciple: d,
    power: calculateDiscipleCombatPower(d),
  }));

  // 总战力与建筑/流派加成统一由 calculateSectCombatPower 计算，
  // 保证「战力面板 / 总览 / 实际战斗判定」三处是同一个数
  const powerResult = calculateSectCombatPower(disciples, buildings, schoolBonuses);
  const basePower = powerResult.basePower;
  const bonuses = powerResult.bonuses;
  const totalPower = powerResult.totalPower;

  // 按身份分组
  const statusGroups = new Map<string, { count: number; power: number }>();
  for (const { disciple: d, power: p } of disciplePowers) {
    const key = DiscipleStatusNames[d.status] || d.status;
    const g = statusGroups.get(key) || { count: 0, power: 0 };
    g.count++;
    g.power += p;
    statusGroups.set(key, g);
  }
  const byStatus = [...statusGroups.entries()]
    .map(([status, v]) => ({ status, count: v.count, power: Math.floor(v.power) }))
    .sort((a, b) => b.power - a.power);

  // 按境界分组
  const realmGroups = new Map<string, { count: number; power: number }>();
  for (const { disciple: d, power: p } of disciplePowers) {
    const key = RealmNames[d.realm] || d.realm;
    const g = realmGroups.get(key) || { count: 0, power: 0 };
    g.count++;
    g.power += p;
    realmGroups.set(key, g);
  }
  const byRealm = [...realmGroups.entries()]
    .map(([realm, v]) => ({ realm, count: v.count, power: Math.floor(v.power) }))
    .sort((a, b) => b.power - a.power);

  // 最强弟子 Top5
  const topDisciples = disciplePowers
    .sort((a, b) => b.power - a.power)
    .slice(0, 5)
    .map(({ disciple: d, power }) => ({
      id: d.id,
      name: d.name,
      status: DiscipleStatusNames[d.status],
      realm: RealmNames[d.realm],
      power,
    }));

  return {
    totalPower,
    basePower,
    discipleCount: disciples.length,
    byStatus,
    byRealm,
    buildingBonuses: bonuses,
    topDisciples,
  };
}

// ===== 宗门流派/天赋树加成计算 =====

/** 流派基础加成 */
const SCHOOL_BASE_BONUSES: Record<SectSchool, Record<string, number>> = {
  sword: { combatPowerBonus: 10 },
  pill: { pillOutputBonus: 20 },
  array: { defenseBonus: 15 },
  artifact: { artifactOutputBonus: 20 },
  balance: { combatPowerBonus: 5, cultivationSpeedBonus: 5, spiritStoneOutputBonus: 5, pillOutputBonus: 5, artifactOutputBonus: 5, talismanOutputBonus: 5, defenseBonus: 5 },
};

/** 获取流派+天赋树的总加成百分比 */
export function getSchoolTalentBonuses(
  sectSchool: SectSchool | null,
  unlockedTalents: string[],
): Record<string, number> {
  const bonuses: Record<string, number> = {};
  if (!sectSchool) return bonuses;
  // 流派基础加成
  const base = SCHOOL_BASE_BONUSES[sectSchool];
  if (base) {
    for (const [key, val] of Object.entries(base)) {
      bonuses[key] = (bonuses[key] ?? 0) + val;
    }
  }
  // 天赋树加成
  const tree = SCHOOL_TALENT_TREES[sectSchool];
  if (tree) {
    for (const talent of tree) {
      if (unlockedTalents.includes(talent.id)) {
        for (const [key, val] of Object.entries(talent.effects)) {
          if (typeof val === 'number') {
            bonuses[key] = (bonuses[key] ?? 0) + val;
          }
        }
      }
    }
  }
  return bonuses;
}

// 山门满员防御：每级 +5%（10 级满员 = 护山大阵 +50%）——文案与结算的唯一来源
export const MOUNTAIN_GATE_DEFENSE_PER_LEVEL = 0.05;
// 阵堂防御：启用即 +10%，每升 1 级额外 +5%（Lv3 +20%）
export const ARRAY_HALL_DEFENSE_BASE = 0.1;
export const ARRAY_HALL_DEFENSE_PER_LEVEL = 0.05;

// 计算宗门总战力
export function calculateSectCombatPower(
  disciples: Disciple[],
  buildings: Building[],
  schoolBonuses?: Record<string, number>,
): {
  totalPower: number;
  mountainGateBonus: boolean;
  basePower: number;
  bonuses: { name: string; multiplier: number; description: string }[];
} {
  const basePower = disciples.reduce((sum, d) => sum + calculateDiscipleCombatPower(d), 0);
  
  const bonuses: { name: string; multiplier: number; description: string }[] = [];
  
  // 山门加成：每级满员 +5% 战力，10级满员 +50%（相当于护山大阵）
  const mountainGate = buildings.find(b => b.type === 'mountain_gate' && b.status === 'active');
  const isMountainGateFull = mountainGate &&
    mountainGate.assignedDisciples.length >= mountainGate.discipleCapacity;

  if (isMountainGateFull && mountainGate) {
    const gateBonus = mountainGate.level * MOUNTAIN_GATE_DEFENSE_PER_LEVEL;
    const isGrandArray = mountainGate.level >= 10;
    bonuses.push({
      name: isGrandArray ? '护山大阵' : '山门满员',
      multiplier: gateBonus,
      description: isGrandArray
        ? `山门10级满员化为护山大阵，战力+${(gateBonus * 100).toFixed(0)}%`
        : `山门${mountainGate.level}级满员，战力+${(gateBonus * 100).toFixed(0)}%`,
    });
  }

  // 通天塔加成
  const skyscraperTower = buildings.find(b => b.type === 'skyscraper_tower' && b.status === 'active');
  if (skyscraperTower) {
    const levelBonus = skyscraperTower.level * 0.02;
    bonuses.push({
      name: '通天塔',
      multiplier: levelBonus,
      description: `通天塔${skyscraperTower.level}级，战力+${(levelBonus * 100).toFixed(0)}%`,
    });
  }
  
  // 阵堂加成：启用时全宗防御 +10%，每升1级额外 +5%
  const arrayHall = buildings.find(b => b.type === 'array_hall' && b.status === 'active');
  if (arrayHall) {
    const arrayBonus = ARRAY_HALL_DEFENSE_BASE + ARRAY_HALL_DEFENSE_PER_LEVEL * (arrayHall.level - 1);
    bonuses.push({
      name: '阵堂布阵',
      multiplier: arrayBonus,
      description: `阵堂${arrayHall.level}级，全宗防御+${(arrayBonus * 100).toFixed(0)}%`,
    });
  }

  // 宗门流派/天赋树战力加成
  if (schoolBonuses?.combatPowerBonus) {
    const schoolCombatBonus = schoolBonuses.combatPowerBonus / 100;
    bonuses.push({
      name: '宗门流派',
      multiplier: schoolCombatBonus,
      description: `宗门流派/天赋树，战力+${schoolBonuses.combatPowerBonus.toFixed(0)}%`,
    });
  }
  
  // 计算总加成
  const totalBonus = bonuses.reduce((sum, b) => sum + b.multiplier, 0);
  const totalPower = Math.floor(basePower * (1 + totalBonus));
  
  return {
    totalPower,
    mountainGateBonus: isMountainGateFull || false,
    basePower,
    bonuses,
  };
}

// ===== 藏经阁推演功法系统 =====

// 弟子境界可推演的最高品阶（藏经阁 4 层封顶元婴）
// 炼气→qi 筑基→foundation 金丹→golden 元婴→nascent 化神→nascent
const REALM_TO_DEDUCE_TIER: Record<Realm, BookTier> = {
  mortal: 'qi',
  qi: 'qi',
  foundation: 'foundation',
  golden: 'golden',
  nascent: 'nascent',
  spirit: 'nascent',
};

// 推演时长（月数）：炼气2 筑基3 金丹4 元婴5
const TIER_DEDUCE_MONTHS: Record<BookTier, number> = {
  qi: 2,
  foundation: 3,
  golden: 4,
  nascent: 5,
};

/**
 * 取得弟子在给定藏经阁等级下能推演的最高品阶
 * 受藏经阁等级上限限制（level 1→qi, 2→foundation, 3→golden, 4→nascent）
 */
export function getMaxDeduceTier(realm: Realm, libraryLevel: number): BookTier {
  const realmTier = REALM_TO_DEDUCE_TIER[realm];
  const tiers: BookTier[] = ['qi', 'foundation', 'golden', 'nascent'];
  const libraryMaxTier = tiers[Math.min(Math.max(1, libraryLevel) - 1, 3)];
  const rIdx = tiers.indexOf(realmTier);
  const lIdx = tiers.indexOf(libraryMaxTier);
  return tiers[Math.min(rIdx, lIdx)];
}

/**
 * 从弟子灵根中挑出最强属性（或 universal），作为推演书籍的属性倾向
 */
export function pickDiscipleStrongestAttribute(disciple: Disciple): BookAttribute {
  const roots = disciple.hiddenTalents.spiritRoots || [];
  if (roots.length === 0) return 'universal';
  // 按灵根纯度 quality 降序取最强；无灵根返回通用
  const best = [...roots].sort((a, b) => (b.quality || 0) - (a.quality || 0))[0];
  if (!best || !best.type) return 'universal';
  // SpiritRootType 比 BookAttribute 多 light/dark，这里做兜底
  const attrSet: readonly BookAttribute[] = ['gold', 'wood', 'water', 'fire', 'earth', 'thunder', 'wind', 'ice', 'universal'] as const;
  return (attrSet as readonly string[]).includes(best.type) ? (best.type as BookAttribute) : 'universal';
}

/**
 * 创建一个推演任务（startDeducingBook 的底层纯函数）
 * @param disciple 弟子（决定属性偏好与品质基础）
 * @param type 'technique' | 'battle'
 * @param tier 推演品阶（由 getMaxDeduceTier 决定）
 * @param libraryLevel 藏经阁等级（影响品质加成）
 */
export function createDeducingBook(
  disciple: Disciple,
  type: BookType,
  tier: BookTier,
  libraryLevel: number,
): DeducingBook {
  const daoFate = disciple.hiddenTalents.daoFate || 50;        // 道缘决定品质
  const wisdom = disciple.hiddenTalents.spiritRhythm || 50;    // 灵韵作为悟性代理（spiritRhythm≈慧根/灵性）
  // 品质基础值 = 道缘 60% + 灵韵 40%，再叠加藏经阁等级 +5/级
  const baseQuality = daoFate * 0.6 + wisdom * 0.4;
  let quality = Math.round(baseQuality + (libraryLevel - 1) * 5 + randomInt(-8, 10));
  quality = clamp(quality, 5, 100);

  const base = BOOK_TIER_BONUSES[tier];
  // 品质系数 <40 → 0.7  40-60 → 1.0  60-80 → 1.3  ≥80 → 1.7  ≥90 → 2.1
  const qMul = quality >= 90 ? 2.1 : quality >= 80 ? 1.7 : quality >= 60 ? 1.3 : quality >= 40 ? 1.0 : 0.7;
  const cultivationBonus = Math.max(1, Math.round((type === 'technique' ? base.cultivation : base.cultivation * 0.3) * qMul));
  const combatBonus = Math.max(1, Math.round((type === 'battle' ? base.combat : base.combat * 0.3) * qMul));

  const attribute: BookAttribute = pickDiscipleStrongestAttribute(disciple);
  const totalMonths = TIER_DEDUCE_MONTHS[tier];

  // 先 roll 一本正式 BookConfig 拿到最终的 name/description；然后用数值填 DeducingBook
  const prototype = generateRandomBook(tier, type, attribute);
  return {
    name: prototype.name,
    type,
    tier,
    attribute,
    progress: 0,
    totalMonths,
    cultivationBonus,
    combatBonus,
    quality,
  };
}

/**
 * 推演完成：把 DeducingBook 变成正式入库的 BookConfig（放入 libraryBooks）
 * 注意：属性/数值已经在 createDeducingBook 时roll 好，这里只是组装成入库结构。
 *       也可直接复用 generateRandomBook(tier, type, attr) 做默认，再覆盖关键数值，
 *       这里选择用原型 + 覆盖，保留推演时 roll 好的品质与加成。
 */
export function finalizeDeducingBook(done: DeducingBook, authorName: string): BookConfig {
  const attr = done.attribute as BookAttribute;
  const prototype = generateRandomBook(done.tier, done.type, attr);
  return {
    ...prototype,
    id: `deduced_${generateId()}`,
    name: done.name,
    type: done.type,
    tier: done.tier,
    attribute: attr,
    cultivationBonus: done.cultivationBonus,
    combatBonus: done.combatBonus,
    quality: done.quality,
    description: `${prototype.description.replace(/[。！？]?\s*$/, '')}；由「${authorName}」于藏经阁推演所得。`,
  };
}

/**
 * 计算推演每月进度增加值（>100 即完成）
 * 基础 = 100 / totalMonths；受悟性×0.6 + 道缘×0.4 归一化加成（最大 +50%）、藏经阁等级 +10%/级
 */
export function calculateMonthlyDeductionProgress(
  disciple: Disciple,
  totalMonths: number,
  libraryLevel: number,
): number {
  const base = 100 / totalMonths;
  const wisdom = disciple.hiddenTalents.spiritRhythm || 50;   // 灵韵 ≈ 悟性代理
  const daoFate = disciple.hiddenTalents.daoFate || 50;
  const talentFactor = 1 + (0.6 * (wisdom - 50) + 0.4 * (daoFate - 50)) / 100; // 0.5 ~ 1.5
  const levelFactor = 1 + (libraryLevel - 1) * 0.1; // 1.0 ~ 1.3
  return base * talentFactor * levelFactor;
}


// ============================================================================
// 弟子自然流失：寿命死亡 + 叛逃
// ============================================================================

/** 身份→月灵石收入（用于叛逃带走"1-3倍月收入"的计算，与维护费成比例） */
const STATUS_MONTHLY_INCOME_LS: Record<DiscipleStatus, number> = {
  mortal: 0,
  servant: 3,
  outer: 10,
  inner: 25,
  core: 60,
  elder: 120,
};

/** 单次叛逃/死亡事件汇总结果：给调用方（nextMonth）统一合并库存、通知、历史 */
export interface DiscipleDepartureResult {
  /** 仍然存活的弟子（过滤掉已故/叛逃） */
  survivors: Disciple[];
  /** 寿终正寝数量 */
  deadCount: number;
  /** 叛逃/还俗数量 */
  defectedCount: number;
  /** 叛逃弟子合计带走的灵石（直接从 spiritStones 扣） */
  stoneLossFromDefection: number;
  /** 累计需要写入宗门事件 feed 的通知 */
  notifications: Notification[];
  /** 累计需要写入宗门历史的条目 */
  sectHistories: SectHistoryEntry[];
  /** 处理遗产/离职时，对仓库的修改（mutate 传入的库存累加器，也返回一份报告便于排错） */
  inventoryReport: {
    /** 归还法器库存变动 {type: qty增量} */
    artifacts: Record<string, number>;
    /** 归还符箓 */
    talismans: Record<string, number>;
    /** 归还灵兽 */
    beasts: Record<string, number>;
    /** 归还丹药 */
    pills: Record<string, number>;
    /** 归还原材料 material:xxx */
    specialMaterials: Record<string, number>;
    herbs: number;
    iron: number;
    paper: number;
  };
  /** 结构化离开事件列表（用于月度简报展示） */
  departureList: { name: string; status: string; reason: 'death' | 'defect'; detail: string }[];
  /** 寿终弟子原始记录（供英灵祠收录；叛逃不记录） */
  fallenDisciples: Array<{
    heirId?: string;
    heirName?: string;
    milestones?: Disciple['milestones'];
    id: string;
    name: string;
    status: DiscipleStatus;
    identity?: import('@/types/disciple').SectIdentity;
    realm: Realm;
    contributionPoints: number;
    age: number;
    avatarSeed: Disciple['avatarSeed'];
  }>;
}

/** 为 depart 事件创建一条宗门历史记录 */
function makeDepartureHistory(
  type: SectHistoryType, date: GameDate, disciple: Disciple, detail: string,
): SectHistoryEntry {
  const title = type === 'disciple_death'
    ? `${disciple.name}·寿终正寝`
    : `${disciple.name}·叛出山门`;
  return {
    id: generateId(),
    date,
    type,
    title,
    description: `${disciple.name}（${DiscipleStatusNames[disciple.status]}·${RealmNames[disciple.realm]}）${detail}。享年 ${Math.floor(disciple.age)} 岁。`,
  };
}

/**
 * 寻找继承候选人（优先级：亲传弟子→师傅→道侣→同门好友→无继承人）
 * 注意：师傅/好友/道侣现在用的是「名字」字段，通过 name 反查弟子 id；
 *       这与当前 Disciple 类型定义一致（master: string|null, friends: string[]）。
 */
function findHeirId(decedent: Disciple, survivors: Disciple[]): string | null {
  const byName = (n: string | null | undefined): Disciple | undefined =>
    n ? survivors.find(d => d.name === n) : undefined;
  // 1) 亲传弟子：优先让明确的下一代接班
  const apprentices = survivors.filter(d => d.master === decedent.name);
  const apprentice = apprentices.find(d => d.id === decedent.designatedHeirId) ?? apprentices[0];
  if (apprentice) return apprentice.id;
  // 2) 师傅
  const master = byName(decedent.master);
  if (master) return master.id;
  // 3) 同门好友（取第一个能找到的）
  for (const fn of decedent.friends || []) {
    const f = byName(fn);
    if (f) return f.id;
  }
  return null;
}

/**
 * 给一个弟子（继承人 or 仓库 if null）装上一件装备/物品。
 * 继承人优先空槽位；继承人槽位满 or 无继承人 → 归还宗门仓库。
 * 返回对仓库/库存的修改量（正数=加，负数=扣；最终由调用方合并）。
 */
function transferEquipToHeirOrWarehouse(
  heir: Disciple | undefined,
  inventoryReport: DiscipleDepartureResult['inventoryReport'],
) {
  // 注：这是一个 closure 工厂。内部会在真正给物品时决定给继承人 or 仓库。
  return {
    equipArtifact(type: ArtifactType | null | undefined) {
      if (!type) return;
      if (heir && !heir.equippedArtifact) {
        heir.equippedArtifact = type;
        return;
      }
      inventoryReport.artifacts[type] = (inventoryReport.artifacts[type] || 0) + 1;
    },
    equipTalisman(type: TalismanType | null | undefined) {
      if (!type) return;
      if (heir && !heir.equippedTalisman) {
        heir.equippedTalisman = type;
        return;
      }
      inventoryReport.talismans[type] = (inventoryReport.talismans[type] || 0) + 1;
    },
    equipBeast(type: BeastType | null | undefined) {
      if (!type) return;
      if (heir && !heir.equippedBeast) {
        heir.equippedBeast = type;
        return;
      }
      inventoryReport.beasts[type] = (inventoryReport.beasts[type] || 0) + 1;
    },
    /** 处理弟子背包（pill/artifact/talisman/beast 及特殊原材料） */
    backpackItem(item: DiscipleBackpackItem) {
      if (heir && item.kind === 'pill') {
        // 丹药直接加进继承人突破加成（不进背包，简单处理避免背包爆仓）
        heir.breakthroughBonus = (heir.breakthroughBonus || 0) + item.quantity * 2;
        return;
      }
      // 其余全归仓库
      if (item.kind === 'pill') {
        inventoryReport.pills[item.itemType] = (inventoryReport.pills[item.itemType] || 0) + item.quantity;
      } else if (item.kind === 'artifact') {
        inventoryReport.artifacts[item.itemType] = (inventoryReport.artifacts[item.itemType] || 0) + item.quantity;
      } else if (item.kind === 'talisman') {
        inventoryReport.talismans[item.itemType] = (inventoryReport.talismans[item.itemType] || 0) + item.quantity;
      } else if (item.kind === 'beast') {
        inventoryReport.beasts[item.itemType] = (inventoryReport.beasts[item.itemType] || 0) + item.quantity;
      }
    },
    /** 处理 material:前缀的特殊原材料条目（backpack 里也可能用前缀写法） */
    rawMaterial(materialKey: string, qty: number) {
      // 三种基础材料
      if (materialKey === 'herb' || materialKey === 'spirit_herb') {
        inventoryReport.herbs += qty; return;
      }
      if (materialKey === 'iron' || materialKey === 'spirit_iron') {
        inventoryReport.iron += qty; return;
      }
      if (materialKey === 'paper' || materialKey === 'spirit_paper') {
        inventoryReport.paper += qty; return;
      }
      // 特殊材料：支持 material:xxx 写法和裸写 xxx
      const key = materialKey.startsWith('material:') ? materialKey.slice(9) : materialKey;
      if (SPECIAL_MATERIALS[key]) {
        inventoryReport.specialMaterials[key] = (inventoryReport.specialMaterials[key] || 0) + qty;
      } else {
        // 未知材料 → 当作灵草兜底
        inventoryReport.herbs += qty;
      }
    },
  };
}

/**
 * 计算师徒修炼加成
 */
export function getMasterDiscipleCultivationBonus(disciple: Disciple, allDisciples: Disciple[]): number {
  if (!disciple.master) return 0;
  const master = allDisciples.find(d => d.name === disciple.master);
  if (!master) return 0;
  const bonusMap: Record<string, number> = {
    qi: 0.05, foundation: 0.10, golden: 0.15, nascent: 0.20, spirit: 0.30,
  };
  return bonusMap[master.realm] || 0;
}

/**
 * 每月生成弟子关系网
 */
export function generateDiscipleRelationships(
  disciples: Disciple[],
  random: () => number = Math.random,
  /** 每对弟子单次检定结缘概率（默认按月度节奏 3%） */
  chancePerPair = 0.03,
): { type: 'friend' | 'dao_partner' | 'rival'; a: Disciple; b: Disciple }[] {
  const results: { type: 'friend' | 'dao_partner' | 'rival'; a: Disciple; b: Disciple }[] = [];
  // 未成年稚子不参与人际网络（避免幼童被结为道侣/宿敌），凡人亦不参与
  const active = disciples.filter(d => d.status !== 'mortal' && d.age >= ADULT_AGE);
  for (let i = 0; i < active.length; i++) {
    for (let j = i + 1; j < active.length; j++) {
      const a = active[i]; const b = active[j];
      // 关系去重必须双向检查：调解/结契等路径可能只单向清理过一条边，只看 a 侧会重复建关系
      if (
        a.friends.includes(b.name) || a.rival === b.name || a.daoPartner === b.name ||
        b.friends.includes(a.name) || b.rival === a.name || b.daoPartner === a.name
      ) continue;
      const affinity = ((a.personality ? PERSONALITY_FRIEND_MULT[a.personality] : 1) + (b.personality ? PERSONALITY_FRIEND_MULT[b.personality] : 1)) / 2;
      if (random() >= Math.min(1, chancePerPair * affinity)) continue;
      const realmGap = Math.abs(RealmOrder.indexOf(a.realm) - RealmOrder.indexOf(b.realm));
      if (realmGap <= 1 && random() < 0.5) {
        if (random() < 0.2 && !a.daoPartner && !b.daoPartner) {
          results.push({ type: 'dao_partner', a, b });
        } else {
          results.push({ type: 'friend', a, b });
        }
      } else if (realmGap >= 2 && random() < 0.3) {
        results.push({ type: 'rival', a, b });
      }
    }
  }
  return results;
}

/**
 * 生成建筑随机事件
 */
export function generateBuildingEvents(
  buildings: Building[],
  random: () => number = Math.random,
  /** 单栋建筑单次检定出事概率（默认按月度节奏 8%） */
  chancePerBuilding = 0.08,
): BuildingEvent[] {
  const events: BuildingEvent[] = [];
  const BUILDING_EVENT_POOL: Record<string, BuildingEvent[]> = {
    pill_hall: [
      { id: 'pill_vision', buildingType: 'pill_hall', type: 'auspicious',
        title: '丹成异象', description: '丹堂炉火通明，一颗丹药生出霞光异象，品质大幅提升！',
        effects: { outputMultiplier: 2.0, satisfactionChange: 3, spiritStoneChange: 50 }, duration: 1 },
      { id: 'pill_explosion', buildingType: 'pill_hall', type: 'disaster',
        title: '丹炉炸裂', description: '丹堂火候失控，炉鼎炸裂，药材损失惨重。',
        effects: { outputMultiplier: 0.3, satisfactionChange: -5, spiritStoneChange: -30 }, duration: 1 },
      { id: 'pill_recipe_discovery', buildingType: 'pill_hall', type: 'auspicious',
        title: '古方重现', description: '炼丹长老翻阅古籍，发现一张失传的古丹方，尝试炼制后惊喜连连！',
        effects: { outputMultiplier: 1.5, satisfactionChange: 4, reputationChange: 5 }, duration: 2 },
      { id: 'pill_toxin', buildingType: 'pill_hall', type: 'disaster',
        title: '丹毒泄露', description: '一批丹药中含有剧毒杂质，多名弟子中毒，需紧急处理。',
        effects: { satisfactionChange: -8, spiritStoneChange: -50, reputationChange: -5 }, duration: 1 },
    ],
    secret_library: [
      { id: 'library_epiphany', buildingType: 'secret_library', type: 'auspicious',
        title: '藏经阁顿悟', description: '藏经阁灵光闪烁，一名弟子在翻阅古籍时顿悟，修炼进度大增！',
        effects: { satisfactionChange: 5 }, duration: 1 },
      { id: 'library_mold', buildingType: 'secret_library', type: 'disaster',
        title: '古籍受潮', description: '雨季连绵，藏经阁部分古籍受潮损坏，修复需耗灵石。',
        effects: { spiritStoneChange: -50, satisfactionChange: -2 }, duration: 1 },
      { id: 'library_discovery', buildingType: 'secret_library', type: 'auspicious',
        title: '暗格发现', description: '弟子在整理书架时发现一处暗格，里面藏有一卷上古功法残篇！',
        effects: { satisfactionChange: 8, reputationChange: 10 }, duration: 1 },
      { id: 'library_bookworm', buildingType: 'secret_library', type: 'disaster',
        title: '书虫为患', description: '藏经阁中发现大量噬书虫，啃食了不少珍贵典籍。',
        effects: { spiritStoneChange: -30, satisfactionChange: -3, reputationChange: -3 }, duration: 1 },
    ],
    outer_residence: [
      { id: 'residence_peace', buildingType: 'outer_residence', type: 'auspicious',
        title: '居所祥和', description: '弟子居所灵气环绕，众人心境平和，满意度上升。',
        effects: { satisfactionChange: 5 }, duration: 1 },
      { id: 'residence_demon', buildingType: 'outer_residence', type: 'disaster',
        title: '走火入魔', description: '一名弟子修炼时走火入魔，居所受损，其他弟子受惊。',
        effects: { satisfactionChange: -8, spiritStoneChange: -20 }, duration: 1 },
      { id: 'residence_feast', buildingType: 'outer_residence', type: 'auspicious',
        title: '同门联谊', description: '外门弟子自发组织了一场联谊会，众人关系融洽，士气高涨。',
        effects: { satisfactionChange: 6, spiritStoneChange: -10 }, duration: 1 },
      { id: 'residence_quarrel', buildingType: 'outer_residence', type: 'disaster',
        title: '矛盾激化', description: '两名外门弟子因琐事大打出手，多人受伤，居所一片狼藉。',
        effects: { satisfactionChange: -10, spiritStoneChange: -25 }, duration: 1 },
    ],
    // 也支持 inner_residence / core_residence 共用居所事件
    inner_residence: [
      { id: 'inner_peace', buildingType: 'inner_residence', type: 'auspicious',
        title: '内门祥和', description: '内门居所灵气充沛，弟子修炼效率提升。',
        effects: { satisfactionChange: 5 }, duration: 1 },
      { id: 'inner_conflict', buildingType: 'inner_residence', type: 'disaster',
        title: '内门争执', description: '两名内门弟子因修炼资源争执，居所氛围紧张。',
        effects: { satisfactionChange: -6, spiritStoneChange: -15 }, duration: 1 },
      { id: 'inner_insight', buildingType: 'inner_residence', type: 'auspicious',
        title: '论道悟道', description: '内门弟子夜间论道，互相切磋印证，多人在讨论中有所领悟。',
        effects: { satisfactionChange: 7, cultivationBonus: 'inner', spiritStoneChange: 10 }, duration: 1 },
    ],
    core_residence: [
      { id: 'core_breakthrough', buildingType: 'core_residence', type: 'auspicious',
        title: '核心突破', description: '一名核心弟子在居所闭关多日后成功突破境界，宗门上下欢欣鼓舞！',
        effects: { satisfactionChange: 8, reputationChange: 8 }, duration: 1 },
      { id: 'core_departure', buildingType: 'core_residence', type: 'disaster',
        title: '核心出走', description: '一名核心弟子因不满宗门待遇，留下一封信后悄然离去。',
        effects: { satisfactionChange: -10, reputationChange: -5 }, duration: 1 },
    ],
    cave_mansion: [
      { id: 'cave_epiphany', buildingType: 'cave_mansion', type: 'auspicious',
        title: '洞府顿悟', description: '长老在洞府闭关时触动天地法则，修为大进！',
        effects: { satisfactionChange: 5, reputationChange: 8 }, duration: 1 },
      { id: 'cave_visitor', buildingType: 'cave_mansion', type: 'disaster',
        title: '不速之客', description: '一名散修误闯长老洞府，引发阵法反击，洞府受损。',
        effects: { spiritStoneChange: -30, satisfactionChange: -3 }, duration: 1 },
    ],
    mountain_gate: [
      { id: 'gate_guard', buildingType: 'mountain_gate', type: 'auspicious',
        title: '山门显威', description: '山门阵法灵光闪耀，震慑宵小，宗门威望提升。',
        effects: { reputationChange: 10, satisfactionChange: 2 }, duration: 1 },
      { id: 'gate_intrusion', buildingType: 'mountain_gate', type: 'disaster',
        title: '山门被袭', description: '一伙散修趁夜偷袭山门，守门弟子受伤，山门受损。',
        effects: { spiritStoneChange: -40, satisfactionChange: -4 }, duration: 1 },
      { id: 'gate_guest', buildingType: 'mountain_gate', type: 'auspicious',
        title: '贵客临门', description: '一位德高望重的前辈路过山门，对宗门赞赏有加，留下指点。',
        effects: { reputationChange: 15, satisfactionChange: 5 }, duration: 1 },
      { id: 'gate_escape', buildingType: 'mountain_gate', type: 'disaster',
        title: '囚犯脱逃', description: '一名被囚禁的妖修趁守卫松懈时挣脱束缚，打伤守卫后逃窜。',
        effects: { spiritStoneChange: -30, satisfactionChange: -6, reputationChange: -5 }, duration: 1 },
    ],
    servant_hall: [
      { id: 'servant_diligent', buildingType: 'servant_hall', type: 'auspicious',
        title: '杂役勤勉', description: '杂役弟子们勤勉工作，杂役堂产出大幅提升！',
        effects: { outputMultiplier: 1.5, satisfactionChange: 3, spiritStoneChange: 30 }, duration: 2 },
      { id: 'servant_lazy', buildingType: 'servant_hall', type: 'disaster',
        title: '杂役怠工', description: '杂役弟子们懈怠懒散，产出下降，需加强管理。',
        effects: { outputMultiplier: 0.5, satisfactionChange: -5, spiritStoneChange: -15 }, duration: 2 },
      { id: 'servant_talent', buildingType: 'servant_hall', type: 'auspicious',
        title: '璞玉发现', description: '一名杂役弟子在劳作时无意中展露惊人天赋，是可造之材！',
        effects: { satisfactionChange: 4, spiritStoneChange: 10 }, duration: 1 },
      { id: 'servant_injury', buildingType: 'servant_hall', type: 'disaster',
        title: '劳作事故', description: '杂役堂搬运重物时发生事故，多名杂役弟子受伤。',
        effects: { satisfactionChange: -7, spiritStoneChange: -20 }, duration: 1 },
      // 灵草药圃归杂役堂管理（旧版「灵田」建筑已移除，事件改挂杂役堂）
      { id: 'field_bloom', buildingType: 'servant_hall', type: 'auspicious',
        title: '灵草疯长', description: '杂役堂药圃灵气充沛，灵草一夜之间疯长，产量大增！',
        effects: { outputMultiplier: 1.8, satisfactionChange: 2 }, duration: 2 },
      { id: 'field_wilt', buildingType: 'servant_hall', type: 'disaster',
        title: '灵草枯萎', description: '杂役堂药圃灵气紊乱，大片灵草枯萎，损失惨重。',
        effects: { outputMultiplier: 0.4, satisfactionChange: -4, spiritStoneChange: -20 }, duration: 2 },
      { id: 'field_rain', buildingType: 'servant_hall', type: 'auspicious',
        title: '灵雨降瑞', description: '天降灵雨，杂役堂药圃中的灵草沐浴甘霖，生机勃勃。',
        effects: { outputMultiplier: 1.4, satisfactionChange: 3, spiritStoneChange: 20 }, duration: 1 },
      { id: 'field_pest', buildingType: 'servant_hall', type: 'disaster',
        title: '虫灾肆虐', description: '杂役堂药圃中突然出现大量噬灵虫，疯狂啃食灵草根系。',
        effects: { outputMultiplier: 0.5, satisfactionChange: -6, spiritStoneChange: -40 }, duration: 2 },
    ],
    lecture_hall: [
      { id: 'lecture_inspire', buildingType: 'lecture_hall', type: 'auspicious',
        title: '讲经入神', description: '讲经堂长老讲道深入浅出，众弟子如痴如醉，修炼进度大增。',
        effects: { satisfactionChange: 6, cultivationBonus: 'all' }, duration: 1 },
      { id: 'lecture_dispute', buildingType: 'lecture_hall', type: 'disaster',
        title: '讲经争执', description: '两名弟子在讲经堂因功法见解不同发生争执，扰乱秩序。',
        effects: { satisfactionChange: -4, spiritStoneChange: -10 }, duration: 1 },
      { id: 'lecture_master', buildingType: 'lecture_hall', type: 'auspicious',
        title: '名师出山', description: '一位隐居多年的宗门前辈突然现身讲经堂，亲自开坛讲法！',
        effects: { satisfactionChange: 10, reputationChange: 12, spiritStoneChange: 30 }, duration: 1 },
    ],
    array_hall: [
      { id: 'formation_breakthrough', buildingType: 'array_hall', type: 'auspicious',
        title: '阵法突破', description: '阵堂长老在阵法研究中取得突破，宗门护山大阵威力大增！',
        effects: { reputationChange: 10, satisfactionChange: 3, spiritStoneChange: 20 }, duration: 2 },
      { id: 'formation_collapse', buildingType: 'array_hall', type: 'disaster',
        title: '阵法反噬', description: '阵堂试验新阵法时失控，灵气暴走，阵堂受损严重。',
        effects: { spiritStoneChange: -60, satisfactionChange: -5, reputationChange: -3 }, duration: 2 },
    ],
    forge_hall: [
      { id: 'artifact_masterpiece', buildingType: 'forge_hall', type: 'auspicious',
        title: '神兵出世', description: '炼器堂成功炼制出一件极品法器，器成之日霞光万丈！',
        effects: { reputationChange: 15, satisfactionChange: 5, spiritStoneChange: 50 }, duration: 1 },
      { id: 'artifact_failure', buildingType: 'forge_hall', type: 'disaster',
        title: '炼器失败', description: '炼器堂在炼制高阶法器时失败，材料尽毁，炉鼎受损。',
        effects: { spiritStoneChange: -50, satisfactionChange: -4 }, duration: 1 },
    ],
    talisman_hall: [
      { id: 'talisman_inspire', buildingType: 'talisman_hall', type: 'auspicious',
        title: '符道灵感', description: '符堂弟子在绘制符箓时灵光一闪，创出一种新的符箓画法！',
        effects: { outputMultiplier: 1.6, satisfactionChange: 4, spiritStoneChange: 25 }, duration: 1 },
      { id: 'talisman_backfire', buildingType: 'talisman_hall', type: 'disaster',
        title: '符箓反噬', description: '符堂弟子绘制高阶符箓时灵力失控，符箓爆炸，多人受伤。',
        effects: { spiritStoneChange: -35, satisfactionChange: -6 }, duration: 1 },
    ],
    spirit_beast_garden: [
      { id: 'beast_evolve', buildingType: 'spirit_beast_garden', type: 'auspicious',
        title: '灵兽进阶', description: '灵兽原中的一只灵兽突然进阶，血脉觉醒，实力大增！',
        effects: { satisfactionChange: 5, reputationChange: 8 }, duration: 1 },
      { id: 'beast_rampage', buildingType: 'spirit_beast_garden', type: 'disaster',
        title: '灵兽暴走', description: '灵兽原中的灵兽受惊暴走，冲破围栏，造成混乱。',
        effects: { spiritStoneChange: -30, satisfactionChange: -7 }, duration: 1 },
      { id: 'beast_birth', buildingType: 'spirit_beast_garden', type: 'auspicious',
        title: '灵兽繁衍', description: '灵兽原中的灵兽产下幼崽，新生命带来勃勃生机。',
        effects: { satisfactionChange: 6, spiritStoneChange: 20 }, duration: 1 },
    ],
    skyscraper_tower: [
      { id: 'tower_vision', buildingType: 'skyscraper_tower', type: 'auspicious',
        title: '通天显兆', description: '通天塔顶霞光万道，隐隐有天音传来，预示着飞升之路即将开启。',
        effects: { reputationChange: 20, satisfactionChange: 8 }, duration: 1 },
      { id: 'tower_tremor', buildingType: 'skyscraper_tower', type: 'disaster',
        title: '通天震动', description: '通天塔突然剧烈震动，塔身出现裂纹，似有封印松动。',
        effects: { spiritStoneChange: -100, satisfactionChange: -5, reputationChange: -5 }, duration: 2 },
    ],
  };
  for (const building of buildings) {
    if (building.status !== 'active') continue;
    const pool = BUILDING_EVENT_POOL[building.type];
    if (!pool) continue;
    if (random() > chancePerBuilding) continue;
    const event = pool[Math.floor(random() * pool.length)];
    events.push({ ...event, id: `${event.id}_${building.id}` });
  }
  return events;
}

/**
 * 生成分支选择事件
 */
export function generateChoiceEvent(
  gameDate: GameDate, reputation: number, spiritStones: number,
  random: () => number = Math.random,
  /** 单次检定出现分支抉择的概率（默认按月度节奏 35%） */
  chance = 0.35,
): ChoiceEvent | null {
  if (random() > chance) return null;

  // 季节事件（春季/夏季/秋季/冬季各有特色）
  const month = gameDate.month;
  const seasonalEvents: ChoiceEvent[] = [
    { id: 'spring_planting', title: '春耕大典',
      description: '春回大地，灵田即将播种。长老建议举办一场春耕大典，祈求今年灵草丰收。',
      defaultIndex: 1,
      choices: [
        { label: '举办大典', description: '耗费灵石举办典礼，提振士气。',
          effects: { spiritStoneChange: -80, satisfactionChange: 5, notificationText: '春耕大典顺利举行，弟子们干劲十足，满意度+5。' } },
        { label: '一切从简', description: '不搞形式，直接播种。',
          effects: { notificationText: '灵田完成播种，一切如常。' } },
      ] },
    { id: 'summer_tournament', title: '夏日论武',
      description: '盛夏酷暑，弟子们提议举办一场夏日论武大会，切磋技艺，活跃气氛。',
      defaultIndex: 1,
      choices: [
        { label: '举办论武', description: '组织弟子比试，胜者有奖。',
          effects: { spiritStoneChange: -50, satisfactionChange: 6, notificationText: '夏日论武热闹非凡，胜者获得奖励，满意度+6。' } },
        { label: '静心修炼', description: '夏日正适合闭关静修，不宜喧哗。',
          effects: { satisfactionChange: 2, notificationText: '弟子们静心修炼，进步平稳。' } },
      ] },
    { id: 'autumn_harvest', title: '秋收祭典',
      description: '金秋时节，灵草丰收在即。有弟子提议举办秋收祭典感谢天地。',
      defaultIndex: 1,
      choices: [
        { label: '隆重祭典', description: '大办祭典，宴请周边宗门。',
          effects: { spiritStoneChange: -100, reputationChange: 15, satisfactionChange: 4, notificationText: '秋收祭典宾客满堂，宗门声望+15。' } },
        { label: '低调庆祝', description: '宗门内部简单庆祝即可。',
          effects: { satisfactionChange: 3, notificationText: '内部庆祝温馨融洽，满意+3。' } },
      ] },
    { id: 'winter_defense', title: '冬防部署',
      description: '寒冬将至，山门需要加固防御、储备物资，以应对可能出现的妖兽袭扰。',
      defaultIndex: 1,
      choices: [
        { label: '全面加固', description: '投入灵石加固防御，储备物资。',
          effects: { spiritStoneChange: -120, satisfactionChange: 3, notificationText: '宗门防御加固完成，弟子们安心过冬。' } },
        { label: '维持现状', description: '现有防御足以应对一般威胁。',
          effects: { notificationText: '冬季安然度过，未发生重大事件。' } },
      ] },
  ];

  // 根据月份加权选择季节事件
  const seasonPool: ChoiceEvent[] = [];
  const seasonIndex = Math.floor((month - 1) / 3);
  if (seasonIndex >= 0 && seasonIndex < seasonalEvents.length) {
    seasonPool.push(seasonalEvents[seasonIndex]); // 春/夏/秋/冬（每季 3 个月）
  }

  const pool: ChoiceEvent[] = [
    ...seasonPool,
    { id: 'treasure_fall', title: '天降异宝',
      description: '一道流星划过天际，落在宗门后山。弟子来报，疑似天外陨铁或某种异宝。你打算如何处理？',
      defaultIndex: 0,
      choices: [
        { label: '据为己有', description: '将此宝收入宗门仓库，提升宗门底蕴。',
          effects: { spiritStoneChange: 200, karmaChange: -5, notificationText: '你将异宝收入宗门，宗门灵石+200，但正邪度-5。' } },
        { label: '拱手让出', description: '大方展示此宝，广邀周边修士共赏，博取名声。',
          effects: { reputationChange: 30, karmaChange: 5, notificationText: '你公开展示异宝，名声大振，声望+30，正邪度+5。' } },
      ] },
    { id: 'wandering_monk', title: '云游散修',
      description: '一名衣衫褴褛的散修前来投靠，自称曾是一方大能，但因仇家追杀流落至此。',
      defaultIndex: 0,
      choices: [
        { label: '收留庇护', description: '广结善缘，收留这位散修。',
          effects: { reputationChange: 15, karmaChange: 5, notificationText: '你收留了散修，他感激不尽，宗门声望+15。' } },
        { label: '婉言谢绝', description: '多一事不如少一事，赠予盘缠让其离去。',
          effects: { spiritStoneChange: -50, notificationText: '你赠予散修50灵石盘缠，对方叹息离去。' } },
      ] },
    { id: 'demon_attack', title: '邪修滋事',
      description: '一群邪修在宗门附近滋事，劫掠过往凡人。弟子们请示是否出手干预。',
      defaultIndex: 0,
      choices: [
        { label: '出手除魔', description: '派出弟子剿灭邪修，维护一方平安。',
          effects: { reputationChange: 25, karmaChange: 8, satisfactionChange: 3, notificationText: '你派出弟子剿灭邪修，百姓赞颂，声望+25。' } },
        { label: '明哲保身', description: '宗门事务繁忙，不宜多生事端。',
          effects: { karmaChange: -3, satisfactionChange: -2, notificationText: '你选择袖手旁观，弟子略有微词。' } },
      ] },
    { id: 'spirit_vein', title: '灵脉异动',
      description: '在矿洞深处发现一条新的灵脉分支，但开采需要大量灵石投入。',
      defaultIndex: 1,
      choices: [
        { label: '全力开采', description: '投入灵石开辟新矿脉，长期收益可观。',
          effects: { spiritStoneChange: -200, reputationChange: 10, notificationText: '你投入200灵石开辟新矿脉，未来收益可期。' } },
        { label: '放弃此次开采', description: '保留现有资源，让勘察弟子撤回山门。',
          effects: { notificationText: '勘察弟子已归宗，此次开采结束。' } },
      ] },
    { id: 'disaster_aid', title: '灾民求助',
      description: '附近城镇遭遇妖灾，大量难民逃到山门前求助。弟子们等待你的决断。',
      defaultIndex: 1,
      choices: [
        { label: '开仓赈济', description: '打开粮仓，收留难民。',
          effects: { spiritStoneChange: -100, reputationChange: 20, karmaChange: 8, satisfactionChange: 3, notificationText: '你收留难民，善名远播，声望+20。' } },
        { label: '遣散难民', description: '宗门资源有限，赠予一些干粮后请他们另寻他处。',
          effects: { spiritStoneChange: -20, karmaChange: -3, notificationText: '你分发了一些干粮后遣散了难民。' } },
      ] },
    { id: 'inner_competition', title: '弟子内卷',
      description: '内门弟子之间竞争日益激烈，有长老提议完善弟子排名制度，激励修炼。',
      defaultIndex: 1,
      choices: [
        { label: '设立排名榜', description: '公开排名，奖励优秀弟子。',
          effects: { spiritStoneChange: -60, satisfactionChange: 4, notificationText: '排名榜设立后，弟子修炼热情高涨，满意度+4。' } },
        { label: '保持现状', description: '修炼之道贵在自觉，不宜过度竞争。',
          effects: { satisfactionChange: -1, notificationText: '弟子们略微失望，修炼氛围维持原状。' } },
      ] },
  ];
  return pool[Math.floor(random() * pool.length)];
}

/**
 * 连锁事件配置表：定义哪些选择事件的分支会触发后续连锁事件
 */
const CHAIN_EVENT_CONFIGS: ChainEvent[] = [
  // 春耕大典 → 灵草丰收
  { id: 'chain_spring_harvest', triggerEventId: 'spring_planting', triggerChoice: '举办大典', delayMonths: 3,
    title: '灵草丰收', description: '春耕大典的祈福灵验了！今年灵田的灵草长势喜人，收成远超预期。',
    type: 'auspicious', effects: { spiritStoneChange: 150, reputationChange: 8, satisfactionChange: 3, notificationText: '灵草大丰收，宗门获得额外灵石+150，声望+8。' }, oneTime: true },
  // 夏日论武 → 发现天才弟子
  { id: 'chain_tournament_talent', triggerEventId: 'summer_tournament', triggerChoice: '举办论武', delayMonths: 1,
    title: '论武发现天才', description: '夏日论武中，一名外门弟子表现出色，竟是隐藏的练武奇才！',
    type: 'auspicious', effects: { satisfactionChange: 8, reputationChange: 5, notificationText: '你在论武中发现一名天才弟子，满意度+8，声望+5。' }, oneTime: true },
  // 秋收祭典 → 邻宗结盟
  { id: 'chain_autumn_alliance', triggerEventId: 'autumn_harvest', triggerChoice: '隆重祭典', delayMonths: 2,
    title: '邻宗结盟意向', description: '秋收祭典上宴请的宗门对你印象极佳，派使者前来商议结盟事宜。',
    type: 'auspicious', effects: { reputationChange: 20, karmaChange: 3, notificationText: '邻宗主动示好，声望+20，正邪度+3。' }, oneTime: true },
  // 冬防部署 → 发现遗迹
  { id: 'chain_winter_ruins', triggerEventId: 'winter_defense', triggerChoice: '全面加固', delayMonths: 2,
    title: '防御工事发现遗迹', description: '弟子们在加固山门防御时，意外挖出一处古代遗迹入口！',
    type: 'auspicious', effects: { reputationChange: 10, satisfactionChange: 5, notificationText: '发现古代遗迹，声望+10，满意度+5。' }, oneTime: true },
  // 天降异宝（据为己有）→ 引来觊觎
  { id: 'chain_treasure_covet', triggerEventId: 'treasure_fall', triggerChoice: '据为己有', delayMonths: 2,
    title: '异宝消息走漏', description: '宗门得到异宝的消息走漏，引来各方觊觎，周边开始出现可疑修士。',
    type: 'disaster', effects: { reputationChange: -5, satisfactionChange: -3, notificationText: '异宝消息走漏，声望-5，满意度-3，需警惕觊觎者。' }, oneTime: true },
  // 天降异宝（拱手让出）→ 名望大涨
  { id: 'chain_treasure_fame', triggerEventId: 'treasure_fall', triggerChoice: '拱手让出', delayMonths: 1,
    title: '仁义之名远播', description: '你慷慨展示异宝的举动传遍四方，天下修士称赞你的仁义之风。',
    type: 'auspicious', effects: { reputationChange: 25, karmaChange: 5, notificationText: '仁义之名远播，声望+25，正邪度+5。' }, oneTime: true },
  // 云游散修（收留）→ 贡献秘法
  { id: 'chain_wanderer_secret', triggerEventId: 'wandering_monk', triggerChoice: '收留庇护', delayMonths: 3,
    title: '散修献上秘法', description: '被你收留的散修伤势痊愈，为表感激献上一部失传的秘法功法。',
    type: 'auspicious', effects: { reputationChange: 10, satisfactionChange: 5, notificationText: '散修献上秘法，宗门底蕴增加，声望+10，满意度+5。' }, oneTime: true },
  // 邪修滋事（出手除魔）→ 邪修报复
  { id: 'chain_demon_retaliation', triggerEventId: 'demon_attack', triggerChoice: '出手除魔', delayMonths: 2,
    title: '邪修报复', description: '上次剿灭的邪修同伙前来报复，趁夜袭击了宗门的外围设施。',
    type: 'disaster', effects: { spiritStoneChange: -60, satisfactionChange: -5, notificationText: '邪修报复袭击，灵石损失60，满意度-5。' }, oneTime: true },
  // 灵脉异动（全力开采）→ 矿难
  { id: 'chain_mine_collapse', triggerEventId: 'spirit_vein', triggerChoice: '全力开采', delayMonths: 1,
    title: '矿洞塌方', description: '新矿脉开采过于急进，矿洞结构不稳发生塌方，几名矿工受伤。',
    type: 'disaster', effects: { spiritStoneChange: -40, satisfactionChange: -4, notificationText: '矿洞塌方，灵石损失40，满意度-4。' }, oneTime: true },
  // 灾民求助（开仓赈济）→ 感恩来投
  { id: 'chain_refugee_grateful', triggerEventId: 'disaster_aid', triggerChoice: '开仓赈济', delayMonths: 2,
    title: '灾民感恩来投', description: '被你收留的灾民中，有几个拥有修炼天赋的年轻人恳请加入宗门。',
    type: 'auspicious', effects: { satisfactionChange: 5, reputationChange: 10, notificationText: '有天赋的灾民请求加入宗门，满意度+5，声望+10。' }, oneTime: true },
  // 弟子内卷（设立排名榜）→ 修炼热潮
  { id: 'chain_ranking_boost', triggerEventId: 'inner_competition', triggerChoice: '设立排名榜', delayMonths: 1,
    title: '修炼热潮', description: '排名榜设立后，弟子们修炼热情空前高涨，宗门上下掀起一股修炼热潮。',
    type: 'auspicious', effects: { satisfactionChange: 5, reputationChange: 3, notificationText: '修炼热潮席卷宗门，满意度+5，声望+3。' }, oneTime: true },
];

/**
 * 根据已解决的分支选择事件，生成待触发的连锁事件
 */
export function generateChainEvents(
  resolvedChoiceEventId: string,
  chosenLabel: string,
  currentMonth: number, // year * 12 + month
): PendingChainEvent[] {
  const pending: PendingChainEvent[] = [];
  for (const cfg of CHAIN_EVENT_CONFIGS) {
    if (cfg.triggerEventId === resolvedChoiceEventId && cfg.triggerChoice === chosenLabel) {
      pending.push({
        chainId: cfg.id,
        scheduledMonth: currentMonth + cfg.delayMonths,
        event: { ...cfg },
      });
    }
  }
  return pending;
}

/**
 * 检查并激活到期的连锁事件
 */
export function processPendingChainEvents(
  pendingEvents: PendingChainEvent[],
  currentMonth: number,
): { activated: ChainEvent[]; remaining: PendingChainEvent[] } {
  const activated: ChainEvent[] = [];
  const remaining: PendingChainEvent[] = [];
  for (const pe of pendingEvents) {
    if (pe.scheduledMonth <= currentMonth) {
      activated.push(pe.event);
    } else {
      remaining.push(pe);
    }
  }
  return { activated, remaining };
}

/**
 * 市场物价波动系统
 * 
 * 每月自动微调商店物品价格，波动范围 ±20%
 * 受以下因素影响：
 *   - 基准价格（shop.ts 中的 price）
 *   - 上次波动值（平滑过渡）
 *   - 随机因子
 *   - 宗门声望影响（高声望→折扣）
 *   - 随机事件影响（如"灵草丰收季"降价）
 */

/** 价格波动配置 */
export interface PriceFluctuationConfig {
  basePrice: number;
  currentMultiplier: number;   // 当前价格倍率（0.8 ~ 1.2）
  trend: number;               // 趋势方向（-0.02 ~ 0.02，每月微调）
}

/** 生成新的月度价格波动 */
export function generatePriceFluctuations(
  currentMultipliers: Record<string, number>,
  reputation: number,
  random: () => number = Math.random,
): Record<string, number> {
  const newMultipliers: Record<string, number> = {};
  
  for (const [itemId, currentMult] of Object.entries(currentMultipliers)) {
    // 随机漂移
    const drift = (random() - 0.5) * 0.06; // -0.03 ~ 0.03
    
    // 均值回归：向 1.0 缓慢回归
    const reversion = (1.0 - currentMult) * 0.1;
    
    // 声望影响：高声望享折扣（最高 -5%）
    const reputationBonus = Math.max(-0.05, Math.min(0, reputation * 0.0001));
    
    // 合成新倍率
    let newMult = currentMult + drift + reversion + reputationBonus;
    
    // 钳制到 [0.8, 1.2]
    newMult = Math.max(0.8, Math.min(1.2, newMult));
    
    newMultipliers[itemId] = Math.round(newMult * 1000) / 1000;
  }
  
  return newMultipliers;
}

/**
 * 商店物品最终价格计算
 */
export function calculateShopPrice(
  basePrice: number,
  priceMultiplier: number,
): number {
  return Math.floor(basePrice * priceMultiplier);
}

/**
 * 宗门气运系统
 */

/**
 * 更新宗门气运
 */
export function updateSectFortune(
  currentFortune: number,
  events: { type: string; delta: number }[],
): number {
  let newFortune = currentFortune;
  for (const evt of events) {
    newFortune += evt.delta;
  }
  return Math.max(-100, Math.min(100, newFortune));
}

/**
 * 检查是否触发天灾
 * 每10-20年触发一次，气运越低概率越高
 */
export function checkCalamityTrigger(
  year: number,
  lastCalamityYear: number,
  sectFortune: number,
  random: () => number = Math.random,
): boolean {
  const yearsSinceLastCalamity = year - lastCalamityYear;
  if (yearsSinceLastCalamity < 10) return false;
  // 基础概率 + 气运影响（气运越低越容易触发）
  const baseChance = 0.08;
  const fortuneModifier = (50 - sectFortune) / 500; // 气运-100时+30%，+100时-10%
  const chance = baseChance + fortuneModifier;
  return random() < chance;
}

/**
 * 生成天灾事件
 */
const CALAMITY_CONFIGS: CalamityEvent[] = [
  { id: 'calamity_thunder', type: 'heavenly_thunder', title: '天劫雷暴', description: '九天神雷降临，宗门建筑受损，多名弟子被雷击受伤。', warningMonths: 3, warningTitle: '天象异变', warningDescription: '天空中乌云密布，隐隐有雷光闪烁，似有天劫将至。', effects: { spiritStoneChange: -200, satisfactionChange: -10, discipleInjuryChance: 0.3, durationMonths: 1 } },
  { id: 'calamity_beast', type: 'beast_tide', title: '兽潮来袭', description: '大量妖兽从山林中涌出，疯狂冲击宗门防线！', warningMonths: 2, warningTitle: '妖兽异动', warningDescription: '探子来报，附近山林中妖兽活动异常频繁，恐有兽潮。', effects: { spiritStoneChange: -300, reputationChange: -15, satisfactionChange: -8, discipleInjuryChance: 0.2, durationMonths: 2 } },
  { id: 'calamity_vein', type: 'spirit_vein_dry', title: '灵脉枯竭', description: '宗门地下的灵脉突然枯竭，所有建筑产出大幅下降。', warningMonths: 4, warningTitle: '灵脉异动', warningDescription: '宗门灵脉灵气波动异常，似乎有枯竭的征兆。', effects: { outputMultiplier: 0.5, satisfactionChange: -15, durationMonths: 6 } },
  { id: 'calamity_secret', type: 'secret_realm_open', title: '秘境开启', description: '宗门附近突然出现一座上古秘境入口，蕴含无数机缘！', warningMonths: 1, warningTitle: '地动山摇', warningDescription: '宗门附近大地震动，隐隐有霞光从地底透出。', effects: { reputationChange: 20, spiritStoneChange: 500, satisfactionChange: 10, durationMonths: 3 } },
  { id: 'calamity_demon', type: 'demon_incursion', title: '魔道入侵', description: '一群魔道修士大举入侵，宗门上下陷入苦战！', warningMonths: 2, warningTitle: '魔道集结', warningDescription: '探子发现大量魔道修士在宗门附近集结，意图不轨。', effects: { spiritStoneChange: -500, reputationChange: -20, satisfactionChange: -12, discipleInjuryChance: 0.4, durationMonths: 2 } },
];

export function generateCalamity(sectFortune: number, random: () => number = Math.random): CalamityEvent {
  // 气运低时偏向负面天灾，气运高时偏向正面机遇
  const negativeChance = 0.5 + (50 - sectFortune) / 200; // -100时100%, +100时25%
  const calamities = CALAMITY_CONFIGS.filter(c => {
    if (c.type === 'secret_realm_open') return random() > negativeChance;
    return true;
  });
  return calamities[Math.floor(random() * calamities.length)];
}

/**
 * 大额支出途径：护山大阵维护费
 * 按山门等级和宗门等级计算
 */
export function calculateMountainGuardCost(
  mountainGateLevel: number,
  sectLevelIndex: number, // 0=founding, 1=known, etc.
): number {
  return Math.floor(50 + mountainGateLevel * 20 + sectLevelIndex * 30);
}

/**
 * 大额支出途径：宗门扩张费用
 * 每次扩张消耗灵石，扩张后增加建筑位
 */
export function calculateExpansionCost(
  currentExpansionCount: number,
): number {
  // 首次扩张500，后续每次递增
  return 500 + currentExpansionCount * 300;
}

/**
 * 大额支出途径：弟子福利发放
 * 按弟子身份发放灵石，提升满意度
 */
export function calculateDiscipleWelfareCost(
  discipleCount: number,
  generosityLevel: number, // 1=普通, 2=丰厚, 3=优厚
): { cost: number; satisfactionGain: number } {
  const costPerDisciple = generosityLevel * 10;
  const satisfactionGain = generosityLevel * 2;
  return {
    cost: discipleCount * costPerDisciple,
    satisfactionGain,
  };
}

/**
 * 宗门负债上限：随宗门等级提升（草创 2000 → 万古长青 10000）。
 * 等级越高家底越厚，越不容易因一时赤字解散。
 */
export function getSectDebtLimit(sectLevel: SectLevel): number {
  const idx = Math.max(0, SectLevelOrder.indexOf(sectLevel));
  return 2000 * (idx + 1);
}

/**
 * 检查宗门灭亡条件
 */
export function checkSectCollapse(
  spiritStones: number, disciples: Disciple[], reputation: number,
  monthsConsecutiveNegative: number, sectLevel: SectLevel = 'founding',
): { collapsed: boolean; reason: string } {
  if (disciples.filter(d => d.status !== 'mortal').length === 0)
    return { collapsed: true, reason: '宗门弟子全数离去，道统断绝。' };
  const debtLimit = getSectDebtLimit(sectLevel);
  // 连续 6 个月赤字且负债超过上限：玩家有半年时间调整开支，而不是一眼判死
  if (monthsConsecutiveNegative >= 6 && spiritStones < -debtLimit)
    return { collapsed: true, reason: `宗门连续 ${monthsConsecutiveNegative} 个月灵石赤字，负债超过 ${debtLimit} 灵石，宗门解散。` };
  if (reputation <= -500)
    return { collapsed: true, reason: '宗门声名狼藉，为正道所不容，被联合剿灭。' };
  return { collapsed: false, reason: '' };
}

/**
 * 师徒传承系统：师傅寿终时触发衣钵继承
 */
function inheritTechnique(master: Disciple, apprentice: Disciple): string | undefined {
  if (!master.learnedTechnique || Math.random() >= 0.5) return;
  apprentice.learnedTechnique = master.learnedTechnique;
  return master.learnedTechnique.name;
}

/**
 * 处理弟子死亡与叛逃，返回统一结构让 nextMonth 合并库存、事件、宗门历史。
 *
 * 规则：
 * - 寿终：age >= maxAge（年龄按年数存储，每月 + 1/12）
 * - 叛逃：满意度连续 N 月 < 阈值 → 按身份概率触发；叛逃时按 1–3 倍身份月收入带走灵石
 * - 死亡时遗产：师傅→道侣→同门好友 →全部归仓库
 * - 叛逃时：背包/装备不带走（按用户选"少量灵石"），仅扣灵石
 *
 * 注意：本函数会**就地修改**传入 disciples 数组中仍然存活的弟子对象
 *       （仅修改继承人的装备/突破加成字段），这对 nextMonth 的 mutate 流程是安全的
 *       （调用方本身已接受 updatedDisciples.map 返回的是新对象）。
 *       为避免突变影响，这里对继承人做浅拷贝 patch。
 */
export function processDiscipleDepartures(
  inputDisciples: Disciple[],
  { year, month }: GameDate,
  createNotification: (
    kind: 'success' | 'warning' | 'danger' | 'info',
    title: string,
    description: string,
    date?: GameDate,
  ) => Notification,
): DiscipleDepartureResult {
  const date = { year, month };
  const result: DiscipleDepartureResult = {
    survivors: [],
    deadCount: 0,
    defectedCount: 0,
    stoneLossFromDefection: 0,
    notifications: [],
    sectHistories: [],
    inventoryReport: {
      artifacts: {},
      talismans: {},
      beasts: {},
      pills: {},
      specialMaterials: {},
      herbs: 0,
      iron: 0,
      paper: 0,
    },
    departureList: [],
    fallenDisciples: [],
  };

  const totalDisciples = inputDisciples.length;

  // 先做第一轮筛选：同时更新 lowSatisfactionMonths
  type TaggedDeparture = Disciple & {
    __departureReason?: 'death' | 'defect';
    __defectTakeout?: number;
  };
  const living: Disciple[] = [];
  for (let i = 0; i < totalDisciples; i++) {
    // ⚠️ 不突变原输入弟子——统一浅拷贝，只把"存活下来的"浅拷贝推到 living
    const d0 = inputDisciples[i];
    const d: TaggedDeparture = { ...d0, backpack: d0.backpack ? [...d0.backpack] : d0.backpack };

    // 1) 寿命判定：age 按年存储（每月 + 1/12），≥maxAge 即寿终
    if (d.age >= d.maxAge) {
      result.deadCount += 1;
      // 继承人稍后在第二轮处理
      d.__departureReason = 'death';
      result.survivors.push(d);
      continue;
    }

    // 2) 满意度判定：满意度 < 30 时 lowSatisfactionMonths++，否则回落
    const lowThr = 30;
    if (d.satisfaction < lowThr) {
      d.lowSatisfactionMonths = (d.lowSatisfactionMonths ?? 0) + 1;
    } else {
      d.lowSatisfactionMonths = Math.max(0, (d.lowSatisfactionMonths ?? 0) - 1);
    }

    // 3) 叛逃：连续 3 月低满意度，按身份概率触发
    const low = d.lowSatisfactionMonths ?? 0;
    const defectProbMap: Record<DiscipleStatus, number> = {
      mortal: 0, servant: 0.12, outer: 0.08, inner: 0.05, core: 0.03, elder: 0.02,
    };
    if (low >= 3 && Math.random() < (defectProbMap[d.status as DiscipleStatus] ?? 0.05) * (d.personality ? PERSONALITY_DEFECTION_MULT[d.personality] : 1)) {
      result.defectedCount += 1;
      const income = STATUS_MONTHLY_INCOME_LS[d.status as DiscipleStatus] ?? 5;
      const takeout = Math.max(1, income) * randomInt(1, 3);
      result.stoneLossFromDefection += takeout;
      d.__departureReason = 'defect';
      d.__defectTakeout = takeout;
      result.survivors.push(d);
      continue;
    }

    // 4) 满意度过 60 → 清历史（快速回归信任）
    if (d.satisfaction > 60) d.lowSatisfactionMonths = 0;

    living.push(d);
  }

  // 第二轮：处理 死亡/叛逃 的遗产/灵石/事件
  // 先把 survivors 拆成"真正存活"和"已 departure"
  const trueSurvivors: Disciple[] = [];
  const departures: Array<Disciple & {
    __departureReason: 'death' | 'defect';
    __defectTakeout?: number;
  }> = [];
  for (const s of result.survivors as TaggedDeparture[]) {
    if (s.__departureReason) departures.push(s as Disciple & { __departureReason: 'death' | 'defect'; __defectTakeout?: number });
    else trueSurvivors.push(s);
  }
  // living 里全是未 departure 的，合并进 trueSurvivors（trueSurvivors 此时应是空）
  if (trueSurvivors.length > 0) {
    // 理论上不会触发（departure 走了就 push survivor，没 departure push living），防御性合并
    trueSurvivors.push(...living);
  } else {
    result.survivors = living;
  }

  // 处理 departures
  for (const dep of departures) {
    const reason = dep.__departureReason;

    // ---------- 继承人 ----------
    let heir: Disciple | undefined;
    if (reason === 'death') {
      // 候选人：在全部"真正存活"的弟子中找（living 就是活着的集合）
      const heirId = findHeirId(dep, living);
      if (heirId) {
        // 浅拷贝继承人，防止后续影响其他索引（调用方在 nextMonth 会重新 map，这里修改是暂时的）
        const idx = living.findIndex(x => x.id === heirId);
        if (idx >= 0) {
          living[idx] = { ...living[idx] };
          heir = living[idx];
          if (heir.master === dep.name) {
            const inheritedContribution = Math.max(1, Math.floor((dep.contributionPoints ?? 0) * 0.1));
            heir.contributionPoints = (heir.contributionPoints ?? 0) + inheritedContribution;
            heir.combatExperience = Math.max(heir.combatExperience ?? 0, Math.floor((dep.combatExperience ?? 0) / 2));
            const technique = inheritTechnique(dep, heir);
            const legacyText = `获得 ${inheritedContribution} 点宗门贡献${technique ? `，习得功法「${technique}」` : ''}。`;
            result.notifications.push(createNotification('info', '衣钵传承', `${heir.name} 承继${dep.name}衣钵，${legacyText}`, date));
            heir.milestones = [{
              id: `inheritance-${dep.id}-${heir.id}`,
              date,
              type: 'event' as const,
              title: `承继${dep.name}衣钵`,
              description: legacyText,
            }, ...(heir.milestones ?? [])].slice(0, 30);
            dep.milestones = [{
              id: `legacy-${dep.id}-${heir.id}`,
              date,
              type: 'death' as const,
              title: '衣钵相传',
              description: `由亲传弟子 ${heir.name} 承继衣钵。`,
            }, ...(dep.milestones ?? [])].slice(0, 30);
          }
        }
      }
    }

    const transfer = transferEquipToHeirOrWarehouse(heir, result.inventoryReport);

    // 装备三槽（只有死亡才传，叛逃不抢装备）
    if (reason === 'death') {
      transfer.equipArtifact(dep.equippedArtifact as ArtifactType | undefined);
      transfer.equipTalisman(dep.equippedTalisman as TalismanType | undefined);
      transfer.equipBeast(dep.equippedBeast as BeastType | undefined);
    } else {
      // 叛逃：装备全归仓库（按用户选择"净身出户+少量灵石"）
      if (dep.equippedArtifact) result.inventoryReport.artifacts[dep.equippedArtifact] =
        (result.inventoryReport.artifacts[dep.equippedArtifact] || 0) + 1;
      if (dep.equippedTalisman) result.inventoryReport.talismans[dep.equippedTalisman] =
        (result.inventoryReport.talismans[dep.equippedTalisman] || 0) + 1;
      if (dep.equippedBeast) result.inventoryReport.beasts[dep.equippedBeast] =
        (result.inventoryReport.beasts[dep.equippedBeast] || 0) + 1;
    }

    // 背包
    if (dep.backpack) {
      for (const bi of dep.backpack) {
        // 兼容 backpack 中包含 material:xxx（原材料用 kind + itemType = material:xxx）
        if ((bi.kind as string) === 'material' || (bi.itemType && bi.itemType.startsWith('material:'))) {
          transfer.rawMaterial(bi.itemType, bi.quantity);
        } else {
          transfer.backpackItem(bi);
        }
      }
    }

    // ---------- 事件通知 + 宗门历史 ----------
    if (reason === 'death') {
      let detail = `享年 ${Math.floor(dep.age)} 岁`;
      if (heir) {
        detail += `，衣钵由 ${heir.name} 继承`;
      } else {
        detail += `，遗产归入宗门库房`;
      }
      result.notifications.push(createNotification(
        'warning', '弟子仙逝',
        `${dep.name}（${DiscipleStatusNames[dep.status as DiscipleStatus]}·${RealmNames[dep.realm]}）寿终正寝，${detail}。`,
        date,
      ));
      result.sectHistories.push(makeDepartureHistory('disciple_death', date, dep, detail));
      result.departureList.push({
        name: dep.name,
        status: DiscipleStatusNames[dep.status as DiscipleStatus],
        reason: 'death',
        detail: `寿终正寝，${detail}`,
      });

      // 英灵祠收录：记录寿终弟子的生前功绩（叛逃者不记录）
      result.fallenDisciples.push({
        heirId: heir && heir.master === dep.name ? heir.id : undefined,
        heirName: heir && heir.master === dep.name ? heir.name : undefined,
        milestones: dep.milestones,
        id: dep.id,
        name: dep.name,
        status: dep.status as DiscipleStatus,
        identity: 'deceased',
        realm: dep.realm,
        contributionPoints: dep.contributionPoints ?? 0,
        age: Math.floor(dep.age),
        avatarSeed: dep.avatarSeed,
      });

    } else {
      const takeout = dep.__defectTakeout ?? 0;
      const detail = `因长期不满叛出山门，带走 ${takeout} 灵石`;
      result.notifications.push(createNotification(
        'danger', '弟子叛逃',
        `${dep.name}（${DiscipleStatusNames[dep.status as DiscipleStatus]}·${RealmNames[dep.realm]}）${detail}。`,
        date,
      ));
      result.sectHistories.push(makeDepartureHistory('disciple_defect', date, dep, detail));
      result.departureList.push({
        name: dep.name,
        status: DiscipleStatusNames[dep.status as DiscipleStatus],
        reason: 'defect',
        detail,
      });
    }
  }

  return result;
}

/** 把 processDiscipleDepartures 得到的 inventoryReport 合并到各库存累加器（直接 mutate） */
export function mergeDepartureInventories(
  report: DiscipleDepartureResult['inventoryReport'],
  target: {
    pillInventory: PillInventory[];
    artifactInventory: ArtifactInventory[];
    talismanInventory: TalismanInventory[];
    beastInventory: BeastInventory[];
    specialMaterials: Record<string, number>;
    herbInventory: number;
    ironInventory: number;
    paperInventory: number;
  },
): void {
  for (const [k, v] of Object.entries(report.pills)) {
    if (!v) continue;
    const row = target.pillInventory.find(p => p.type === k as PillType);
    if (row) row.quantity += v; else target.pillInventory.push({ type: k as PillType, quantity: v });
  }
  for (const [k, v] of Object.entries(report.artifacts)) {
    if (!v) continue;
    const row = target.artifactInventory.find(p => p.type === (k as ArtifactType));
    if (row) row.quantity += v; else target.artifactInventory.push({ type: k as ArtifactType, quantity: v });
  }
  for (const [k, v] of Object.entries(report.talismans)) {
    if (!v) continue;
    const row = target.talismanInventory.find(p => p.type === (k as TalismanType));
    if (row) row.quantity += v; else target.talismanInventory.push({ type: k as TalismanType, quantity: v });
  }
  for (const [k, v] of Object.entries(report.beasts)) {
    if (!v) continue;
    const row = target.beastInventory.find(p => p.type === (k as BeastType));
    if (row) row.quantity += v; else target.beastInventory.push({ type: k as BeastType, quantity: v });
  }
  for (const [k, v] of Object.entries(report.specialMaterials)) {
    if (!v) continue;
    target.specialMaterials[k] = (target.specialMaterials[k] || 0) + v;
  }
  target.herbInventory = Math.max(0, target.herbInventory + report.herbs);
  target.ironInventory = Math.max(0, target.ironInventory + report.iron);
  target.paperInventory = Math.max(0, target.paperInventory + report.paper);
}

/**
 * 非自然离宗（事件放行 / 被逐出山门）时的物品回收：
 * 把弟子已装备的法器·符箓·灵兽与背包物品全部归还宗门仓库（口径同叛逃：净身出户，物品不带走）。
 * 修复「人走了，装备跟着凭空消失」的断桥。
 */
export function reclaimDisciplesInventory(
  disciples: Disciple[],
): DiscipleDepartureResult['inventoryReport'] {
  const report: DiscipleDepartureResult['inventoryReport'] = {
    artifacts: {},
    talismans: {},
    beasts: {},
    pills: {},
    specialMaterials: {},
    herbs: 0,
    iron: 0,
    paper: 0,
  };
  const transfer = transferEquipToHeirOrWarehouse(undefined, report);
  for (const d of disciples) {
    transfer.equipArtifact(d.equippedArtifact as ArtifactType | null | undefined);
    transfer.equipTalisman(d.equippedTalisman as TalismanType | null | undefined);
    transfer.equipBeast(d.equippedBeast as BeastType | null | undefined);
    for (const bi of d.backpack ?? []) {
      if ((bi.kind as string) === 'material' || (bi.itemType && bi.itemType.startsWith('material:'))) {
        transfer.rawMaterial(bi.itemType, bi.quantity);
      } else {
        transfer.backpackItem(bi);
      }
    }
  }
  return report;
}

