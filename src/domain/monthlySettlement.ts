import type { GameDate } from '@/domain/reform/types';
import type { MonthlyLedger, RealtimeSummary, SectFactsSnapshot } from '@/types/ledger';
import {
  type LedgerDraft,
  populationDrafts,
  resourceDrafts,
  createMonthlyLedger,
} from './ledger';

/**
 * 月末结算总编排（批次 A）。
 * 统一「日运行事实 → 月末事实 → 账本/摘要/年度」的边界；只读取事实，不读写 store。
 * 游戏状态的实际变更仍由 gameStore 的既有结算完成，这里负责把结果解释成账本。
 */

export const RESOURCE_LABELS: Record<string, string> = {
  spiritStones: '灵石',
  food: '灵草/口粮',
  materials: '玄铁/材料',
  herbInventory: '灵草',
  ironInventory: '玄铁',
  paperInventory: '灵纸',
  herbs: '灵草',
  iron: '玄铁',
  paper: '灵纸',
};

export const resourceLabel = (key: string) => RESOURCE_LABELS[key] ?? '其他资源';

export interface MonthlySettlementInput {
  settlementId: string;
  /** 结算日期（推进后的年月）。 */
  date: GameDate;
  before: SectFactsSnapshot;
  after: SectFactsSnapshot;
  /** 事件/契约等额外解释条目，由调用方提供。 */
  extraDrafts?: LedgerDraft[];
}

export interface MonthlySettlementResult {
  ledger: MonthlyLedger;
  summary: {
    settlementId: string;
    date: GameDate;
    populationDelta: number;
    spiritStoneDelta: number;
    entryCount: number;
  };
}

/** 编排一次月末结算：资源/人口/角色 diff + 额外条目 → 账本。 */
export function settleMonthlyFacts(input: MonthlySettlementInput): MonthlySettlementResult {
  const drafts: LedgerDraft[] = [
    ...resourceDrafts(input.before, input.after, resourceLabel),
    ...populationDrafts(input.before, input.after),
    ...(input.extraDrafts ?? []),
  ];
  const ledger = createMonthlyLedger(input.settlementId, input.date, drafts);
  const spiritStoneDelta =
    (input.after.resources.spiritStones ?? 0) - (input.before.resources.spiritStones ?? 0);
  return {
    ledger,
    summary: {
      settlementId: input.settlementId,
      date: input.date,
      populationDelta: input.after.population - input.before.population,
      spiritStoneDelta,
      entryCount: ledger.entries.length,
    },
  };
}

/** 从当前事实生成实时摘要（风险提示为信息提示，不替玩家行动）。 */
export function buildRealtimeSummary(
  facts: SectFactsSnapshot,
  pendingEventCount: number,
): RealtimeSummary {
  const risks: string[] = [];
  const food = facts.resources.food ?? 0;
  if (facts.population > 0) {
    const months = food / facts.population;
    if (months < 3) risks.push(`口粮仅够约 ${months.toFixed(1)} 个月`);
  }
  const housing = facts.resources.housingCapacity;
  if (housing !== undefined && facts.population > housing) {
    risks.push(`居所超载 ${facts.population - housing} 人`);
  }
  if ((facts.resources.spiritStones ?? 0) < 0) risks.push('灵石储备为负');
  if (pendingEventCount > 0) risks.push(`${pendingEventCount} 件要务待处理`);
  return {
    date: facts.date,
    population: facts.population,
    spiritStones: facts.resources.spiritStones ?? 0,
    housingShortage: housing !== undefined ? Math.max(0, facts.population - housing) : 0,
    foodMonths: facts.population > 0 ? food / facts.population : null,
    pendingEventCount,
    risks: risks.slice(0, 5),
  };
}

/** 年度统计的最小接口：从当年月账聚合，不重复月报细节。 */
export interface AnnualAggregateInput {
  year: number;
  ledgers: MonthlyLedger[];
  startPopulation: number;
  endPopulation: number;
  eventCount: number;
}

export function aggregateAnnual(input: AnnualAggregateInput) {
  let netSpiritStones = 0;
  for (const ledger of input.ledgers) {
    for (const entry of ledger.entries) {
      if (entry.category === 'resource' && entry.resourceId === 'spiritStones') {
        netSpiritStones += entry.amount;
      }
    }
  }
  return {
    year: input.year,
    months: input.ledgers.length,
    netSpiritStones,
    populationDelta: input.endPopulation - input.startPopulation,
    eventCount: input.eventCount,
  };
}
