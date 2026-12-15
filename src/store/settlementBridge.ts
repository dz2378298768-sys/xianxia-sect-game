import type { GameDate } from '@/domain/reform/types';
import type { ContributionLog } from '@/types/game';
import type {
  ContributionDayLedger,
  EventLedgerState,
  MonthlyLedger,
  RealtimeSummary,
  SectFactsSnapshot,
  SectLedgerState,
} from '@/types/ledger';
import type { LedgerDraft } from '@/domain/ledger';
import { settleMonthlyFacts, buildRealtimeSummary, aggregateAnnual } from '@/domain/monthlySettlement';
import { checkResourceConsistency } from '@/domain/ledger';
import {
  createEventLedger,
  enqueueEvent,
  normalizeEventLedger,
  pendingEvents,
  type EnqueueEventInput,
} from '@/domain/monthlyEvents';
import { makeMonthlySettlementId } from '@/domain/settlementIdentity';

/**
 * 结算桥接（批次 A）：把领域层的账本/事件/摘要接入 gameStore 的可持久化状态。
 * 这里集中处理默认值、校验、容量上限，避免把逻辑塞进巨型 nextMonth。
 */

const MAX_LEDGER_HISTORY = 24;   // 保留近 24 月账本，避免存档膨胀
const MAX_ANNUAL_HISTORY = 30;   // 近 30 年年度统计
const MAX_CONTRIBUTION_ENTRIES = 600;

export function createEmptySectLedger(): SectLedgerState {
  return {
    currentMonth: null,
    history: [],
    contribution: null,
    events: createEventLedger(),
    summary: null,
    annual: [],
  };
}

export function validSectLedger(value: unknown): value is SectLedgerState {
  if (!value || typeof value !== 'object') return false;
  const ledger = value as SectLedgerState;
  if (ledger.currentMonth !== null && !validMonthlyLedger(ledger.currentMonth)) return false;
  if (!Array.isArray(ledger.history) || !ledger.history.every(validMonthlyLedger)) return false;
  if (!Array.isArray(ledger.annual)) return false;
  if (ledger.contribution !== undefined && ledger.contribution !== null
      && !validContributionLedger(ledger.contribution)) return false;
  if (ledger.summary !== undefined && ledger.summary !== null && typeof ledger.summary !== 'object') return false;
  return true;
}

function validMonthlyLedger(value: unknown): value is MonthlyLedger {
  if (!value || typeof value !== 'object') return false;
  const m = value as MonthlyLedger;
  return typeof m.settlementId === 'string'
    && !!m.date && typeof m.date.year === 'number' && typeof m.date.month === 'number'
    && Array.isArray(m.entries) && Array.isArray(m.aggregates);
}

function validContributionLedger(value: unknown): value is ContributionDayLedger {
  if (!value || typeof value !== 'object') return false;
  const c = value as ContributionDayLedger;
  return Array.isArray(c.entries) && Array.isArray(c.transactions)
    && typeof c.issued === 'number' && typeof c.consumed === 'number';
}

/** 读档兜底：损坏字段单独规整，不影响其他账本数据。 */
export function normalizeSectLedger(value: unknown): SectLedgerState {
  const base = createEmptySectLedger();
  if (!value || typeof value !== 'object') return base;
  const raw = value as Partial<SectLedgerState>;
  return {
    currentMonth: validMonthlyLedger(raw.currentMonth) ? raw.currentMonth! : null,
    history: Array.isArray(raw.history) ? raw.history.filter(validMonthlyLedger).slice(-MAX_LEDGER_HISTORY) : [],
    contribution: validContributionLedger(raw.contribution)
      ? { ...raw.contribution!, entries: raw.contribution!.entries.slice(-MAX_CONTRIBUTION_ENTRIES) }
      : null,
    events: normalizeEventLedger(raw.events),
    summary: raw.summary && typeof raw.summary === 'object' ? raw.summary : null,
    annual: Array.isArray(raw.annual) ? raw.annual.slice(-MAX_ANNUAL_HISTORY) : [],
  };
}

/**
 * 把某月的贡献流水汇总为日账（解释层，不改动现有经济）。
 * 只统计发行与消耗总量；缺货/留点/余额不足的精细分组由领域引擎
 * settleContributionDay 在真实商品决策发生时产生，这里保留聚合口径。
 */
