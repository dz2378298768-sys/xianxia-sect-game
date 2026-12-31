import type { BuildingType } from '@/types/building';
import { BUILDING_CONFIGS } from '@/data/buildings';
import { computeMaintenance } from '@/domain/balance';
import { laborCapacityOf } from '@/domain/laborPool';
import type { JobType, PopulationGroup } from './types';
import { populationTotal } from './population';
import { defaultFacilityIdForJob, eligibleLabor, farmSlotsForLevel, STARTING_FARM_LABOR_SLOTS, STARTING_FOOD_PER_FARMER, STARTING_SERVANT_LABOR_SLOTS } from './laborRules';

export type FacilityCategory =
  | 'organization_hub'
  | 'residence_cultivation'
  | 'basic_production'
  | 'specialized_production'
  | 'defense_public';

export const FACILITY_CATEGORY_NAMES: Record<FacilityCategory, string> = {
  organization_hub: '组织中枢',
  residence_cultivation: '居住与修炼',
  basic_production: '基础生产',
  specialized_production: '专业生产',
  defense_public: '防御与公共设施',
};

/** 建筑统一运行规则：容量、岗位、输入、输出、影响范围、维护。 */
export interface FacilityRule {
  capacity: number;
  laborSlots: number;
  inputRequirements: Record<string, number>;
  outputProfile: Record<string, number>;
  maintenance: number;
  influenceRadius: number;
}

export interface JobSlot {
  id: string;
  jobType: JobType;
  capacity: number;
  outputMultiplier: number;
}

export interface Facility {
  id: string;
  locationId: string;
  type: 'residence' | 'farm' | 'workshop' | 'mine' | 'hall' | 'school';
  level: number;
  capacity: number;
  jobSlots: JobSlot[];
  resourceLinks: string[];
  /** 每名有效劳力每月产出；仅由月结读取，不另行维护第二套库存。 */
  laborOutput?: Record<string, number>;
  /** 每名有效劳力每月消耗，材料不足时按可用库存比例缩减对应产出。 */
  laborInput?: Record<string, number>;
  efficiency: number;
  /** 新档建筑五类归属；旧数据缺失时由 facilityCategory() 推导。 */
  category?: FacilityCategory;
  /**
   * 六字段统一运行规则（派生视图，非第二套数值源）：
   * 由 `standardFacilityRule` / `deriveFacilityRuleFromBuilding` 从 `BUILDING_CONFIGS` 与
   * `computeMaintenance` 现算后挂在这里；不手写数字、不跨存档持久化，缺失时 `facilityRule()` 现推。
   */
  rule?: FacilityRule;
  /** 区域条件标签，B 批次空间经营使用；A 前先固定为纯数据。 */
  regionTags?: string[];
}

export interface FacilityAssignment {
  groupId: string;
  facilityId: string;
  jobType: JobType;
  assigned: number;
  overflow: number;
}

export interface FacilityLaborQuota {
  facilityId: string;
  category: FacilityCategory;
  demand: number;
  allocated: number;
  unfilled: number;
}

export interface LaborQuotaResult {
  /** 人口组提供的劳动力总数：成年全计，青年按半计。 */
  totalLabor: number;
  /** 所有设施的岗位需求总量。 */
  totalDemand: number;
  /** 供需比，1 表示需求完全满足。 */
  fulfillmentRatio: number;
  byFacility: FacilityLaborQuota[];
}

export function facilityCapacity(facility: Facility): number {
  return Math.max(0, Math.floor(facility.capacity));
}

