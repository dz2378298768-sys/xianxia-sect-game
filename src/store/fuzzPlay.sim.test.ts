import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { useGameStore } from './gameStore';
import { useReformStore } from './reformStore';
import { useClockStore } from './clockStore';
import { TASKS } from '@/data/tasks';
import { GAME_EVENT_MAP } from '@/data/events';
import { WORLD_TICKS_PER_MONTH } from './clockStore';
import type { BuildingType } from '@/types/building';

/**
 * 随机乱玩模糊测试（永久回归）
 *
 * 与「数值体检」不同，这里不只是推月份：每个月还会随机执行玩家真实会做的动作
 * （招收/分配/升殿/驱逐/任命长老/学功法/推演/探索/买卖/领任务/处理事件），
 * 每步之后检查状态不变量。目的是找出「正常推演不会触发、但玩家乱点会触发」的 bug。
 */

const STATUSES = ['mortal', 'servant', 'outer', 'inner', 'core', 'elder'];
const REALMS = ['mortal', 'qi', 'foundation', 'golden', 'nascent', 'spirit'];
const RESIDENCE = new Set(['outer_residence', 'inner_residence', 'core_residence', 'cave_mansion']);
const BUILDABLE: BuildingType[] = [
  'spirit_farm', 'spirit_mine', 'herb_garden', 'material_workshop',
  'pill_hall', 'forge_hall', 'talisman_hall', 'secret_library',
  'training_ground', 'servant_hall', 'logistics_hall',
];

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

interface Stats { [action: string]: number }

interface LooseDisciple {
  id?: unknown;
  name?: unknown;
  age?: unknown;
  satisfaction?: unknown;
  status?: unknown;
  realm?: unknown;
  learnedBattles?: unknown;
  assignedBuilding?: unknown;
}

interface LooseBuilding {
  id?: unknown;
  name?: unknown;
  level?: unknown;
  type?: unknown;
  discipleCapacity?: unknown;
  assignedDisciples?: unknown;
}

