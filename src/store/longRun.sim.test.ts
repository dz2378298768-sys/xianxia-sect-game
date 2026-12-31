import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { useGameStore } from './gameStore';
import { useReformStore } from './reformStore';
import { GAME_EVENT_MAP } from '@/data/events';
import { MONTH_DURATION_MS, DAY_DURATION_MS, WORLD_TICK_INTERVAL_MS, WORLD_TICKS_PER_MONTH } from './clockStore';
import { getMaintenanceCostByLevel } from '@/utils/gameLogic';
import { buildingName } from '@/domain/buildingLookup';

/** 确定性伪随机，避免长跑测试抖动 */
function makeRng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

const originalRandom = Math.random;

function summarizeEconomy(report: ReturnType<typeof useGameStore.getState>['monthlyReport']) {
  if (!report) return '无月报';
  const income = report.spiritStoneIncome.reduce((sum, item) => sum + item.amount, 0);
  const expense = report.spiritStoneExpense.reduce((sum, item) => sum + item.amount, 0);
  const topIncome = [...report.spiritStoneIncome].sort((a, b) => b.amount - a.amount).slice(0, 4).map(item => `${item.source}:${item.amount}`).join('|');
  const topExpense = [...report.spiritStoneExpense].sort((a, b) => b.amount - a.amount).slice(0, 4).map(item => `${item.source}:${item.amount}`).join('|');
  return `收入=${income} 支出=${expense} 净额=${income - expense} 收入明细=${topIncome} 支出明细=${topExpense}`;
}

/**
 * 长跑回归（36 个游戏月）：
 * 不做建造/升阶等主动操作，只模拟「处理弹窗 + 卖掉多余灵草」的最低限度操作，
 * 用于发现资源变负、NaN、日期倒退、待处理事件堆积等系统性问题。
 */
describe('长跑回归：36 个月', () => {
  beforeEach(() => {
    Math.random = makeRng(20261112);
  });
  afterEach(() => {
    Math.random = originalRandom;
  });

  it('资源与日期不出现异常，待处理事件不堆积', () => {
    useGameStore.getState().newGame('长跑测试宗');

    const rows: {
      year: number; month: number; stones: number; delta: number;
      disciples: number; pending: number;
    }[] = [];
    let prevAbs = 0;

    for (let i = 0; i < 36; i++) {
      // 处理待处理事件：选第一个选项，买不起则留给月初自动结算
      for (const pending of [...useGameStore.getState().pendingEvents]) {
        const cfg = GAME_EVENT_MAP[pending.eventId];
        const choice = cfg?.choices[0];
        if (cfg && choice) useGameStore.getState().resolveEvent(pending.eventId, choice.id);
        useGameStore.getState().closeEvent();
      }

      const spiritBefore = useGameStore.getState().spiritStones;
      useGameStore.getState().nextMonth();

      // 玩家最低限度操作：卖掉超出 20 的灵草
      for (let sold = 0; sold < 20; sold++) {
        if (useGameStore.getState().herbInventory <= 20) break;
        if (!useGameStore.getState().sellShopItem('material:herb').success) break;
      }

      // 模拟实时的世界事件节拍（一月 6 次）
      for (let tick = 0; tick < WORLD_TICKS_PER_MONTH; tick++) {
        useGameStore.getState().tickWorldEvents();
      }
      const after = useGameStore.getState();

      const abs = after.year * 12 + after.month;
      expect(abs).toBeGreaterThan(prevAbs);
      prevAbs = abs;

      expect(Number.isFinite(after.spiritStones)).toBe(true);
      expect(Number.isFinite(after.reputation)).toBe(true);
      expect(after.reputation).toBeGreaterThanOrEqual(0);
      expect(after.herbInventory).toBeGreaterThanOrEqual(0);
      expect(after.ironInventory).toBeGreaterThanOrEqual(0);
      expect(after.paperInventory).toBeGreaterThanOrEqual(0);
      expect(after.eventHistory.length).toBeLessThanOrEqual(200);
      expect(after.pendingEvents.length).toBeLessThanOrEqual(3);

      rows.push({
        year: after.year,
        month: after.month,
        stones: after.spiritStones,
        delta: after.spiritStones - spiritBefore,
        disciples: after.disciples.length,
        pending: after.pendingEvents.length,
      });

      // 清掉阻塞型弹窗，模拟玩家关闭
      useGameStore.setState({
        reportView: null,
        activeEventId: null,
        choiceEvent: null,
        pendingEncounters: [],
      });


    }

    // 存档健康度：事件历史有记录，弟子规模没有被异常清空
    const final = useGameStore.getState();
    expect(rows.length).toBeGreaterThanOrEqual(12);
    expect(final.disciples.length).toBeGreaterThan(0);

    // 保留经济曲线摘要，便于后续调平衡时对比
    const pick = (i: number) => rows[i] && `Y${rows[i].year}M${rows[i].month} 灵石${rows[i].stones}`;
    console.log(`[长跑] ${pick(11)} | ${pick(23)} | ${pick(rows.length - 1)}`);
  });
});