/** 把旧版建筑类型归入五类职能；未知类型按公共设施处理，不静默创造新建筑类。 */
export function mapLegacyBuildingCategory(type: BuildingType | Facility['type']): FacilityCategory {
  switch (type) {
    case 'mountain_gate':
    case 'secret_library':
    case 'skyscraper_tower':
    case 'enshrinement_hall':
      return 'organization_hub';
    case 'outer_residence':
    case 'inner_residence':
    case 'core_residence':
    case 'cave_mansion':
    case 'lecture_hall':
    case 'training_ground':
    case 'residence':
    case 'school':
      return 'residence_cultivation';
    case 'servant_hall':
    case 'spirit_beast_garden':
    case 'farm':
    case 'mine':
    // 第二步：药园承接基础生产
    // falls through
    case 'herb_garden':
      return 'basic_production';
    case 'pill_hall':
    case 'forge_hall':
    case 'talisman_hall':
    case 'workshop':
    case 'hall':
    // 第二步：灵材作坊属专业生产
    // falls through
    case 'material_workshop':
      return 'specialized_production';
    // 第二步：后勤署属组织中枢
    case 'logistics_hall':
    // 第三阶段：观星台 / 招贤馆属组织中枢
    // falls through
    case 'observatory':
    case 'recruit_hall':
      return 'organization_hub';
    // 第三阶段：百草庐属专业生产（药圃）
    case 'herb_cottage':
      return 'specialized_production';
    case 'array_hall':
      return 'defense_public';
    default:
      return 'defense_public';
  }
}

export function facilityCategory(facility: Facility): FacilityCategory {
  return facility.category ?? mapLegacyBuildingCategory(facility.type);
}

/**
 * 粗粒度设施类型的默认六字段规则（只描述类型固有口径，容量由实例等级决定）。
 * 这些是「类型默认值」不是第二套建筑数值表：带建筑类型的设施一律以 `BUILDING_CONFIGS` + `computeMaintenance` 为准。
 */
const DEFAULT_RULES: Record<Facility['type'], FacilityRule> = {
  residence: { capacity: 120, laborSlots: 0, inputRequirements: {}, outputProfile: { housing: 1 }, maintenance: 0.25, influenceRadius: 1 },
  farm: { capacity: STARTING_FARM_LABOR_SLOTS, laborSlots: STARTING_FARM_LABOR_SLOTS, inputRequirements: {}, outputProfile: { food: STARTING_FOOD_PER_FARMER }, maintenance: 0.25, influenceRadius: 2 },
  workshop: { capacity: STARTING_SERVANT_LABOR_SLOTS, laborSlots: STARTING_SERVANT_LABOR_SLOTS, inputRequirements: {}, outputProfile: {}, maintenance: 0.25, influenceRadius: 2 },
  mine: { capacity: 30, laborSlots: 30, inputRequirements: {}, outputProfile: { materials: 1 }, maintenance: 0.3, influenceRadius: 2 },
  hall: { capacity: 20, laborSlots: 10, inputRequirements: {}, outputProfile: {}, maintenance: 0.2, influenceRadius: 3 },
  school: { capacity: 30, laborSlots: 10, inputRequirements: {}, outputProfile: { cultivation: 1 }, maintenance: 0.2, influenceRadius: 3 },
};

/** 由类型默认规则 + 实例容量派生标准设施规则（唯一构造入口，避免手抄默认值）。 */
export function standardFacilityRule(type: Facility['type'], capacity: number): FacilityRule {
  const base = DEFAULT_RULES[type];
  return {
    ...base,
    capacity: Math.max(0, Math.floor(capacity)),
    inputRequirements: { ...base.inputRequirements },
    outputProfile: { ...base.outputProfile },
  };
}

export function facilityRule(facility: Facility): FacilityRule {
  return facility.rule ?? standardFacilityRule(facility.type, facilityCapacity(facility));
}

/**
 * 第二步：从主线 BuildingConfig 派生六字段规则（`BUILDING_CONFIGS` 是唯一数值源）。
 * - capacity / laborSlots ← `config.discipleCapacity`；
 * - outputProfile ← `config.baseOutput`（只取正值项）；
 * - maintenance ← 调用方传入的**月维护费**，必须来自 `computeMaintenance(type, level)`，
 *   本函数不再做周期折算（折算式只允许住在 `balance.ts` 的维护公式里）。
 * - 六字段规则与 `calculateBuildingOutput` 读同一份 `baseOutput`、同一张维护费表，不存在第二套口径。
 */
export function deriveFacilityRuleFromBuilding(input: {
  discipleCapacity: number;
  baseOutput: { [key: string]: number | undefined };
  maintenance: number;
  inputRequirements?: Record<string, number>;
}): FacilityRule {
  const outputProfile: Record<string, number> = {};
  for (const [key, value] of Object.entries(input.baseOutput)) {
    if ((value ?? 0) > 0) outputProfile[key] = value as number;
  }
  return {
    capacity: Math.max(0, Math.floor(input.discipleCapacity)),
    laborSlots: Math.max(0, Math.floor(input.discipleCapacity)),
    inputRequirements: { ...(input.inputRequirements ?? {}) },
    outputProfile,
    maintenance: Math.max(0, input.maintenance),
    influenceRadius: 2,
  };
}

