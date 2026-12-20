import type { PopulationGroup } from './types';
import type { Facility } from './facilities';
import { assignPopulationToFacilities } from './facilities';
import { autoAssignIdleLabor, prioritizeFoodLabor } from './laborRules';
import { populationTotal } from './population';

export type ResourceType = 'food' | 'materials' | 'spiritStones';
export type ResourceStock = Record<ResourceType, number> & { herbs?: number; iron?: number; paper?: number };

export interface EconomyPolicy {
  foodPerPerson: number;
  servantWagePerWorker: number;
  /** 第三步：每名农业岗位每月产粮，让 farm 真正养活人口（此前粮仓只减不增必然断粮）。 */
  foodPerFarmer: number;
  materialMaintenancePerFacility: number;
  spiritStoneIncomePerWorker: number;
  minimumHealth: number;
  healthLossPerFoodShortage: number;
  moraleLossPerFoodShortage: number;
}

export interface EconomyReport {
  population: number;
  /** 上述总人口中属于具名角色的部分（人口组之外的活人） */
  namedPopulation: number;
  housingCapacity: number;
  housingShortage: number;
  foodDemand: number;
  /** 第三步：本月农业岗位产粮 */
  foodProduced: number;
  foodConsumed: number;
  foodShortage: number;
  materialsDemand: number;
  materialsConsumed: number;
  materialsShortage: number;
  spiritStoneIncome: number;
  servantWages: number;
  farmWorkers: number;
  servantWorkers: number;
  idleWorkers: number;
  workerCount: number;
  efficiency: number;
  healthBefore: number;
  healthAfter: number;
  moraleBefore: number;
  moraleAfter: number;
  warningMonthsOfFood: number | null;
  explanations: string[];
}

export interface EconomySettlement {
  groups: PopulationGroup[];
  stock: ResourceStock;
  report: EconomyReport;
  resourceDelta: { herbs: number; iron: number; paper: number };
}

export const DEFAULT_ECONOMY_POLICY: EconomyPolicy = {
  foodPerPerson: 1,
  servantWagePerWorker: 0.4,
  foodPerFarmer: 4,
  materialMaintenancePerFacility: 0.25,
  spiritStoneIncomePerWorker: 3,
  minimumHealth: 35,
  healthLossPerFoodShortage: 8,
  moraleLossPerFoodShortage: 12,
};

