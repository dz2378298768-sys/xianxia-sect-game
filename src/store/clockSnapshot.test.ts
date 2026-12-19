import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  useClockStore,
  validClockSnapshot,
  DAY_DURATION_MS,
  MONTH_DURATION_MS,
  WORLD_TICK_INTERVAL_MS,
} from './clockStore';
import { saveToSlot, loadFromSlot } from '@/utils/saveSlots';
import { useGameStore } from './gameStore';

function makeStorage(): Storage {
  const data = new Map<string, string>();
  return {
    getItem: k => data.get(k) ?? null,
    setItem: (k, v) => { data.set(k, v); },
    removeItem: k => { data.delete(k); },
    clear: () => data.clear(),
    key: i => Array.from(data.keys())[i] ?? null,
    get length() { return data.size; },
  };
}

const makeState = (): Parameters<typeof saveToSlot>[1] => ({
  year: 1, month: 12, sectName: '测试宗', sectLevel: 'founding',
  reputation: 0, spiritStones: 100, disciples: [], buildings: [],
});

describe('clockSnapshot - 校验', () => {
  it('合法快照通过校验', () => {
    expect(validClockSnapshot({ speed: 2, paused: false, monthElapsed: 29 * DAY_DURATION_MS, tickElapsed: 2500 })).toBe(true);
  });

  it('越界与畸形快照被拒绝', () => {
    expect(validClockSnapshot({ speed: 3, paused: false, monthElapsed: 0, tickElapsed: 0 })).toBe(false);
    expect(validClockSnapshot({ speed: 1, paused: false, monthElapsed: MONTH_DURATION_MS, tickElapsed: 0 })).toBe(false);
    expect(validClockSnapshot({ speed: 1, paused: false, monthElapsed: -1, tickElapsed: 0 })).toBe(false);
    expect(validClockSnapshot({ speed: 1, paused: false, monthElapsed: 0, tickElapsed: WORLD_TICK_INTERVAL_MS })).toBe(false);
    expect(validClockSnapshot({ speed: 1, paused: 'no', monthElapsed: 0, tickElapsed: 0 })).toBe(false);
    expect(validClockSnapshot(null)).toBe(false);
    expect(validClockSnapshot(undefined)).toBe(false);
  });
});

describe('clockSnapshot - 恢复行为', () => {
  beforeEach(() => { useClockStore.getState().reset(); });

  it('恢复到快照精确时点，并强制暂停等待玩家继续', () => {
    const at = { speed: 4 as const, paused: false, monthElapsed: 29 * DAY_DURATION_MS + 500, tickElapsed: 3500 };
    useClockStore.getState().restoreSnapshot(at);
    const s = useClockStore.getState();
    expect(s.speed).toBe(4);
    expect(s.monthElapsed).toBe(at.monthElapsed);
    expect(s.tickElapsed).toBe(at.tickElapsed);
    expect(s.paused).toBe(true);
  });

  it('损坏或旧档缺快照时退回月初相位并暂停', () => {
    useClockStore.getState().restoreSnapshot(undefined);
    const s = useClockStore.getState();
    expect(s.paused).toBe(true);
    expect(s.monthElapsed).toBe(0);
    expect(s.tickElapsed).toBe(2500);
    expect(validClockSnapshot({ speed: s.speed, paused: s.paused, monthElapsed: s.monthElapsed, tickElapsed: s.tickElapsed })).toBe(true);
  });

  it('读档后 advance 不推进时间，手动恢复后继续按原相位结算', () => {
    useClockStore.getState().restoreSnapshot({ speed: 2, paused: false, monthElapsed: 0, tickElapsed: 0 });
    // 读档后强制暂停：即使有 dt 也不推进
    expect(useClockStore.getState().advance(5000)).toEqual({ months: 0, worldTicks: 0 });
    // 玩家点继续后，按恢复的倍速与相位推进
    useClockStore.getState().setPaused(false);
    const r = useClockStore.getState().advance(5000);
    expect(r.worldTicks).toBeGreaterThanOrEqual(1);
  });
});

