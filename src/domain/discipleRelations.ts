import type { Disciple } from '@/types/disciple';
import { RealmOrder } from '@/types/disciple';
import { ADULT_AGE } from '@/utils/gameLogic';
import { PERSONALITY_FRIEND_MULT } from '@/data/discipleGrowth';

/**
 * 人情往来（第三优先 · 温度与手感）：撮合良缘 / 调解宿怨 / 托付照拂。
 * 纯规则在这里，store 只负责扣灵石、写通知、账本与历史。
 * 所有函数不修改入参，任何拒绝都要给玩家一句中文原因。
 */

/** 人情往来最小成年年龄：直接引用 ADULT_AGE，不再另写一份字面量（docs/DATA_CONTRACT_STANDARD.md §二.1）。 */
export const RELATION_ADULT_AGE = ADULT_AGE;
/** 撮合良缘：一次谢媒礼 80 灵石。 */
export const MATCHMAKE_COST = 80;
/** 撮合未成后，同一对同门需隔 12 个月再提。 */
export const MATCHMAKE_COOLDOWN_MONTHS = 12;
/** 出面调解：置办和头酒席 60 灵石。 */
export const MEDIATION_COST = 60;
/** 托付·照拂：为期 6 个月。 */
export const ENTRUST_DURATION_MONTHS = 6;
/** 托付·照拂：被照拂者每月修炼加成（百分点，与居所/讲经堂加成同口径）。 */
export const ENTRUST_CULTIVATION_BONUS = 15;
/** 同时最多存在的托付桩数。 */
export const MAX_ACTIVE_ENTRUSTMENTS = 2;

export interface RelationDate {
  year: number;
  month: number;
}

/** 一桩进行中的「托付·照拂」：师兄/师姐（holder）照拂同门（target）。 */
export interface Entrustment {
  id: string;
  holderId: string;
  holderName: string;
  targetId: string;
  targetName: string;
  startedAt: RelationDate;
  monthsTotal: number;
  monthsLeft: number;
}

/** 撮合冷却：pair key → 上次撮合失败的年月。 */
export type RelationCooldowns = Record<string, RelationDate>;

const absMonth = (date: RelationDate) => date.year * 12 + date.month;

/** 撮合配对键：按 id 字典序，避免 a-b 与 b-a 记成两条冷却。 */
export function matchmakePairKey(aId: string, bId: string): string {
  return aId < bId ? `match:${aId}|${bId}` : `match:${bId}|${aId}`;
}

/** 两人是否互为直系师徒（师徒名分不可撮合，也不再另立托付）。按 ID 认人，重名不误判。 */
export function isDirectMasterApprentice(a: Disciple, b: Disciple): boolean {
  return a.masterId === b.id
    || b.masterId === a.id
    || (a.apprenticeIds ?? []).includes(b.id)
    || (b.apprenticeIds ?? []).includes(a.id);
}

function addFriend(friendIds: string[] | undefined, id: string): string[] {
  const list = friendIds ?? [];
  return list.includes(id) ? list : [...list, id];
}

function withMilestone(disciple: Disciple, entry: { id: string; date: RelationDate; title: string; description: string }): Disciple {
  const milestones = disciple.milestones ?? [];
  if (milestones.some(m => m.id === entry.id)) return disciple;
  return {
    ...disciple,
    milestones: [{ ...entry, type: 'event' as const }, ...milestones].slice(0, 30),
  };
}

// ============================================================================
// 撮合良缘
// ============================================================================

/** 撮合成功率（10~95）：看性情亲和、是否已有交情、是否同门学艺、境界差与平日满意度。 */
export function matchCompatibility(a: Disciple, b: Disciple): number {
  const pa = a.personality ? PERSONALITY_FRIEND_MULT[a.personality] : 1;
  const pb = b.personality ? PERSONALITY_FRIEND_MULT[b.personality] : 1;
  let score = 38 + ((pa + pb) / 2 - 1) * 40;
  if ((a.friendIds ?? []).includes(b.id) || (b.friendIds ?? []).includes(a.id)) score += 16;
  if (a.masterId && a.masterId === b.masterId) score += 8;
  const gap = Math.abs(RealmOrder.indexOf(a.realm) - RealmOrder.indexOf(b.realm));
  score -= Math.max(0, gap - 1) * 14;
  const satAvg = ((a.satisfaction ?? 60) + (b.satisfaction ?? 60)) / 2;
  score += (satAvg - 60) * 0.15;
  return Math.max(10, Math.min(95, Math.round(score)));
}