/** 人口组劳动力配额：只按组总量分配，不生成逐人建筑分配。 */
export function allocateLaborQuota(groups: PopulationGroup[], facilities: Facility[]): LaborQuotaResult {
  const totalLabor = groups.reduce((sum, group) => sum + group.ageBands.adult + Math.floor(group.ageBands.youth / 2), 0);
  const demands = facilities.map(facility => {
    const rule = facilityRule(facility);
    const jobDemand = facility.jobSlots.reduce((sum, slot) => sum + Math.max(0, slot.capacity), 0);
    return { facility, demand: Math.max(rule.laborSlots, jobDemand) };
  });
  const totalDemand = demands.reduce((sum, entry) => sum + entry.demand, 0);
  const fulfillmentRatio = totalDemand === 0 ? 0 : Math.min(1, totalLabor / totalDemand);
  return {
    totalLabor,
    totalDemand,
    fulfillmentRatio,
    byFacility: demands.map(({ facility, demand }) => {
      const allocated = Math.min(demand, Math.floor(demand * fulfillmentRatio));
      return { facilityId: facility.id, category: facilityCategory(facility), demand, allocated, unfilled: demand - allocated };
    }),
  };
}

export function assignPopulationToFacilities(groups: PopulationGroup[], facilities: Facility[]): FacilityAssignment[] {
  const byId = new Map(facilities.map(facility => [facility.id, facility]));
  // 多个组可能共用同一设施的同类岗位（凡民与杂役都在农场劳作）。
  // 岗位容量是设施级共享资源，必须累计占用，否则每组各自拿满 → 上岗人数超过岗位数。
  const usedByFacilityJob = new Map<string, number>();
  return groups.flatMap(group => {
    const defaultId = defaultFacilityIdForJob(group.assignedJobType);
    const requestedId = group.assignedFacilityId ?? defaultId;
    const facility = (requestedId ? byId.get(requestedId) : undefined)
      ?? (defaultId ? facilities.find(entry => entry.jobSlots.some(slot => slot.jobType === group.assignedJobType)) : undefined);
    if (!facility) return [];
    const population = group.assignedJobType === 'farming' || group.assignedJobType === 'servant_work'
      ? eligibleLabor(group)
      : populationTotal(group);
    const jobType = group.assignedJobType ?? 'unassigned';
    const matchingSlots = facility.jobSlots.filter(slot => !group.assignedJobType || slot.jobType === group.assignedJobType);
    const totalCapacity = matchingSlots.reduce((sum, slot) => sum + Math.max(0, slot.capacity), 0);
    const occupiedKey = `${facility.id}|${jobType}`;
    const alreadyUsed = usedByFacilityJob.get(occupiedKey) ?? 0;
    const remaining = Math.max(0, totalCapacity - alreadyUsed);
    const assigned = Math.min(population, remaining);
    usedByFacilityJob.set(occupiedKey, alreadyUsed + assigned);
    return [{ groupId: group.id, facilityId: facility.id, jobType, assigned, overflow: Math.max(0, population - assigned) }];
  });
}

export function createStandardFacilities(): Facility[] {
  return [
    {
      id: 'residence:main', locationId: 'sect:valley', type: 'residence', level: 1,
      capacity: 120, jobSlots: [], resourceLinks: ['housing'], efficiency: 1,
      category: 'residence_cultivation', regionTags: ['valley'],
      rule: standardFacilityRule('residence', 120),
    },
    {
      id: 'farm:main', locationId: 'sect:valley', type: 'farm', level: 1,
      capacity: STARTING_FARM_LABOR_SLOTS, jobSlots: [{ id: 'farmers:main', jobType: 'farming', capacity: STARTING_FARM_LABOR_SLOTS, outputMultiplier: 1 }],
      resourceLinks: ['food'], efficiency: 1,
      category: 'basic_production', regionTags: ['valley', 'soil'],
      rule: standardFacilityRule('farm', STARTING_FARM_LABOR_SLOTS),
    },
    {
      id: 'workshop:main', locationId: 'sect:valley', type: 'workshop', level: 1,
      capacity: STARTING_SERVANT_LABOR_SLOTS, jobSlots: [{ id: 'servant:main', jobType: 'servant_work', capacity: STARTING_SERVANT_LABOR_SLOTS, outputMultiplier: 1 }],
      resourceLinks: ['materials'], efficiency: 1,
      category: 'specialized_production', regionTags: ['valley'],
      rule: standardFacilityRule('workshop', STARTING_SERVANT_LABOR_SLOTS),
    },
  ];
}

