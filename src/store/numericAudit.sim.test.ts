import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { useGameStore } from './gameStore';
import { GAME_EVENT_MAP } from '@/data/events';
import { WORLD_TICKS_PER_MONTH } from './clockStore';
import { useReformStore } from './reformStore';

/** 确定性伪随机，固定种子保证可复现 */
function makeRng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}
const originalRandom = Math.random;

interface Row {
  y: number; m: number; stones: number; delta: number; rep: number;
  disciples: number; herb: number; iron: number; paper: number;
  negMonths: number; collapsed: boolean; pending: number; fortune: number;
  stipend: number; servantWorkers: number; ordinaryServantWorkers: number; statusDist: string;
}

/**
 * 旧版主线体验体检：120 游戏月（10 年）。
 * 当前含旧弟子/建筑旧收支自动系统；不会启用普通人口订单净流或自动卖草，
 * 用来发现与新开局经营的差异，不作为第一阶段经济健康的证明。
 * 目标不是断言通过，而是采集经济/人口曲线并打印诊断，
 * 供人工判断是否存在：资源枯竭、指数增长、人口崩塌、事件堆积、灭宗死锁。
 */
describe('数值体检：120 月曲线', () => {
  const seeds = [20261112, 777, 20261209];
  beforeEach(() => { Math.random = makeRng(seeds[0]); });
  afterEach(() => { Math.random = originalRandom; });

  it('固定种子跑满 120 月并输出诊断', () => {
    const allReports: string[] = [];
    const summaries: { seed: number; final: number; min: number }[] = [];

    for (const seed of seeds) {
      Math.random = makeRng(seed);
      useGameStore.getState().newGame('数值体检宗');
      useReformStore.getState().resetForNewGame(useGameStore.getState().disciples.length);

      const rows: Row[] = [];
      for (let i = 0; i < 120; i++) {
        // 最低限度处理事件：选第一个可选项
        for (const pending of [...useGameStore.getState().pendingEvents]) {
          const cfg = GAME_EVENT_MAP[pending.eventId];
          const choice = cfg?.choices[0];
          if (cfg && choice) useGameStore.getState().resolveEvent(pending.eventId, choice.id);
          useGameStore.getState().closeEvent();
        }
        const before = useGameStore.getState().spiritStones;
        useGameStore.getState().nextMonth();

        // 自动卖掉超出 20 的灵草，避免仓库无限堆积（模拟最低玩家操作）
        for (let sold = 0; sold < 40; sold++) {
          if (useGameStore.getState().herbInventory <= 20) break;
          if (!useGameStore.getState().sellShopItem('material:herb').success) break;
        }
        for (let tick = 0; tick < WORLD_TICKS_PER_MONTH; tick++) {
          useGameStore.getState().tickWorldEvents();
        }
        const s = useGameStore.getState();
        const dist: Record<string, number> = {};
        s.disciples.forEach(d => { dist[d.status] = (dist[d.status] || 0) + 1; });
        const servantHall = s.buildings.find(b => b.type === 'servant_hall');
        rows.push({
          y: s.year, m: s.month, stones: s.spiritStones,
          delta: s.spiritStones - before, rep: s.reputation,
          disciples: s.disciples.length, herb: s.herbInventory,
          iron: s.ironInventory, paper: s.paperInventory,
          negMonths: s.monthsConsecutiveNegative,
          collapsed: s.sectCollapsed, pending: s.pendingEvents.length,
          fortune: s.sectFortune,
          stipend: Math.round((['mortal', 'servant', 'outer', 'inner', 'core', 'elder'] as const)
            .reduce((sum, st) => sum + (dist[st] || 0) * ({ mortal: 0, servant: 2, outer: 5, inner: 12, core: 25, elder: 50 }[st]), 0) / 3),
          servantWorkers: servantHall?.assignedDisciples.length ?? 0,
          ordinaryServantWorkers: useReformStore.getState().laborOverview(s.buildings).servantWork,
          statusDist: Object.entries(dist).map(([k, v]) => `${k}${v}`).join('/'),
        });
        useGameStore.setState({ reportView: null, activeEventId: null, choiceEvent: null, pendingEncounters: [] });
      }

      // —— 采集诊断指标 ——
      const finite = (n: number) => Number.isFinite(n);
      const badRows: string[] = [];
      rows.forEach(r => {
        const problems: string[] = [];
        if (!finite(r.stones) || r.stones < 0) problems.push(`灵石${r.stones}`);
        if (!finite(r.rep) || r.rep < 0) problems.push(`声望${r.rep}`);
        if (!finite(r.delta)) problems.push(`月净${r.delta}`);
        if (r.herb < 0) problems.push(`草${r.herb}`);
        if (r.iron < 0) problems.push(`铁${r.iron}`);
        if (r.paper < 0) problems.push(`纸${r.paper}`);
        if (!finite(r.disciples) || r.disciples < 0) problems.push(`弟子${r.disciples}`);
        if (problems.length) badRows.push(`Y${r.y}M${r.m}: ${problems.join(',')}`);
      });
      const anyBad = badRows.length > 0;
      const maxStones = Math.max(...rows.map(r => r.stones));
      const minStones = Math.min(...rows.map(r => r.stones));
      const maxDisciples = Math.max(...rows.map(r => r.disciples));
      const minDisciples = Math.min(...rows.map(r => r.disciples));
      const collapseMonths = rows.filter(r => r.collapsed).length;
      const maxNegStreak = Math.max(...rows.map(r => r.negMonths));
      const maxPending = Math.max(...rows.map(r => r.pending));
      const last = rows[rows.length - 1];

      // 指数增长检测：后半程（后 60 月）灵石是否单月增量持续放大且总量翻 3 倍以上
      const firstHalf = rows.slice(0, 60).reduce((s, r) => s + Math.max(0, r.delta), 0);
      const secondHalf = rows.slice(60).reduce((s, r) => s + Math.max(0, r.delta), 0);
      const exponential = firstHalf > 0 && secondHalf > firstHalf * 6;

      allReports.push([
        `【种子 ${seed}】`,
        `  灵石: 起始1000 → 末${last.stones} (区间 ${minStones}~${maxStones})`,
        `  月净前半合计=${Math.round(firstHalf)} 后半合计=${Math.round(secondHalf)} ${exponential ? '⚠疑似指数增长' : ''}`,
        `  弟子: ${minDisciples}~${maxDisciples} 末${last.disciples}`,
        `  声望末${last.rep} 气运末${last.fortune}`,
        `  连续赤字最长=${maxNegStreak}月 灭宗月数=${collapseMonths} 待办峰值=${maxPending}`,
        `  资源: 草${last.herb} 铁${last.iron} 纸${last.paper}`,
        `  弟子构成末: ${last.statusDist} 月俸约${last.stipend} 具名杂役堂在岗${last.servantWorkers} 普通成员劳务在岗${last.ordinaryServantWorkers}`,
        `  弟子构成轨迹: ${[0, 23, 59, 119].map(i => rows[i] ? `Y${rows[i].y}:${rows[i].statusDist}(俸${rows[i].stipend}/具名役${rows[i].servantWorkers}/普通役${rows[i].ordinaryServantWorkers})` : '').join(' | ')}`,
        `  异常值(负/NaN)=${anyBad ? '⚠ ' + badRows.length + ' 处: ' + badRows.slice(0, 8).join(' / ') : '无'}`,
        `  曲线抽样: ${[0, 11, 23, 35, 59, 83, 119].map(i => rows[i] ? `Y${rows[i].y}M${rows[i].m}:${rows[i].stones}(${rows[i].delta >= 0 ? '+' : ''}${rows[i].delta})` : '').join(' | ')}`,
      ].join('\n'));

      expect(rows.length).toBe(120);
      summaries.push({ seed, final: last.stones, min: minStones });
    }

    console.log('\n========== 数值体检报告（120 月 × 3 种子）==========\n' + allReports.join('\n\n'));

    // 长局经济红线：三个固定种子 120 月期末灵石必须为正，且允许开局阵痛但不低于可控赤字。
    // 此前脚本只打印不拦截，负灵石长期无人发现；这里把修复成果固化为回归断言。
    for (const s of summaries) {
      expect(s.final, `种子 ${s.seed} 期末灵石为正`).toBeGreaterThan(0);
      expect(s.min, `种子 ${s.seed} 最深赤字不低于 -300`).toBeGreaterThanOrEqual(-300);
    }
  });
});