export function settleEconomyMonth(input: {
  groups: PopulationGroup[];
  facilities: Facility[];
  stock: ResourceStock;
  policy?: EconomyPolicy;
  /**
   * 具名角色人数。具名角色是从人口组里"切出来"的个体，他们同样是宗门里活生生的人：
   * 要吃粮、要住房、要占居所容量。只按人口组算总人口会漏掉他们（旧实现的漏洞）。
   */
  namedPopulation?: number;
  /** 低粮时从闲置劳力补农，主游戏月结开启，领域单测默认关闭以保持纯函数口径。 */
  prioritizeFood?: boolean;
}): EconomySettlement {
  const policy = input.policy ?? DEFAULT_ECONOMY_POLICY;
  const groups = input.groups.map(group => structuredClone(group));
  const groupPopulation = groups.reduce((sum, group) => sum + populationTotal(group), 0);
  const namedPopulation = Math.max(0, Math.floor(input.namedPopulation ?? 0));
  const population = groupPopulation + namedPopulation;
  const housingCapacity = input.facilities.filter(facility => facility.type === 'residence').reduce((sum, facility) => sum + facility.capacity, 0);
  const housingShortage = Math.max(0, population - housingCapacity);
  const foodPriority = input.prioritizeFood
    ? prioritizeFoodLabor(groups, input.facilities, input.stock.food, namedPopulation)
    : { groups, moved: 0, targetFarmers: 0 };
  // 挂机模式下，每月自动安排仍处于“待安排”的劳力；玩家已经手动指定的岗位不被覆盖。
  const idleAssignment = input.prioritizeFood
    ? autoAssignIdleLabor(foodPriority.groups, input.facilities, namedPopulation)
    : { groups: foodPriority.groups, moved: 0 };
  const settledGroups = idleAssignment.groups;
  const assignments = assignPopulationToFacilities(settledGroups, input.facilities);
  const workerCount = assignments.reduce((sum, assignment) => sum + assignment.assigned, 0);
  // 第三步：农业岗位先产粮入库，再供本月消费；粮仓不再必然单向枯竭。
  const farmerCount = assignments
    .filter(assignment => assignment.jobType === 'farming')
    .reduce((sum, assignment) => sum + assignment.assigned, 0);
  const servantWorkerCount = assignments
    .filter(assignment => assignment.jobType === 'servant_work')
    .reduce((sum, assignment) => sum + assignment.assigned, 0);
  const foodProduced = farmerCount * policy.foodPerFarmer;
  const foodAvailable = input.stock.food + foodProduced;
  const foodDemand = population * policy.foodPerPerson;
  const foodConsumed = Math.min(foodAvailable, foodDemand);
  const foodShortage = foodDemand - foodConsumed;
  const materialsDemand = input.facilities.filter(facility => facility.id !== 'residence:main').length * policy.materialMaintenancePerFacility;
  const materialsConsumed = Math.min(Math.max(0, input.stock.materials), materialsDemand);
  const materialsShortage = materialsDemand - materialsConsumed;
  const materialsAfterMaintenance = Math.max(0, input.stock.materials - materialsConsumed);
  const resourceKeys = ['herbs', 'iron', 'paper'] as const;
  const resourceDeltas: Record<(typeof resourceKeys)[number], number> = { herbs: 0, iron: 0, paper: 0 };
  let materialsAvailable = materialsAfterMaintenance;
  for (const assignment of assignments) {
    const facility = input.facilities.find(entry => entry.id === assignment.facilityId);
    if (!facility || assignment.assigned <= 0) continue;
    const requestedIron = assignment.assigned * (facility.laborInput?.iron ?? 0);
    const inputRatio = requestedIron > 0 ? Math.min(1, materialsAvailable / requestedIron) : 1;
    const ironUsed = requestedIron * inputRatio;
    materialsAvailable = Math.max(0, materialsAvailable - ironUsed);
    for (const resource of resourceKeys) {
      resourceDeltas[resource] += assignment.assigned * (facility.laborOutput?.[resource] ?? 0) * inputRatio;
    }
  }
  const herbsProduced = resourceDeltas.herbs;
  const ironProduced = resourceDeltas.iron;
  const paperProduced = resourceDeltas.paper;
  const spiritStoneIncome = servantWorkerCount * policy.spiritStoneIncomePerWorker;
  const servantWages = Math.round(servantWorkerCount * policy.servantWagePerWorker * 10) / 10;
  const idleWorkers = Math.max(0, groups.reduce((sum, group) => sum + group.ageBands.adult + Math.floor(group.ageBands.youth / 2), 0) - workerCount);
  const foodRatio = foodDemand === 0 ? 1 : foodConsumed / foodDemand;
  const materialsRatio = materialsDemand === 0 ? 1 : materialsConsumed / materialsDemand;
  const housingRatio = population === 0 ? 1 : Math.min(1, housingCapacity / population);
  const efficiency = Math.max(0.1, Math.min(1, (foodRatio * 0.6 + materialsRatio * 0.15 + housingRatio * 0.25) * (workerCount === 0 && population > 0 ? 0.5 : 1)));
  const healthBefore = groups.length ? groups.reduce((sum, group) => sum + group.health * populationTotal(group), 0) / Math.max(1, population) : 100;
  const moraleBefore = groups.length ? groups.reduce((sum, group) => sum + group.morale * populationTotal(group), 0) / Math.max(1, population) : 100;
  const healthAfter = Math.max(policy.minimumHealth, Math.min(100, healthBefore - (foodShortage > 0 ? policy.healthLossPerFoodShortage * foodShortage / Math.max(1, population) : 0) - housingShortage / Math.max(1, population) * 2));
  const moraleAfter = Math.max(0, Math.min(100, moraleBefore - (foodShortage > 0 ? policy.moraleLossPerFoodShortage * foodShortage / Math.max(1, population) : 0) - housingShortage / Math.max(1, population) * 3));
  const nextGroups = settledGroups.map(group => ({ ...group, health: healthAfter, morale: moraleAfter }));
  const nextStock = {
    food: Math.max(0, foodAvailable - foodConsumed),
    materials: materialsAvailable,
    spiritStones: input.stock.spiritStones + spiritStoneIncome - servantWages,
    herbs: Math.max(0, (input.stock.herbs ?? 0) + herbsProduced),
    iron: Math.max(0, (input.stock.iron ?? 0) + ironProduced),
    paper: Math.max(0, (input.stock.paper ?? 0) + paperProduced),
  };
  const warnings: string[] = [];
  if (foodShortage > 0) warnings.push(`粮食缺口 ${foodShortage.toFixed(1)}，人口健康与士气下降`);
  if (housingShortage > 0) warnings.push(`居所超载 ${housingShortage} 人`);
  if (materialsShortage > 0) warnings.push(`设施维护材料缺口 ${materialsShortage.toFixed(1)}，效率受限`);
  const warningMonthsOfFood = foodDemand > 0 ? nextStock.food / foodDemand : null;
  if (warningMonthsOfFood !== null && warningMonthsOfFood < 6) warnings.push(`现有粮食仅够约 ${warningMonthsOfFood.toFixed(1)} 个月`);
  return {
    groups: nextGroups,
    stock: nextStock,
    resourceDelta: { herbs: herbsProduced, iron: ironProduced, paper: paperProduced },
    report: {
      population, namedPopulation, housingCapacity, housingShortage, foodDemand, foodProduced, foodConsumed, foodShortage,
      materialsDemand, materialsConsumed, materialsShortage, spiritStoneIncome, servantWages,
      farmWorkers: farmerCount, servantWorkers: servantWorkerCount, idleWorkers, workerCount,
      efficiency, healthBefore, healthAfter, moraleBefore, moraleAfter, warningMonthsOfFood,
      explanations: idleAssignment.moved > 0
        ? [`月结自动安排 ${idleAssignment.moved} 名待安排劳力；你手动指定的岗位不会被覆盖`, ...warnings]
        : foodPriority.moved > 0 ? [`粮仓低位，已将 ${foodPriority.moved} 名劳力临时转入农务`, ...warnings] : warnings,
    },
  };
}