describe('clockSnapshot - 存档往返', () => {
  let storage: Storage;
  beforeEach(() => { storage = makeStorage(); useClockStore.getState().reset(); });

  it('第29日发薪后存档：日内进度随槽位保存，读档续跑落到同一时点', () => {
    // 推进到 1 月 29 日的日内进度
    const day29 = 28 * DAY_DURATION_MS + 400;
    useClockStore.setState({ speed: 1, monthElapsed: day29, tickElapsed: 3200, paused: false });
    const before = useClockStore.getState().getSnapshot();

    saveToSlot(0, makeState(), storage, before);
    const loaded = loadFromSlot(0, storage);
    expect(loaded.ok).toBe(true);
    if (!loaded.ok) return;
    expect(validClockSnapshot(loaded.clockSnapshot)).toBe(true);
    expect(loaded.clockSnapshot).toEqual(before);

    // 模拟中途继续跑了很久，再读档
    useClockStore.setState({ monthElapsed: 0, tickElapsed: 0, paused: false });
    useClockStore.getState().restoreSnapshot(loaded.clockSnapshot);
    const restored = useClockStore.getState();
    expect(restored.monthElapsed).toBe(day29);
    expect(restored.tickElapsed).toBe(3200);
    expect(restored.speed).toBe(1);
    expect(restored.paused).toBe(true);
  });

  it('重复读档落到同一时点，不会累积进度或重复结算', () => {
    const snap = { speed: 2 as const, paused: false, monthElapsed: 15 * DAY_DURATION_MS, tickElapsed: 1000 };
    saveToSlot(1, makeState(), storage, snap);
    const first = loadFromSlot(1, storage);
    if (!first.ok) throw new Error('存档应可读取');
    useClockStore.getState().restoreSnapshot(first.clockSnapshot);
    const a = useClockStore.getState().getSnapshot();
    useClockStore.getState().restoreSnapshot(first.clockSnapshot);
    const b = useClockStore.getState().getSnapshot();
    expect(b).toEqual(a);
  });

  it('旧档没有时钟快照时读档仍成功，时钟退回月初并暂停', () => {
    saveToSlot(2, makeState(), storage); // 不传 clockSnapshot 模拟旧档
    const loaded = loadFromSlot(2, storage);
    expect(loaded.ok).toBe(true);
    if (!loaded.ok) return;
    expect(loaded.clockSnapshot).toBeUndefined();
    useClockStore.getState().restoreSnapshot(loaded.clockSnapshot);
    expect(useClockStore.getState().paused).toBe(true);
    expect(useClockStore.getState().monthElapsed).toBe(0);
  });
});

describe('clockSnapshot - gameStore 端到端', () => {
  it('手动槽保存日内进度，读档恢复时点且暂停，重复读档不重复结算', () => {
    const data = new Map<string, string>();
    const storage = {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => { data.set(k, v); },
      removeItem: (k: string) => { data.delete(k); },
    };
    vi.stubGlobal('window', { localStorage: storage });
    vi.stubGlobal('localStorage', storage);
    try {
      const game = useGameStore.getState();
      game.newGame('月中存档宗');
      useClockStore.getState().reset();
      const day29 = 28 * DAY_DURATION_MS + 700;
      useClockStore.setState({ speed: 2, monthElapsed: day29, tickElapsed: 2800, paused: false });

      game.saveToSlot(0);
      // 存档后继续跑了一整段，日内进度已变
      useClockStore.setState({ monthElapsed: 0, tickElapsed: 0, paused: false });

      expect(useGameStore.getState().loadFromSlot(0)).toBe(true);
      let s = useClockStore.getState();
      expect(s.monthElapsed).toBe(day29);
      expect(s.tickElapsed).toBe(2800);
      expect(s.speed).toBe(2);
      expect(s.paused).toBe(true);
      expect(useGameStore.getState().sectName).toBe('月中存档宗');

      // 重复读档落到同一时点
      useGameStore.getState().loadFromSlot(0);
      s = useClockStore.getState();
      expect(s.monthElapsed).toBe(day29);
      expect(s.tickElapsed).toBe(2800);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('新档把时钟重置到月初，不继承上一局进度', () => {
    useClockStore.setState({ speed: 4, monthElapsed: 20 * DAY_DURATION_MS, tickElapsed: 4000, paused: true });
    useGameStore.getState().newGame('全新开局');
    const s = useClockStore.getState();
    expect(s.monthElapsed).toBe(0);
    expect(s.speed).toBe(1);
    expect(s.paused).toBe(false);
  });
});
