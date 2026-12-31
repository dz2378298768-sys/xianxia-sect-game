import { describe, it, expect, beforeEach, vi } from 'vitest';
import { useGameStore } from '@/store/gameStore';
import { useReformStore } from '@/store/reformStore';
import { useClockStore } from '@/store/clockStore';
import { GAME_EVENTS, GAME_EVENT_MAP } from '@/data/events';
import { applyEventEffects, canAffordChoice } from '@/domain/eventEngine';

import type { EventEffect, EventStateView, PendingEvent } from '@/types/event';
import type { Disciple } from '@/types/disciple';
import type { Building } from '@/types/building';
import type { PendingChainEvent } from '@/types/game';
import { createInitialDisciple, getMaintenanceCostByLevel, calculateDiscipleCombatPower, SKYSCRAPER_TOWER_COMBAT_POWER } from '@/utils/gameLogic';
import { computeMaintenance, computeMonthlyContribution } from '@/domain/balance';
import { getAbsMonth } from '@/types/event';
import { eventFlagRemainingMonths } from '@/domain/eventFlags';
import { SectLevelDiscipleCap } from '@/data/sectLevels';

/**
 * 文案 / 弟子 / 事件逻辑专项回归（docs/BUG_HUNTING_STANDARD.md 续篇）。
 * 每条用例对应一条曾真实复现的缺陷：定向效果静默失效、文案与数值相反、
 * 收徒绕过上限、离宗带走装备、死路径污染状态等。
 */

const RESIDENCE_TYPES = ['outer_residence', 'inner_residence', 'core_residence', 'cave_mansion'];

function pendingOf(eventId: string, targetDiscipleId?: string): PendingEvent {
  const s = useGameStore.getState();
  return {
    eventId,
    triggeredAt: { year: s.year, month: s.month },
    targetDiscipleId,
    expiresAt: s.year * 12 + s.month + 6,
  };
}

function homesOf(buildings: Building[], id: string): Building[] {
  return buildings.filter(b => RESIDENCE_TYPES.includes(b.type) && b.assignedDisciples.includes(id));
}

