import type { GameDate } from '@/domain/reform/types';
import type { DayRunBatch, GameDayDate, SettlementGuardState } from '@/types/settlement';

const MAX_REMEMBERED_BATCHES = 64;
const pad = (value: number) => String(value).padStart(2, '0');

export interface MonthlySettlementIdentityInput {
  saveFormatVersion: number;
  date: GameDate;
  seed: number;
  sequence?: number;
}

export interface DayRunIdentityInput {
  saveFormatVersion: number;
  date: GameDayDate;
  seed: number;
  sequence?: number;
}

/**
 * 月结 ID 由存档版本、结算月份和序号组成。种子只用于复现过程，不进入 ID，
 * 否则结算后种子变化会让同一个旧批次被误判成新批次。
 */
export function makeMonthlySettlementId(input: MonthlySettlementIdentityInput): string {
  return `month:v${input.saveFormatVersion}:${input.date.year}-${pad(input.date.month)}:${input.sequence ?? 0}`;
}

/** 日运行 ID 与月结 ID 使用同一套规则，便于存档后逐批核对。 */
export function makeDayRunBatchId(input: DayRunIdentityInput): string {
  return `day:v${input.saveFormatVersion}:${input.date.year}-${pad(input.date.month)}-${pad(input.date.day)}:${input.sequence ?? 0}`;
}

export function createEmptySettlementGuard(): SettlementGuardState {
  return {};
}

export function validSettlementGuard(value: unknown): value is SettlementGuardState {
  if (!value || typeof value !== 'object') return false;
  const guard = value as SettlementGuardState;
  if (guard.lastDayBatchId !== undefined && typeof guard.lastDayBatchId !== 'string') return false;
  if (guard.lastSettlementId !== undefined && typeof guard.lastSettlementId !== 'string') return false;
  return guard.committedBatches === undefined
    || (Array.isArray(guard.committedBatches) && guard.committedBatches.every(id => typeof id === 'string'));
}

function rememberBatch(guard: SettlementGuardState, id: string): SettlementGuardState {
  const committed = [...(guard.committedBatches ?? []), id];
  return { ...guard, committedBatches: committed.slice(-MAX_REMEMBERED_BATCHES) };
}

export interface SettlementDecision {
  allowed: boolean;
  id: string;
  guard: SettlementGuardState;
}

/** 月结开闸：同一 settlementId 只允许提交一次。 */
export function beginMonthlySettlement(
  guard: SettlementGuardState,
  input: MonthlySettlementIdentityInput,
): SettlementDecision {
  const id = makeMonthlySettlementId(input);
  const committed = guard.committedBatches ?? [];
  if (guard.lastSettlementId === id || committed.includes(id)) {
    return { allowed: false, id, guard };
  }
  return { allowed: true, id, guard: { ...rememberBatch(guard, id), lastSettlementId: id } };
}

/** 日批次开闸：防止日终发薪、到期交易确认和月报汇总被重复执行。 */
export function beginDayRunBatch(
  guard: SettlementGuardState,
  input: DayRunIdentityInput,
): SettlementDecision & { batch: DayRunBatch } {
  const id = makeDayRunBatchId(input);
  const batch: DayRunBatch = { id, date: input.date, seed: input.seed, status: 'planned' };
  const committed = guard.committedBatches ?? [];
  if (guard.lastDayBatchId === id || committed.includes(id)) {
    return { allowed: false, id, guard, batch: { ...batch, status: 'skipped' } };
  }
  return {
    allowed: true,
    id,
    guard: { ...rememberBatch(guard, id), lastDayBatchId: id },
    batch: { ...batch, status: 'running' },
  };
}

export function commitDayRunBatch(batch: DayRunBatch): DayRunBatch {
  return { ...batch, status: 'committed' };
}