/**
 * 旧档规整：早期版本（第三步之前）的存档里 report 缺 foodProduced/foodConsumed 等字段，
 * 顶层 UI 直接 .toFixed() 会因 undefined 崩溃。这里以本文件权威结构为准补齐所有数值字段，
 * 缺什么补 0，让旧档安全降级到"数值为零"而非白屏。消费方只需调用一次即可获得完整 report。
 */
export function normalizeEconomySettlement(value: EconomySettlement | null | undefined): EconomySettlement | null {
  if (!value || typeof value !== 'object') return null;
  const stock: Partial<ResourceStock> = value.stock ?? {};
  const raw = (value.report ?? {}) as Partial<EconomyReport>;
  const num = (v: unknown, fallback = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
  return {
    groups: Array.isArray(value.groups) ? value.groups : [],
    resourceDelta: {
      herbs: num((value as EconomySettlement).resourceDelta?.herbs),
      iron: num((value as EconomySettlement).resourceDelta?.iron),
      paper: num((value as EconomySettlement).resourceDelta?.paper),
    },
    stock: {
      food: num(stock.food, 600),
      materials: num(stock.materials, 80),
      spiritStones: num(stock.spiritStones, 0),
      herbs: num(stock.herbs), iron: num(stock.iron), paper: num(stock.paper),
    },
    report: {
      population: num(raw.population),
      namedPopulation: num(raw.namedPopulation),
      housingCapacity: num(raw.housingCapacity),
      housingShortage: num(raw.housingShortage),
      foodDemand: num(raw.foodDemand),
      foodProduced: num(raw.foodProduced),
      foodConsumed: num(raw.foodConsumed),
      foodShortage: num(raw.foodShortage),
      materialsDemand: num(raw.materialsDemand),
      materialsConsumed: num(raw.materialsConsumed),
      materialsShortage: num(raw.materialsShortage),
      spiritStoneIncome: num(raw.spiritStoneIncome),
      servantWages: num(raw.servantWages),
      farmWorkers: num(raw.farmWorkers),
      servantWorkers: num(raw.servantWorkers),
      idleWorkers: num(raw.idleWorkers),
      workerCount: num(raw.workerCount),
      efficiency: num(raw.efficiency, 1),
      healthBefore: num(raw.healthBefore, 100),
      healthAfter: num(raw.healthAfter, 100),
      moraleBefore: num(raw.moraleBefore, 100),
      moraleAfter: num(raw.moraleAfter, 100),
      warningMonthsOfFood: typeof raw.warningMonthsOfFood === 'number' && Number.isFinite(raw.warningMonthsOfFood) ? raw.warningMonthsOfFood : null,
      explanations: Array.isArray(raw.explanations) ? raw.explanations : [],
    },
  };
}