describe('完整主游戏联动：1200 个月', () => {
  beforeEach(() => {
    Math.random = makeRng(12001214);
  });
  afterEach(() => {
    Math.random = originalRandom;
  });

  it('月结、世界势力、资源、历史与事件链可以连续推进 1200 个月', () => {
    useGameStore.getState().newGame('千月联动测试宗');
    let previousAbsoluteMonth = 1 * 12 + 1;
    let worldActionCount = 0;
    let historyCount = 0;
    let minSpiritStones = Number.POSITIVE_INFINITY;

    for (let index = 0; index < 1200; index += 1) {
      // 用默认选项清理待处理事件，模拟玩家持续处理月度提示而不是让弹窗阻塞时钟。
      for (const pending of [...useGameStore.getState().pendingEvents]) {
        const config = GAME_EVENT_MAP[pending.eventId];
        const choice = config?.choices[0];
        if (config && choice) useGameStore.getState().resolveEvent(pending.eventId, choice.id);
        useGameStore.getState().closeEvent();
      }

      const before = useGameStore.getState();
      expect(before.sectCollapsed, `第 ${index + 1} 月前已进入终局：${before.sectCollapseReason}`).toBe(false);
      before.nextMonth();

      // 每月推进世界事件节拍，验证主月结与世界月结确实同时运行。
      for (let tick = 0; tick < WORLD_TICKS_PER_MONTH; tick += 1) {
        useGameStore.getState().tickWorldEvents();
      }

      const after = useGameStore.getState();
      const absoluteMonth = after.year * 12 + after.month;
      expect(absoluteMonth).toBeGreaterThan(previousAbsoluteMonth);
      previousAbsoluteMonth = absoluteMonth;
      if (index === 0 || (index + 1) % 100 === 0 || after.sectCollapsed) {
        const statusCounts = after.disciples.reduce<Record<string, number>>((counts, disciple) => {
          counts[disciple.status] = (counts[disciple.status] ?? 0) + 1;
          return counts;
        }, {});
        const buildingCosts = after.buildings.map(building => `${buildingName(building)}:${getMaintenanceCostByLevel(building.type, building.level)}`).join('|');
        console.log(`[千月诊断] 月${index + 1} 灵石=${after.spiritStones} 连续赤字=${after.monthsConsecutiveNegative} 弟子=${after.disciples.length} 身份=${JSON.stringify(statusCounts)} 建筑=${after.buildings.length} 建筑维护=${buildingCosts} ${summarizeEconomy(after.monthlyReport)} 供养=${JSON.stringify(after.monthlyReport?.food)} 农工=${useReformStore.getState().lastEconomy?.report?.farmWorkers}`);
      }
      expect(after.sectCollapsed, `第 ${index + 1} 月后提前终局：${after.sectCollapseReason}`).toBe(false);
      expect(Number.isFinite(after.spiritStones)).toBe(true);
      expect(Number.isFinite(after.reputation)).toBe(true);
      expect(after.herbInventory).toBeGreaterThanOrEqual(0);
      expect(after.ironInventory).toBeGreaterThanOrEqual(0);
      expect(after.paperInventory).toBeGreaterThanOrEqual(0);
      expect(after.worldState.regions.length).toBeGreaterThan(0);
      expect(after.worldState.powers.length).toBeGreaterThan(0);
      expect(after.sectHistory.length).toBeLessThanOrEqual(200);
      expect(after.eventHistory.length).toBeLessThanOrEqual(200);

      worldActionCount = Math.max(worldActionCount, after.worldState.actions.length);
      historyCount = Math.max(historyCount, after.sectHistory.length);
      minSpiritStones = Math.min(minSpiritStones, after.spiritStones);

      useGameStore.setState({
        reportView: null,
        activeEventId: null,
        choiceEvent: null,
        pendingEncounters: [],
      });
    }

    const final = useGameStore.getState();
    expect(final.year * 12 + final.month).toBe(1 * 12 + 1 + 1200);
    expect(worldActionCount).toBeGreaterThan(0);
    expect(historyCount).toBeGreaterThan(0);
    expect(final.disciples.length).toBeGreaterThan(0);
    // 长局经济红线：1200 月全程最深赤字须在可控范围，防止开局经济休克回归。
    expect(minSpiritStones, '1200 月联动最深赤字不低于 -300').toBeGreaterThanOrEqual(-300);
    expect(final.spiritStones, '1200 月期末灵石为正').toBeGreaterThan(0);
    console.log(`[千月联动] 末期 Y${final.year}M${final.month}，最低灵石 ${minSpiritStones}，期末灵石 ${Math.round(final.spiritStones)}，世界行动 ${worldActionCount}，历史节点 ${historyCount}`);
  });
});

describe('事件节奏参数', () => {
  it('世界事件节拍每 5 日一次，一月共 6 次，事件散布在整月', () => {
    expect(WORLD_TICK_INTERVAL_MS).toBe(DAY_DURATION_MS * 5);
    expect(WORLD_TICKS_PER_MONTH).toBe(6);
    // 节拍必须能整除月长，否则月内节拍数会漂移
    expect(MONTH_DURATION_MS % WORLD_TICK_INTERVAL_MS).toBe(0);
  });
});