/** 剩余冷却月数（0 = 可撮合）。 */
export function matchmakeCooldownMonths(pairKey: string, cooldowns: RelationCooldowns | undefined, date: RelationDate): number {
  const last = cooldowns?.[pairKey];
  if (!last) return 0;
  const elapsed = absMonth(date) - absMonth(last);
  return elapsed < MATCHMAKE_COOLDOWN_MONTHS ? MATCHMAKE_COOLDOWN_MONTHS - elapsed : 0;
}

export interface MatchmakeEligibility {
  ok: boolean;
  reason?: string;
  /** 可用时的撮合成功率（0~100）。 */
  chance: number;
}

export function matchmakeEligibility(
  a: Disciple | undefined,
  b: Disciple | undefined,
  date: RelationDate,
  cooldowns?: RelationCooldowns,
): MatchmakeEligibility {
  if (!a || !b) return { ok: false, reason: '弟子不在宗门名册', chance: 0 };
  if (a.id === b.id) return { ok: false, reason: '不能与自己撮合', chance: 0 };
  if (a.status === 'mortal' || b.status === 'mortal') {
    return { ok: false, reason: '凡俗之身，尚无缘仙道姻缘', chance: 0 };
  }
  if (a.age < RELATION_ADULT_AGE || b.age < RELATION_ADULT_AGE) {
    return { ok: false, reason: '年岁尚幼，不宜谈婚论嫁', chance: 0 };
  }
  if (a.daoPartnerId || b.daoPartnerId) {
    const bound = a.daoPartnerId ? a : b;
    return { ok: false, reason: `${bound.name}已有道侣，不可再结良缘`, chance: 0 };
  }
  if (isDirectMasterApprentice(a, b)) {
    return { ok: false, reason: '师徒名分已定，不可乱了辈分', chance: 0 };
  }
  const gap = Math.abs(RealmOrder.indexOf(a.realm) - RealmOrder.indexOf(b.realm));
  if (gap > 2) return { ok: false, reason: '境界相差太远，难成道侣', chance: 0 };
  const cd = matchmakeCooldownMonths(matchmakePairKey(a.id, b.id), cooldowns, date);
  if (cd > 0) return { ok: false, reason: `上次撮合未成，需 ${cd} 个月后再试`, chance: 0 };
  return { ok: true, chance: matchCompatibility(a, b) };
}

export interface MatchmakeOutcome {
  disciples: Disciple[];
  aName: string;
  bName: string;
  changed: boolean;
}

/**
 * 应用撮合结果。
 *  - 成：双方结为道侣（互为 daoPartner），各自与对方成为好友，满意度 +8；
 *  - 未成：不伤和气，先结为好友，满意度 +2，等待来日再提。
 */
export function applyMatchmake(
  disciples: Disciple[],
  aId: string,
  bId: string,
  success: boolean,
  date: RelationDate,
): MatchmakeOutcome {
  const a = disciples.find(d => d.id === aId);
  const b = disciples.find(d => d.id === bId);
  if (!a || !b || a.id === b.id) {
    return { disciples, aName: a?.name ?? '', bName: b?.name ?? '', changed: false };
  }

  const next = disciples.map(d => {
    if (d.id !== aId && d.id !== bId) return d;
    const other = d.id === aId ? b : a;
    const satGain = success ? 8 : 2;
    let updated: Disciple = {
      ...d,
      friendIds: addFriend(d.friendIds, other.id),
      satisfaction: Math.max(0, Math.min(100, (d.satisfaction ?? 0) + satGain)),
    };
    if (success) {
      updated = {
        ...updated,
        daoPartnerId: other.id,
        rivalId: updated.rivalId === other.id ? null : updated.rivalId,
      };
      updated = withMilestone(updated, {
        id: `match-${aId}-${bId}-${date.year}-${date.month}-${d.id}`,
        date,
        title: '喜结道侣',
        description: `宗门出面撮合，与${other.name}结为道侣，此后双修共进。`,
      });
    }
    return updated;
  });

  return { disciples: next, aName: a.name, bName: b.name, changed: true };
}

// ============================================================================
// 调解宿怨
// ============================================================================

export interface MediationEligibility {
  ok: boolean;
  reason?: string;
}

export function mediateEligibility(a: Disciple | undefined, b: Disciple | undefined): MediationEligibility {
  if (!a || !b) return { ok: false, reason: '弟子不在宗门名册' };
  if (a.id === b.id) return { ok: false, reason: '不能与自己调解' };
  if (a.rivalId !== b.id && b.rivalId !== a.id) {
    return { ok: false, reason: '两人之间并无宿怨' };
  }
  return { ok: true };
}

export interface MediationOutcome {
  disciples: Disciple[];
  aName: string;
  bName: string;
  changed: boolean;
}

/**
 * 掌门出面做和：双向清掉宿怨（只清指向对方的那一条），互为好友，满意度各 +6。
 * 若只有一方把另一方视为宿敌，也一并解开心结。
 */