describe('文案 / 弟子 / 事件逻辑专项回归', () => {
  beforeEach(() => {
    useGameStore.getState().newGame('寻虫宗');
    useReformStore.getState().resetForNewGame(useGameStore.getState().disciples.length);
    useClockStore.getState().reset();
  });

  // —— 1. 配置守卫：凡带「定向效果」的选项，事件必须声明 targetDisciple ——
  it('事件配置：所有定向效果（满意度/修为/灵根/贡献/功法/逐出）都配有 targetDisciple', () => {
    const targeted: (keyof EventEffect)[] = [
      'satisfaction', 'realmProgress', 'spiritRootQuality', 'contribution',
      'learnRandomTechnique', 'removeDisciple',
    ];
    const offenders: string[] = [];
    for (const ev of GAME_EVENTS) {
      for (const choice of ev.choices) {
        const effects: EventEffect[] = [
          ...choice.effects,
          ...(choice.gamble?.successEffects ?? []),
          ...(choice.gamble?.failureEffects ?? []),
        ];
        const used = targeted.filter(k => effects.some(e => e[k] !== undefined));
        if (used.length > 0 && !ev.targetDisciple) {
          offenders.push(`${ev.id}「${ev.title}」${choice.id}: ${used.join(',')}`);
        }
      }
    }
    // 没有 targetDisciple 的定向效果会被 applyEventEffects 静默丢弃（D14/D15/D16/S16/O06 曾整条失效）
    expect(offenders).toEqual([]);
  });

  // —— 2. D14/D15/S16/O06：文案说「弟子们」，效果就应惠及全体弟子 ——
  it('D14 采药遇险：搜救成功全体弟子满意度 +6（不再静默失效）', () => {
    const s = useGameStore.getState();
    const before = s.disciples.length;
    expect(before).toBeGreaterThan(0);
    useGameStore.setState({
      disciples: s.disciples.map(d => ({ ...d, satisfaction: 50 })),
      pendingEvents: [pendingOf('D14')],
    });
    const res = useGameStore.getState().resolveEvent('D14', 'a');
    expect(res.ok).toBe(true);
    const after = useGameStore.getState().disciples;
    expect(after.every(d => d.satisfaction === 56)).toBe(true);
  });

  it('O06 春霖及时：抢种灵谷全体弟子满意度 +3', () => {
    const s = useGameStore.getState();
    useGameStore.setState({
      disciples: s.disciples.map(d => ({ ...d, satisfaction: 50 })),
      pendingEvents: [pendingOf('O06')],
    });
    expect(useGameStore.getState().resolveEvent('O06', 'a').ok).toBe(true);
    expect(useGameStore.getState().disciples.every(d => d.satisfaction === 53)).toBe(true);
  });

  // —— 3. S05 长老争权：「支持大长老」应让目标长老净得 +10，其余长老 -10，与文案「威望更隆 / 面有愠色」一致 ——
  it('S05 支持大长老：受支持的长老满意度 +10，其余长老 -10', () => {
    const s = useGameStore.getState();
    const [target, other] = s.disciples.slice(0, 2).map(d => ({
      ...d, status: 'elder' as const, satisfaction: 50,
    }));
    useGameStore.setState({
      disciples: s.disciples.map(d => d.id === target.id ? target : d.id === other.id ? other : d),
      pendingEvents: [pendingOf('S05', target.id)],
    });
    expect(useGameStore.getState().resolveEvent('S05', 'a').ok).toBe(true);
    const after = useGameStore.getState().disciples;
    const t = after.find(d => d.id === target.id)!;
    const o = after.find(d => d.id === other.id)!;
    expect(t.satisfaction).toBe(60);
    expect(o.satisfaction).toBe(40);
  });

  // —— 4. W08 流民求庇：收徒不得越过宗门的弟子上限 ——
  it('W08 择其伶俐者入门：宗门满员时不再新增弟子，并给出提示', () => {
    const s = useGameStore.getState();
    const cap = SectLevelDiscipleCap[s.sectLevel] as number;
    const seed = s.disciples[0];
    const filled: Disciple[] = Array.from({ length: cap }, (_, i) => ({
      ...seed, id: `fill_${i}`, name: `填员${i}`,
    }));
    useGameStore.setState({ disciples: filled, pendingEvents: [pendingOf('W08')] });
    expect(filled.length).toBe(cap);
    const res = useGameStore.getState().resolveEvent('W08', 'a');
    expect(res.ok).toBe(true);
    const after = useGameStore.getState();
    expect(after.disciples.length).toBe(cap);
    expect(after.notifications.some(n => n.content.includes('名额已满') || n.content.includes('未能再收新人'))).toBe(true);
  });

  it('W08 择其伶俐者入门：未满员时新弟子有床位且不超上限', () => {
    const s = useGameStore.getState();
    const before = s.disciples.length;
    useGameStore.setState({ pendingEvents: [pendingOf('W08')] });
    expect(useGameStore.getState().resolveEvent('W08', 'a').ok).toBe(true);
    const after = useGameStore.getState();
    expect(after.disciples.length).toBe(before + 1);
    const newcomer = after.disciples[after.disciples.length - 1];
    expect(homesOf(after.buildings, newcomer.id).length).toBeGreaterThanOrEqual(1);
  });

  // —— 5. 事件放行弟子：随身装备与背包必须归还宗门库房 ——
  it('D06 放行：离宗弟子的法器/符箓/背包物品全部收归仓库，不再凭空消失', () => {
    const s = useGameStore.getState();
    const target: Disciple = {
      ...s.disciples[0],
      equippedArtifact: 'flying_sword',
      equippedTalisman: 'fire_talisman',
      backpack: [{ kind: 'pill', itemType: 'recovery_pill', quantity: 2 }],
    };
    useGameStore.setState({
      disciples: s.disciples.map(d => d.id === target.id ? target : d),
      artifactInventory: [],
      talismanInventory: [],
      pillInventory: [],
      pendingEvents: [pendingOf('D06', target.id)],
    });
    expect(useGameStore.getState().resolveEvent('D06', 'b').ok).toBe(true);
    const after = useGameStore.getState();
    expect(after.disciples.some(d => d.id === target.id)).toBe(false);
    expect(after.artifactInventory.find(a => a.type === 'flying_sword')?.quantity ?? 0).toBeGreaterThanOrEqual(1);
    expect(after.talismanInventory.find(t => t.type === 'fire_talisman')?.quantity ?? 0).toBeGreaterThanOrEqual(1);
    expect(after.pillInventory.find(p => p.type === 'recovery_pill')?.quantity ?? 0).toBeGreaterThanOrEqual(2);
  });

  // —— 6. 逐出弟子：同样人走物留，且清理关注列表 ——
  it('kickDisciple：被逐出弟子的装备与背包收归库房，关注列表同步清理', () => {
    const s = useGameStore.getState();
    const target: Disciple = {
      ...s.disciples[0],
      equippedArtifact: 'flying_sword',
      equippedBeast: 'jade_rabbit',
      backpack: [{ kind: 'pill', itemType: 'recovery_pill', quantity: 3 }],
    };
    useGameStore.setState({
      disciples: s.disciples.map(d => d.id === target.id ? target : d),
      artifactInventory: [],
      beastInventory: [],
      pillInventory: [],
      followedDiscipleIds: [target.id],
    });
    const res = useGameStore.getState().kickDisciple(target.id);
    expect(res.ok).toBe(true);
    const after = useGameStore.getState();
    expect(after.disciples.some(d => d.id === target.id)).toBe(false);
    expect(after.followedDiscipleIds).not.toContain(target.id);
    expect(after.artifactInventory.find(a => a.type === 'flying_sword')?.quantity ?? 0).toBeGreaterThanOrEqual(1);
    expect(after.beastInventory.find(b => b.type === 'jade_rabbit')?.quantity ?? 0).toBeGreaterThanOrEqual(1);
    expect(after.pillInventory.find(p => p.type === 'recovery_pill')?.quantity ?? 0).toBeGreaterThanOrEqual(3);
  });

  // —— 7. 月结满意度：旧版「status=mortal 临时标记」死路径已删除，不会留下凡人状态的不死弟子 ——
  it('月结：低满意度弟子不再被标成 status=mortal 留在名册里', () => {
    const s = useGameStore.getState();
    const target: Disciple = {
      ...s.disciples[0],
      maxSatisfactionLossWork: 20,
      maxSatisfactionLossResidence: 40,
    };
    // 让目标弟子既无工作也无居所，满意度会被算到 60 以下
    useGameStore.setState({
      disciples: s.disciples.map(d => d.id === target.id ? target : d),
      buildings: s.buildings.map(b => ({ ...b, assignedDisciples: b.assignedDisciples.filter(id => id !== target.id) })),
    });
    const spy = vi.spyOn(Math, 'random').mockReturnValue(0.0999);
    try {
      useGameStore.getState().nextMonth();
    } finally {
      spy.mockRestore();
    }
    const after = useGameStore.getState();
    expect(after.disciples.some(d => d.status === 'mortal')).toBe(false);
    expect(after.disciples.some(d => d.id === target.id)).toBe(true);
  });

  // —— 8. 月结居所口径：杂役无床位同样算「居所不匹配」 ——
  it('月结：杂役弟子没有床位时也会累计居所不满', () => {
    const s = useGameStore.getState();
    const target: Disciple = { ...s.disciples[0], status: 'servant', maxSatisfactionLossResidence: 0 };
    useGameStore.setState({
      disciples: s.disciples.map(d => d.id === target.id ? target : d),
      buildings: s.buildings.map(b => ({ ...b, assignedDisciples: b.assignedDisciples.filter(id => id !== target.id) })),
    });
    useGameStore.getState().nextMonth();
    const got = useGameStore.getState().disciples.find(d => d.id === target.id);
    expect(got).toBeTruthy();
    expect(got!.maxSatisfactionLossResidence).toBeGreaterThanOrEqual(1);
  });

  // —— 9. 连锁事件：effects.karmaChange 不再被丢弃 ——
  it('连锁事件到期时 karmaChange 正确结算', () => {
    const s = useGameStore.getState();
    const currentMonthTotal = s.year * 12 + s.month;
    const chain: PendingChainEvent = {
      chainId: 'chain_karma_test',
      scheduledMonth: currentMonthTotal,
      event: {
        id: 'chain_karma_test',
        triggerEventId: 'treasure_fall',
        triggerChoice: '拱手让出',
        delayMonths: 0,
        title: '仁义之名远播',
        description: '测试用连锁事件',
        type: 'auspicious',
        effects: { karmaChange: 5, notificationText: '正邪度+5' },
        oneTime: true,
      },
    };
    // 避开年末的正邪度自然回归：把月份调到非 12 月
    useGameStore.setState({
      month: 6,
      karma: 0,
      pendingChainEvents: [chain],
    });
    useGameStore.getState().nextMonth();
    expect(useGameStore.getState().karma).toBe(5);
  });

  // —— 10. 招收确认：师傅的 apprenticeIds 同步登记新弟子 ——
  it('recruitConfirmDisciple：认师时同步写入师傅的 apprenticeIds', () => {
    const s = useGameStore.getState();
    const master: Disciple = { ...s.disciples[0], realm: 'spirit', apprenticeIds: [] };
    useGameStore.setState({
      disciples: s.disciples.map(d => d.id === master.id ? master : d),
      spiritStones: 5000,
    });
    const { candidates } = useGameStore.getState().recruitDisciple();
    expect(candidates.length).toBeGreaterThan(0);
    const candidate = candidates[0];
    const res = useGameStore.getState().recruitConfirmDisciple(candidate, '新弟子甲');
    expect(res.ok).toBe(true);
    const after = useGameStore.getState();
    const newcomer = after.disciples.find(d => d.name === '新弟子甲')!;
    expect(newcomer).toBeTruthy();
    expect(newcomer.masterId).toBeTruthy();
    const masterAfter = after.disciples.find(d => d.id === newcomer.masterId)!;
    expect(masterAfter).toBeTruthy();
    expect(masterAfter.apprenticeIds).toContain(newcomer.id);
  });

  // —— 11. W12 郡守求丹：「慷慨赠丹」须实付一枚回灵丹，不再倒赚灵石 ——
  it('W12 慷慨赠丹：以回灵丹为代价换善名，不再出现「赠丹却净赚灵石」', () => {
    const ev = GAME_EVENT_MAP['W12'];
    const choice = ev.choices.find(c => c.id === 'a')!;
    expect(choice.cost?.pill).toBe('recovery_pill');
    expect(choice.cost?.spiritStones ?? 0).toBe(0);
    expect(choice.effects.some(e => (e.spiritStones ?? 0) > 0)).toBe(false);
  });

  // —— 12. 上品丹药也能支付事件丹药成本 ——
  it('事件丹药成本：只有上品（开光）回灵丹时也可支付并正确扣除', () => {
    const view = {
      sectLevel: 'founding', spiritStones: 0, pillInventory: [],
      refinedItems: { 'pill:recovery_pill': 1 },
    } as unknown as EventStateView;
    const choice = GAME_EVENT_MAP['W12'].choices.find(c => c.id === 'a')!;
    expect(canAffordChoice(view, choice).ok).toBe(true);

    useGameStore.setState({
      pillInventory: [],
      refinedItems: { 'pill:recovery_pill': 1 },
      pendingEvents: [pendingOf('W12')],
    });
    const res = useGameStore.getState().resolveEvent('W12', 'a');
    expect(res.ok).toBe(true);
    const after = useGameStore.getState();
    expect(after.refinedItems['pill:recovery_pill'] ?? 0).toBe(0);
  });

  // —— 13. 事件引擎守卫：满员时 addDisciple 不产生收徒请求 ——
  it('applyEventEffects：宗门的弟子达上限时 addDisciple 被拦下并标记 blocked', () => {
    const s = useGameStore.getState();
    const cap = SectLevelDiscipleCap[s.sectLevel] as number;
    const seed = s.disciples[0];
    const filled: Disciple[] = Array.from({ length: cap }, (_, i) => ({ ...seed, id: `cap_${i}`, name: `满员${i}` }));
    const ev = GAME_EVENT_MAP['W08'];
    const choice = ev.choices.find(c => c.id === 'a')!;
    const view = {
      sectLevel: s.sectLevel, spiritStones: 0, pillInventory: [], refinedItems: {},
      herbInventory: 0, ironInventory: 0, paperInventory: 0, specialMaterials: {},
      disciples: filled, buildings: [], libraryBooks: [],
      unlockedPillRecipes: [], unlockedArtifactRecipes: [], unlockedTalismanRecipes: [],
      reputation: 0, karma: 0, otherSects: [], treaties: [],
      artifactInventory: [], talismanInventory: [], beastInventory: [],
      pendingEvents: [], eventHistory: [], eventCooldowns: {},
      year: s.year, month: s.month,
    } as unknown as EventStateView;
    const res = applyEventEffects(view, ev, choice, undefined, () => 0);
    expect(res.patch.addDiscipleRequest).toBeUndefined();
    expect(res.patch.addDiscipleBlocked).toBe(true);
  });
});

