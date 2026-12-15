import type { GameDate } from '@/domain/reform/types';
import type {
  LedgerAggregate,
  LedgerCategory,
  LedgerEntry,
  LedgerSource,
  MonthlyLedger,
  SectFactsSnapshot,
} from '@/types/ledger';

/**
 * 账本生成与汇总（批次 A）。
 * 只记录对玩家解释结果有用的主要变化；普通重复产出按来源合并为一个条目。
 * 纯函数：输入结算前后事实快照，输出账本切片，不读写 store。
 */

export interface LedgerDraft {
  category: LedgerCategory;
  subjectId?: string;
  resourceId?: string;
  amount: number;
  reason: string;
  source?: LedgerSource;
}

/** 稳定条目 ID：由结算 ID、序号与主键组成，重试不会产生第二个 ID。 */
function makeEntryId(settlementId: string, seq: number, draft: LedgerDraft): string {
  return `${settlementId}:${seq}:${draft.category}:${draft.resourceId ?? draft.subjectId ?? 'summary'}`;
}

export function buildLedgerEntries(
  settlementId: string,
  date: GameDate,
  drafts: LedgerDraft[],
): LedgerEntry[] {
  return drafts.map((draft, seq) => ({
    id: makeEntryId(settlementId, seq, draft),
    settlementId,
    date,
    category: draft.category,
    subjectId: draft.subjectId,
    resourceId: draft.resourceId,
    amount: draft.amount,
    reason: draft.reason,
    source: draft.source ?? 'rule',
  }));
}

/** 按 category + resourceId 汇总收入/支出/净值。正数为收入，负数为支出。 */
export function aggregateLedger(entries: LedgerEntry[]): LedgerAggregate[] {
  const map = new Map<string, LedgerAggregate>();
  for (const entry of entries) {
    const key = `${entry.category}:${entry.resourceId ?? '-'}`;
    const agg = map.get(key) ?? {
      category: entry.category,
      resourceId: entry.resourceId,
      income: 0,
      expense: 0,
      net: 0,
    };
    if (entry.amount >= 0) agg.income += entry.amount;
    else agg.expense += -entry.amount;
    agg.net += entry.amount;
    map.set(key, agg);
  }
  return [...map.values()].sort((a, b) =>
    a.category.localeCompare(b.category) || (a.resourceId ?? '').localeCompare(b.resourceId ?? ''));
}

export interface ResourceConsistency {
  ok: boolean;
  issues: string[];
}

/**
 * 校验资源类账本净变化与前后快照的资源余额一致（允许浮点误差）。
 * 仅校验账本覆盖到的资源键，避免未记录的资源造成误报。
 */
export function checkResourceConsistency(
  before: SectFactsSnapshot,
  after: SectFactsSnapshot,
  ledger: MonthlyLedger,
): ResourceConsistency {
  const issues: string[] = [];
  const nets = new Map<string, number>();
  for (const entry of ledger.entries) {
    if (entry.category !== 'resource' || !entry.resourceId) continue;
    nets.set(entry.resourceId, (nets.get(entry.resourceId) ?? 0) + entry.amount);
  }
  for (const [resourceId, net] of nets) {
    const actual = (after.resources[resourceId] ?? 0) - (before.resources[resourceId] ?? 0);
    if (Math.abs(actual - net) > 0.01) {
      issues.push(`${resourceId}: 账本净变化 ${net.toFixed(2)} 与余额变化 ${actual.toFixed(2)} 不一致`);
    }
  }
  return { ok: issues.length === 0, issues };
}

/** 从资源余额差生成 drafts；只对数值实际发生变化的资源落条目。 */
export function resourceDrafts(
  before: SectFactsSnapshot,
  after: SectFactsSnapshot,
  label: (key: string) => string,
): LedgerDraft[] {
  const drafts: LedgerDraft[] = [];
  const keys = new Set([...Object.keys(before.resources), ...Object.keys(after.resources)]);
  for (const key of [...keys].sort()) {
    const delta = (after.resources[key] ?? 0) - (before.resources[key] ?? 0);
    if (Math.abs(delta) < 0.0001) continue;
    drafts.push({
      category: 'resource',
      resourceId: key,
      amount: delta,
      reason: `${label(key)}${delta >= 0 ? '增加' : '减少'} ${Math.abs(delta).toFixed(2)}`,
      source: 'rule',
    });
  }
  return drafts;
}

/** 人口/角色变化的 drafts：总数差、岗位差、具名角色新增与消失。 */
export function populationDrafts(
  before: SectFactsSnapshot,
  after: SectFactsSnapshot,
): LedgerDraft[] {
  const drafts: LedgerDraft[] = [];
  const popDelta = after.population - before.population;
  if (popDelta !== 0) {
    drafts.push({
      category: 'population',
      amount: popDelta,
      reason: `人口${popDelta >= 0 ? '增加' : '减少'} ${Math.abs(popDelta)} 人`,
    });
  }
  const beforeIds = new Set(before.namedCharacterIds);
  const afterIds = new Set(after.namedCharacterIds);
  for (const id of afterIds) {
    if (!beforeIds.has(id)) drafts.push({ category: 'character', subjectId: id, amount: 1, reason: `具名角色 ${id} 入册` });
  }
  for (const id of beforeIds) {
    if (!afterIds.has(id)) drafts.push({ category: 'character', subjectId: id, amount: -1, reason: `具名角色 ${id} 离册` });
  }
  return drafts;
}

export function createMonthlyLedger(
  settlementId: string,
  date: GameDate,
  drafts: LedgerDraft[],
): MonthlyLedger {
  const entries = buildLedgerEntries(settlementId, date, drafts);
  return { settlementId, date, entries, aggregates: aggregateLedger(entries) };
}