export function applyMediation(disciples: Disciple[], aId: string, bId: string, date: RelationDate): MediationOutcome {
  const a = disciples.find(d => d.id === aId);
  const b = disciples.find(d => d.id === bId);
  if (!a || !b || a.id === b.id) {
    return { disciples, aName: a?.name ?? '', bName: b?.name ?? '', changed: false };
  }
  const next = disciples.map(d => {
    if (d.id !== aId && d.id !== bId) return d;
    const other = d.id === aId ? b : a;
    let updated: Disciple = {
      ...d,
      rivalId: d.rivalId === other.id ? null : d.rivalId,
      friendIds: addFriend(d.friendIds, other.id),
      satisfaction: Math.max(0, Math.min(100, (d.satisfaction ?? 0) + 6)),
    };
    updated = withMilestone(updated, {
      id: `mediate-${aId}-${bId}-${date.year}-${date.month}-${d.id}`,
      date,
      title: '宿怨冰释',
      description: `掌门亲自出面调停，与${other.name}握手言和，从此同门相亲。`,
    });
    return updated;
  });
  return { disciples: next, aName: a.name, bName: b.name, changed: true };
}

// ============================================================================
// 托付·照拂
// ============================================================================

export interface EntrustEligibility {
  ok: boolean;
  reason?: string;
}

/** 当前仍有效的托付（过滤掉已了结的无效项由调用方负责，这里按月份数判断）。 */
export function activeEntrustments(entrustments: Entrustment[] | undefined): Entrustment[] {
  return (entrustments ?? []).filter(e => e.monthsLeft > 0);
}

export function entrustmentOf(discipleId: string, entrustments: Entrustment[] | undefined): Entrustment | undefined {
  return activeEntrustments(entrustments).find(e => e.holderId === discipleId || e.targetId === discipleId);
}

export function entrustEligibility(
  holder: Disciple | undefined,
  target: Disciple | undefined,
  entrustments: Entrustment[] | undefined,
): EntrustEligibility {
  if (!holder || !target) return { ok: false, reason: '弟子不在宗门名册' };
  if (holder.id === target.id) return { ok: false, reason: '不能把弟子托付给自己' };
  if (holder.status === 'mortal' || target.status === 'mortal') {
    return { ok: false, reason: '凡俗之身，难托重任' };
  }
  if (holder.age < RELATION_ADULT_AGE || target.age < RELATION_ADULT_AGE) {
    return { ok: false, reason: '年岁尚幼，尚不能担此托付' };
  }
  const active = activeEntrustments(entrustments);
  if (active.length >= MAX_ACTIVE_ENTRUSTMENTS) {
    return { ok: false, reason: `同时最多托付 ${MAX_ACTIVE_ENTRUSTMENTS} 桩，先等一桩了结` };
  }
  if (active.some(e => e.holderId === holder.id || e.targetId === holder.id)) {
    return { ok: false, reason: `${holder.name}身上已有一桩托付未了` };
  }
  if (active.some(e => e.holderId === target.id || e.targetId === target.id)) {
    return { ok: false, reason: `${target.name}身上已有一桩托付未了` };
  }
  if (holder.rivalId === target.id || target.rivalId === holder.id) {
    return { ok: false, reason: '两人素有嫌隙，先调解宿怨再谈托付' };
  }
  if (isDirectMasterApprentice(holder, target)) {
    return { ok: false, reason: '师徒之间自有师承教导，无需另行托付' };
  }
  if (RealmOrder.indexOf(holder.realm) < RealmOrder.indexOf(target.realm)) {
    return { ok: false, reason: `托付者境界需不低于被照拂者（${target.name}境界更高）` };
  }
  return { ok: true };
}

export function createEntrustment(holder: Disciple, target: Disciple, date: RelationDate): Entrustment {
  return {
    id: `entrust-${holder.id}-${target.id}-${date.year}-${date.month}`,
    holderId: holder.id,
    holderName: holder.name,
    targetId: target.id,
    targetName: target.name,
    startedAt: date,
    monthsTotal: ENTRUST_DURATION_MONTHS,
    monthsLeft: ENTRUST_DURATION_MONTHS,
  };
}

/** 该弟子作为「被照拂者」时，本月可获得的修炼加成百分点（无托付为 0）。 */
export function entrustmentCultivationBonus(discipleId: string, entrustments: Entrustment[] | undefined): number {
  return activeEntrustments(entrustments).some(e => e.targetId === discipleId) ? ENTRUST_CULTIVATION_BONUS : 0;
}

export interface EntrustCompletion {
  id: string;
  holderId: string;
  holderName: string;
  targetId: string;
  targetName: string;
}