export function summarizeContributionMonth(
  date: GameDate,
  monthLogs: ContributionLog[],
  waitingPromotion: number,
): ContributionDayLedger {
  const issued = monthLogs.reduce((sum, l) => sum + Math.max(0, l.amount), 0);
  const consumed = monthLogs.reduce((sum, l) => sum + Math.max(0, -l.amount), 0);
  return {
    date,
    entries: monthLogs.map(l => ({
      id: l.id,
      date: l.date,
      discipleId: l.discipleId,
      kind: l.amount >= 0 ? 'grant' as const : 'spend' as const,
      amount: l.amount,
      balanceAfter: l.balance,
      reason: l.description,
    })).slice(-MAX_CONTRIBUTION_ENTRIES),
    transactions: [],
    issued,
    consumed,
    shortageCount: 0,
    insufficientCount: 0,
    savingCount: 0,
    waitingPromotion,
  };
}

export interface BuildLedgerInput {
  saveFormatVersion: number;
  /** 结算前的年月（用于稳定 settlementId）。 */
  settlementDate: GameDate;
  before: SectFactsSnapshot;
  after: SectFactsSnapshot;
  extraDrafts?: LedgerDraft[];
  contribution: ContributionDayLedger | null;
  previous: SectLedgerState;
}

/** 一次月结后重算账本状态：账本 + 摘要 + 年度统计。 */
export function buildSettledLedger(input: BuildLedgerInput): SectLedgerState {
  const settlementId = makeMonthlySettlementId({
    saveFormatVersion: input.saveFormatVersion,
    date: input.settlementDate,
    seed: 0,
  });
  const result = settleMonthlyFacts({
    settlementId,
    date: input.after.date,
    before: input.before,
    after: input.after,
    extraDrafts: input.extraDrafts,
  });
  // 一致性校验失败不阻断月结，但标记问题条目，便于回归测试发现。
  const consistency = checkResourceConsistency(input.before, input.after, result.ledger);
  const ledgerWithCheck: MonthlyLedger = consistency.ok
    ? result.ledger
    : {
        ...result.ledger,
        entries: [
          ...result.ledger.entries,
          {
            id: `${settlementId}:consistency:${input.after.date.year}-${input.after.date.month}`,
            settlementId,
            date: input.after.date,
            category: 'event' as const,
            reason: `账本一致性告警：${consistency.issues.join('；')}`,
            source: 'rule' as const,
          },
        ],
      };

  const events = pendingEvents(input.previous.events).length;
  const summary = buildRealtimeSummary(input.after, events);

  // 年度统计：跨年或首次时归档；同年内更新当年条目。
  const year = input.after.date.year;
  let annual = [...input.previous.annual];
  const yearLedgers = [...input.previous.history, ledgerWithCheck]
    .filter(l => l.date.year === year);
  const startPopulation = input.before.population;
  const eventCount = input.previous.events.events.filter(e =>
    e.createdAt.year === year).length;
  const aggregate = aggregateAnnual({ year, ledgers: yearLedgers, startPopulation, endPopulation: input.after.population, eventCount });
  const idx = annual.findIndex(a => a.year === year);
  if (idx >= 0) annual[idx] = aggregate;
  else annual.push(aggregate);
  annual = annual.slice(-MAX_ANNUAL_HISTORY);

  return {
    currentMonth: ledgerWithCheck,
    history: [...input.previous.history, ledgerWithCheck].slice(-MAX_LEDGER_HISTORY),
    contribution: input.contribution
      ? { ...input.contribution, entries: input.contribution.entries.slice(-MAX_CONTRIBUTION_ENTRIES) }
      : input.previous.contribution,
    events: input.previous.events,
    summary,
    annual,
  };
}

/** 在世界节拍把新事件并入账本队列，使用指纹去重。 */
export function syncEventLedger(
  ledger: EventLedgerState,
  events: EnqueueEventInput[],
): EventLedgerState {
  let next = ledger;
  for (const event of events) {
    const fp = event.fingerprint ?? eventFingerprintOf(event);
    const result = enqueueEvent(next, { ...event, fingerprint: fp });
    next = result.ledger;
  }
  return next;
}

function eventFingerprintOf(event: EnqueueEventInput): string {
  return `evt:${event.templateId}:${event.date.year}-${event.date.month}:${[...event.targetIds].sort().join(',')}`;
}

export type { EventLedgerState, RealtimeSummary, SectFactsSnapshot };
