/**
 * 三座机制型建筑（第二优先 · 第 3 步）：观星台 / 百草庐 / 招贤馆。
 *
 * 它们不靠堆产出争位置，而是各改写一条既有规则：
 * - 观星台：夜观天象，探路风险每级 -10%（Lv3 -30%）、天灾预警提前 1 月、每月把最低一条情报升一档；
 * - 百草庐：药圃月耗灵草 2/4/6，突破失败代价（根基伤/寿元/气血）每级 -10%（缺草半效）；
 * - 招贤馆：访才候选上限 +1/+2/+3、派系冲突概率每级 -10%、每年可花灵石「悬赏招贤」保底高天赋候选。
 *
 * 全部为纯函数，副本按 level 0..3 归一；无对应建筑时一律返回中性值（不影响旧档基线）。
 */
import type { GameDate } from '@/domain/reform/types';
import type { PoliticalIncident } from '@/types/faction';
import type { Disciple } from '@/types/disciple';
import type { IntelRecord, IntelligenceLevel, WorldState } from '@/types/region';

export type MechanismBuildingType = 'observatory' | 'herb_cottage' | 'recruit_hall';

export const MECHANISM_BUILDING_TYPES: readonly MechanismBuildingType[] = ['observatory', 'herb_cottage', 'recruit_hall'];
export const MAX_MECHANISM_LEVEL = 3;

export interface MechanismBuildingLike {
  type: string;
  level?: number;
  status?: string;
  /** 在岗具名弟子（D4：驻守 1/2/3 人 = 生效 1/2/3 级；无人驻守则机制完全不生效） */
  assignedDisciples?: readonly string[];
}

/** 某类机制建筑的当前有效等级（0 = 未建/停用/无人驻守；只认 active，封顶 3 级）。 */
export function mechanismBuildingLevel(buildings: readonly MechanismBuildingLike[] | undefined, type: MechanismBuildingType): number {
  let level = 0;
  for (const building of buildings ?? []) {
    if (!building || building.type !== type) continue;
    if ((building.status ?? 'active') !== 'active') continue;
    const staff = Math.floor(Number(building.assignedDisciples?.length) || 0);
    const eff = Math.min(Math.floor(Number(building.level) || 0), staff, MAX_MECHANISM_LEVEL);
    level = Math.max(level, eff);
  }
  return Math.max(0, Math.min(MAX_MECHANISM_LEVEL, level));
}

export const observatoryLevel = (buildings?: readonly MechanismBuildingLike[]) => mechanismBuildingLevel(buildings, 'observatory');
export const herbCottageLevel = (buildings?: readonly MechanismBuildingLike[]) => mechanismBuildingLevel(buildings, 'herb_cottage');
export const recruitHallLevel = (buildings?: readonly MechanismBuildingLike[]) => mechanismBuildingLevel(buildings, 'recruit_hall');

/* ───────────────────────── 观星台 ───────────────────────── */

export const OBSERVATORY_RISK_REDUCTION_PER_LEVEL = 0.1;
/** 观星台让有预警期的天灾提前 1 个月放风（文案「提前 1 个月」的唯一来源）。 */
export const OBSERVATORY_WARNING_BONUS_MONTHS = 1;
const INTEL_ORDER: IntelligenceLevel[] = ['unknown', 'rumor', 'observed', 'verified'];
const INTEL_LABEL: Record<IntelligenceLevel, string> = {
  unknown: '未知', rumor: '传闻', observed: '观测', verified: '已证实',
};

/** 探索/试炼风险乘区：1 → 0.9 → 0.8 → 0.7。没有观星台时恒为 1（不改变旧基线）。 */
export function observatoryRiskMultiplier(buildings?: readonly MechanismBuildingLike[]): number {
  const level = observatoryLevel(buildings);
  if (level <= 0) return 1;
  return Math.round((1 - OBSERVATORY_RISK_REDUCTION_PER_LEVEL * level) * 100) / 100;
}

/** 天灾预警月数：有观星台且原本有预警期时，提前 1 个月得到消息；无预警期的即时天灾不受影响。 */
export function observatoryWarningMonths(baseMonths: number, buildings?: readonly MechanismBuildingLike[]): number {
  if (baseMonths <= 0) return baseMonths;
  return baseMonths + (observatoryLevel(buildings) > 0 ? OBSERVATORY_WARNING_BONUS_MONTHS : 0);
}