describe('数据标准化：建筑数值文案对齐与离宗人走物留', () => {
  it('灵田与灵矿不再是零维护：Lv1 月维护 = 维护表首项 × 1/3 取整', () => {
    expect(computeMaintenance('spirit_farm', 1)).toBe(5);
    expect(computeMaintenance('spirit_mine', 1)).toBe(7);
    expect(getMaintenanceCostByLevel('spirit_farm', 1)).toBe(5);
    expect(getMaintenanceCostByLevel('spirit_mine', 1)).toBe(7);
  });

  it('后勤署在岗有贡献：基础 6 + 灵韵加成，与文案「每月+6贡献」一致', () => {
    const d = createInitialDisciple('servant', 'qi');
    // 固定非庶务专精（丹道），避免随机 constitution/personality/background 触发庶务匹配 +3 导致偶发 8→11
    d.hiddenTalents = { ...d.hiddenTalents, rootBone: 0, spiritRhythm: 50, constitution: 0, daoFate: 0 };
    d.personality = 'diligent';
    d.background = 'cultivation_family';
    // servant 身份本身无贡献收入/支出，全部来自堂口：6 + floor(50/25) = 8（丹道不匹配后勤署）
    expect(computeMonthlyContribution(d, { type: 'logistics_hall', status: 'active' })).toBe(8);
    // 反向钉住：若刻意切成庶务专精匹配后勤署，则按设计额外 +3
    const stewardD = { ...d, personality: 'generous' as const, background: 'common_folk' as const, hiddenTalents: { ...d.hiddenTalents, constitution: 100 } };
    expect(computeMonthlyContribution(stewardD, { type: 'logistics_hall', status: 'active' })).toBe(11);
    // 没有堂口时保持 0，确保不是身份基础值带来的巧合
    expect(computeMonthlyContribution(d, null)).toBe(0);
  });

  it('飞升弟子人走物留：随身法器与行囊收归库房，关注列表与任务同步清理', () => {
    const store = useGameStore;
    store.getState().newGame('飞升物留宗');
    const before = store.getState();
    const d = createInitialDisciple('elder', 'spirit');
    d.hiddenTalents.rootBone = 1000000;
    d.equippedArtifact = 'flying_sword';
    d.backpack = [{ kind: 'pill', itemType: 'recovery_pill', quantity: 2 }];
    const tower = { ...before.buildings[0], type: 'skyscraper_tower' as const, status: 'active' as const, id: 'test-tower' };
    const artifactBefore = before.artifactInventory.find(a => a.type === 'flying_sword')?.quantity ?? 0;
    const pillBefore = before.pillInventory.find(p => p.type === 'recovery_pill')?.quantity ?? 0;
    store.setState({
      buildings: [...before.buildings, tower],
      disciples: [...before.disciples, d],
      spiritStones: 100000,
      followedDiscipleIds: [d.id],
      settlementGuard: {},
    });
    const roll = vi.spyOn(Math, 'random').mockReturnValue(0.01);
    try {
      expect(store.getState().challengeSkyscraperTower(d.id).ascended).toBe(true);
    } finally {
      roll.mockRestore();
    }
    const after = store.getState();
    expect(after.disciples.some(x => x.id === d.id)).toBe(false);
    expect(after.spiritStones).toBe(100500);
    expect(after.artifactInventory.find(a => a.type === 'flying_sword')?.quantity ?? 0).toBe(artifactBefore + 1);
    expect(after.pillInventory.find(p => p.type === 'recovery_pill')?.quantity ?? 0).toBe(pillBefore + 2);
    expect(after.followedDiscipleIds).not.toContain(d.id);
  });
});

