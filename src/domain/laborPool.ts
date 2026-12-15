/**
 * 无名劳力池 —— 把"人口组"里的凡俗人口接进建筑产出。
 *
 * 背景（用户设定）：宗门开局 100 人，其中约 10 名具名弟子是"修炼苗子"（涨战力），
 * 其余 90 名凡俗/杂役不是摆设，他们要在杂役堂这类场所上工产灵石。
 *
 * 旧实现的两套账：具名弟子走 gameStore 的建筑产出，人口组只在 reformStore 里算口粮，
 * 产出的灵石（0.08/人）还不回流主账。结果那 90 人是"隐形人口"。
 *
 * 本模块定义第三条清晰通路：
 *   人口组 → 可派劳力 → 派驻到建筑的 laborSlots → 按人头线性产出 → 回流主账。
 *
 * 三道防爆炸阀门：
 *   1. 岗位封顶：每座建筑 laborSlots 有限，塞不下就上不了岗；同类建筑仅一座，总产能有硬顶。
 *   2. 月俸成本：每名在岗无名劳力按月领薪，人多支出也大。
 *   3. 建筑维护：建筑本身持续扣维护费。
 *   另加"效率折扣"：无名劳力无修为，单人产能低于具名弟子，避免人力堆砌产出翻倍。
 */

import type { Building, BuildingType } from '@/types/building';

/** 每类建筑的"无名劳力岗位数"。具名弟子容量（discipleCapacity）另算，互不占用。 */
const LABOR_SLOTS: Partial<Record<BuildingType, number>> = {
  // 杂役堂是凡俗劳力的主战场：定位就是"不需要修为、人多产灵石"。
  servant_hall: 45,
  herb_garden: 16,
  material_workshop: 16,
  spirit_farm: 16,
  spirit_mine: 16,
  logistics_hall: 12,
};

/** 具名弟子满编基准人数：用于把 baseOutput 折算成"每名劳力产出"。 */
const NAMED_CREW_BASELINE = 10;

/** 建筑的无名劳力岗位上限（0 表示不接待无名劳力，如山门/藏经阁/居所/丹堂等需修为的堂口）。 */
export function laborCapacityOf(type: BuildingType): number {
  return LABOR_SLOTS[type] ?? 0;
}

/** 无名劳力相对具名弟子的单人产能折扣：无修为者效率略低。 */
export const LABOR_OUTPUT_EFFICIENCY = 0.8;

/** 每名在岗无名劳力的月俸（灵石）。凡俗低薪——产出须明显大于工钱，上工才有意义。 */
export const LABOR_STIPEND_PER_HEAD = 0.6;

/**
 * 单座建筑的无名劳力产出：按"每名劳力固定份额"线性放大，受 laborSlots 封顶。
 * 每人产出 = baseOutput / 具名满编基准 × 效率折扣。
 * 例：杂役堂 baseOutput 灵石40、基准10人 → 每名劳力 40/10×0.8=3.2 灵石/月。
 */
export function computeLaborOutput(
  building: Pick<Building, 'type' | 'status' | 'baseOutput' | 'laborSlots' | 'discipleCapacity'>,
  assignedLabor: number,
): { spiritStones: number; herbs: number; iron: number; paper: number } {
  const slots = building.laborSlots ?? laborCapacityOf(building.type);
  if (building.status !== 'active' || slots <= 0 || assignedLabor <= 0) {
    return { spiritStones: 0, herbs: 0, iron: 0, paper: 0 };
  }
  const effective = Math.min(assignedLabor, slots);
  // 先按完整精度乘人数再取整，保证产出严格线性（不做 perHead 预舍入）。
  const scaled = (base: number | undefined) => Math.floor((base ?? 0) / NAMED_CREW_BASELINE * LABOR_OUTPUT_EFFICIENCY * effective);
  const base = building.baseOutput;
  return {
    spiritStones: scaled(base.spiritStones),
    herbs: scaled(base.herbs),
    iron: scaled(base.iron),
    paper: scaled(base.paper),
  };
}

/** 全宗在岗无名劳力月俸。 */
export function computeLaborStipend(totalAssignedLabor: number): number {
  return Math.floor(Math.max(0, totalAssignedLabor) * LABOR_STIPEND_PER_HEAD);
}

/**
 * 从人口组规模推算"可派劳力"上限。
 * 口径：凡俗人口中 age=adult 全计、youth 折半，这是可持续的劳动人口。
 * 玩家实际能派多少人，还受各建筑 laborSlots 总和封顶。
 */
export function availableLaborFromPopulation(adult: number, youth: number): number {
  return Math.max(0, Math.floor(adult + youth * 0.5));
}

/** 全宗所有建筑的劳力岗位总容量。 */
export function totalLaborCapacity(buildings: Building[]): number {
  return buildings.reduce((sum, b) => sum + (b.laborSlots ?? laborCapacityOf(b.type)), 0);
}

/** 全宗已派驻的无名劳力总数。 */
export function totalAssignedLabor(buildings: Building[]): number {
  return buildings.reduce((sum, b) => sum + Math.max(0, b.assignedLabor ?? 0), 0);
}
