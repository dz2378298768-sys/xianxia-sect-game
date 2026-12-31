import { afterEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { useGameStore, mergeSavedGame } from './gameStore';
import { useReformStore } from './reformStore';
import { useClockStore } from './clockStore';
import { useUIStore } from './uiStore';
import { CURRENT_SAVE_FORMAT_VERSION, deleteSlot, getSlots, saveToSlot } from '@/utils/saveSlots';
import { ADULT_AGE } from '@/utils/gameLogic';
import { PILL_CONFIGS } from '@/data/pills';

/**
 * 运行时与跨账完整性回归台账（第四册标准机器守卫，分阶段转绿）
 *
 * 来源：2026-12-31 全仓专家级找 Bug 专项实锤的 15 个问题。
 * 纪律（docs/RUNTIME_INTEGRITY_STANDARD.md）：
 * - 已知未修缺陷统一用 `it.fails` 包裹目标行为断言：
 *   ① 当前代码会失败 → 测试套件保持全绿，可逐阶段独立提交；
 *   ② 某阶段把 bug 修好后，`it.fails` 会因「意外通过」报错（Expect test to fail），
 *     强制开发者当场摘掉对应测试的 `.fails` 标记（把 knownBug(...) 改为普通 it(...)），转为永久正向回归。
 * - 阶段 0 验收与日常验伤：设置环境变量 KNOWN_BUGS_STRICT=1 运行本文件，可还原成普通 it，
 *   直接查看每一条测试失败的真实断言信息，确认失败原因正是目标 bug（而非测试夹具错误）。
 * - 每条测试标注了负责修复的阶段任务（#24~#28）。
 */

const STRICT = process.env.KNOWN_BUGS_STRICT === '1';
function knownBug(name: string, fn: () => void | Promise<void>): void {
  if (STRICT) it(name, fn);
  else it.fails(name, fn);
}

const ROOT = process.cwd();
function readSource(rel: string): string {
  return fs.readFileSync(path.join(ROOT, rel), 'utf-8');
}

/** 测试里用过的弹窗锁 id：每例后强制释放，避免模块级私有锁字典跨用例泄漏 */
const TEST_MODAL_IDS = ['rb-test-m1', 'rb-test-m2'];

describe('运行时与跨账完整性守卫（已知缺陷分阶段台账）', () => {
  afterEach(() => {
    for (const id of TEST_MODAL_IDS) useClockStore.getState().resumeForModal(id);
    useClockStore.getState().reset();
    vi.unstubAllGlobals();
    vi.resetModules();
    useUIStore.setState({
      activePanel: null,
      showShop: false,
      showNotifications: false,
      showOpeningGuide: false,
      eventHistoryOpen: false,
      siegeReport: null,
      requestedView: null,
    });
  });

  // ===== #1 返回主菜单/读档主菜单状态污染、槽位选择与自动档继续断裂（阶段 1 · 任务 #24） =====
  describe('Bug #1 · 自动档与主菜单/槽位闭环', () => {
    it('读档恢复带 showMainMenu:true 的快照时，应进入游戏而非停在主菜单遮罩', () => {
      useGameStore.getState().newGame('主菜单闭环宗');
      const base = useGameStore.getState();
      const merged = mergeSavedGame(
        { ...base, saveFormatVersion: CURRENT_SAVE_FORMAT_VERSION, showMainMenu: true, gameStarted: true },
        base,
      );
      expect(merged.unsupportedSaveNotice).toBe(false);
      expect(merged.showMainMenu).toBe(false);
      expect(merged.gameStarted).toBe(true);
    });

    it('主菜单开辟新宗传递所选槽位并写入手动槽，且提供自动档继续能力', () => {
      const mainMenu = readSource('src/components/MainMenu.tsx');
      const gamePage = readSource('src/pages/Game.tsx');
      // 1) 选定的新建槽位不能丢给空气
      expect(mainMenu).toMatch(/onStartNew\(\s*name\s*,\s*newSlotIndex\s*\)/);
      // 2) Game.tsx 的 onStartNew 在传入槽位时保存到该槽
      expect(gamePage).toMatch(/onStartNew=\{\([^)]*\)\s*=>\s*\{[\s\S]{0,300}?saveToSlot\(/);
      // 3) 无手动槽但有自动档时，玩家仍有「继续」入口（store 提供 continueAutoSave，主菜单接入）
      const store = useGameStore.getState() as unknown as Record<string, unknown>;
      expect(typeof store.continueAutoSave, 'gameStore 应提供 continueAutoSave() 供无手动槽时继续自动档').toBe('function');
      expect(mainMenu).toMatch(/continueAutoSave|onContinueAutoSave/);
    });
  });

  // ===== #2 写盘配额满向外抛异常 & GameClock 单帧异常永久停走（阶段 1 · 任务 #24） =====
  describe('Bug #2 · 持久化容错与时钟循环心跳', () => {
    it('localStorage 配额写满时，自动档 persist set 不得向业务调用方抛异常', async () => {
      const backing = new Map<string, string>();
      let quotaFull = false;
      const fakeLocalStorage: Storage = {
        get length() { return backing.size; },
        clear() { backing.clear(); },
        getItem(k: string) { return backing.has(k) ? backing.get(k)! : null; },
        key(i: number) { return Array.from(backing.keys())[i] ?? null; },
        removeItem(k: string) { backing.delete(k); },
        setItem(k: string, v: string) {
          if (quotaFull) {
            const err = new Error('QuotaExceededError: simulated storage full');
            err.name = 'QuotaExceededError';
            throw err;
          }
          backing.set(k, String(v));
        },
      };
      vi.stubGlobal('localStorage', fakeLocalStorage);
      try {
        vi.resetModules();
        const fresh = await import('./gameStore');
        fresh.useGameStore.getState().newGame('配额宗A');
        expect(backing.get('sect-game-save')).toBeTruthy();

        quotaFull = true;
        expect(() => {
          fresh.useGameStore.getState().newGame('配额宗B');
        }).not.toThrow();
        expect(() => {
          fresh.useGameStore.setState({ karma: 12 });
        }).not.toThrow();
        expect(fresh.useGameStore.getState().karma).toBe(12);
      } finally {
        quotaFull = false;
        vi.unstubAllGlobals();
        vi.resetModules();
      }
    });

    it('手动槽保存/删除在写满时返回失败不抛异常，读取在 getItem 报错时不向外抛', () => {
      const throwingStorage = {
        getItem() { throw new Error('SecurityError: storage blocked'); },
        setItem() { throw new Error('QuotaExceededError'); },
        removeItem() { throw new Error('QuotaExceededError'); },
        clear() {},
        key() { return null; },
        length: 0,
      } as unknown as Storage;

      expect(() => getSlots(throwingStorage)).not.toThrow();
      const rSave = saveToSlot(0, {
        year: 1, month: 1, sectName: '测试', sectLevel: 'founding', spiritStones: 100, disciples: [],
      }, throwingStorage) as unknown as { ok: boolean; reason?: string } | undefined;
      expect(rSave, 'saveToSlot 应返回 { ok, reason } 结果对象').toBeTruthy();
      expect(rSave?.ok).toBe(false);
      expect(() => deleteSlot(0, throwingStorage)).not.toThrow();
    });

    it('GameClock rAF 循环体业务步骤有异常保护，下一帧调度在 finally 中不丢帧', () => {
      const clockSrc = readSource('src/components/GameClock.tsx');
      expect(clockSrc).toMatch(/const loop =[\s\S]*?try\s*\{/);
      expect(clockSrc).toMatch(/finally\s*\{[^}]*requestAnimationFrame\(loop\)/);
    });
  });

  // ===== #3 存档非空字段兜底漏项 & ErrorBoundary 只有刷新死路（阶段 1 · 任务 #24） =====
  describe('Bug #3 · 读档字段类型契约与崩溃逃生口', () => {
    it('mergeSavedGame 对所有非空数组/对象字段（除骨架三件套）兜底 null 与 undefined，不透传坏值', () => {
      useGameStore.getState().newGame('字段契约宗');
      const base = useGameStore.getState();
      // 骨架三件套有明确拒档语义（缺失即 unsupported_version/拒档），不在此列
      const skeletonKeys = new Set(['disciples', 'buildings', 'settlementGuard']);
      const badKeys: string[] = [];

      for (const [key, value] of Object.entries(base)) {
        if (typeof value === 'function' || skeletonKeys.has(key)) continue;
        const isArray = Array.isArray(value);
        const isNonNullObject = value !== null && typeof value === 'object' && !isArray;
        if (!isArray && !isNonNullObject) continue;

        for (const bad of [null, undefined]) {
          const merged = mergeSavedGame({ ...base, [key]: bad }, base) as unknown as Record<string, unknown>;
          if (merged.unsupportedSaveNotice) {
            badKeys.push(`${key}(${String(bad)})触发整档拒档`);
            continue;
          }
          const okType = isArray ? Array.isArray(merged[key]) : (merged[key] !== null && typeof merged[key] === 'object');
          if (!okType) badKeys.push(`${key}(${String(bad)})`);
        }
      }

      expect(badKeys, `以下非空字段被塞 null/undefined 后透传坏值：${badKeys.join('、')}`).toEqual([]);
    });

    it('ErrorBoundary 崩溃兜底页除重新载入外，提供返回主菜单与清理坏自动档的逃生口', () => {
      const eb = readSource('src/components/ErrorBoundary.tsx');
      // 需要清理损坏自动档的出口（显式触碰自动档 key 或调用专门的清自动档方法）
      expect(eb).toMatch(/sect-game-save|clearAutoSave|removeItem\(/);
      // 需要回主菜单而非只会 reload（通过 store 回主菜单或主菜单标记）
      expect(eb).toMatch(/useGameStore|getState\(\).*showMainMenu|returnToMenu/);
    });
  });

  // ===== #4 订单双入账与月报/顶栏/历史三套账（阶段 2 · 任务 #25） =====
  describe('Bug #4 · 月结账本逐月守恒', () => {
    it('订单奖金只入账一次：余额实际变动 === 月报(收入-支出) === 历史曲线末条净额', () => {
      useGameStore.getState().newGame('订单守恒宗');
      const s0 = useGameStore.getState();
      const activeB = s0.buildings.find(b => b.status === 'active')!;
      const startStones = s0.spiritStones;
      useGameStore.setState({
        productionOrders: [{
          id: 'rb-ord-1000', title: '千石守恒单', description: '',
          buildingType: activeB.type, requiredUnits: 10, progress: 10,
          materials: {}, rewardSpiritStones: 1000, rewardReputation: 0,
          offeredAt: { year: s0.year, month: s0.month },
          deadline: { year: s0.year + 1, month: s0.month },
          status: 'active', buildingId: activeB.id, acceptedAt: { year: s0.year, month: s0.month },
        }],
        pendingEvents: [],
        activeCalamity: null,
        pendingChainEvents: [],
      });
      useGameStore.getState().nextMonth();

      const s1 = useGameStore.getState();
      const order = s1.productionOrders.find(o => o.id === 'rb-ord-1000');
      expect(order?.status, '夹具订单必须真实完成').toBe('completed');

      const rep = s1.monthlyReport!;
      const incSum = rep.spiritStoneIncome.reduce((sum, e) => sum + e.amount, 0);
      const expSum = rep.spiritStoneExpense.reduce((sum, e) => sum + e.amount, 0);
      const reportNet = incSum - expSum;
      const balanceDelta = s1.spiritStones - startStones;
      const historyNet = s1.spiritStoneHistory[s1.spiritStoneHistory.length - 1]?.netIncome;

      expect(balanceDelta, `实际余额变动 ${balanceDelta} 应等于月报净额 ${reportNet}`).toBe(reportNet);
      expect(historyNet, `历史曲线月净 ${historyNet} 应等于月报净额 ${reportNet}`).toBe(reportNet);
    });
  });

  // ===== #5 掌门可被直接逐出 & 新开局治理层未水合（阶段 3 · 任务 #26） =====
  describe('Bug #5 · 掌门离场保护与治理层状态驱动水合', () => {
    it('直接 kickDisciple 治理层掌门被拒绝并给出原因，掌门与治理层指针均不丢失', () => {
      useGameStore.getState().newGame('掌门保护宗');
      const s = useGameStore.getState();
      useReformStore.getState().hydrateFromGame({
        year: s.year, month: s.month, spiritStones: s.spiritStones, disciples: s.disciples,
      });
      const masterCharId = useReformStore.getState().organization.leadership.currentMasterCharacterId;
      expect(masterCharId, '治理层必须有掌门').toBeTruthy();
      expect(s.disciples.some(d => d.id === masterCharId)).toBe(true);

      const r = useGameStore.getState().kickDisciple(masterCharId!) as { ok: boolean; reason?: string };
      expect(r.ok).toBe(false);
      expect(r.reason).toBeTruthy();
      expect(useGameStore.getState().disciples.some(d => d.id === masterCharId)).toBe(true);
      expect(useReformStore.getState().organization.leadership.currentMasterCharacterId).toBe(masterCharId);

      // 主线身份为 master 的弟子同样不可被直接逐出
      const target2 = useGameStore.getState().disciples.find(d => d.id !== masterCharId)!;
      useGameStore.setState(st => ({
        disciples: st.disciples.map(d => (d.id === target2.id ? { ...d, identity: 'master' } : d)),
      }));
      const r2 = useGameStore.getState().kickDisciple(target2.id) as { ok: boolean };
      expect(r2.ok).toBe(false);
      expect(useGameStore.getState().disciples.some(d => d.id === target2.id)).toBe(true);
    });

    it('newGame 后不打开任何 UI 面板，治理层立即完成水合并覆盖全部在册弟子与有效掌门', () => {
      useGameStore.getState().newGame('自动水合宗');
      const rs = useReformStore.getState();
      const ds = useGameStore.getState().disciples;
      expect(rs.hydrated).toBe(true);
      expect(ds.every(d => !!rs.organization.characters[d.id])).toBe(true);
      const leaderId = rs.organization.leadership.currentMasterCharacterId;
      expect(leaderId).toBeTruthy();
      expect(ds.some(d => d.id === leaderId)).toBe(true);
    });
  });

  // ===== #6 降层/驱逐留下永不结束的官职任期（阶段 3 · 任务 #26） =====
  describe('Bug #6 · 官职任期离场闭环', () => {
    it('demoteReformCharacter 降层后，该角色不再有任何未结束的在任职位', () => {
      useGameStore.getState().newGame('降层任期宗');
      const s = useGameStore.getState();
      useReformStore.getState().hydrateFromGame({
        year: s.year, month: s.month, spiritStones: s.spiritStones, disciples: s.disciples,
      });
      const masterId = useReformStore.getState().organization.leadership.currentMasterCharacterId;
      const cid = Object.keys(useReformStore.getState().organization.characters).find(id => id !== masterId)!;
      const b = s.buildings.find(x => x.status === 'active');
      const ap = useReformStore.getState().appointCharacterPosition({
        characterId: cid, positionType: 'steward', facilityId: b?.id, date: { year: s.year, month: s.month },
      });
      expect(ap.ok, '夹具职位任命必须成功').toBe(true);

      const dem = useGameStore.getState().demoteReformCharacter(cid);
      expect(dem.ok).toBe(true);
      const lingering = (Object.values(useReformStore.getState().organization.positions) as Array<{ characterId: string; endedAt?: unknown }>)
        .filter(p => p.characterId === cid && !p.endedAt);
      expect(lingering).toHaveLength(0);
    });

    it('kickDisciple 逐出担任治理层职位的非掌门角色后，其职位任期同步结束', () => {
      useGameStore.getState().newGame('驱逐任期宗');
      const s = useGameStore.getState();
      useReformStore.getState().hydrateFromGame({
        year: s.year, month: s.month, spiritStones: s.spiritStones, disciples: s.disciples,
      });
      const masterId = useReformStore.getState().organization.leadership.currentMasterCharacterId;
      const cid = Object.keys(useReformStore.getState().organization.characters).find(id => id !== masterId)!;
      const b = s.buildings.find(x => x.status === 'active');
      const ap = useReformStore.getState().appointCharacterPosition({
        characterId: cid, positionType: 'steward', facilityId: b?.id, date: { year: s.year, month: s.month },
      });
      expect(ap.ok).toBe(true);

      const kr = useGameStore.getState().kickDisciple(cid);
      expect(kr.ok).toBe(true);
      const lingering = (Object.values(useReformStore.getState().organization.positions) as Array<{ characterId: string; endedAt?: unknown }>)
        .filter(p => p.characterId === cid && !p.endedAt);
      expect(lingering).toHaveLength(0);
    });
  });

  // ===== #7 驱逐后关系网悬挂（阶段 3 · 任务 #26） =====
  describe('Bug #7 · 离场关系引用清理', () => {
    it('kickDisciple 后无 masterId / daoPartnerId / friendIds 指向已逐出弟子', () => {
      useGameStore.getState().newGame('关系清理宗');
      const ds = useGameStore.getState().disciples;
      const target = ds[ds.length - 1];
      const a = ds[0];
      const b = ds[1];
      const c = ds[2];
      useGameStore.setState(st => ({
        disciples: st.disciples.map(d => {
          if (d.id === a.id) return { ...d, masterId: target.id, friendIds: [...(d.friendIds || []), target.id] };
          if (d.id === b.id) return { ...d, daoPartnerId: target.id };
          if (d.id === c.id) return { ...d, friendIds: [...(d.friendIds || []), target.id] };
          return d;
        }),
      }));
      const kr = useGameStore.getState().kickDisciple(target.id);
      expect(kr.ok).toBe(true);
      const left = useGameStore.getState().disciples;
      expect(left.filter(d => d.masterId === target.id)).toHaveLength(0);
      expect(left.filter(d => d.daoPartnerId === target.id)).toHaveLength(0);
      expect(left.filter(d => (d.friendIds || []).includes(target.id))).toHaveLength(0);
    });
  });

  // ===== #8 探索领队被逐后试炼挂起锁区域、残留遭遇单（阶段 3 · 任务 #26） =====
  describe('Bug #8 · 在途试炼离场收尾', () => {
    it('探索领队被逐后立即释放区域锁、取消在途试炼并清理其未处理遭遇单', () => {
      useGameStore.getState().newGame('探索离场宗');
      const s0 = useGameStore.getState();
      const govMasterId = useReformStore.getState().organization.leadership.currentMasterCharacterId;
      // 掌门按定案不可直接逐出，本用例专门验证「非掌门探索领队」离场后的区域锁释放
      const kickable = (d: typeof s0.disciples[number]) => d.identity !== 'master' && d.id !== govMasterId;
      const leader = s0.disciples.find(d => kickable(d) && d.age >= ADULT_AGE) || s0.disciples.find(kickable)!;
      const replacement = s0.disciples.find(d => kickable(d) && d.id !== leader.id && d.age >= ADULT_AGE)
        || s0.disciples.find(d => kickable(d) && d.id !== leader.id)!;
      // 确保两人满足出发条件
      useGameStore.setState(st => ({
        unlockedExplorationRegions: Array.from(new Set([...st.unlockedExplorationRegions, 'outer'])),
        disciples: st.disciples.map(d => (d.id === leader.id || d.id === replacement.id)
          ? { ...d, age: Math.max(d.age, ADULT_AGE), onTrialId: null, isBreakingThrough: false, isLearningSecret: false }
          : d),
        trials: st.trials.map(t => t.status === 'in_progress' ? { ...t, status: 'available' as const, assignedDiscipleId: null } : t),
        pendingEncounters: [],
      }));

      const start = useGameStore.getState().initiateExploration('outer', leader.id);
      expect(start.ok, '夹具探索派遣必须成功').toBe(true);
      const trialId = useGameStore.getState().disciples.find(d => d.id === leader.id)?.onTrialId;
      expect(trialId).toBeTruthy();

      // 给该在途试炼塞一条未处理遭遇，模拟探索途中有人
      useGameStore.setState({
        pendingEncounters: [{
          id: 'rb-enc-ghost', trialId: trialId!, regionId: 'outer', name: '幽灵遭遇', description: '',
          choices: [{
            label: '查看', description: '', successChance: 0.5,
            effects: {
              success: { notificationText: 'ok' },
              failure: { notificationText: 'no' },
            },
          }],
        }],
      });

      const kr = useGameStore.getState().kickDisciple(leader.id);
      expect(kr.ok).toBe(true);
      const after = useGameStore.getState();
      expect(after.trials.filter(t => t.status === 'in_progress' && t.assignedDiscipleId === leader.id)).toHaveLength(0);
      expect(after.pendingEncounters.filter(e => e.trialId === trialId)).toHaveLength(0);

      const retry = useGameStore.getState().initiateExploration('outer', replacement.id);
      expect(retry.ok, `领队离场后该区域应立即可以再派探索队，而不是返回：${retry.ok === false ? retry.reason : ''}`).toBe(true);
    });
  });

  // ===== #9 闭关学秘籍弟子可被派去外出探索（阶段 4 · 任务 #27） =====
  describe('Bug #9 · 探索资格与试炼资格同源', () => {
    it('store 拒绝正在学习秘籍的弟子担任探索领队或随行助手', () => {
      useGameStore.getState().newGame('闭关探索宗');
      const ds = useGameStore.getState().disciples;
      const leader = ds[0];
      const helper = ds[1];
      const normal = ds[2];
      useGameStore.setState(st => ({
        trials: st.trials.map(t => t.status === 'in_progress' ? { ...t, status: 'available' as const, assignedDiscipleId: null } : t),
        disciples: st.disciples.map(d => {
          if (d.id === leader.id) return { ...d, age: ADULT_AGE + 2, onTrialId: null, isBreakingThrough: false, isLearningSecret: true };
          if (d.id === helper.id) return { ...d, age: ADULT_AGE + 2, onTrialId: null, isBreakingThrough: false, isLearningSecret: true };
          return { ...d, age: Math.max(d.age, ADULT_AGE), onTrialId: null };
        }),
      }));
      void normal;

      const rLeader = useGameStore.getState().initiateExploration('outer', leader.id);
      expect(rLeader.ok, '正在闭关学秘籍的弟子不应被允许外出探索').toBe(false);

      const rAssist = useGameStore.getState().initiateExploration('outer', ds[3].id, false, helper.id);
      expect(rAssist.ok, '正在闭关学秘籍的弟子不应被允许作为探索随行助手').toBe(false);
    });

    it('世界面板探索候选人与 store 共同调用共享资格函数（覆盖学秘籍/未成年等过滤）', () => {
      const wp = readSource('src/components/WorldPanel.tsx');
      const domainSrc = readSource('src/domain/dispatchEligibility.ts');
      expect(wp).toContain("from '@/domain/dispatchEligibility'");
      expect(wp).toContain('canExplore(d).ok');
      expect(wp).toContain('canExploreAssistant(d).ok');
      expect(domainSrc).toContain('isLearningSecret');
      expect(domainSrc).toContain('ADULT_AGE');
    });
  });

  // ===== #10 兑换贡献价格信任调用方（阶段 4 · 任务 #27；定案：固定标准单价） =====
  describe('Bug #10 · 兑换贡献成本由 store 统一定价', () => {
    it('原材料兑换按固定单价扣贡献（与调用方传入价格无关），并拒绝 NaN/负数价格', () => {
      useGameStore.getState().newGame('原料定价宗');
      const d = useGameStore.getState().disciples[0];
      const exchange = useGameStore.getState().exchangeMaterialByDisciple as unknown as (...args: unknown[]) => { ok: boolean; reason?: string };

      const runOnce = (costParam: number) => {
        useGameStore.setState(st => ({
          herbInventory: 1000,
          disciples: st.disciples.map(x => (x.id === d.id ? { ...x, contributionPoints: 1000 } : x)),
        }));
        const r = exchange(d.id, 'herb', 2, costParam);
        const after = useGameStore.getState().disciples.find(x => x.id === d.id)!;
        return { r, afterPoints: after.contributionPoints };
      };

      const freeAttempt = runOnce(0);
      const paidAttempt = runOnce(50);
      expect(freeAttempt.r.ok).toBe(true);
      expect(1000 - freeAttempt.afterPoints, '传 0 价格也不能白拿原材料').toBeGreaterThan(0);
      expect(1000 - freeAttempt.afterPoints).toBe(1000 - paidAttempt.afterPoints);

      const nanAttempt = runOnce(NaN);
      expect(nanAttempt.r.ok).toBe(false);
      expect(nanAttempt.afterPoints).toBe(1000);
      expect(Number.isFinite(nanAttempt.afterPoints)).toBe(true);
    });

    it('成品兑换按固定单价扣贡献（与调用方传入价格无关），并拒绝 NaN 价格', () => {
      useGameStore.getState().newGame('成品定价宗');
      const d = useGameStore.getState().disciples[0];
      const pillType = Object.keys(PILL_CONFIGS)[0] as keyof typeof PILL_CONFIGS;
      const exchangeItem = useGameStore.getState().exchangeItemByDisciple as unknown as (...args: unknown[]) => { ok: boolean; reason?: string };

      const runOnce = (costParam: number) => {
        useGameStore.setState(st => ({
          pillInventory: [{ type: pillType, quantity: 10 }],
          disciples: st.disciples.map(x => (x.id === d.id ? { ...x, contributionPoints: 1000 } : x)),
        }));
        const r = exchangeItem(d.id, 'pill', pillType, costParam);
        const after = useGameStore.getState().disciples.find(x => x.id === d.id)!;
        return { r, afterPoints: after.contributionPoints };
      };

      const zeroAttempt = runOnce(0);
      const normalAttempt = runOnce(50);
      expect(zeroAttempt.r.ok).toBe(true);
      expect(1000 - zeroAttempt.afterPoints, '传 0 价格也不能白拿成品').toBeGreaterThan(0);
      expect(1000 - zeroAttempt.afterPoints).toBe(1000 - normalAttempt.afterPoints);

      const nanAttempt = runOnce(NaN);
      expect(nanAttempt.r.ok).toBe(false);
      expect(nanAttempt.afterPoints).toBe(1000);
    });
  });

  // ===== #11 普通试炼候选含未成年 & 派遣失败静默关窗（阶段 4 · 任务 #27） =====
  describe('Bug #11 · 试炼候选与失败反馈', () => {
    it('TrialCard 候选过滤包含成年门槛，且派遣失败展示原因而非静默关闭弹窗', () => {
      // 先确认 store 底线：未成年确实被拒（这条本身已达标）
      useGameStore.getState().newGame('试炼年龄宗');
      const baseTrial = useGameStore.getState().trials[0];
      const t = { ...(baseTrial || {}), id: 'rb-trial-age-check', status: 'available' } as (typeof baseTrial) & { status: 'available' };
      const minor = useGameStore.getState().disciples[0];
      useGameStore.setState(st => ({
        trials: [...st.trials.filter(x => x.id !== t.id), t],
        disciples: st.disciples.map(d => (d.id === minor.id ? { ...d, age: ADULT_AGE - 1 } : d)),
      }));
      const rStore = useGameStore.getState().dispatchDiscipleToTrial(t.id, minor.id);
      expect(rStore.ok).toBe(false);

      // UI 侧：候选人列表不得把未成年放进来，且 !r.ok 不得静默吞掉
      const wp = readSource('src/components/WorldPanel.tsx');
      const cardStart = wp.indexOf('const TrialCard');
      expect(cardStart).toBeGreaterThanOrEqual(0);
      const cardCandidateBlock = wp.slice(cardStart, wp.indexOf('const assignedDisciple', cardStart));
      expect(cardCandidateBlock).toContain('canDispatchTrial(d).ok');
      expect(wp).not.toContain('should not happen');
      // 派遣回调里 !r.ok 分支必须有实际提示动作（toast / error state / store notification），不能空块关窗
      expect(wp).toMatch(/if\s*\(\s*!\s*r\.ok\s*\)\s*\{[^}]*(?:toast|Toast|Error|error|reason|notify|Notify)[^}]*\}/);
    });
  });

  // ===== #12 遭遇战符箓按钮假死（阶段 4 · 任务 #27） =====
  describe('Bug #12 · 符箓按钮可点性与成功率一致', () => {
    it('消耗符箓按钮在加成无效时具备 disabled 禁用条件，不再可点却静默无反应', () => {
      const modal = readSource('src/components/ExplorationModal.tsx');
      const chosenIdx = modal.indexOf('{chosen && (');
      expect(chosenIdx).toBeGreaterThanOrEqual(0);
      const btnBlock = modal.slice(chosenIdx, modal.indexOf('</button>', chosenIdx) + 9);
      expect(btnBlock).toContain('消耗 1 张');
      expect(btnBlock).toMatch(/disabled\s*=\s*\{/);
      // 禁用条件或提示必须关联成功率加成比较（boosted 或等价判断）
      expect(btnBlock).toMatch(/boosted|successChance|disabledReason|canUse/);
    });
  });

  // ===== #13 时钟弹窗锁在 reset/restore 后失效 + 跨档 uiStore 残留（阶段 3 · 任务 #26） =====
  describe('Bug #13 · 弹窗暂停锁生命周期与跨档 UI 清理', () => {
    it('reset 与 restoreSnapshot 后，仍挂载未关闭的弹窗锁依然约束时钟，不能被 setPaused(false) 绕过', () => {
      useClockStore.getState().setPaused(false);
      // reset 场景：弹窗开着时 reset 不能把时钟变成未暂停状态
      useClockStore.getState().pauseForModal('rb-test-m1');
      expect(useClockStore.getState().paused).toBe(true);
      useClockStore.getState().reset();
      expect(useClockStore.getState().paused, '弹窗仍挂载期间 reset 后时钟应保持暂停').toBe(true);

      // restoreSnapshot 场景：读档恢复后玩家点「继续」也不能绕过仍未关闭的弹窗
      useClockStore.getState().pauseForModal('rb-test-m2');
      useClockStore.getState().restoreSnapshot({ speed: 1, paused: true, monthElapsed: 1000, tickElapsed: 1000 });
      useClockStore.getState().setPaused(false);
      expect(useClockStore.getState().paused, '未关闭弹窗仍持有锁时 setPaused(false) 不应恢复走时').toBe(true);

      // 弹窗真正关闭释放锁后才恢复
      useClockStore.getState().resumeForModal('rb-test-m1');
      useClockStore.getState().resumeForModal('rb-test-m2');
      expect(useClockStore.getState().paused).toBe(false);
    });

    it('newGame 与 loadFromSlot 清理跨档临时 UI 弹窗（showShop / activePanel / siegeReport 等不跨档残留）', () => {
      const backing = new Map<string, string>();
      const fakeLocalStorage = {
        get length() { return backing.size; },
        clear() { backing.clear(); },
        getItem(k: string) { return backing.has(k) ? backing.get(k)! : null; },
        key(i: number) { return Array.from(backing.keys())[i] ?? null; },
        removeItem(k: string) { backing.delete(k); },
        setItem(k: string, v: string) { backing.set(k, String(v)); },
      } as Storage;
      vi.stubGlobal('window', { localStorage: fakeLocalStorage });

      useGameStore.getState().newGame('跨档UI宗A');
      const slotIndex = 5;
      useGameStore.getState().saveToSlot(slotIndex);

      useUIStore.setState({ showShop: true, activePanel: 'people', showNotifications: true });
      useGameStore.getState().newGame('跨档UI宗B');
      let ui = useUIStore.getState();
      expect(ui.showShop).toBe(false);
      expect(ui.activePanel).toBeNull();
      expect(ui.showNotifications).toBe(false);

      useUIStore.setState({ showShop: true, activePanel: 'territory', showNotifications: true });
      expect(useGameStore.getState().loadFromSlot(slotIndex)).toBe(true);
      ui = useUIStore.getState();
      expect(ui.showShop).toBe(false);
      expect(ui.activePanel).toBeNull();
      expect(ui.showNotifications).toBe(false);
    });
  });

  // ===== #14 ESC 一键全关（阶段 5 · 任务 #28） =====
  describe('Bug #14 · ESC 浮层层级派发', () => {
    knownBug('Modal 使用共享浮层栈只在栈顶响应 ESC，GameLayout ESC 在浮层打开时让位', () => {
      const modal = readSource('src/components/ui/Modal.tsx');
      const game = readSource('src/pages/Game.tsx');
      expect(modal).toMatch(/overlayStack|isTopOverlay|isTopOverlay|registerOverlay|pushOverlay/);
      expect(modal).not.toMatch(/if\s*\(e\.key\s*!==\s*'Escape'\)\s*return;\s*e\.preventDefault\(\);\s*onClose\(\);/);
      expect(game).toMatch(/hasOpenOverlay|isOverlayOpen|overlayStack|openOverlayCount/);
    });
  });

  // ===== #15 主菜单退出在原生端无效（阶段 5 · 任务 #28） =====
  describe('Bug #15 · 原生退出路径', () => {
    knownBug('主菜单「离开此界」调用原生 exitApp 而非仅 window.close', () => {
      const mainMenu = readSource('src/components/MainMenu.tsx');
      expect(mainMenu).toMatch(/exitApp\s*\(/);
    });
  });
});
