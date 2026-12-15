import type { GameDate } from '@/domain/reform/types';
import type { LedgerAggregate, LedgerEntry } from '@/types/ledger';

export interface GameDayDate extends GameDate {
  day: number;
}

/** 日运行批次：一天最多提交一次，批次 ID 由版本、日期和固定种子决定。 */
export interface DayRunBatch {
  id: string;
  date: GameDayDate;
  seed: number;
  status: 'planned' | 'running' | 'committed' | 'skipped';
}

/** 存档中的幂等游标。只保存稳定批次 ID，不保存函数或组件临时状态。 */
export interface SettlementGuardState {
  lastDayBatchId?: string;
  lastSettlementId?: string;
  committedBatches?: string[];
}

export interface SettlementEffect {
  kind: string;
  targetId?: string;
  amount?: number;
  note: string;
}

export interface LedgerEventChoice {
  id: string;
  label: string;
  hint?: string;
  effectRefs?: string[];
}

/** 批次 A 使用的事件账本状态；与旧 GameEvent 的待处理队列分离。 */
export interface LedgerPendingEvent {
  id: string;
  templateId: string;
  createdAt: GameDate;
  expiresAt?: GameDate;
  status: 'pending' | 'resolved' | 'expired';
  targetIds: string[];
  choices: LedgerEventChoice[];
  resolution?: string;
}

/** 事件状态中文名——UI 展示唯一来源，避免 pending/resolved 等英文直显。 */
export const LedgerEventStatusNames: Record<LedgerPendingEvent['status'], string> = {
  pending: '待处理',
  resolved: '已决',
  expired: '已过期',
};

/** 月结上下文的类型边界。事实读取和副作用提交都通过 settlementId 绑定。 */
export interface MonthlySettlementContext {
  saveFormatVersion: number;
  date: GameDate;
  randomSeed: number;
  dayBatches: DayRunBatch[];
  facts: Record<string, unknown>;
  effects: SettlementEffect[];
  ledgerEntries: LedgerEntry[];
  pendingEvents: LedgerPendingEvent[];
  settlementId: string;
}

export interface MonthlySettlementSummary {
  settlementId: string;
  date: GameDate;
  entries: number;
  aggregates: LedgerAggregate[];
  effectCount: number;
  pendingEventCount: number;
}