export interface EntrustmentAdvanceResult {
  /** 下月仍有效的托付。 */
  entrustments: Entrustment[];
  /** 应用了照拂带来的满意度 / 贡献 / 好友关系后的弟子列表。 */
  disciples: Disciple[];
  completed: EntrustCompletion[];
  broken: EntrustCompletion[];
  /** 写进账本的说明（仅完成/落空时产生，避免每月刷屏）。 */
  notes: string[];
  changed: boolean;
}

/**
 * 月结推进「托付·照拂」：
 *  - 每月：照拂者与被照拂者满意度各 +1（修炼加成由 buff 通道另算）；
 *  - 第 6 个月期满：二人结为好友，照拂者贡献 +20、双方再涨满意度，各留一条人物履历；
 *  - 任一方已不在宗门（离宗/亡故）：托付落空并记账说明。
 */
export function advanceEntrustments(
  entrustments: Entrustment[] | undefined,
  disciples: Disciple[],
  date: RelationDate,
): EntrustmentAdvanceResult {
  const active = activeEntrustments(entrustments);
  if (active.length === 0) {
    return { entrustments: [], disciples, completed: [], broken: [], notes: [], changed: false };
  }
  const byId = new Map(disciples.map(d => [d.id, d]));
  const nextEntrustments: Entrustment[] = [];
  const completed: EntrustCompletion[] = [];
  const broken: EntrustCompletion[] = [];
  const notes: string[] = [];
  /** discipleId → { satisfaction, contribution, friendIds, milestones } 累积增量，最后统一写回。 */
  const deltas = new Map<string, { sat: number; contribution: number; friendIds: string[]; milestones: { id: string; date: RelationDate; title: string; description: string }[] }>();
  const bump = (id: string, patch: { sat?: number; contribution?: number; friendId?: string; milestone?: { id: string; date: RelationDate; title: string; description: string } }) => {
    const cur = deltas.get(id) ?? { sat: 0, contribution: 0, friendIds: [], milestones: [] };
    if (patch.sat) cur.sat += patch.sat;
    if (patch.contribution) cur.contribution += patch.contribution;
    if (patch.friendId && !cur.friendIds.includes(patch.friendId)) cur.friendIds.push(patch.friendId);
    if (patch.milestone) cur.milestones.push(patch.milestone);
    deltas.set(id, cur);
  };

  let changed = false;
  for (const e of active) {
    const holder = byId.get(e.holderId);
    const target = byId.get(e.targetId);
    if (!holder || !target) {
      changed = true;
      broken.push({ id: e.id, holderId: e.holderId, holderName: e.holderName, targetId: e.targetId, targetName: e.targetName });
      notes.push(`托付·照拂落空：${e.holderName}与${e.targetName}的托付因故中辍（为期未满）`);
      continue;
    }
    const monthsLeft = e.monthsLeft - 1;
    if (monthsLeft > 0) {
      changed = true;
      bump(holder.id, { sat: 1 });
      bump(target.id, { sat: 1 });
      nextEntrustments.push({ ...e, monthsLeft });
      continue;
    }
    // 期满：结为好友，照拂者得贡献与满意度，双方各留履历
    changed = true;
    bump(holder.id, {
      sat: 5,
      contribution: 20,
      friendId: target.id,
      milestone: {
        id: `entrust-done-${e.id}-holder`,
        date,
        title: '托付·照拂期满',
        description: `受托照拂${target.name}半年有余，二人情同手足，宗门记功 20 贡献。`,
      },
    });
    bump(target.id, {
      sat: 7,
      friendId: holder.id,
      milestone: {
        id: `entrust-done-${e.id}-target`,
        date,
        title: '承蒙照拂',
        description: `受${holder.name}照拂半年，修为渐长，二人结为至交。`,
      },
    });
    completed.push({ id: e.id, holderId: e.holderId, holderName: e.holderName, targetId: e.targetId, targetName: e.targetName });
    notes.push(`托付·照拂期满：${e.holderName}照拂${e.targetName}六月，二人结为好友（${e.holderName}贡献 +20）`);
  }

  let nextDisciples = disciples;
  if (deltas.size > 0) {
    nextDisciples = disciples.map(d => {
      const delta = deltas.get(d.id);
      if (!delta) return d;
      let updated: Disciple = {
        ...d,
        satisfaction: Math.max(0, Math.min(100, (d.satisfaction ?? 0) + delta.sat)),
        contributionPoints: (d.contributionPoints ?? 0) + delta.contribution,
        friendIds: delta.friendIds.reduce((list, friendId) => addFriend(list, friendId), d.friendIds ?? []),
      };
      for (const m of delta.milestones) updated = withMilestone(updated, m);
      return updated;
    });
  }

  return { entrustments: nextEntrustments, disciples: nextDisciples, completed, broken, notes, changed };
}
