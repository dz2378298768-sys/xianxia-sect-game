import type { GameDate } from '@/domain/reform/types';
import type { EventLedgerState } from '@/types/ledger';
import type { LedgerEventChoice, LedgerPendingEvent } from '@/types/settlement';

/**
 * 事件账本队列（批次 A）。与旧 GameEvent 待处理队列分离，独立维护稳定 ID 与状态。
 * 纯函数：所有操作返回新状态，便于读档往返测试；不读写 store。
 */

export function createEventLedger(): EventLedgerState {
  return { events: [], seenIds: [] };
}

/** 事件指纹由模板、日期与目标组成，读档后重放不会产生第二个事件。 */
export function eventFingerprint(
  templateId: string,
  date: GameDate,
  targetIds: string[],
): string {
  return `evt:${templateId}:${date.year}-${date.month}:${[...targetIds].sort().join(',')}`;
}

export interface EnqueueEventInput {
  id: string;
  templateId: string;
  date: GameDate;
  expiresAt?: GameDate;
  targetIds: string[];
  choices: LedgerEventChoice[];
  /** 若提供指纹，按指纹去重；否则用 id 去重。 */
  fingerprint?: string;
}

export interface EnqueueResult {
  ledger: EventLedgerState;
  added: boolean;
}

/** 入队；同一指纹或 ID 已存在则跳过，保证刷新/读档不重复触发。 */
export function enqueueEvent(ledger: EventLedgerState, input: EnqueueEventInput): EnqueueResult {
  const key = input.fingerprint ?? input.id;
  if (ledger.seenIds.includes(key)) return { ledger, added: false };
  const event: LedgerPendingEvent = {
    id: input.id,
    templateId: input.templateId,
    createdAt: input.date,
    expiresAt: input.expiresAt,
    status: 'pending',
    targetIds: input.targetIds,
    choices: input.choices,
  };
  return {
    added: true,
    ledger: {
      events: [...ledger.events, event],
      seenIds: [...ledger.seenIds, key],
    },
  };
}

/** 处理事件：记录所选选项与结果文本（结果为事实引用而非仅文案）。 */
export function resolveEvent(
  ledger: EventLedgerState,
  eventId: string,
  choiceId: string,
  resultRefs: string[] = [],
): EventLedgerState {
  return {
    ...ledger,
    events: ledger.events.map(event => {
      if (event.id !== eventId || event.status !== 'pending') return event;
      const choice = event.choices.find(c => c.id === choiceId);
      return {
        ...event,
        status: 'resolved' as const,
        resolution: JSON.stringify({ choiceId, label: choice?.label ?? choiceId, resultRefs }),
      };
    }),
  };
}

/** 过期：超过 expiresAt（按月比较）且仍 pending 的事件标记为 expired。 */
export function expireEvents(ledger: EventLedgerState, now: GameDate): EventLedgerState {
  const after = now.year * 12 + now.month;
  return {
    ...ledger,
    events: ledger.events.map(event => {
      if (event.status !== 'pending' || !event.expiresAt) return event;
      const due = event.expiresAt.year * 12 + event.expiresAt.month;
      return after > due ? { ...event, status: 'expired' as const } : event;
    }),
  };
}

export function pendingEvents(ledger: EventLedgerState): LedgerPendingEvent[] {
  return ledger.events.filter(e => e.status === 'pending');
}

/** 校验读档数据，损坏则返回空账本而非抛错。 */
export function validEventLedger(value: unknown): value is EventLedgerState {
  if (!value || typeof value !== 'object') return false;
  const ledger = value as EventLedgerState;
  if (!Array.isArray(ledger.events) || !Array.isArray(ledger.seenIds)) return false;
  if (!ledger.seenIds.every(id => typeof id === 'string')) return false;
  return ledger.events.every(e =>
    e && typeof e.id === 'string'
    && typeof e.templateId === 'string'
    && (e.status === 'pending' || e.status === 'resolved' || e.status === 'expired')
    && Array.isArray(e.targetIds)
    && Array.isArray(e.choices));
}

/** 从旧账本/缺失数据规整出可用状态，供读档兜底。 */
export function normalizeEventLedger(value: unknown): EventLedgerState {
  return validEventLedger(value) ? value : createEventLedger();
}

export type { LedgerPendingEvent as LedgerEvent, LedgerEventChoice };
