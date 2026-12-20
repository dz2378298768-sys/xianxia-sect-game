import type { PopulationGroup } from './types';
import { populationTotal } from './population';

/** PC 百人开局的一人一主业基础规则。重复建筑接入时以建筑实例岗位总和替换聚合值。 */
export const STARTING_FARM_LABOR_SLOTS = 60;
export const STARTING_SERVANT_LABOR_SLOTS = 30;
export const STARTING_FOOD_PER_FARMER = 4;
export const STARTING_SERVANT_INCOME_PER_WORKER = 3;
export const STARTING_ORDINARY_WAGE_PER_WORKER = 0.4;

/**
 * 单座灵田的农业岗位随等级提升：Lv1=60，每升一级 +15，Lv5=120。
 * 承载力口径的唯一来源——设施生成与 UI 预览必须共用此函数，
 * 否则会出现「升级灵田后 UI 说能养更多人、实际月结岗位没变」的口径分裂。
 */
export function farmSlotsForLevel(level?: number): number {
  const lv = Math.max(1, Math.floor(level ?? 1));
  return STARTING_FARM_LABOR_SLOTS + (lv - 1) * 15;
}

/**
 * 由农业岗位数推算满编时每月可养活的人口（按每人每月 1 口粮、每农工 4 份产粮）。
 * 用于「建/升灵田 → 承载力上升」的直观反馈。
 */
export function farmCarryingCapacity(farmSlots: number): number {
  return Math.floor(Math.max(0, farmSlots) * STARTING_FOOD_PER_FARMER);
}

export function eligibleLabor(group: PopulationGroup): number {
  return group.ageBands.adult + Math.floor(group.ageBands.youth / 2);
}

export function rawCapacityForJob(jobType?: string): number {
  if (jobType === 'farming') return STARTING_FARM_LABOR_SLOTS;
  if (jobType === 'servant_work') return STARTING_SERVANT_LABOR_SLOTS;
  return 0;
}

/** 第一阶段：少数已可放置的基建映射至群体岗位；专业生产仍由后续阶段接通。 */
export function groupLaborSlotsForBuilding(type: string): number {
  if (type === 'spirit_farm') return STARTING_FARM_LABOR_SLOTS;
  if (type === 'servant_hall') return STARTING_SERVANT_LABOR_SLOTS;
  return 0;
}

/** 人口主岗位绑定的设施实例 ID；未显式绑定时兼容旧存档的主设施。 */
export function defaultFacilityIdForJob(jobType?: string): string | undefined {
  if (jobType === 'farming') return 'farm:main';
  if (jobType === 'servant_work') return 'workshop:main';
  return undefined;
}

export function startingJobIncome(jobType: string, workers: number): number {
  if (jobType === 'servant_work') return Math.floor(workers * STARTING_SERVANT_INCOME_PER_WORKER * 10) / 10;
  if (jobType === 'farming') return Math.floor(workers * STARTING_FOOD_PER_FARMER * 10) / 10;
  return 0;
}

/**
 * 粮仓进入低位时，把尚未安排主业的闲置劳力补入农务。
 * 已经明确安排到杂役、采集或工坊的劳力不被自动挪走，避免月结悄悄覆盖玩家指令。
 */
