import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { useGameStore } from './gameStore';
import { useReformStore } from './reformStore';
import { useClockStore } from './clockStore';
import { GAME_EVENT_MAP } from '@/data/events';

/**
 * 存档往返一致性（往返两次必须稳定）
 *
 * 走的是玩家真实链路：saveToSlot 动作 → localStorage → loadFromSlot 动作（含改革层与时钟层恢复），
 * 而不是手搓 setState。重点验证两件事：
 *   1) 存了再读，关键数据不许少（弟子/建筑/改革角色/财库/日期）；
 *   2) 连续「读→再存→再读」两轮之后，数据必须完全稳定 —— 任何一轮掉一点，多读几次就崩。
 */

function makeRng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}
type Rng = () => number;
const pick = <T,>(rng: Rng, list: readonly T[]): T | undefined =>
  list.length === 0 ? undefined : list[Math.floor(rng() * list.length) % list.length];

function fakeStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() { return map.size; },
    clear: () => map.clear(),
    getItem: (k: string) => map.get(k) ?? null,
    key: (i: number) => Array.from(map.keys())[i] ?? null,
    removeItem: (k: string) => { map.delete(k); },
    setItem: (k: string, v: string) => { map.set(k, v); },
  } as Storage;
}

/** 关键数据指纹：数值取整避免浮点尾差，集合排序保证可比 */
function fingerprint() {
  const s = useGameStore.getState();
  const r = useReformStore.getState();
  const characters = (r.organization?.characters ?? {}) as Record<string, { identity?: string; status?: string; realm?: string }>;
  return {
    year: s.year,
    month: s.month,
    spiritStones: Math.round(s.spiritStones),
    reputation: Math.round(s.reputation),
    karma: Math.round(s.karma),
    disciples: s.disciples.length,
    buildings: s.buildings.length,
    books: s.libraryBooks.length,
    notifications: s.notifications.length,
    discipleIds: s.disciples.map(d => d.id).sort(),
    buildingIds: s.buildings.map(b => b.id).sort(),
    identities: s.disciples.map(d => `${d.id}:${d.identity ?? '-'}`).sort(),
    statuses: s.disciples.map(d => `${d.id}:${d.status}`).sort(),
    characters: Object.keys(characters).sort(),
    characterIdentities: Object.entries(characters)
      .map(([id, c]) => `${id}:${c.identity ?? '-'}/${c.status ?? '-'}`)
      .sort(),
  };
}

