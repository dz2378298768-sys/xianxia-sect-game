/**
 * 无名劳力岗位容量 —— 把"人口组"里的凡俗人口接进建筑的劳动岗位。
 *
 * 口径：普通人口只在农田产口粮、在杂役堂等场所上工占岗；
 * 灵石仍由建筑、任务与贸易等原有系统记账，人口劳动本身不产生也不扣除灵石。
 *
 * 本模块只负责"岗位数、可派劳力、已派驻人数"三件容量事。
 */

import type { BuildingType } from '@/types/building';

/** 每类建筑的"无名劳力岗位数"。具名弟子容量（discipleCapacity）另算，互不占用。 */
const LABOR_SLOTS: Partial<Record<BuildingType, number>> = {
  // 杂役堂是凡俗劳力的主战场：定位就是"不需要修为、人多上工"。
  servant_hall: 45,
  herb_garden: 16,
  material_workshop: 16,
  spirit_farm: 16,
  spirit_mine: 16,
  logistics_hall: 12,
};

/** 建筑的无名劳力岗位上限（0 表示不接待无名劳力，如山门/藏经阁/居所/丹堂等需修为的堂口）。 */
export function laborCapacityOf(type: BuildingType): number {
  return LABOR_SLOTS[type] ?? 0;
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
export function totalLaborCapacity(buildings: { type: BuildingType; laborSlots?: number }[]): number {
  return buildings.reduce((sum, b) => sum + (b.laborSlots ?? laborCapacityOf(b.type)), 0);
}

/** 全宗已派驻的无名劳力总数。 */
export function totalAssignedLabor(buildings: { assignedLabor?: number }[]): number {
  return buildings.reduce((sum, b) => sum + Math.max(0, b.assignedLabor ?? 0), 0);
}
