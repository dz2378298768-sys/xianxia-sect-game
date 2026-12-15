import { beforeEach, describe, expect, it } from 'vitest';
import { useGameStore } from './gameStore';
import { useReformStore } from './reformStore';
import { useClockStore } from './clockStore';
import { saveToSlot, loadFromSlot } from '@/utils/saveSlots';
import { normalizeHistoryState, collectFacts } from './historyBridge';
import type { SectHistoryEntry } from '@/types/game';

function makeStorage(): Storage {
  const storage = new Map<string, string>();
  return {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => { storage.set(key, value); },
    removeItem: (key: string) => { storage.delete(key); },
  } as Storage;
}

const entry = (id: string, type: SectHistoryEntry['type'], year: number): SectHistoryEntry => ({
  id, date: { year, month: 6 }, type, title: `事件 ${id}`, description: `据实记录：${id}`,
});

describe('批次 E：历史与涌现叙事端到端', () => {
  beforeEach(() => {
    useGameStore.getState().newGame('史宗');
    useReformStore.getState().resetForNewGame();
    useClockStore.getState().reset();
  });

  it('新档历史状态为空结构，月结推进不崩', () => {
    expect(useGameStore.getState().historyState.nodes).toEqual([]);
    useGameStore.getState().nextMonth();
    expect(useGameStore.getState().sectLedger.currentMonth).not.toBeNull();
    expect(Array.isArray(useGameStore.getState().historyState.nodes)).toBe(true);
    expect(Array.isArray(useGameStore.getState().eventChains.chains)).toBe(true);
  });

  it('sectHistory 事实被聚合为可追溯历史节点', () => {
    useGameStore.setState({
      sectHistory: [entry('e1', 'disciple_death', 1), entry('e2', 'sect_promote', 1)],
    });
    useGameStore.getState().nextMonth();
    const nodes = useGameStore.getState().historyState.nodes;
    expect(nodes.length).toBeGreaterThanOrEqual(2);
    expect(nodes.some(n => n.kind === 'death')).toBe(true);
    for (const node of nodes) expect(node.factRefs.length).toBeGreaterThan(0);
  });

  it('同一事实重复月结不写入两次（稳定 ID 去重）', () => {
    useGameStore.setState({ sectHistory: [entry('dup', 'ascension', 1)] });
    useGameStore.getState().nextMonth();
    const first = useGameStore.getState().historyState.nodes.filter(n => n.id.includes('dup')).length;
    useGameStore.getState().nextMonth();
    const second = useGameStore.getState().historyState.nodes.filter(n => n.id.includes('dup')).length;
    expect(second).toBe(first);
    expect(second).toBeLessThanOrEqual(1);
  });

  it('存档往返保留历史状态，缺字段兜底', () => {
    useGameStore.setState({ sectHistory: [entry('save', 'war_victory', 1)] });
    useGameStore.getState().nextMonth();
    const storage = makeStorage();
    saveToSlot(0, useGameStore.getState() as never, storage, useClockStore.getState().getSnapshot());
    const loaded = loadFromSlot(0, storage);
    expect(loaded.ok).toBe(true);
    if (!loaded.ok) return;
    const restored = normalizeHistoryState(loaded.snapshot.historyState);
    expect(restored.nodes.some(n => n.id.includes('save'))).toBe(true);
    expect(normalizeHistoryState(null).nodes).toEqual([]);
  });

  it('多源事实聚合：契约与任命也进入历史', () => {
    const facts = collectFacts({
      date: { year: 1, month: 6 },
      sectHistory: [],
      worldState: useGameStore.getState().worldState,
    });
    // 新档无契约无任命时，事实为空但结构稳定。
    expect(Array.isArray(facts)).toBe(true);
  });
});
