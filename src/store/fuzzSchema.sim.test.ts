import { describe, it, expect } from 'vitest';
import { useGameStore, mergeSavedGame, createInitialState } from './gameStore';
import { useReformStore } from './reformStore';
import { useClockStore } from './clockStore';
import { CURRENT_SAVE_FORMAT_VERSION } from '@/utils/saveSlots';

/**
 * 存档 schema 漂移模糊测试（永久回归）
 *
 * 目标：自动恢复链路（persist.merge / loadFromSlot）面对「字段缺失、类型错乱、
 * 数组退化成对象、NaN」等历史遗留问题时，必须做到两件事之一：
 *   A. 规整成可玩状态（不崩、数值健康）；
 *   B. 判定为不支持存档并挂 unsupportedSaveNotice（可控降级）。
 * 绝不允许抛出异常 —— 那是白屏。
 */

const STATUSES = ['mortal', 'servant', 'outer', 'inner', 'core', 'elder'];
const REALMS = ['mortal', 'qi', 'foundation', 'golden', 'nascent', 'spirit'];

function makeRng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

type Rng = () => number;
const pick = <T,>(rng: Rng, list: readonly T[]): T => list[Math.floor(rng() * list.length) % list.length];

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

let cachedContainerKeys: Array<{ key: string; isArray: boolean }> | null = null;
/** 从 createInitialState() 自动派生全部非空容器字段（不手抄名单，新增字段自动纳入检查） */
function getContainerFields(): Array<{ key: string; isArray: boolean }> {
  if (!cachedContainerKeys) {
    const template = createInitialState() as unknown as Record<string, unknown>;
    cachedContainerKeys = Object.entries(template)
      .filter(([, v]) => v !== null && typeof v === 'object')
      .map(([key, v]) => ({ key, isArray: Array.isArray(v) }));
  }
  return cachedContainerKeys;
}

/** 递归扫描所有数值字段不得出现 NaN / Infinity（带深度上限与循环保护，保证模糊测试性能） */
function collectNonFiniteNumbers(value: unknown, path: string, issues: string[], seen: Set<object>, depth: number): void {
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) issues.push(`${path}=${String(value)}`);
    return;
  }
  if (!value || typeof value !== 'object' || depth > 6 || seen.has(value as object)) return;
  seen.add(value as object);
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) collectNonFiniteNumbers(value[i], `${path}[${i}]`, issues, seen, depth + 1);
  } else {
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      collectNonFiniteNumbers(v, path ? `${path}.${k}` : k, issues, seen, depth + 1);
    }
  }
}

/** 健康体检：返回问题清单，空数组代表可玩（容器契约由初始模板全量自动派生） */
function healthIssues(state: Record<string, unknown>): string[] {
  const issues: string[] = [];
  const num = (label: string, v: unknown) => {
    if (typeof v !== 'number' || !Number.isFinite(v)) issues.push(`${label}=${String(v)}`);
  };

  for (const { key, isArray } of getContainerFields()) {
    const v = state[key];
    if (isArray) {
      if (!Array.isArray(v)) issues.push(`容器字段 ${key} 非数组`);
    } else if (!v || typeof v !== 'object' || Array.isArray(v)) {
      issues.push(`容器字段 ${key} 非普通对象`);
    }
  }
  collectNonFiniteNumbers(state, '', issues, new Set(), 0);

  num('spiritStones', state.spiritStones);
  num('reputation', state.reputation);
  num('year', state.year);
  num('month', state.month);
  for (const key of ['herbInventory', 'ironInventory', 'paperInventory']) {
    num(key, state[key]);
    if (typeof state[key] === 'number' && (state[key] as number) < 0) issues.push(`${key}<0`);
  }

  const disciples = state.disciples;
  if (!Array.isArray(disciples)) {
    issues.push('disciples 非数组');
  } else {
    const seen = new Set<string>();
    for (const d of disciples as Array<Record<string, unknown>>) {
      if (!d || typeof d.id !== 'string' || !d.id) { issues.push('弟子缺 id'); continue; }
      if (seen.has(d.id)) issues.push(`重复弟子 ${d.id}`);
      seen.add(d.id);
      num(`age(${d.id})`, d.age);
      if (typeof d.age === 'number' && (d.age as number) < 0) issues.push(`age<0(${d.id})`);
      num(`satisfaction(${d.id})`, d.satisfaction);
      if (typeof d.satisfaction === 'number' && ((d.satisfaction as number) < 0 || (d.satisfaction as number) > 100)) {
        issues.push(`satisfaction 越界(${d.id})=${String(d.satisfaction)}`);
      }
      if (!STATUSES.includes(d.status as string)) issues.push(`非法 status=${String(d.status)}`);
      if (!REALMS.includes(d.realm as string)) issues.push(`非法 realm=${String(d.realm)}`);
    }
  }

  const buildings = state.buildings;
  if (!Array.isArray(buildings)) {
    issues.push('buildings 非数组');
  } else {
    // 规则：一名弟子最多挂 1 处居所 + 1 处工作岗位（不是「全局唯一」）
    const RESIDENCE = new Set(['outer_residence', 'inner_residence', 'core_residence', 'cave_mansion']);
    const workOwner = new Map<string, string>();
    const homeOwner = new Map<string, string>();
    for (const b of buildings as Array<Record<string, unknown>>) {
      if (!b || typeof b.id !== 'string') { issues.push('建筑缺 id'); continue; }
      num(`level(${b.id})`, b.level);
      if (!Array.isArray(b.assignedDisciples)) issues.push(`assignedDisciples 非数组(${b.id})`);
      const assigned = Array.isArray(b.assignedDisciples) ? (b.assignedDisciples as string[]) : [];
      const owner = RESIDENCE.has(b.type as string) ? homeOwner : workOwner;
      for (const id of assigned) {
        if (owner.has(id) && owner.get(id) !== b.id) {
          issues.push(`弟子 ${id} 同时挂在 ${owner.get(id)} 与 ${b.id}`);
        }
        owner.set(id, b.id);
      }
    }
  }

  return issues;
}

