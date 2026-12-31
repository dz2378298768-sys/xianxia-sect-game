import { describe, it, expect, afterEach } from 'vitest';
import { useGameStore } from './gameStore';
import { useReformStore } from './reformStore';
import { GAME_EVENT_MAP } from '@/data/events';
import { WORLD_TICKS_PER_MONTH } from './clockStore';
import { normalizeWorldState } from './worldBridge';
import { nextRegionDevCost } from '@/domain/regionDevelopment';

/**
 * 长局验收：1200 游戏月（百年）× 3 固定种子 × 两条路线。
 * - 对照组（baseline）：只做最低限度操作（处理事件、过月、卖掉超 20 的灵草、走完世界节拍），不主动花钱；
 * - 掌柜组（active）：在对照组基础上启用第二优先的三条灵石出口——
 *   每满 12 个月办一次「万宝庆典」级山门大典（1200 灵石）、每季拍卖会志在必得、
 *   富余时拨款兴修山麓驿道/沧浪码头/灵脉三处（留 2000 灵石家底，避免刻意破产）。
 * 验收口径：两组的每一年都不得出现 NaN、负库存、负人口；至少推进到第 60 年；
 * 掌柜组期末灵石必须明显低于同种子对照组（出口真实吃掉冗余灵石），且三条出口都被用到。
 * 曲线与汇总打印到控制台供人工复核。
 */

function makeRng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}
const originalRandom = Math.random;

interface YearRow {
  y: number;
  stones: number;
  net: number;
  rep: number;
  disciples: number;
  named: number;
  satisfaction: number;
  food: number;
  herb: number;
  iron: number;
  paper: number;
  level: string;
  buildings: number;
  negStreak: number;
  collapsed: boolean;
  treaties: number;
  routes: number;
  relationAvg: number;
}

type Mode = 'baseline' | 'active';

interface RunResult {
  seed: number;
  mode: Mode;
  years: number;
  finalStones: number;
  peakStones: number;
  collapsedAt: number | null;
  badValues: string[];
  ceremonies: number;
  auctionsWon: number;
  auctionPaid: number;
  regionsDeveloped: number;
  rows: YearRow[];
}

const SEEDS = [20261112, 777, 20261209];

function runLongGame(seed: number, mode: Mode): RunResult {
  Math.random = makeRng(seed);
  useGameStore.getState().newGame('百年体检宗');
  useReformStore.getState().resetForNewGame(useGameStore.getState().disciples.length);

  const rows: YearRow[] = [];
  let collapsedAt: number | null = null;
  let peakStones = 0;
  let ceremonies = 0;
  let auctionsWon = 0;
  let auctionPaid = 0;
  let regionsDeveloped = 0;
  const badValues: string[] = [];

  for (let year = 1; year <= 100; year++) {
    const stonesAtYearStart = useGameStore.getState().spiritStones;
    for (let m = 0; m < 12; m++) {
      for (const pending of [...useGameStore.getState().pendingEvents]) {
        const cfg = GAME_EVENT_MAP[pending.eventId];
        const choice = cfg?.choices[0];
        if (cfg && choice) useGameStore.getState().resolveEvent(pending.eventId, choice.id);
        useGameStore.getState().closeEvent();
      }
      useGameStore.getState().nextMonth();
      for (let sold = 0; sold < 40; sold++) {
        if (useGameStore.getState().herbInventory <= 20) break;
        if (!useGameStore.getState().sellShopItem('material:herb').success) break;
      }
      if (mode === 'active') {
        // 区域兴修：三处重地优先，逐级拨款（留 2000 灵石家底）。
        // 放在大典/拍卖之前：大典一次 1200、拍卖每季举牌，若先花掉就再难攒到兴修门槛；
        // 先补基建再看庆典与拍卖，三处出口才能在同一百局里都被真实用到。
        for (const regionId of ['home', 'port', 'vein']) {
          const cur = useGameStore.getState();
          const cost = nextRegionDevCost(normalizeWorldState(cur.worldState), regionId);
          if (cost !== null && cur.spiritStones > cost + 2000 && cur.investRegionDevelopment(regionId).ok) regionsDeveloped += 1;
        }
        // 山门大典：冷却好了且手头宽裕就办最高规格（庆典 1200 灵石，12 个月一次）
        if (useGameStore.getState().spiritStones > 3200) {
          if (useGameStore.getState().holdCeremony('jubilee').ok) ceremonies += 1;
        }
        // 万宝拍卖会：每季志在必得（每季仅可落槌一次）
        const monthNow = useGameStore.getState().month;
        if ([1, 4, 7, 10].includes(monthNow) && useGameStore.getState().spiritStones > 2500) {
          const bid = useGameStore.getState().placeAuctionBid('must');
          if (bid.ok && bid.win) {
            auctionsWon += 1;
            auctionPaid += bid.paid ?? 0;
          }
        }
      }
      for (let tick = 0; tick < WORLD_TICKS_PER_MONTH; tick++) useGameStore.getState().tickWorldEvents();
      useGameStore.setState({ reportView: null, activeEventId: null, choiceEvent: null, pendingEncounters: [] });
    }
    const s = useGameStore.getState();
    const w = s.worldState;
    const avgRelation = w.powers.length ? Math.round(w.powers.reduce((sum, p) => sum + p.relation, 0) / w.powers.length) : 0;
    const satisfaction = s.disciples.length
      ? Math.round(s.disciples.reduce((sum, d) => sum + (d.satisfaction ?? 0), 0) / s.disciples.length)
      : 0;
    const row: YearRow = {
      y: year,
      stones: Math.round(s.spiritStones),
      net: Math.round(s.spiritStones - stonesAtYearStart),
      rep: Math.round(s.reputation),
      disciples: s.disciples.length,
      named: s.disciples.filter(d => d.status !== 'mortal' && d.status !== 'servant' && d.status !== 'outer').length,
      satisfaction,
      food: Math.round(s.foodInventory),
      herb: Math.round(s.herbInventory),
      iron: Math.round(s.ironInventory),
      paper: Math.round(s.paperInventory),
      level: s.sectLevel,
      buildings: s.buildings.length,
      negStreak: s.monthsConsecutiveNegative,
      collapsed: s.sectCollapsed,
      treaties: w.treaties.filter(t => t.breachState === 'valid' || t.breachState === 'strained').length,
      routes: w.tradeRoutes.filter(r => r.status === 'active').length,
      relationAvg: avgRelation,
    };
    if (!Number.isFinite(s.spiritStones) || !Number.isFinite(s.reputation) || !Number.isFinite(satisfaction)
      || row.herb < 0 || row.iron < 0 || row.paper < 0 || row.food < 0 || row.disciples < 0
      || !Number.isFinite(s.spiritStones + s.foodInventory + s.herbInventory + s.ironInventory + s.paperInventory)) {
      badValues.push(`Y${year}: ${JSON.stringify({ stones: s.spiritStones, rep: s.reputation, sat: satisfaction, herb: s.herbInventory, iron: s.ironInventory, paper: s.paperInventory, food: s.foodInventory })}`);
    }
    rows.push(row);
    peakStones = Math.max(peakStones, row.stones);
    if (s.sectCollapsed) { collapsedAt = year; break; }
  }
  const last = rows[rows.length - 1];
  return {
    seed, mode, years: last.y, finalStones: last.stones, peakStones, collapsedAt, badValues,
    ceremonies, auctionsWon, auctionPaid, regionsDeveloped, rows,
  };
}

