import { beforeEach, describe, expect, it } from 'vitest';
import { useGameStore } from './gameStore';
import { useReformStore } from './reformStore';
import { useClockStore } from './clockStore';
import { CURRENT_SAVE_FORMAT_VERSION, loadFromSlot, saveToSlot } from '@/utils/saveSlots';

describe('月结批次幂等与存档', () => {
  beforeEach(() => {
    useGameStore.getState().newGame('幂等宗');
    useReformStore.getState().resetForNewGame();
    useClockStore.getState().reset();
  });

  it('同一月结上下文重复触发不会再次推进日期或改写账本游标', () => {
    const before = useGameStore.getState();
    useGameStore.getState().nextMonth();
    const afterFirst = useGameStore.getState();
    expect(afterFirst.month).not.toBe(before.month);
    expect(afterFirst.settlementGuard.lastSettlementId).toBeTruthy();

    // 模拟旧时点被重放：日期回退但幂等游标仍在，月结必须拒绝执行。
    useGameStore.setState({ year: before.year, month: before.month });
    const reportBefore = afterFirst.monthlyReport;
    useGameStore.getState().nextMonth();
    const afterReplay = useGameStore.getState();
    expect(afterReplay.month).toBe(before.month);
    expect(afterReplay.monthlyReport).toBe(reportBefore);
    expect(afterReplay.settlementGuard.lastSettlementId).toBe(afterFirst.settlementGuard.lastSettlementId);
  });

  it('存档版本升级后保存并读档保留幂等游标', () => {
    expect(CURRENT_SAVE_FORMAT_VERSION).toBe(2);
    useGameStore.getState().nextMonth();
    const guard = useGameStore.getState().settlementGuard;
    const storage = new Map<string, string>();
    const fakeStorage = {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => { storage.set(key, value); },
      removeItem: (key: string) => { storage.delete(key); },
    } as Storage;

    saveToSlot(0, useGameStore.getState() as never, fakeStorage, useClockStore.getState().getSnapshot());
    useGameStore.getState().newGame('另一宗');
    expect(useGameStore.getState().settlementGuard).toEqual({});

    const loaded = loadFromSlot(0, fakeStorage);
    expect(loaded.ok).toBe(true);
    if (loaded.ok) useGameStore.setState({ settlementGuard: loaded.snapshot.settlementGuard });
    expect(useGameStore.getState().settlementGuard).toEqual(guard);
  });
});
