import { beforeEach, describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { boundedResourceChange, clampNonNegative, getResourceAffordability } from '@/domain/resourceGuards';
import { getLearnBookAvailability } from '@/domain/learnBookEligibility';
import { createInitialDisciple } from '@/utils/gameLogic';
import type { BookConfig, BookTier, BookType } from '@/data/books';
import type { LearningBook } from '@/types/disciple';
import type { ChoiceEvent } from '@/types/game';
import { toEventView, useGameStore } from '@/store/gameStore';
import { canAffordChoice } from '@/domain/eventEngine';
import { GAME_EVENT_MAP } from '@/data/events';
import { SHOP_ITEMS } from '@/data/shop';

beforeEach(() => {
  useGameStore.getState().newGame('守卫测试宗');
});

function mkBook(overrides: Partial<BookConfig> = {}): BookConfig {
  return {
    id: 'test-book',
    type: 'technique',
    tier: 'qi',
    attribute: 'universal',
    name: '测试秘籍',
    description: '',
    cultivationBonus: 10,
    combatBonus: 5,
    quality: 50,
    learnDays: 1,
    ...overrides,
  };
}

function mkLearning(bookType: BookType, bookId: string, cultivationBonus: number, combatBonus: number): LearningBook {
  return {
    bookId,
    name: bookId,
    type: bookType,
    tier: 'qi' as BookTier,
    attribute: 'universal',
    cultivationBonus,
    combatBonus,
    progress: 0,
  } as LearningBook;
}

describe('契约 7.2 / 7.4 · 资源闸门与低余额边界不变量（R2 + R5）', () => {
  it('闸门钳制非负并拦截 NaN/Infinity，不把宗门扣成负债', () => {
    expect(boundedResourceChange(5, -80)).toBe(0);
    expect(boundedResourceChange(0, -1)).toBe(0);
    expect(boundedResourceChange(100, 25)).toBe(125);
    expect(boundedResourceChange(100, NaN)).toBe(100);
    expect(clampNonNegative(Number.NEGATIVE_INFINITY)).toBe(0);
  });

  it('可负担性判定给出人话原因，并与闸门结果一致', () => {
    const poor = getResourceAffordability(5, 3, { spiritStoneChange: -80, reputationChange: -10 });
    expect(poor.ok).toBe(false);
    expect(poor.reason).toContain('灵石不足');
    expect(poor.spiritStonesAfter).toBe(5);

    const lowRep = getResourceAffordability(500, 3, { reputationChange: -10 });
    expect(lowRep.ok).toBe(false);
    expect(lowRep.reason).toContain('声望不足');

    const ok = getResourceAffordability(100, 100, { spiritStoneChange: -80, reputationChange: -10 });
    expect(ok).toEqual({ ok: true, spiritStonesAfter: 20, reputationAfter: 90 });
  });

  it('分支抉择扣费超过余额时只扣到 0，灵石与声望均不为负', () => {
    useGameStore.setState({
      spiritStones: 5,
      reputation: 3,
      choiceEvent: {
        id: 'test-choice',
        title: '山门大典',
        description: '',
        choices: [{
          label: '举办大典',
          description: '',
          effects: { spiritStoneChange: -80, reputationChange: -10, notificationText: '大典' },
        }],
      } satisfies ChoiceEvent,
    });
    useGameStore.getState().resolveChoiceEvent(0);
    const s = useGameStore.getState();
    expect(s.spiritStones).toBe(0);
    expect(s.reputation).toBe(0);
    expect(s.choiceEvent).toBeNull();
  });

  it('灵石 5 连续触发月中建筑变故不会扣成负数', () => {
    for (let i = 0; i < 80; i++) {
      useGameStore.getState().tickWorldEvents();
      const s = useGameStore.getState();
      expect(s.spiritStones).toBeGreaterThanOrEqual(0);
      expect(s.reputation).toBeGreaterThanOrEqual(0);
      useGameStore.setState({ spiritStones: 5, reputation: 5 });
    }
  });
});

describe('契约 7.1 · 藏经阁学习资格单一真相源（R1 / 新 Bug #3）', () => {
  it('更高加成功法与战技允许自动替换，UI 与 store 同一判定', () => {
    const disciple = {
      ...createInitialDisciple('inner', 'qi'),
      contributionPoints: 500,
      learnedTechnique: mkLearning('technique', 'old-tech', 10, 3),
      learnedBattles: [mkLearning('battle', 'b1', 1, 10), mkLearning('battle', 'b2', 1, 20)],
    };
    const betterTech = getLearnBookAvailability(disciple, mkBook({ id: 'new-tech', cultivationBonus: 20 }), 50);
    expect(betterTech.ok).toBe(true);
    expect(betterTech.autoForget).toEqual({ bookType: 'technique', bookId: 'old-tech' });

    const betterBattle = getLearnBookAvailability(disciple, mkBook({ id: 'new-battle', type: 'battle', combatBonus: 30 }), 50);
    expect(betterBattle.ok).toBe(true);
    expect(betterBattle.autoForget).toEqual({ bookType: 'battle', bookId: 'b1' });

    const worseTech = getLearnBookAvailability(disciple, mkBook({ id: 'weak-tech', cultivationBonus: 5 }), 50);
    expect(worseTech.ok).toBe(false);
    expect(worseTech.reason).toContain('已学功法更好');

    const worseBattle = getLearnBookAvailability(disciple, mkBook({ id: 'weak-battle', type: 'battle', combatBonus: 5 }), 50);
    expect(worseBattle.ok).toBe(false);
    expect(worseBattle.reason).toContain('已学2本战技');
  });

  it('store.learnBook 实际执行自动替换，不要求玩家先手动遗忘', () => {
    const d = useGameStore.getState().disciples[0];
    const betterBook = mkBook({ id: 'auto-replace-tech', cultivationBonus: (d.learnedTechnique?.cultivationBonus ?? 0) + 10 });
    useGameStore.setState(state => ({
      libraryBooks: [...state.libraryBooks, betterBook],
      libraryCosts: { ...state.libraryCosts, qi: 0 },
      disciples: state.disciples.map(x => x.id === d.id
        ? { ...x, contributionPoints: 100, learningBook: null, learnedTechnique: mkLearning('technique', 'old-tech', 1, 1) }
        : x),
    }));
    const ok = useGameStore.getState().learnBook(d.id, betterBook.id);
    expect(ok).toBe(true);
    const after = useGameStore.getState().disciples.find(x => x.id === d.id);
    expect(after?.learnedTechnique).toBeNull();
    expect(after?.learningBook?.bookId).toBe(betterBook.id);
  });
});

describe('契约 7.1 / 7.3 · 事件上品丹与超时付费边界（新 Bug #4 / #5）', () => {
  it('D04 仅持有上品回灵丹时，UI 同源判定与 store 结算均认定可负担并扣除上品', () => {
    useGameStore.setState({
      pillInventory: [],
      refinedItems: { 'pill:recovery_pill': 1 },
      pendingEvents: [{ eventId: 'D04', triggeredAt: { year: 1, month: 1 }, expiresAt: 999 }],
      activeEventId: 'D04',
    });
    const state = useGameStore.getState();
    const choice = GAME_EVENT_MAP.D04.choices.find(c => c.id === 'b')!;
    expect(canAffordChoice(toEventView(state), choice).ok).toBe(true);
    const r = state.resolveEvent('D04', 'b', false);
    expect(r.ok).toBe(true);
    expect(useGameStore.getState().refinedItems?.['pill:recovery_pill']).toBe(0);
  });

  it('W06 全付费事件超时且付不起时安全作废，不零支出白拿精铁', () => {
    useGameStore.setState({
      spiritStones: 50,
      activeEventId: null,
      pendingEvents: [{ eventId: 'W06', triggeredAt: { year: 1, month: 1 }, expiresAt: 0 }],
    });
    const before = useGameStore.getState().specialMaterials?.refined_steel ?? 0;
    const forced = useGameStore.getState().resolveEvent('W06', 'b', true);
    expect(forced.ok).toBe(false);
    expect(useGameStore.getState().spiritStones).toBe(50);

    useGameStore.getState().expireEvents();
    const after = useGameStore.getState();
    expect(after.spiritStones).toBe(50);
    expect(after.specialMaterials?.refined_steel ?? 0).toBe(before);
    expect(after.pendingEvents.some(p => p.eventId === 'W06')).toBe(false);
    expect(after.notifications.some(n => n.title.includes('商队来访'))).toBe(true);
  });
});

describe('契约 8.2 · 手动灵石收支自动记账（成因 R4 / 新 Bug #6）', () => {
  it('兑换码、坊市买卖写具名备注；未具名的手动支出由差额闸门自动兜底', () => {
    expect(useGameStore.getState().useRedeemCode('xiuxian').ok).toBe(true);
    expect((useGameStore.getState().pendingLedgerNotes ?? []).some(n => n.includes('兑换码'))).toBe(true);

    const shop = useGameStore.getState().buyShopItem(SHOP_ITEMS[0].id);
    expect(shop.success).toBe(true);
    expect((useGameStore.getState().pendingLedgerNotes ?? []).some(n => n.includes('坊市购入'))).toBe(true);

    const before = (useGameStore.getState().pendingLedgerNotes ?? []).length;
    expect(useGameStore.getState().buyFood(2).success).toBe(true);
    const notes = useGameStore.getState().pendingLedgerNotes ?? [];
    expect(notes.length).toBeGreaterThan(before);
    expect(notes[notes.length - 1]).toContain('月内其他收支');
  });

  it('月结把手工备注并入月报后清空待记队列', () => {
    useGameStore.getState().useRedeemCode('xiuxian');
    expect((useGameStore.getState().pendingLedgerNotes ?? []).length).toBeGreaterThan(0);
    useGameStore.getState().nextMonth();
    expect((useGameStore.getState().pendingLedgerNotes ?? []).length).toBe(0);
  });
});

describe('契约 8.2 · 整局切换纪元闸门（阶段 9 / 第三轮实锤）', () => {
  it('同月 newGame 不把上局余额差记成「月内其他收支」假备注', () => {
    // 上局：兑换码后灵石 2000、备注已有内容
    useGameStore.getState().useRedeemCode('xiuxian');
    expect((useGameStore.getState().pendingLedgerNotes ?? []).length).toBeGreaterThan(0);
    // 同月（第 1 年第 1 月）开新局：余额差不得泄漏成假账
    useGameStore.getState().newGame('干净新局');
    const s = useGameStore.getState();
    expect(s.year).toBe(1);
    expect(s.month).toBe(1);
    expect(s.pendingLedgerNotes ?? []).toHaveLength(0);
  });

  it('同月 resetGame 同样不注入假备注', () => {
    useGameStore.getState().useRedeemCode('xiuxian');
    useGameStore.getState().resetGame();
    expect(useGameStore.getState().pendingLedgerNotes ?? []).toHaveLength(0);
  });

  it('同月读档不把读档差额记成假备注，备注与存档时逐条一致', () => {
    // node 环境无 window：临时挂内存 localStorage，跑完即拆
    const mem = new Map<string, string>();
    (globalThis as Record<string, unknown>).window = {
      localStorage: {
        getItem: (k: string) => mem.get(k) ?? null,
        setItem: (k: string, v: string) => void mem.set(k, String(v)),
        removeItem: (k: string) => void mem.delete(k),
        clear: () => void mem.clear(),
        key: (i: number) => Array.from(mem.keys())[i] ?? null,
        get length() { return mem.size; },
      },
    };
    try {
      const st = useGameStore.getState();
      // 出发探索 → 具名盘缠备注入账（1 条）
      const gov = (st as unknown as { currentMasterCharacterId?: string }).currentMasterCharacterId;
      const leader = st.disciples.find(d => d.identity !== 'master' && d.id !== gov && d.age >= 16 && d.status !== 'mortal');
      expect(st.initiateExploration('outer', leader!.id, true).ok).toBe(true);
      const savedNotes = useGameStore.getState().pendingLedgerNotes ?? [];
      expect(savedNotes.some(n => n.includes('盘缠'))).toBe(true);
      expect(useGameStore.getState().saveToSlot(0).ok).toBe(true);
      // 存档后再大额变动余额，制造「同月读档差额」
      useGameStore.getState().useRedeemCode('xiuxian');
      expect(useGameStore.getState().loadFromSlot(0)).toBe(true);
      const after = useGameStore.getState();
      expect(after.spiritStones).toBe(992); // 1000 - 8 盘缠，读档差额不记账
      expect(after.pendingLedgerNotes ?? []).toEqual(savedNotes);
    } finally {
      delete (globalThis as Record<string, unknown>).window;
    }
  });

  it('探索盘缠写具名备注，不再落入「月内其他收支」错文案兜底', () => {
    const st = useGameStore.getState();
    const gov = (st as unknown as { currentMasterCharacterId?: string }).currentMasterCharacterId;
    const leader = st.disciples.find(d => d.identity !== 'master' && d.id !== gov && d.age >= 16 && d.status !== 'mortal');
    expect(st.initiateExploration('outer', leader!.id, true).ok).toBe(true);
    const notes = useGameStore.getState().pendingLedgerNotes ?? [];
    expect(notes).toHaveLength(1);
    expect(notes[0]).toContain('盘缠');
    expect(notes[0]).not.toContain('月内其他收支');
  });
});

describe('成因防线源码守卫（R1 / R2 / R3 / R4）', () => {
  const read = (p: string) => readFileSync(join(process.cwd(), p), 'utf-8');

  it('UI 与 store 调用同源纯函数，不再手抄判定或裸加减', () => {
    expect(read('src/components/ChoiceEventModal.tsx')).toContain('getResourceAffordability(');
    expect(read('src/components/LibraryPanel.tsx')).toContain('getLearnBookAvailability(');
    expect(read('src/components/EventModal.tsx')).toContain('canAffordChoice(');
    expect(read('src/components/EventModal.tsx')).not.toContain('pillInventory.some(');
    const store = read('src/store/gameStore.ts');
    expect(store).toContain('boundedResourceChange(');
    expect(store).toContain('autoLedgerEpoch');
    // 阶段 9：整局切换必须经「上次所见纪元」识别，禁止退化回只比对 set 内纪元
    expect(store).toContain('autoLedgerLastSeenEpoch');
    expect(store).toContain('entryEpoch !== autoLedgerLastSeenEpoch');
    expect(store).not.toContain('spiritStones += ev.effects.spiritStoneChange');
    expect(store).not.toContain('spiritStones: state.spiritStones + (spiritStoneChange');
    expect(store).not.toContain('if (!auto)');
  });

  it('系统菜单 close 函数禁止自引用（阶段 10：useCallback 自递归曾致弹窗永远关不掉）', () => {
    const menu = read('src/components/SystemMenu.tsx');
    // 禁止任何 closeXxx = useCallback(() => closeXxx(...) 形式的自引用（递归栈溢出，关闭静默失效）
    const selfRecursive = menu.match(/const\s+(close\w+)\s*=\s*useCallback\(\s*\(\s*\)\s*=>\s*\{?\s*\1\s*\(/);
    expect(selfRecursive).toBeNull();
    // 三个系统弹窗的关闭必须直写 setState（保证按钮 / 遮罩 / ESC 三条路径都真实关窗）
    expect(menu).toContain('const closeSavePicker = useCallback(() => setShowSavePicker(false), []);');
    expect(menu).toContain('const closeRedeemCode = useCallback(() => { setShowRedeemCode(false); setRedeemResult(null); }, []);');
    expect(menu).toContain('const closeSettings = useCallback(() => setShowSettings(false), []);');
    // 三条关闭路径（按钮 / 遮罩 / 浮层栈 ESC）全部收敛到同一 close 函数，不得另起内联关窗
    expect(menu.match(/setShowSavePicker\(false\)/g)).toHaveLength(1);
    expect(menu.match(/setShowRedeemCode\(false\)/g)).toHaveLength(1);
    expect(menu.match(/setShowSettings\(false\)/g)).toHaveLength(1);
  });

  it('文案同源：组件不得私抄身份名表副本，身份枚举渲染必须走唯一翻译表（契约 9 / R4 手抄变体）', () => {
    // 历史：AllocationPanel / BuildingsPanel 曾各自私抄 DiscipleStatusDisplayNames，
    // BuildingsPanel 空态提示更直接吐出「身份准入：outer」英文枚举；ReformOverviewPanel
    // 曾直吐 character.identity（SectIdentity 英文枚举）。统一收编至 types/disciple.ts。
    const offenders = readdirSync(join(process.cwd(), 'src/components'))
      .filter(f => f.endsWith('.tsx'))
      .filter(f => read(`src/components/${f}`).match(/const\s+DiscipleStatusDisplayNames/));
    expect(offenders).toEqual([]);
    // 唯一短名表必须存在于权威位置，且两个面板都改为引用它
    expect(read('src/types/disciple.ts')).toContain('export const DiscipleStatusShortNames');
    expect(read('src/components/AllocationPanel.tsx')).toContain('DiscipleStatusShortNames[');
    expect(read('src/components/BuildingsPanel.tsx')).toContain('DiscipleStatusShortNames[');
    // 重构名册身份必须经 SectIdentityNames 翻译，禁止裸渲染 {character.identity}
    const reform = read('src/components/ReformOverviewPanel.tsx');
    expect(reform).toContain('SectIdentityNames[character.identity]');
    expect(reform).not.toMatch(/\{character\.identity\}/);
  });
});