describe('存档往返：连读两次必须稳定', () => {
  const originalWindow = (globalThis as { window?: unknown }).window;
  afterEach(() => {
    (globalThis as { window?: unknown }).window = originalWindow;
  });

  beforeEach(() => {
    (globalThis as { window?: unknown }).window = { localStorage: fakeStorage() };
  });

  it('存 → 读 → 再存 → 再读，关键数据零丢失、零漂移', () => {
    const rng = makeRng(31415);
    Math.random = makeRng(31415);
    useGameStore.getState().newGame('往返宗');
    useReformStore.getState().resetForNewGame();
    useClockStore.getState().reset();

    // 先真实地玩 30 个月，攒出弟子、殿宇、事件与改革角色
    for (let i = 0; i < 30; i++) {
      const s = useGameStore.getState();
      for (const pending of [...s.pendingEvents]) {
        const choice = pick(rng, GAME_EVENT_MAP[pending.eventId]?.choices ?? []);
        if (choice) s.resolveEvent(pending.eventId, choice.id);
        useGameStore.getState().closeEvent();
      }
      if (useGameStore.getState().choiceEvent) useGameStore.getState().resolveChoiceEvent(Math.floor(rng() * 3));
      if (rng() < 0.4) {
        const { candidates } = useGameStore.getState().recruitDisciple();
        const c = pick(rng, candidates);
        if (c) useGameStore.getState().recruitConfirmDisciple(c);
      }
      useGameStore.getState().nextMonth();
      useGameStore.setState({ reportView: null, showReport: false, activeEventId: null, choiceEvent: null, pendingEncounters: [] } as never);
    }

    const before = fingerprint();

    // 第一次往返
    useGameStore.getState().saveToSlot(0);
    useGameStore.getState().newGame('别宗');
    useReformStore.getState().resetForNewGame();
    const loadedOnce = useGameStore.getState().loadFromSlot(0);
    expect(loadedOnce).toBe(true);
    const afterFirst = fingerprint();

    // 第二次往返（读完立刻再存再读）
    useGameStore.getState().saveToSlot(1);
    useGameStore.getState().newGame('又一宗');
    useReformStore.getState().resetForNewGame();
    const loadedTwice = useGameStore.getState().loadFromSlot(1);
    expect(loadedTwice).toBe(true);
    const afterSecond = fingerprint();

    // 1) 第一次读取不得丢数据
    expect(afterFirst.year).toBe(before.year);
    expect(afterFirst.month).toBe(before.month);
    expect(afterFirst.spiritStones).toBe(before.spiritStones);
    expect(afterFirst.reputation).toBe(before.reputation);
    expect(afterFirst.discipleIds).toEqual(before.discipleIds);
    expect(afterFirst.buildingIds).toEqual(before.buildingIds);
    expect(afterFirst.identities).toEqual(before.identities);
    expect(afterFirst.characterIdentities).toEqual(before.characterIdentities);

    // 2) 第二轮读取必须与第一轮完全一致（序列化不许有损耗）
    expect(afterSecond).toEqual(afterFirst);

    // 3) 读档后游戏必须还能正常推进一个月
    const { year, month } = useGameStore.getState();
    useGameStore.getState().nextMonth();
    const advanced = useGameStore.getState();
    expect(advanced.year > year || advanced.month !== month).toBe(true);
    expect(Number.isFinite(advanced.spiritStones)).toBe(true);
  });

  it('读档后弟子属性仍然健康（无 NaN、年龄整数、满意度在区间内）', () => {
    const rng = makeRng(271828);
    Math.random = makeRng(271828);
    useGameStore.getState().newGame('健康宗');
    useReformStore.getState().resetForNewGame();
    useClockStore.getState().reset();
    for (let i = 0; i < 24; i++) {
      if (rng() < 0.5) {
        const { candidates } = useGameStore.getState().recruitDisciple();
        const c = pick(rng, candidates);
        if (c) useGameStore.getState().recruitConfirmDisciple(c);
      }
      useGameStore.getState().nextMonth();
      useGameStore.setState({ reportView: null, showReport: false, activeEventId: null, choiceEvent: null, pendingEncounters: [] } as never);
    }

    useGameStore.getState().saveToSlot(2);
    useGameStore.getState().newGame('又别宗');
    useReformStore.getState().resetForNewGame();
    expect(useGameStore.getState().loadFromSlot(2)).toBe(true);

    const disciples = useGameStore.getState().disciples;
    expect(disciples.length).toBeGreaterThan(0);
    for (const d of disciples) {
      expect(Number.isFinite(d.age)).toBe(true);
      expect(d.age).toBeGreaterThanOrEqual(0);
      // 年龄按年存储、每月 +1/12，所以允许小数；但不许漂成 26.333333333333286 这种脏尾，
      // 必须是「整月数」意义上的值（否则寿终判定会提前/延后一个月）。
      expect(Math.abs(d.age * 12 - Math.round(d.age * 12))).toBeLessThan(1e-6);
      expect(Number.isFinite(d.satisfaction)).toBe(true);
      expect(d.satisfaction).toBeGreaterThanOrEqual(0);
      expect(d.satisfaction).toBeLessThanOrEqual(100);
      expect(Number.isFinite(d.attack)).toBe(true);
      expect(Number.isFinite(d.maxHp)).toBe(true);
    }
  });
});