/** 由实际在建且启用的建筑实例生成普通劳力设施，不设建筑时不凭空提供岗位。 */
export function facilitiesFromBuildings(buildings: { id: string; type: string; level?: number; laborSlots?: number; status?: string }[]): Facility[] {
  const defaults = createStandardFacilities();
  const facilities = defaults.filter(facility => facility.id === 'residence:main');
  const activeFarmSlots = buildings.filter(building => building.type === 'spirit_farm' && building.status === 'active').reduce((sum, building) => sum + farmSlotsForLevel(building.level), 0);
  const activeServantSlots = buildings.filter(building => building.type === 'servant_hall' && building.status === 'active').reduce((sum, _building) => sum + STARTING_SERVANT_LABOR_SLOTS, 0);
  const farm = { ...defaults[1], capacity: activeFarmSlots, jobSlots: [{ ...defaults[1].jobSlots[0], capacity: activeFarmSlots }] };
  const servant = { ...defaults[2], capacity: activeServantSlots, jobSlots: [{ ...defaults[2].jobSlots[0], capacity: activeServantSlots }] };
  if (activeFarmSlots > 0) facilities.push(farm);
  if (activeServantSlots > 0) facilities.push(servant);
  for (const building of buildings) {
    const config = BUILDING_CONFIGS[building.type as BuildingType];
    if (!config) continue;
    const kind = building.type === 'spirit_farm' ? 'farm'
      : building.type === 'servant_hall' ? 'servant'
        : building.type === 'herb_garden' ? 'herb'
          : building.type === 'spirit_mine' ? 'mine'
            : building.type === 'material_workshop' ? 'workshop' : null;
    if (!kind) continue;
    const jobType: JobType = kind === 'farm' ? 'farming'
      : kind === 'servant' ? 'servant_work'
        : kind === 'mine' || kind === 'herb' ? 'gathering' : 'crafting';
    const capacity = building.status === 'active'
      ? kind === 'farm' || kind === 'servant' ? 0
        : Math.max(0, Math.floor(building.laborSlots ?? laborCapacityOf(building.type as BuildingType)))
      : 0;
    const levelMultiplier = 1 + Math.max(0, (building.level ?? 1) - 1) * 0.05;
    const outputPerWorker = kind === 'farm' ? { food: STARTING_FOOD_PER_FARMER }
       : kind === 'servant' ? {}
        : kind === 'herb' ? { herbs: 1 }
          : kind === 'mine' ? { iron: 1 }
            : { paper: 1 };
    const inputPerWorker = kind === 'workshop' ? { iron: 1 } : {};
    facilities.push({
      id: building.id,
      locationId: 'sect:valley',
      type: kind === 'farm' ? 'farm' : kind === 'mine' ? 'mine' : 'workshop',
      level: building.level ?? 1,
      capacity,
      jobSlots: [{ id: `${building.id}:${jobType}`, jobType, capacity, outputMultiplier: 1 }],
      resourceLinks: [...new Set([...Object.keys(outputPerWorker), ...Object.keys(inputPerWorker)])],
      laborOutput: Object.fromEntries(Object.entries(outputPerWorker).map(([resource, amount]) => [resource, amount * levelMultiplier])),
      laborInput: inputPerWorker,
      efficiency: 1,
      category: kind === 'farm' || kind === 'servant' || kind === 'herb' || kind === 'mine' ? 'basic_production' : 'specialized_production',
      regionTags: ['valley'],
      rule: deriveFacilityRuleFromBuilding({
        discipleCapacity: capacity,
        baseOutput: outputPerWorker,
        inputRequirements: inputPerWorker,
        maintenance: computeMaintenance(building.type, building.level ?? 1),
      }),
    });
  }
  return facilities;
}