describe('事件标记消费方：ascension_buff 接入通天塔渡劫胜率', () => {
  function runChallenge(flags: Record<string, number>) {
    const store = useGameStore;
    store.getState().newGame('护法气运宗');
    const s0 = store.getState();
    const d = createInitialDisciple('elder', 'spirit');
    d.hiddenTalents = { ...d.hiddenTalents, rootBone: 700, spiritRhythm: 0, daoFate: 0 };
    const tower = { ...s0.buildings[0], type: 'skyscraper_tower' as const, status: 'active' as const, id: 'test-tower' };
    store.setState({
      buildings: [...s0.buildings, tower],
      disciples: [...s0.disciples, d],
      eventFlags: flags,
      settlementGuard: {},
    });
    const power = calculateDiscipleCombatPower(d);
    expect(power).toBeGreaterThanOrEqual(SKYSCRAPER_TOWER_COMBAT_POWER);
    const base = power / (power + SKYSCRAPER_TOWER_COMBAT_POWER);
    // 同一个运气结果（-10% 浮动 + 夹在两侧之间的骰点）下，有无气运加成结果相反
    const roll = vi.spyOn(Math, 'random')
      .mockReturnValueOnce(0)
      .mockReturnValueOnce(base - 0.05);
    try {
      return store.getState().challengeSkyscraperTower(d.id);
    } finally {
      roll.mockRestore();
    }
  }

  it('气运生效期（24 个月内）同一运气判定由败转胜；未写入或过期则不加成', () => {
    useGameStore.getState().newGame('护法气运宗');
    const s = useGameStore.getState();
    const absNow = getAbsMonth(s.year, s.month);

    expect(runChallenge({ ascension_buff: absNow }).ascended).toBe(true);
    expect(runChallenge({}).ascended).toBe(false);
    expect(runChallenge({ ascension_buff: absNow - 24 }).ascended).toBe(false);
    expect(runChallenge({ ascension_buff: absNow - 23 }).ascended).toBe(true);
  });

  it('eventFlagRemainingMonths 边界：写入当月计第 1 个月，满期归零', () => {
    // 绝对月 100 = 第 8 年第 5 月
    expect(eventFlagRemainingMonths({ ascension_buff: 100 }, 'ascension_buff', 8, 5)).toBe(24);
    expect(eventFlagRemainingMonths({ ascension_buff: 100 }, 'ascension_buff', 10, 4)).toBe(1);
    expect(eventFlagRemainingMonths({ ascension_buff: 100 }, 'ascension_buff', 10, 5)).toBe(0);
    expect(eventFlagRemainingMonths({}, 'ascension_buff', 8, 5)).toBe(0);
    expect(eventFlagRemainingMonths({ unknown_flag: 100 }, 'unknown_flag', 8, 5)).toBe(0);
  });
});
