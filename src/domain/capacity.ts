import type { GameDate } from '@/domain/reform/types';
import type { PopulationGroup } from '@/domain/reform/types';
import type { CapacityReport } from '@/types/production';
import { isResidenceType } from '@/types/building';
import { getBuildingCapacityAtLevel } from './buildingLookup';
import { populationTotal } from '@/domain/reform/population';

/**
 * 宗门容纳量的唯一口径：只看 buildings。
 *
 * 阶段 11 去空间化：旧的空间设施镜像已随 8×8 地块/道路/装饰一并移除；
 * 住房与岗位一律由建筑 type + level 现算，避免地图、弟子面板、账本出现不同的数字。
 */
export interface SectBuildingLike {
  type?: string;
  status?: string;
  level?: number;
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

/** 人口组劳动力供给：成年全计、青年半计（与 facilities.allocateLaborQuota 一致）。 */
export function laborSupply(groups: PopulationGroup[]): number {
  return groups.reduce((sum, g) => sum + g.ageBands.adult + Math.floor(g.ageBands.youth / 2), 0);
}

/**
 * 容量核算：居住与岗位一律以建筑为准（唯一口径）。
 * 普通人口只按组总量计算，不再逐人绑定建筑。
 */
export interface CapacityInput {
  date: GameDate;
  population: number;
  groups?: PopulationGroup[];
  buildings: SectBuildingLike[];
  storageUsed?: number;
  storageCapacity?: number;
}

export function buildCapacityReport(input: CapacityInput): CapacityReport {
  const groups = input.groups ?? [];
  const derivedPopulation = groups.length ? groups.reduce((sum, g) => sum + populationTotal(g), 0) : input.population;
  const capacity = sectHousingCapacity(input.buildings);
  const overflow = Math.max(0, derivedPopulation - capacity);
  const supply = laborSupply(groups);
  const demand = sectJobSlots(input.buildings);
  const warnings: string[] = [];
  if (overflow > 0) {
    warnings.push(`居住容量 ${capacity}，人口 ${derivedPopulation}，超员 ${overflow} 人：民心与增长将受抑制，解决路径为新建居住设施、升级现有居所或引导外迁。`);
  }
  if (groups.length && supply < demand) {
    warnings.push(`岗位需求 ${demand}，可用劳力 ${supply}，缺口 ${demand - supply}：设施将按劳力比例降效，解决路径为吸引迁入或调低生产岗位。`);
  }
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