export interface IntelUpgrade {
  subjectId: string;
  subjectName: string;
  from: IntelligenceLevel;
  to: IntelligenceLevel;
  text: string;
}

/** 观星台月度推演：把情报等级最低的一条升一档（同级按 subjectId 稳定排序，全部已证实则不动）。 */
export function advanceObservatoryIntel(
  world: WorldState,
  date: GameDate,
): { world: WorldState; upgrade: IntelUpgrade | null } {
  const intel: IntelRecord[] = Array.isArray(world.intel) ? world.intel : [];
  const rankOf = (record: IntelRecord) => INTEL_ORDER.indexOf(record.level);
  const pending = intel.filter(record => rankOf(record) >= 0 && rankOf(record) < INTEL_ORDER.length - 1);
  if (pending.length === 0) return { world, upgrade: null };
  const lowest = Math.min(...pending.map(rankOf));
  const target = [...pending]
    .filter(record => rankOf(record) === lowest)
    .sort((a, b) => a.subjectId.localeCompare(b.subjectId))[0];
  const to = INTEL_ORDER[lowest + 1];
  const subjectName = world.regions.find(region => region.id === target.subjectId)?.name
    ?? world.powers.find(power => power.id === target.subjectId)?.name
    ?? target.subjectId;
  const text = `观星台夜观星象：${subjectName}情报自「${INTEL_LABEL[target.level]}」升为「${INTEL_LABEL[to]}」`;
  const upgraded: IntelRecord = { ...target, level: to, clue: text, updatedAt: date };
  return {
    world: { ...world, intel: intel.map(record => (record.id === target.id ? upgraded : record)) },
    upgrade: { subjectId: target.subjectId, subjectName, from: target.level, to, text },
  };
}

/* ───────────────────────── 百草庐 ───────────────────────── */

/** 百草庐月耗灵草：Lv1 2、Lv2 4、Lv3 6。 */
export const HERB_COTTAGE_HERBS_PER_LEVEL = [0, 2, 4, 6] as const;
export const HERB_COTTAGE_REDUCTION_PER_LEVEL = 0.1;

export function herbCottageMonthlyHerbs(buildings?: readonly MechanismBuildingLike[]): number {
  return HERB_COTTAGE_HERBS_PER_LEVEL[herbCottageLevel(buildings)] ?? 0;
}

/** 突破失败代价减免：足额供草时 10%/20%/30%，缺草半效（5%/10%/15%），没有百草庐则 0。 */
export function herbCottageBreakthroughReduction(
  buildings: readonly MechanismBuildingLike[] | undefined,
  herbsStock: number,
): { level: number; required: number; ratio: number; full: boolean } {
  const level = herbCottageLevel(buildings);
  if (level <= 0) return { level: 0, required: 0, ratio: 0, full: true };
  const required = HERB_COTTAGE_HERBS_PER_LEVEL[level];
  const full = (Number.isFinite(herbsStock) ? herbsStock : 0) >= required;
  const ratio = Math.round(HERB_COTTAGE_REDUCTION_PER_LEVEL * level * (full ? 1 : 0.5) * 100) / 100;
  return { level, required, ratio, full };
}

export interface BreakthroughOutcome {
  success: boolean;
  scarDelta: number;
  lifespanCost: number;
  hpCostPercent: number;
  healedScar: number;
}

/** 把百草庐的减伤应用到突破结果：只缩放失败代价，成功结果原样返回。 */
export function applyHerbCottageToBreakthrough<T extends BreakthroughOutcome>(
  result: T,
  buildings: readonly MechanismBuildingLike[] | undefined,
  herbsStock: number,
): T {
  if (result.success) return result;
  const { ratio } = herbCottageBreakthroughReduction(buildings, herbsStock);
  if (ratio <= 0) return result;
  const scale = 1 - ratio;
  return {
    ...result,
    scarDelta: result.scarDelta > 0 ? Math.max(1, Math.round(result.scarDelta * scale)) : 0,
    lifespanCost: result.lifespanCost > 0 ? Math.round(result.lifespanCost * scale) : 0,
    hpCostPercent: result.hpCostPercent > 0 ? Math.max(1, Math.round(result.hpCostPercent * scale)) : 0,
  };
}