export function prioritizeFoodLabor(
  groups: PopulationGroup[],
  facilities: { id: string; type?: string; jobSlots?: { jobType: string; capacity: number }[] }[],
  foodStock: number,
  namedPopulation = 0,
): { groups: PopulationGroup[]; moved: number; targetFarmers: number } {
  const farm = facilities.find(facility => facility.jobSlots?.some(slot => slot.jobType === 'farming'));
  if (!farm) return { groups, moved: 0, targetFarmers: 0 };
  const farmCapacity = farm.jobSlots?.filter(slot => slot.jobType === 'farming').reduce((sum, slot) => sum + Math.max(0, slot.capacity), 0) ?? 0;
  const currentFarmers = jobWorkers(groups, 'farming', farm.id);
  const population = groups.reduce((sum, group) => sum + populationTotal(group), 0) + Math.max(0, Math.floor(namedPopulation));
  // 保留约一个月的安全余量；只有库存不足时才触发自动补农。
  const targetFarmers = Math.min(farmCapacity, Math.max(0, Math.ceil((population * 1.1 - Math.max(0, foodStock)) / STARTING_FOOD_PER_FARMER)));
  let remaining = Math.max(0, targetFarmers - currentFarmers);
  let nextGroups = groups;
  let moved = 0;
  const moveFrom = (sourceGroups: typeof groups, allow: (job?: string) => boolean) => {
    for (const group of sourceGroups) {
      if (remaining <= 0 || group.assignedJobType === 'farming' || !allow(group.assignedJobType)) continue;
      const available = eligibleLabor(group);
      if (available <= 0) continue;
      const result = movePopulationJob(nextGroups, group.id, 'farming', Math.min(available, remaining), farm.id);
      if (result.moved > 0) {
        nextGroups = result.groups;
        moved += result.moved;
        remaining -= result.moved;
      }
    }
  };
  // 第一优先级：闲置和非现金岗位，不影响玩家已经建立的灵石现金流。
  moveFrom(groups, job => !job || ['gathering', 'crafting', 'guarding', 'study'].includes(job));
  // 第二优先级：粮食已经见底时，允许杂役临时转农，但保留少量现金岗位，避免救粮后灵石立刻断流。
  if (remaining > 0 && foodStock <= population * 0.25) {
    const servantGroups = nextGroups.filter(group => group.assignedJobType === 'servant_work');
    const servantWorkers = servantGroups.reduce((sum, group) => sum + eligibleLabor(group), 0);
    const preserve = Math.min(8, servantWorkers);
    const movableServant = Math.max(0, servantWorkers - preserve);
    let servantRemaining = movableServant;
    for (const group of servantGroups) {
      if (remaining <= 0 || servantRemaining <= 0) break;
      const take = Math.min(eligibleLabor(group), remaining, servantRemaining);
      const result = movePopulationJob(nextGroups, group.id, 'farming', take, farm.id);
      if (result.moved > 0) {
        nextGroups = result.groups;
        moved += result.moved;
        remaining -= result.moved;
        servantRemaining -= result.moved;
      }
    }
  }
  return { groups: nextGroups, moved, targetFarmers };
}

/**
 * 挂机默认分工：每月结算时只接管“待安排”劳力，不覆盖玩家手动指定的岗位。
 * 先补足基础口粮所需农务，再把剩余闲人送进杂役堂赚取灵石。
 */
export function autoAssignIdleLabor(
  groups: PopulationGroup[],
  facilities: { id: string; jobSlots?: { jobType: string; capacity: number }[] }[],
  namedPopulation = 0,
): { groups: PopulationGroup[]; moved: number } {
  const farm = facilities.find(entry => entry.jobSlots?.some(slot => slot.jobType === 'farming'));
  const servant = facilities.find(entry => entry.jobSlots?.some(slot => slot.jobType === 'servant_work'));
  let nextGroups = groups;
  let moved = 0;
  const population = groups.reduce((sum, group) => sum + populationTotal(group), 0) + Math.max(0, Math.floor(namedPopulation));
  const farmCapacity = farm?.jobSlots?.filter(slot => slot.jobType === 'farming').reduce((sum, slot) => sum + Math.max(0, slot.capacity), 0) ?? 0;
  const servantCapacity = servant?.jobSlots?.filter(slot => slot.jobType === 'servant_work').reduce((sum, slot) => sum + Math.max(0, slot.capacity), 0) ?? 0;
  let farmWorkers = jobWorkers(groups, 'farming', farm?.id);
  const servantWorkers = jobWorkers(groups, 'servant_work', servant?.id);
  const targetFarmers = Math.min(farmCapacity, Math.max(1, Math.ceil(population * 0.6 / STARTING_FOOD_PER_FARMER)));
  const moveIdle = (target: 'farming' | 'servant_work', facilityId: string | undefined, remainingRef: { value: number }) => {
    if (!facilityId || remainingRef.value <= 0) return;
    for (const group of nextGroups) {
      if (remainingRef.value <= 0 || group.assignedJobType !== 'unassigned') continue;
      const available = eligibleLabor(group);
      if (available <= 0) continue;
      const result = movePopulationJob(nextGroups, group.id, target, Math.min(available, remainingRef.value), facilityId);
      if (result.moved > 0) {
        nextGroups = result.groups;
        moved += result.moved;
        remainingRef.value -= result.moved;
      }
    }
  };
  moveIdle('farming', farm?.id, { value: Math.max(0, targetFarmers - farmWorkers) });
  farmWorkers = jobWorkers(nextGroups, 'farming', farm?.id);
  moveIdle('servant_work', servant?.id, { value: Math.max(0, servantCapacity - servantWorkers) });
  return { groups: nextGroups, moved };
}