function summarize(r: RunResult): string {
  const pick = r.rows.filter(row => row.y === 1 || row.y % 20 === 0 || row.y === r.rows.length);
  const lines: string[] = [];
  lines.push(`【${r.mode === 'baseline' ? '对照组' : '掌柜组'} · 种子 ${r.seed}】推进至第 ${r.years} 年${r.collapsedAt ? `（第 ${r.collapsedAt} 年灭宗/流亡）` : '（未灭宗）'}  期末灵石 ${r.finalStones} / 峰值 ${r.peakStones}`);
  lines.push(`  出口使用：大典 ${r.ceremonies} 次、拍卖成交 ${r.auctionsWon} 次（付 ${r.auctionPaid}）、兴修 ${r.regionsDeveloped} 级`);
  lines.push('  年份 | 灵石 | 年净 | 声望 | 弟子(中坚) | 满意 | 存粮 | 草/铁/纸 | 等级 | 建筑 | 契约 | 商路 | 均好感');
  for (const row of pick) {
    lines.push(`  Y${String(row.y).padStart(3)} | ${row.stones} | ${row.net >= 0 ? '+' : ''}${row.net} | ${row.rep} | ${row.disciples}(${row.named}) | ${row.satisfaction} | ${row.food} | ${row.herb}/${row.iron}/${row.paper} | ${row.level} | ${row.buildings} | ${row.treaties} | ${row.routes} | ${row.relationAvg}`);
  }
  if (r.badValues.length) lines.push(`  ⚠ 异常值 ${r.badValues.length} 处: ${r.badValues.slice(0, 5).join(' / ')}`);
  return lines.join('\n');
}

describe('长局验收：1200 月（百年）× 3 种子 × 对照组/掌柜组', () => {
  afterEach(() => { Math.random = originalRandom; });

  it('真实 store 连续推进 1200 月：对照组不崩不 NaN，掌柜组用三条出口把冗余灵石压下来', () => {
    const baseline: RunResult[] = [];
    const active: RunResult[] = [];
    for (const seed of SEEDS) {
      baseline.push(runLongGame(seed, 'baseline'));
      active.push(runLongGame(seed, 'active'));
    }
    const report = [...baseline, ...active].map(summarize).join('\n\n');
    console.log('\n========== 长局验收报告（1200 月 × 3 种子 × 2 路线）==========\n' + report);

    for (const result of [...baseline, ...active]) {
      const tag = `${result.mode}/种子${result.seed}`;
      expect(result.years, `${tag} 必须走完百年`).toBe(100);
      expect(result.badValues, `${tag} 不得出现 NaN 或负库存`).toEqual([]);
      expect(Number.isFinite(result.finalStones), `${tag} 期末灵石为有限数`).toBe(true);
    }
    // 对照组的百年曲线（当前数值基线）：3 个种子均能走完百年
    for (const result of baseline) {
      expect(result.collapsedAt, `对照组/种子${result.seed} 百年内不应灭宗`).toBeNull();
      expect(result.finalStones, `对照组/种子${result.seed} 期末仍有盈余`).toBeGreaterThan(0);
    }
    // 掌柜组：三条出口都被真实使用，且期末灵石明显低于同种子对照组
    for (let i = 0; i < SEEDS.length; i++) {
      const base = baseline[i];
      const act = active[i];
      expect(act.ceremonies, `种子${act.seed} 大典应至少办成 10 次`).toBeGreaterThanOrEqual(10);
      expect(act.auctionsWon, `种子${act.seed} 拍卖应至少成交 20 次`).toBeGreaterThanOrEqual(20);
      expect(act.regionsDeveloped, `种子${act.seed} 区域兴修应至少完成 3 级`).toBeGreaterThanOrEqual(3);
      expect(act.finalStones, `种子${act.seed} 掌柜组期末灵石应明显低于对照组`).toBeLessThan(base.finalStones * 0.8);
    }
  }, 180000);
});
