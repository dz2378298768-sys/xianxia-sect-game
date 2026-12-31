import type { GameDate } from '@/domain/reform/types';
import type { PopulationGroup } from '@/domain/reform/types';
import type { SectPlot, SectSpaceState } from '@/types/space';
import type { CapacityReport } from '@/types/production';
import { isResidenceType } from '@/types/building';
import { getBuildingCapacityAtLevel } from './buildingLookup';
import { populationTotal } from '@/domain/reform/population';
import { blueprintById } from './spacePlanning';

/**
 * 宗门容纳量的唯一口径：只看 buildings。
 *
 * 空间设施（sectSpace）是建筑的镜像，容量必须由建筑反推，不能各算一套；
 * 否则地图、弟子面板、账本会出现三个不同的“住房/岗位”数字。
 */
export interface SectBuildingLike {
  type?: string;
  status?: string;
  level?: number;
  discipleCapacity?: number;
  assignedDisciples?: string[];
}

const isActive = (b: SectBuildingLike) => (b.status ?? 'active') === 'active';

/** 住房容量：在用的居所类建筑，按 type+level 现算容量求和（与弟子安置同一口径）。 */
export function sectHousingCapacity(buildings: SectBuildingLike[]): number {
  return buildings.reduce((sum, b) => {
    if (!isActive(b) || !isResidenceType(b.type ?? '')) return sum;
    return sum + getBuildingCapacityAtLevel(b.type ?? '', b.level ?? 1);
  }, 0);
}

/** 岗位总数：在用非居所建筑的等级容量，即“能容纳多少弟子在此做事”。 */
export function sectJobSlots(buildings: SectBuildingLike[]): number {
  return buildings.reduce((sum, b) => {
    if (!isActive(b) || isResidenceType(b.type ?? '')) return sum;
    return sum + getBuildingCapacityAtLevel(b.type ?? '', b.level ?? 1);
  }, 0);
}

/**
 * 具名弟子实际在岗人数：只统计在用非居所建筑上挂着的弟子数。
 * 居所里的 assignedDisciples 是住宿床位，不是岗位，不能算进“在岗”。
 */
export function sectWorkers(buildings: SectBuildingLike[]): number {
  return buildings.reduce((sum, b) => {
    if (!isActive(b) || isResidenceType(b.type ?? '')) return sum;
    return sum + (b.assignedDisciples?.length ?? 0);
  }, 0);
}

/**
 * 容量核算（批次 B）：居住、仓储、岗位与设施容量。
 * 关键约束：普通人口只按组总量计算，不再逐人绑定建筑。
 */

export interface CapacityInput {
  date: GameDate;
  population: number;
  groups?: PopulationGroup[];
  space: SectSpaceState;
  /** 建筑事实：传入后住房/岗位一律按建筑口径计算，不再按设施估算。 */
  buildings?: SectBuildingLike[];
  storageUsed?: number;
  storageCapacity?: number;
}

/** 有效居住容量：只统计 operational 的居住类设施，按等级放大。 */
export function housingCapacity(space: SectSpaceState): number {
  return space.placements.reduce((sum, placement) => {
    if (!placement.operational) return sum;
    const blueprint = blueprintById(placement.blueprintId);
    if (!blueprint || blueprint.housing <= 0) return sum;
    return sum + Math.max(0, Math.floor(placement.capacity || blueprint.baseCapacity * placement.level));
  }, 0);
}

/** 岗位供给：设施可用岗位，按 operational 与等级过滤。 */
export function laborDemand(space: SectSpaceState): number {
  return space.placements.reduce((sum, placement) => {
    if (!placement.operational) return sum;
    const blueprint = blueprintById(placement.blueprintId);
    return sum + (blueprint?.laborSlots ?? 0);
  }, 0);
}

/** 人口组劳动力供给：成年全计、青年半计（与 facilities.allocateLaborQuota 一致）。 */
export function laborSupply(groups: PopulationGroup[]): number {
  return groups.reduce((sum, g) => sum + g.ageBands.adult + Math.floor(g.ageBands.youth / 2), 0);
}

/** 地块不足的设施：记录缺少的可建造地块，供停摆原因判定。 */
export function placementsMissingSpace(space: SectSpaceState): string[] {
  const byId = new Map(space.plots.map(p => [p.id, p]));
  return space.placements.filter(placement => {
    const plots = placement.plotIds.map(id => byId.get(id)).filter((p): p is SectPlot => !!p);
    return plots.length !== placement.plotIds.length || plots.some(p => p.occupiedBy !== placement.facilityId);
  }).map(p => p.facilityId);
}

export function buildCapacityReport(input: CapacityInput): CapacityReport {
  const groups = input.groups ?? [];
  const derivedPopulation = groups.length ? groups.reduce((sum, g) => sum + populationTotal(g), 0) : input.population;
  // 传了建筑事实就以建筑为准（唯一口径），否则退化为设施估算。
  const capacity = input.buildings ? sectHousingCapacity(input.buildings) : housingCapacity(input.space);
  const overflow = Math.max(0, derivedPopulation - capacity);
  const supply = laborSupply(groups);
  const demand = input.buildings ? sectJobSlots(input.buildings) : laborDemand(input.space);
  const warnings: string[] = [];
  if (overflow > 0) {
    warnings.push(`居住容量 ${capacity}，人口 ${derivedPopulation}，超员 ${overflow} 人：民心与增长将受抑制，解决路径为新建居住设施、升级现有居所或引导外迁。`);
  }
  if (groups.length && supply < demand) {
    warnings.push(`岗位需求 ${demand}，可用劳力 ${supply}，缺口 ${demand - supply}：设施将按劳力比例降效，解决路径为吸引迁入或调低生产岗位。`);
  }
  const missing = placementsMissingSpace(input.space);
  if (missing.length) warnings.push(`${missing.length} 处设施地块状态异常，需在地图上重建或撤销。`);
  return {
    date: input.date,
    population: derivedPopulation,
    housingCapacity: capacity,
    housingOverflow: overflow,
    storageUsed: input.storageUsed ?? 0,
    storageCapacity: input.storageCapacity ?? 0,
    laborSupply: supply,
    laborDemand: demand,
    warnings,
  };
}