/** 月结药圃消耗：从当月可入库灵草里扣 2/4/6，不足则有多少扣多少并标记缺草。 */
export function consumeHerbCottageHerbs(
  buildings: readonly MechanismBuildingLike[] | undefined,
  availableHerbs: number,
): { stock: number; consumed: number; required: number; full: boolean; note: string | null; shortage: boolean } {
  const level = herbCottageLevel(buildings);
  if (level <= 0) return { stock: availableHerbs, consumed: 0, required: 0, full: true, note: null, shortage: false };
  const required = HERB_COTTAGE_HERBS_PER_LEVEL[level];
  const safeStock = Math.max(0, Number.isFinite(availableHerbs) ? availableHerbs : 0);
  const consumed = Math.min(required, Math.floor(safeStock));
  const stock = safeStock - consumed;
  const full = consumed >= required;
  const note = full
    ? `百草庐·药圃月耗灵草 ${consumed}（疗伤续脉，本月足额）`
    : `百草庐·药圃灵草不足（需 ${required}，仅得 ${consumed}），本月药效减半`;
  return { stock, consumed, required, full, note, shortage: !full };
}

/* ───────────────────────── 招贤馆 ───────────────────────── */

/** 访才候选上限加成：+1 / +2 / +3。 */
export const RECRUIT_HALL_CANDIDATE_BONUS = [0, 1, 2, 3] as const;
/** 每年一次「悬赏招贤」的花费：200 / 400 / 800 灵石。 */
export const RECRUIT_HALL_FUND_COST = [0, 200, 400, 800] as const;
/** 悬赏保底：把候选最高一项天赋抬到至少 82 / 86 / 90。 */
export const RECRUIT_HALL_TALENT_FLOOR = [0, 82, 86, 90] as const;
/** 派系冲突概率削减：每级 -10%（0.9 / 0.8 / 0.7）。 */
export const RECRUIT_HALL_CONFLICT_REDUCTION_PER_LEVEL = 0.1;

export function recruitHallCandidateCap(baseCap: number, buildings?: readonly MechanismBuildingLike[]): number {
  return baseCap + (RECRUIT_HALL_CANDIDATE_BONUS[recruitHallLevel(buildings)] ?? 0);
}

export function recruitHallFundCost(buildings?: readonly MechanismBuildingLike[]): number {
  return RECRUIT_HALL_FUND_COST[recruitHallLevel(buildings)] ?? 0;
}

/** 派系冲突概率乘区：1 → 0.9 → 0.8 → 0.7；未建时 1。 */
export function recruitHallConflictMultiplier(buildings?: readonly MechanismBuildingLike[]): number {
  const level = recruitHallLevel(buildings);
  if (level <= 0) return 1;
  return Math.round((1 - RECRUIT_HALL_CONFLICT_REDUCTION_PER_LEVEL * level) * 100) / 100;
}

function stableHash(text: string): number {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  return hash >>> 0;
}

/** 招贤馆化解派系冲突：按确定性哈希保留冲突，乘区越小冲突越少（同一事件结果稳定、可解释）。 */
export function dampenPoliticalIncidents<T extends Pick<PoliticalIncident, 'id'>>(
  incidents: readonly T[],
  multiplier: number,
): T[] {
  if (!(multiplier >= 0 && multiplier < 1)) return [...incidents];
  const threshold = Math.round(multiplier * 100);
  return incidents.filter(incident => (stableHash(`recruit-hall|${incident.id}`) % 100) < threshold);
}

/** 悬赏招贤的保底人才：把最高一项天赋抬到对应等级保底线，其余不动。 */
export function enhanceFundedCandidate<T extends Pick<Disciple, 'hiddenTalents'>>(
  candidate: T,
  buildings?: readonly MechanismBuildingLike[],
): T {
  const level = recruitHallLevel(buildings);
  const floor = RECRUIT_HALL_TALENT_FLOOR[level] ?? 0;
  if (floor <= 0) return candidate;
  const talents = candidate.hiddenTalents;
  const entries: Array<[keyof Pick<typeof talents, 'rootBone' | 'spiritRhythm' | 'constitution' | 'daoFate'>, number]> = [
    ['rootBone', talents.rootBone],
    ['spiritRhythm', talents.spiritRhythm],
    ['constitution', talents.constitution],
    ['daoFate', talents.daoFate],
  ];
  const top = [...entries].sort((a, b) => b[1] - a[1])[0];
  const raised = Math.min(99, Math.max(top[1], floor));
  return { ...candidate, hiddenTalents: { ...talents, [top[0]]: raised } };
}