/** 递归随机破坏：删字段 / 置 null / 换成错误类型 / 塞 NaN */
function corrupt(target: unknown, rng: Rng, budget: number, protect: ReadonlySet<string> = new Set()): void {
  if (budget <= 0 || target === null || typeof target !== 'object') return;
  const obj = target as Record<string, unknown>;
  const keys = Object.keys(obj).filter(k => !protect.has(k));
  if (keys.length === 0) return;

  for (let i = 0; i < budget; i++) {
    const key = pick(rng, keys);
    const roll = rng();
    if (roll < 0.35) delete obj[key];
    else if (roll < 0.55) obj[key] = null;
    else if (roll < 0.7) obj[key] = undefined;
    else if (roll < 0.8) obj[key] = NaN;
    else if (roll < 0.9) obj[key] = '明显的错误类型';
    else corrupt(obj[key], rng, 1);
  }
}

/** 取一份真实且完整的存档快照作为模糊测试的底板 */
function makeRealSnapshot() {
  useGameStore.getState().newGame('漂移测试宗');
  useReformStore.getState().resetForNewGame();
  useClockStore.getState().reset();
  for (let i = 0; i < 18; i++) {
    useGameStore.getState().nextMonth();
    useGameStore.setState({ reportView: null, showReport: false, activeEventId: null, choiceEvent: null, pendingEncounters: [] });
  }
  const state = useGameStore.getState();
  return {
    ...clone(state),
    saveFormatVersion: CURRENT_SAVE_FORMAT_VERSION,
    reformSnapshot: clone(useReformStore.getState()),
  } as Record<string, unknown>;
}