function healthIssues(): string[] {
  const s = useGameStore.getState() as unknown as Record<string, unknown>;
  const issues: string[] = [];
  const num = (label: string, v: unknown) => {
    if (typeof v !== 'number' || !Number.isFinite(v)) issues.push(`${label}=${String(v)}`);
  };

  num('spiritStones', s.spiritStones);
  num('reputation', s.reputation);
  num('karma', s.karma);
  num('year', s.year);
  num('month', s.month);
  if (typeof s.month === 'number' && (s.month < 1 || s.month > 12)) issues.push(`month 越界=${s.month}`);
  for (const key of ['herbInventory', 'ironInventory', 'paperInventory']) {
    num(key, s[key]);
    if (typeof s[key] === 'number' && s[key] < 0) issues.push(`${key}<0:${s[key]}`);
  }

  const disciples: LooseDisciple[] = Array.isArray(s.disciples) ? (s.disciples as LooseDisciple[]) : [];
  if (!Array.isArray(s.disciples)) issues.push('disciples 非数组');
  const ids = new Set<string>();
  for (const d of disciples) {
    if (!d || typeof d.id !== 'string' || !d.id) { issues.push('弟子缺 id'); continue; }
    if (ids.has(d.id)) issues.push(`重复弟子 ${d.id}`);
    ids.add(d.id);
    num(`age(${d.name})`, d.age);
    if (typeof d.age === 'number' && d.age < 0) issues.push(`age<0(${d.name})`);
    if (typeof d.age === 'number' && d.age > 100000) issues.push(`age 离谱(${d.name})=${d.age}`);
    num(`satisfaction(${d.name})`, d.satisfaction);
    if (typeof d.satisfaction === 'number' && (d.satisfaction < 0 || d.satisfaction > 100)) {
      issues.push(`satisfaction 越界(${d.name})=${d.satisfaction}`);
    }
    if (!(STATUSES as readonly string[]).includes(d.status as string)) issues.push(`非法 status=${String(d.status)}`);
    if (!(REALMS as readonly string[]).includes(d.realm as string)) issues.push(`非法 realm=${String(d.realm)}`);
    if (Array.isArray(d.learnedBattles) && d.learnedBattles.length > 2) {
      issues.push(`${d.name} 战技超出 2 本=${d.learnedBattles.length}`);
    }
  }

  const buildings: LooseBuilding[] = Array.isArray(s.buildings) ? (s.buildings as LooseBuilding[]) : [];
  const workOwner = new Map<string, string>();
  const homeOwner = new Map<string, string>();
  for (const b of buildings) {
    if (!b || typeof b.id !== 'string') { issues.push('建筑缺 id'); continue; }
    num(`level(${b.name})`, b.level);
    if (typeof b.level === 'number' && b.level < 1) issues.push(`level<1(${b.name})`);
    const assigned: string[] = Array.isArray(b.assignedDisciples) ? (b.assignedDisciples as string[]) : [];
    if (!Array.isArray(b.assignedDisciples)) issues.push(`assignedDisciples 非数组(${b.name})`);
    if (new Set(assigned).size !== assigned.length) {
      issues.push(`${b.name} 存在重复登记（${assigned.length} 条 / ${new Set(assigned).size} 人）`);
    }
    if (typeof b.discipleCapacity === 'number' && assigned.length > b.discipleCapacity) {
      issues.push(`${b.name} 超编 ${assigned.length}/${b.discipleCapacity}`);
    }
    const isResidence = typeof b.type === 'string' && RESIDENCE.has(b.type);
    const owner = isResidence ? homeOwner : workOwner;
    for (const id of assigned) {
      if (!ids.has(id)) issues.push(`${b.name} 挂了不存在的弟子 ${id}`);
      if (owner.has(id) && owner.get(id) !== b.id) {
        issues.push(`弟子 ${id} 同时挂在 ${owner.get(id)} 与 ${b.id}`);
      }
      owner.set(id, b.id);
      const d = disciples.find(x => x.id === id);
      // 弟子身上的 assignedBuilding 必须与建筑侧一致（双向一致）
      if (d && d.assignedBuilding && d.assignedBuilding !== b.id && !isResidence) {
        issues.push(`${d.name} 双向不一致：自身=${d.assignedBuilding} 建筑=${b.id}`);
      }
    }
  }

  if (s.monthlyReport) {
    for (const key of ['spiritStones', 'totalIncome', 'totalExpense', 'netIncome']) {
      const v = (s.monthlyReport as Record<string, unknown>)[key];
      if (v !== undefined && (typeof v !== 'number' || !Number.isFinite(v))) {
        issues.push(`月报 ${key}=${String(v)}`);
      }
    }
  }

  const economy = useReformStore.getState().lastEconomy;
  if (economy) {
    for (const [key, v] of Object.entries(economy.report ?? {})) {
      if (typeof v === 'number' && !Number.isFinite(v)) issues.push(`经济 ${key}=NaN`);
    }
    if (typeof economy.stock?.food === 'number' && !Number.isFinite(economy.stock.food)) {
      issues.push('存粮=NaN');
    }
  }

  return issues;
}

function clearModals() {
  useGameStore.setState({
    reportView: null,
    showReport: false,
    activeEventId: null,
    choiceEvent: null,
    pendingEncounters: [],
    returnToMenuConfirm: false,
  } as never);
}

