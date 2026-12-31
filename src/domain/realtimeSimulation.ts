import { DAY_DURATION_MS, DAYS_PER_MONTH } from '@/store/clockStore';
import { sectHousingCapacity } from '@/domain/capacity';
import type { SectFactsSnapshot } from '@/types/ledger';

/**
 * 实时日运行的事实边界（批次 A）。
 * 统一「游戏日 = 时钟进度换算」「5 日世界节拍」「事实快照提取」三件事，
 * 让日结算、世界节拍、月结、年结共用同一套口径。纯函数，不读写 store。
 */

/** 从月内已流逝毫秒换算游戏日（1-based，范围 1..DAYS_PER_MONTH）。 */
export function gameDayFromElapsed(monthElapsedMs: number): number {
  const raw = Math.floor(Math.max(0, monthElapsedMs) / DAY_DURATION_MS) + 1;
  return Math.min(DAYS_PER_MONTH, Math.max(1, raw));
}

/** 当前游戏日是否落在世界节拍上（每 5 日一次）。 */
export function isWorldTickDay(day: number): boolean {
  return day >= 1 && day % 5 === 0;
}

/** 本月的第几个世界节拍（0-based）。 */
export function worldTickIndex(day: number): number {
  return Math.floor(day / 5);
}

/** 构造事实快照所需的最小状态形状，避免依赖具体 store 类型。 */
export interface SimulationStateLike {
  year: number;
  month: number;
  spiritStones: number;
  disciples: Array<{ id: string; status?: string }>;
  buildings: Array<{ id: string; type?: string; status?: string; capacity?: number; discipleCapacity?: number }>;
  herbInventory?: number;
  ironInventory?: number;
  paperInventory?: number;
  /** 口粮库存（人口经济层的 food）。旧调用方不传时回退到 herbInventory，保持历史行为。 */
  foodInventory?: number;
  specialMaterials?: Partial<Record<import('@/types/resource').SpecialResourceId, number>>;
}

/** 提取一次事实快照。具名角色 ID 通过外部传入（旧 Disciple 中没有稳定 character id）。 */
export function captureFacts(
  state: SimulationStateLike,
  day: number,
  namedCharacterIds: string[] = [],
): SectFactsSnapshot {
  const populationByStatus: Record<string, number> = {};
  for (const d of state.disciples) {
    const key = d.status ?? 'unknown';
    populationByStatus[key] = (populationByStatus[key] ?? 0) + 1;
  }
  // 与地图、弟子面板共用同一口径（只看居所类建筑），避免日快照算出第五个住房数字。
  const housingCapacity = sectHousingCapacity(state.buildings);
  return {
    date: { year: state.year, month: state.month, day },
    resources: {
      spiritStones: state.spiritStones,
      food: state.foodInventory ?? state.herbInventory ?? 0,
      materials: state.ironInventory ?? 0,
      herbInventory: state.herbInventory ?? 0,
      ironInventory: state.ironInventory ?? 0,
      paperInventory: state.paperInventory ?? 0,
      housingCapacity,
    },
    population: state.disciples.length,
    populationByStatus,
    facilityCount: state.buildings.length,
    activeFacilityCount: state.buildings.filter(b => b.status === 'active').length,
    namedCharacterIds,
  };
}