describe('存档 schema 漂移：自动恢复链路不得崩溃', () => {
  it('mergeSavedGame 面对任意字段破坏都不抛异常，且落到可玩态或可控降级', () => {
    const snapshot = makeRealSnapshot();
    const merge = mergeSavedGame as unknown as (saved: unknown, current: unknown) => Record<string, unknown>;

    const failures: string[] = [];
    const rng = makeRng(20261211);
    // 骨架字段：删掉就该老实拒档，所以 A 组刻意保护它们，逼测试走「规整」而不是「拒档」的路径
    const PROTECTED = new Set(['saveFormatVersion', 'settlementGuard', 'disciples', 'buildings']);
    let normalizedRuns = 0;
    let rejectedRuns = 0;

    // A 组：只破坏非骨架字段 —— 必须规整成可玩态，不许拒档
    for (let t = 0; t < 200; t++) {
      const damaged = clone(snapshot);
      corrupt(damaged, rng, 1 + Math.floor(rng() * 6), PROTECTED);

      let result: Record<string, unknown>;
      try {
        result = merge(damaged, useGameStore.getState());
      } catch (error) {
        failures.push(`A#${t} 抛异常：${error instanceof Error ? error.message : String(error)}`);
        continue;
      }

      if (result.unsupportedSaveNotice === true) {
        failures.push(`A#${t} 误判拒档：骨架字段都完好，应当规整恢复`);
        continue;
      }
      normalizedRuns++;
      const issues = healthIssues(result);
      if (issues.length > 0) failures.push(`A#${t} 恢复后不健康：${issues.slice(0, 3).join(' / ')}`);
    }

    // B 组：连骨架一起砸 —— 允许拒档，但绝不允抛异常
    for (let t = 0; t < 60; t++) {
      const damaged = clone(snapshot);
      corrupt(damaged, rng, 1 + Math.floor(rng() * 8));

      let result: Record<string, unknown>;
      try {
        result = merge(damaged, useGameStore.getState());
      } catch (error) {
        failures.push(`B#${t} 抛异常：${error instanceof Error ? error.message : String(error)}`);
        continue;
      }
      if (result.unsupportedSaveNotice === true) { rejectedRuns++; continue; }
      const issues = healthIssues(result);
      if (issues.length > 0) failures.push(`B#${t} 恢复后不健康：${issues.slice(0, 3).join(' / ')}`);
    }

    // 防止空转：规整路径与拒档路径都必须被真实覆盖到
    expect(normalizedRuns).toBe(200);
    expect(rejectedRuns).toBeGreaterThan(0);
    expect(failures.slice(0, 8)).toEqual([]);
  });

  it('字段被置为 undefined / NaN 时不会把 NaN 传染给财库与弟子属性', () => {
    const snapshot = makeRealSnapshot();
    const merge = mergeSavedGame as unknown as (saved: unknown, current: unknown) => Record<string, unknown>;

    const broken = clone(snapshot);
    broken.spiritStones = NaN;
    broken.reputation = undefined;
    broken.herbInventory = null;
    const disciples = broken.disciples as Array<Record<string, unknown>>;
    if (Array.isArray(disciples) && disciples.length > 0) {
      disciples[0].age = NaN;
      disciples[0].satisfaction = undefined;
    }

    const result = merge(broken, useGameStore.getState());
    if (result.unsupportedSaveNotice === true) return; // 拒档可接受

    expect(Number.isFinite(result.spiritStones)).toBe(true);
    expect(Number.isFinite(result.reputation)).toBe(true);
    expect(healthIssues(result)).toEqual([]);
  });

  it('mergeSavedGame 全类型兜底：字符串/可空字段塞 NaN、嵌套计数塞 NaN、非法 reformSnapshot 均被规整', () => {
    const snapshot = makeRealSnapshot();
    const merge = mergeSavedGame as unknown as (saved: unknown, current: unknown) => Record<string, unknown>;
    const broken = {
      ...clone(snapshot),
      sectName: NaN,
      sectSchool: NaN,
      lastCalamityYear: NaN,
      choiceEvent: NaN,
      reformSnapshot: NaN,
      taskCounters: { ...((snapshot.taskCounters as Record<string, number>) ?? {}), breakthrough_foundation: NaN },
    };
    const result = merge(broken, useGameStore.getState());
    expect(result.unsupportedSaveNotice).not.toBe(true);
    expect(typeof result.sectName).toBe('string');
    expect(healthIssues(result)).toEqual([]);
    expect('reformSnapshot' in result).toBe(false);
  });

  it('健康 oracle 覆盖初始状态全部非空容器字段，逐个置 null/换错容器类型都能报警', () => {
    const snapshot = makeRealSnapshot();
    const merge = mergeSavedGame as unknown as (saved: unknown, current: unknown) => Record<string, unknown>;
    const clean = merge(clone(snapshot), useGameStore.getState());
    expect(clean.unsupportedSaveNotice).not.toBe(true);
    expect(healthIssues(clean)).toEqual([]);

    const fields = getContainerFields();
    expect(fields.length).toBeGreaterThanOrEqual(20);
    for (const { key, isArray } of fields) {
      const nullified = { ...clean, [key]: null };
      expect(healthIssues(nullified).some(m => m.includes(key)), `${key} 置 null 必须被健康检查捕获`).toBe(true);
      const wrongKind = { ...clean, [key]: isArray ? {} : [] };
      expect(healthIssues(wrongKind).some(m => m.includes(key)), `${key} 换成错误容器类型必须被捕获`).toBe(true);
    }
  });
});