describe('随机乱玩：180 月 x 6 种子，状态不变量必须始终成立', () => {
  const originalRandom = Math.random;
  beforeEach(() => { clearModals(); });
  afterEach(() => { Math.random = originalRandom; });

  it('乱点也不会破坏状态一致性（弟子/殿宇/财库/月报/经济层全部有约束）', () => {
    const seeds = [20260101, 987654, 424242, 13579, 246810, 112358];
    const stats: Stats = {};
    const bump = (k: string) => { stats[k] = (stats[k] || 0) + 1; };
    const failures: string[] = [];

    for (const seed of seeds) {
      Math.random = makeRng(seed);
      useGameStore.getState().newGame(`乱点宗-${seed}`);
      useReformStore.getState().resetForNewGame();
      useClockStore.getState().reset();
      const rng = makeRng(seed ^ 0x5f3759df);
      clearModals();

      for (let month = 0; month < 180; month++) {
        const s = useGameStore.getState();
        if (s.sectCollapsed) break;

        // —— 处理待办事件（随机选择，含最后一个选项）——
        for (const pending of [...s.pendingEvents]) {
          const cfg = GAME_EVENT_MAP[pending.eventId]?.choices ?? [];
          const choice = pick(rng, cfg);
          if (choice) { s.resolveEvent(pending.eventId, choice.id); bump('event'); }
          useGameStore.getState().closeEvent();
        }
        const withChoice = useGameStore.getState();
        if (withChoice.choiceEvent) { withChoice.resolveChoiceEvent(Math.floor(rng() * 3)); bump('choice'); }
        const withEncounter = useGameStore.getState();
        if (withEncounter.pendingEncounters.length > 0) {
          withEncounter.resolveExplorationEncounter(Math.floor(rng() * 3));
          bump('encounter');
        }

        // —— 随机玩家动作 ——
        const roll = rng();
        if (roll < 0.25) {
          const { candidates } = useGameStore.getState().recruitDisciple();
          const c = pick(rng, candidates);
          if (c) { useGameStore.getState().recruitConfirmDisciple(c); bump('recruit'); }
        } else if (roll < 0.45) {
          const st = useGameStore.getState();
          const d = pick(rng, st.disciples);
          const b = pick(rng, st.buildings.filter(x => x.status === 'active'));
          if (d && b) { st.assignDiscipleToBuilding(d.id, b.id); bump('assign'); }
        } else if (roll < 0.55) {
          const st = useGameStore.getState();
          const d = pick(rng, st.disciples);
          if (d) { st.assignDiscipleToBuilding(d.id, null); bump('unassign'); }
        } else if (roll < 0.65) {
          const st = useGameStore.getState();
          const b = pick(rng, st.buildings);
          if (b) { st.upgradeBuilding(b.id); bump('upgrade'); }
        } else if (roll < 0.7) {
          const st = useGameStore.getState();
          const b = pick(rng, st.buildings);
          if (b) { st.downgradeBuilding(b.id); bump('downgrade'); }
        } else if (roll < 0.76) {
          const st = useGameStore.getState();
          const type = pick(rng, BUILDABLE);
          if (type) { st.buildBuilding(type); bump('build'); }
        } else if (roll < 0.8) {
          const st = useGameStore.getState();
          const d = pick(rng, st.disciples.filter(x => x.status === 'core'));
          if (d) { st.appointElder(d.id); bump('appoint'); }
        } else if (roll < 0.83) {
          const st = useGameStore.getState();
          const d = pick(rng, st.disciples.filter(x => x.status === 'elder'));
          if (d) { st.resignElder(d.id); bump('resign'); }
        } else if (roll < 0.86) {
          const st = useGameStore.getState();
          const d = pick(rng, st.disciples);
          if (d) { st.kickDisciple(d.id); bump('kick'); }
        } else if (roll < 0.9) {
          const st = useGameStore.getState();
          const book = pick(rng, st.libraryBooks);
          const d = pick(rng, st.disciples);
          if (book && d) { st.learnBook(d.id, book.id); bump('learn'); }
        } else if (roll < 0.93) {
          const st = useGameStore.getState();
          const d = pick(rng, st.disciples);
          if (d) { st.startDeducingBook(d.id, 'technique'); bump('deduce'); }
        } else if (roll < 0.96) {
          const st = useGameStore.getState();
          const region = pick(rng, st.unlockedExplorationRegions);
          const d = pick(rng, st.disciples);
          if (region && d) { st.initiateExploration(region, d.id); bump('explore'); }
        } else {
          const st = useGameStore.getState();
          const task = pick(rng, TASKS);
          if (task) { st.claimTaskReward(task.id); bump('claim'); }
        }

        // —— 商店：卖草药换钱，间或买入 ——
        const beforeSell = useGameStore.getState();
        for (let i = 0; i < 20 && useGameStore.getState().herbInventory > 20; i++) {
          if (!useGameStore.getState().sellShopItem('material:herb').success) break;
          bump('sell');
        }
        if (rng() < 0.3 && beforeSell.spiritStones > 500) {
          useGameStore.getState().buyShopItem('material:玄铁'); bump('buy');
        }

        // —— 世界节拍 + 推月 ——
        for (let t = 0; t < WORLD_TICKS_PER_MONTH; t++) useGameStore.getState().tickWorldEvents();
        useGameStore.getState().nextMonth();
        clearModals();

        const issues = healthIssues();
        if (issues.length > 0) {
          failures.push(`种子${seed} 第${month}月：${issues.slice(0, 3).join(' / ')}`);
          if (failures.length >= 10) break;
        }
      }
      clearModals();
    }

    // 防止空转：每个动作都必须被真实执行过
    const vacuous = ['recruit', 'assign', 'upgrade', 'build', 'sell', 'event', 'learn']
      .filter(k => (stats[k] ?? 0) === 0);
    if (vacuous.length > 0) failures.push(`动作未被覆盖：${vacuous.join(',')}`);

    // 打印动作覆盖度，方便判断测试是否真的在「乱玩」
    console.log('[乱点统计]', JSON.stringify(stats));
    expect(failures.slice(0, 10)).toEqual([]);
  });
});
