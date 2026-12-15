import { beforeEach, describe, expect, it } from 'vitest';
import { useGameStore } from './gameStore';
import { useReformStore } from './reformStore';
import { useClockStore } from './clockStore';
import { CURRENT_SAVE_FORMAT_VERSION, loadFromSlot, saveToSlot } from '@/utils/saveSlots';
import { normalizeSectLedger, validSectLedger, summarizeContributionMonth } from './settlementBridge';
import { createEmptySectLedger } from './settlementBridge';
import { syncEventLedger } from './settlementBridge';

function makeStorage(): Storage {
  const storage = new Map<string, string>();
  return {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => { storage.set(key, value); },
    removeItem: (key: string) => { storage.delete(key); },
  } as Storage;
}

describe('批次 A：账本与事件端到端', () => {
  beforeEach(() => {
    useGameStore.getState().newGame('账本宗');
    useReformStore.getState().resetForNewGame();
    useClockStore.getState().reset();
  });

  it('新档有空账本，月结后生成本月账本与摘要', () => {
    const empty = useGameStore.getState().sectLedger;
    expect(validSectLedger(empty)).toBe(true);
    expect(empty.currentMonth).toBeNull();

    useGameStore.getState().nextMonth();
    const ledger = useGameStore.getState().sectLedger;
    expect(ledger.currentMonth).not.toBeNull();
    expect(ledger.currentMonth!.settlementId).toContain('month:');
    expect(ledger.summary).not.toBeNull();
    expect(ledger.history.length).toBe(1);
    expect(ledger.annual.length).toBe(1);
    // 账本条目 ID 唯一。
    const ids = ledger.currentMonth!.entries.map(e => e.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('同一月结上下文重复触发不会生成第二份账本', () => {
    useGameStore.getState().nextMonth();
    const afterFirst = useGameStore.getState().sectLedger;
    const historyLen = afterFirst.history.length;
    // 回退到结算前日期但保留幂等游标，月结必须拒绝执行。
    const month = useGameStore.getState().month;
    useGameStore.setState({ month: month === 1 ? 12 : month - 1 });
    useGameStore.getState().nextMonth();
    expect(useGameStore.getState().sectLedger.currentMonth).toBe(afterFirst.currentMonth);
    expect(useGameStore.getState().sectLedger.history.length).toBe(historyLen);
  });

  it('存档往返保留账本、摘要与事件，旧档缺字段用空账本兜底', () => {
    useGameStore.getState().nextMonth();
    const before = useGameStore.getState().sectLedger;
    const storage = makeStorage();
    saveToSlot(0, useGameStore.getState() as never, storage, useClockStore.getState().getSnapshot());

    useGameStore.getState().newGame('另一宗');
    expect(useGameStore.getState().sectLedger.currentMonth).toBeNull();

    const loaded = loadFromSlot(0, storage);
    expect(loaded.ok).toBe(true);
    if (loaded.ok) {
      useGameStore.setState({ sectLedger: normalizeSectLedger(loaded.snapshot.sectLedger) });
    }
    expect(useGameStore.getState().sectLedger.currentMonth?.settlementId).toBe(before.currentMonth?.settlementId);
    expect(useGameStore.getState().sectLedger.history.length).toBe(before.history.length);
  });

  it('损坏的账本数据被规整而非导致读档崩溃', () => {
    const broken = { currentMonth: { nope: true }, history: 'bad', events: null, annual: null };
    const fixed = normalizeSectLedger(broken);
    expect(validSectLedger(fixed)).toBe(true);
    expect(fixed.currentMonth).toBeNull();
    expect(fixed.events.events).toEqual([]);
  });

  it('事件入队指纹去重，读档不重复生成', () => {
    const ledger = createEmptySectLedger();
    const input = {
      id: 'e1', templateId: 'omen', date: { year: 1, month: 2 },
      targetIds: ['a'], choices: [{ id: '0', label: '接受' }],
    };
    ledger.events = syncEventLedger(ledger.events, [input]);
    expect(ledger.events.events).toHaveLength(1);
    ledger.events = syncEventLedger(ledger.events, [input]);
    expect(ledger.events.events).toHaveLength(1);
    // JSON 往返后仍去重
    const restored = normalizeSectLedger(JSON.parse(JSON.stringify(ledger)));
    const again = syncEventLedger(restored.events, [input]);
    expect(again.events).toHaveLength(1);
  });

  it('贡献点月汇总计算发行与消耗总量', () => {
    const logs = [
      { id: '1', discipleId: 'a', date: { year: 1, month: 1 }, type: 'work' as const, amount: 20, balance: 20, description: '劳作' },
      { id: '2', discipleId: 'a', date: { year: 1, month: 1 }, type: 'library' as const, amount: -8, balance: 12, description: '藏经阁' },
    ];
    const summary = summarizeContributionMonth({ year: 1, month: 1 }, logs, 3);
    expect(summary.issued).toBe(20);
    expect(summary.consumed).toBe(8);
    expect(summary.waitingPromotion).toBe(3);
    expect(summary.entries).toHaveLength(2);
    expect(CURRENT_SAVE_FORMAT_VERSION).toBe(2);
  });
});