export function jobWorkers(groups: PopulationGroup[], jobType: string, facilityId?: string): number {
  return groups.reduce((sum, group) => {
    if (group.assignedJobType !== jobType) return sum;
    const assignedFacility = group.assignedFacilityId ?? defaultFacilityIdForJob(group.assignedJobType);
    if (facilityId && assignedFacility !== facilityId) return sum;
    if (jobType === 'farming' || jobType === 'servant_work' || jobType === 'crafting' || jobType === 'gathering') return sum + eligibleLabor(group);
    return sum + populationTotal(group);
  }, 0);
}

export function movePopulationJob(
  groups: PopulationGroup[],
  sourceGroupId: string,
  targetJobType: PopulationGroup['assignedJobType'],
  amount: number,
  facilityId?: string,
): { groups: PopulationGroup[]; moved: number; reason?: string } {
  const count = Math.floor(amount);
  if (!Number.isFinite(amount) || count <= 0) return { groups, moved: 0, reason: '人数必须大于零' };
  const source = groups.find(group => group.id === sourceGroupId);
  if (!source) return { groups, moved: 0, reason: '没有找到这组成员' };
  const sourceCount = populationTotal(source);
  if (count > sourceCount) return { groups, moved: 0, reason: `这组只有 ${sourceCount} 人` };
  if (targetJobType && !['farming', 'servant_work', 'crafting', 'gathering', 'guarding', 'study', 'unassigned'].includes(targetJobType)) return { groups, moved: 0, reason: '未知岗位类型' };
  if (source.assignedJobType === targetJobType && (facilityId === undefined || facilityId === source.assignedFacilityId)) return { groups, moved: 0, reason: '这组成员已经在这个岗位' };

  const movedGroup: PopulationGroup = {
    ...structuredClone(source),
    id: `${source.id}:shift:${targetJobType}:${groups.filter(group => group.id.startsWith(`${source.id}:shift:${targetJobType}:`)).length + 1}`,
    ageBands: { child: 0, youth: 0, adult: 0, elder: 0 },
    realmBands: { mortal: 0, qi: 0, foundation: 0, goldenPlus: 0 },
    householdCount: 0,
    assignedJobType: targetJobType,
    assignedFacilityId: targetJobType && targetJobType !== 'unassigned' ? facilityId ?? defaultFacilityIdForJob(targetJobType) : undefined,
  };

  const nextGroups = groups.map(group => {
    if (group.id !== sourceGroupId) return group;
    const next = structuredClone(group);
      const originalAge = { ...next.ageBands };
    const originalRealm = { ...next.realmBands };
    // 把最适合工作的成员依次迁移：成年、青年、晚年；未成年不进入劳动岗位。
    const ageTakes = { child: 0, youth: 0, adult: 0, elder: 0 };
    let remainingToMove = count;
    for (const band of ['adult', 'youth', 'elder', 'child'] as const) {
      const take = Math.min(originalAge[band], remainingToMove);
      ageTakes[band] = take;
      remainingToMove -= take;
    }
    const realmTotal = Object.values(originalRealm).reduce((sum, value) => sum + value, 0);
    const realmTakes = { mortal: 0, qi: 0, foundation: 0, goldenPlus: 0 };
    const realmRemainders: { band: keyof typeof realmTakes; fraction: number }[] = [];
    let allocated = 0;
    for (const band of ['mortal', 'qi', 'foundation', 'goldenPlus'] as const) {
      const exact = realmTotal > 0 ? originalRealm[band] * count / realmTotal : 0;
      realmTakes[band] = Math.floor(exact);
      allocated += realmTakes[band];
      realmRemainders.push({ band, fraction: exact - Math.floor(exact) });
    }
    realmRemainders.sort((a, b) => b.fraction - a.fraction);
    for (const item of realmRemainders) {
      if (allocated >= count) break;
      if (realmTakes[item.band] < originalRealm[item.band]) {
        realmTakes[item.band] += 1;
        allocated += 1;
      }
    }
    for (const band of ['child', 'youth', 'adult', 'elder'] as const) {
      next.ageBands[band] -= ageTakes[band];
      movedGroup.ageBands[band] += ageTakes[band];
    }
    for (const band of ['mortal', 'qi', 'foundation', 'goldenPlus'] as const) {
      next.realmBands[band] -= realmTakes[band];
      movedGroup.realmBands[band] += realmTakes[band];
    }
    next.householdCount = Math.max(1, Math.ceil(populationTotal(next) / 4));
    return next;
  }).filter(group => populationTotal(group) > 0);

  movedGroup.householdCount = Math.max(1, Math.ceil(populationTotal(movedGroup) / 4));
  nextGroups.push(movedGroup);
  return { groups: nextGroups, moved: count };
}
