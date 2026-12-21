import { generateOtherSect } from '@/utils/worldGenerator';
import { useReformStore } from './reformStore';
import { expect, it, vi } from 'vitest';
import { getTraditionRequirement, restoreAscension } from '@/domain/sectContinuity';
import { createInitialDisciple } from '@/utils/gameLogic';
import { useGameStore } from './gameStore';
import { normalizeWorldState } from './worldBridge';

it('飞升后遗泽只发一次，其他弟子继续经历 36 个月', () => {
  const store = useGameStore;
  store.getState().newGame('传承测试宗');
  const before = store.getState();
  const disciple = createInitialDisciple('elder', 'spirit');
  disciple.hiddenTalents.rootBone = 1000000;
  const tower = { ...before.buildings[0], type: 'skyscraper_tower' as const, status: 'active' as const };
  store.setState({ buildings: [...before.buildings, { ...tower, id: 'test-tower' }], disciples: [...before.disciples, disciple], spiritStones: 100000, settlementGuard: {} });
  const roll = vi.spyOn(Math, 'random').mockReturnValue(0.01);
  try {
    expect(store.getState().challengeSkyscraperTower(disciple.id).ascended).toBe(true);
  } finally { roll.mockRestore(); }
  expect(store.getState().challengeSkyscraperTower(disciple.id).success).toBe(false);
  expect(store.getState().spiritStones).toBe(100500);
  expect(store.getState().sectHistory[0].type).toBe('ascension');
  for (let i = 0; i < 36; i++) store.getState().nextMonth();
  const after = store.getState();
  expect(after.year * 12 + after.month).toBe(before.year * 12 + before.month + 36);
  expect(after.gameWon).toBe(true);
});

it('采药组队扣费一次，存档往返后全队可撤回', () => {
  const storage = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (k: string) => storage.get(k) ?? null, setItem: (k: string, v: string) => storage.set(k, v), removeItem: (k: string) => storage.delete(k) });
  vi.stubGlobal('window', { localStorage });
  try {
    const store = useGameStore;
    store.getState().newGame('药山');
    const team = ['a','b'].map(id => ({ ...createInitialDisciple('elder','qi'), id, age: 35 }));
    store.setState({ disciples: team, spiritStones: 40, unlockedExplorationRegions: ['outer'] });
    expect(store.getState().initiateExploration('outer','a',true,'b').ok).toBe(true);
    expect(store.getState().initiateExploration('outer','a',true,'b').ok).toBe(false);
    const id = store.getState().disciples[0].onTrialId!;
    store.getState().saveToSlot(1);
    store.getState().cancelTrial(id);
    expect(store.getState().loadFromSlot(1)).toBe(true);
    expect(store.getState().disciples.every(d => d.onTrialId === id)).toBe(true);
    expect(store.getState().trials.find(t => t.id === id)?.rewards.herbs).toBe(24);
    store.getState().cancelTrial(id);
    expect(store.getState().spiritStones).toBe(27);
    expect(store.getState().disciples.every(d => !d.onTrialId)).toBe(true);
  } finally { vi.unstubAllGlobals(); }
});

it('旧手动档的弟子和候选人各补一次出身，再存再读不会叠加', () => {
  const storage = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (k: string) => storage.get(k) ?? null, setItem: (k: string, v: string) => storage.set(k, v) });
  vi.stubGlobal('window', { localStorage });
  try {
    const store = useGameStore;
    store.getState().newGame('旧档测试宗');
    const legacy = createInitialDisciple('outer', 'qi');
    delete legacy.backgroundApplied;
    legacy.background = 'cultivation_family';
    legacy.hiddenTalents.rootBone = 98;
    legacy.hiddenTalents.spiritRhythm = 60;
    store.setState({ disciples: [legacy], recruitCandidates: [{ ...legacy, id: 'candidate' }] });
    for (let i = 0; i < 2; i++) {
      store.getState().saveToSlot(1);
      expect(store.getState().loadFromSlot(1)).toBe(true);
      const state = store.getState();
      for (const disciple of [state.disciples[0], state.recruitCandidates[0]]) {
        expect(disciple).toMatchObject({ backgroundApplied: true, hiddenTalents: { rootBone: 100, spiritRhythm: 65 } });
      }
    }
  } finally { vi.unstubAllGlobals(); }
});

it('旧胜利档和已点继续的旧档都恢复飞升记录，重复读取只记一次', () => {
  for (const gameWon of [false, true]) {
    const saved = { gameWon, victoryInfo: { discipleName: '青竹', year: 8, month: 2 } };
    const restored = restoreAscension(saved);
    expect(restored.gameWon).toBe(true);
    expect(restored.sectHistory).toHaveLength(1);
    expect(restoreAscension(restored)).toEqual(restored);
  }
});

it('满修为弟子暂缓时跳过月结突破，准许后恢复尝试', () => {
  const game = useGameStore;
  game.getState().newGame('冲关宗');
  const disciple = createInitialDisciple('inner', 'qi');
  game.setState({ disciples: [{ ...disciple, realmProgress: 100000 }], settlementGuard: {} });
  game.getState().setBreakthroughHold(disciple.id, true);
  game.getState().nextMonth();
  expect(game.getState().getDiscipleById(disciple.id)).toMatchObject({ realmStage: 'early', breakthroughAttempts: 0 });
  game.getState().setBreakthroughHold(disciple.id, false);
  game.getState().nextMonth();
  const updated = game.getState().getDiscipleById(disciple.id)!;
  expect(updated.realmStage !== 'early' || updated.breakthroughAttempts > 0).toBe(true);
});

it.each([
  ['丹道闻名', 'herbInventory'],
  ['炼器世家', 'ironInventory'],
  ['阵法传承', 'paperInventory'],
] as const)('%s 旧宗门外交字段不再入册，也不改动任何资源', (specialty, field) => {
  const game = useGameStore;
  game.getState().newGame('商约宗');
  const partner = {
    ...generateOtherSect('founding'), specialty, distance: 2000, favorability: 60,
    diplomaticStatus: 'ally' as const, tradeActive: true, tradeInvestment: 999, tradeFavorBonus: 20,
  };
  // 旧档形态：世界状态没有 sects，顶层 otherSects 里全是旧外交字段 → 迁入后只保留现行字段
  const world = { ...game.getState().worldState, sects: undefined };
  const migrated = normalizeWorldState(world, [partner]);
  expect(migrated.sects).toHaveLength(1);
  const sect = migrated.sects![0];
  expect(sect.name).toBe(partner.name);
  expect(sect.favorability).toBe(60);
  expect(sect.relation).toBe('friendly');
  expect(sect.treatyIds).toEqual([]);
  expect((sect as unknown as Record<string, unknown>).tradeInvestment).toBeUndefined();
  expect((sect as unknown as Record<string, unknown>).diplomaticStatus).toBeUndefined();
  // 旧外交字段不落任何资源：月结前后库存只受正常月结影响，不出现旧贸易/上贡条目
  game.getState().nextMonth();
  expect(game.getState().taskCounters[`allyTrade_${partner.id}`]).toBeUndefined();
  expect(game.getState().notifications.some(n => /附庸上贡|旧贸易|交易维护费/.test(n.title))).toBe(false);
  expect(game.getState()[field]).toBeGreaterThanOrEqual(0);
});

it('同月反复访求不会换人或重复收费', () => {
  const store = useGameStore;
  store.getState().newGame('招募测试');
  store.setState({ spiritStones: 10000 });
  const first = store.getState().recruitDisciple();
  const paid = store.getState().spiritStones;
  expect(first.candidates.length).toBeGreaterThan(0);
  expect(store.getState().recruitDisciple({ refresh: true })).toEqual(first);
  expect(store.getState().spiritStones).toBe(paid);
});

it('指定亲传学成同一本书时写入履历，并在师父生前满足传承门槛', () => {
  const store = useGameStore;
  store.getState().newGame('传艺宗');
  const teacher = createInitialDisciple('elder', 'qi');
  const student = createInitialDisciple('outer', 'qi');
  const book = { bookId: 'test-lineage', name: '养气诀', type: 'technique' as const, tier: 'qi' as const,
    cultivationBonus: 1, combatBonus: 0, progress: 100, totalDays: 2, isLearned: true };
  teacher.designatedHeirId = student.id;
  teacher.learnedTechnique = book;
  student.master = teacher.name;
  student.learningBook = { ...book, progress: 0, isLearned: false };
  teacher.age = student.age = 25;
  store.setState({ disciples: [teacher, student], libraryBooks: [], taskCounters: {}, settlementGuard: {} });
  store.getState().nextMonth();
  expect(store.getState().taskCounters.livingHeritage ?? 0).toBe(0);
  store.getState().nextMonth();
  const after = store.getState();
  expect(after.disciples.find(d => d.id === student.id)?.milestones?.map(m => m.title)).toContain('亲传出师');
  expect(after.disciples.some(d => d.id === teacher.id)).toBe(true);
  expect(getTraditionRequirement('eternal', after)?.current).toBe(1);
  store.getState().nextMonth();
  expect(store.getState().taskCounters.livingHeritage).toBe(1);
});

it('万古长青以已发生的师徒交接为据', () => {
  const state = { unlockedTalents: [], fallenDisciples: [] };
  expect(getTraditionRequirement('eternal', state)?.current).toBe(0);
  expect(getTraditionRequirement('eternal', { ...state, fallenDisciples: [{ enshrined: true, heirName: '明心' }] })?.current).toBe(1);
  expect(getTraditionRequirement('eternal', { ...state, unlockedTalents: ['a', 'b', 'c', 'd'] })?.current).toBe(0);
});

it('山门失守后可携一名传人重建，旧地/产业丢失且库存仅保留十分之一', () => {
  const game = useGameStore;
  game.getState().newGame('流亡宗');
  const original = game.getState();
  useReformStore.getState().hydrateFromGame(original);
  const heir = original.disciples[0];
  game.setState({ sectCollapsed: true, sectCollapseReason: '山门失守', pendingEvents: [{ eventId: 'old-sect-event', triggeredAt: { year: 1, month: 1 }, expiresAt: 99 }], spiritStones: 1001, herbInventory: 99, ironInventory: 50, paperInventory: 20, worldState: { ...original.worldState, sectExiled: true, regions: original.worldState.regions.map(r => r.id === 'home' ? { ...r, controlledBy: 'martial' } : r) } });
  const result = game.getState().rebuildSect(heir.id, 'vein');
  expect(result.ok).toBe(true);
  const rebuilt = game.getState();
  expect(rebuilt).toMatchObject({ sectCollapsed: false, sectName: '流亡宗·流亡', sectLevel: 'founding', spiritStones: 100, herbInventory: 9, ironInventory: 5, paperInventory: 2, buildings: [], productionOrders: [] });
  expect(rebuilt.pendingEvents).toEqual([]);
  expect(rebuilt.disciples.map(d => d.id)).toEqual([heir.id]);
  expect(rebuilt.worldState.sectExiled).toBe(false);
  expect(rebuilt.worldState.sectRegionId).toBe('vein');
  expect(rebuilt.worldState.regions.find(r => r.id === 'home')?.controlledBy).toBe('martial');
  expect(rebuilt.worldState.tradeRoutes).toHaveLength(0);
  const organization = useReformStore.getState().organization;
  expect(organization.leadership.currentMasterCharacterId).toBe(heir.id);
  expect(organization.characters[heir.id]?.status).toBe('active');
  expect(organization.characters[heir.id]?.history.some(event => event.type === 'sect_founding')).toBe(true);
  expect(organization.characters[heir.id]?.mentorId).toBeUndefined();
  expect(Object.values(organization.characters).filter(character => character.id !== heir.id)).toHaveLength(original.disciples.length - 1);
  expect(Object.values(organization.characters).some(character => character.id !== heir.id && character.status === 'departed')).toBe(true);
  expect(useReformStore.getState().hydrated).toBe(true);
  expect(rebuilt.sectHistory[0].description).toContain('青冥灵脉谷');
  expect(rebuilt.sectHistory[0].title).toBe('流亡传人重立山门');
  expect(useReformStore.getState().population.reduce((n, group) => n + Object.values(group.ageBands).reduce((a, b) => a + b, 0), 0)).toBe(90);
  expect(rebuilt.disciples).toHaveLength(1);
});

it('敌对势力经真实月结夺取山门，传人迁址后可再经营百年', () => {
  const game = useGameStore;
  const roll = vi.spyOn(Math, 'random').mockReturnValue(0.9);
  try {
    game.getState().newGame('薪火宗');
    const original = game.getState();
    const world = original.worldState;
    game.setState({
      spiritStones: 12000,
      worldState: {
        ...world,
        powers: world.powers.map(power => power.id === 'martial'
          ? { ...power, regionIds: ['home'], relation: -100, strength: 1000000 }
          : power),
      },
    });
    for (let n = 0; n < 12 && !game.getState().sectCollapsed; n++) game.getState().nextMonth();
    const lost = game.getState();
    expect(lost).toMatchObject({ sectCollapsed: true, worldState: { sectExiled: true } });
    expect(lost.worldState.actions).toContainEqual(expect.objectContaining({ powerId: 'martial', kind: 'conflict', regionId: 'home' }));
    expect(lost.worldState.regions.find(region => region.id === 'home')?.controlledBy).toBe('martial');
    expect(lost.rebuildSect(lost.disciples[0].id, 'home').ok).toBe(false);
    const heir = lost.disciples[0];
    expect(lost.rebuildSect(heir.id, 'vein').ok).toBe(true);
    const start = game.getState();
    expect(start).toMatchObject({ sectCollapsed: false, worldState: { sectRegionId: 'vein', sectExiled: false } });
    expect(start.disciples).toHaveLength(1);
    expect(start.disciples[0]).toMatchObject({ id: heir.id, identity: 'master' });
    // 里程碑事件在重建当刻写入；sectHistory 是 200 条滚动窗口，
    // 跨越 1200 个月后早期事件本就会被后续事件挤出，故在此刻断言写入。
    expect(game.getState().sectHistory.some(entry => entry.title === '流亡传人重立山门')).toBe(true);
    for (let n = 1; n <= 1200; n++) {
      game.getState().nextMonth();
      const after = game.getState();
      expect(after.year * 12 + after.month).toBe(start.year * 12 + start.month + n);
      expect(after.sectCollapsed).toBe(false);
      expect(Number.isFinite(after.spiritStones)).toBe(true);
      for (const stock of [after.foodInventory, after.herbInventory, after.ironInventory, after.paperInventory]) {
        expect(Number.isFinite(stock)).toBe(true);
        expect(stock).toBeGreaterThanOrEqual(0);
      }
    }
    const final = game.getState();
    expect(final.spiritStones).toBeGreaterThan(0);
    expect(final.disciples.length).toBeGreaterThan(0);
    const annualReviews = final.historyState.periods.filter(period => period.kind === 'annual' && period.worldReview);
    expect(annualReviews.at(-1)?.worldReview).toMatchObject({
      seat: '青冥灵脉谷',
      powers: expect.arrayContaining([expect.objectContaining({ id: 'martial', holdings: expect.arrayContaining(['宗门山门']) })]),
    });
    expect(new Set(annualReviews.map(period => period.year)).size).toBe(annualReviews.length);
    expect(final.worldState.regions.find(region => region.id === 'home')?.controlledBy).toBe('martial');
  } finally { roll.mockRestore(); }
});

it('无道统传人时不得通过重建动作复活', () => {
  const game = useGameStore;
  game.getState().newGame('断绝宗');
  game.setState({ sectCollapsed: true, worldState: { ...game.getState().worldState, sectExiled: true }, disciples: [] });
  expect(game.getState().rebuildSect('missing').ok).toBe(false);
  expect(game.getState().sectCollapsed).toBe(true);
});

it('两处招募入口共享同一人，重复确认和退回均不重复结算', () => {
  const game = useGameStore;
  game.getState().newGame('山门测试');
  game.setState({ spiritStones: 100000, disciples: [], buildings: game.getState().buildings.map(b => ({ ...b, residents: [], assignedDisciples: [] })) });
  const [first, second] = game.getState().recruitDisciple().candidates;
  const population = () => useReformStore.getState().population.reduce((n, group) => n + Object.values(group.ageBands).reduce((a, b) => a + b, 0), 0);
  const before = population();
  expect(game.getState().nameReformCandidate(first.id, '沈砚')).toMatchObject({ ok: true });
  const paid = game.getState().spiritStones;
  expect(game.getState().recruitConfirmDisciple(first).ok).toBe(false);
  expect(game.getState().spiritStones).toBe(paid);
  expect(population()).toBe(before - 1);
  const disciple = game.getState().disciples[0];
  expect(disciple.age).toBe(first.age);
  expect(disciple.hiddenTalents).toEqual(first.hiddenTalents);
  expect(useReformStore.getState().organization.characters[disciple.id]).toMatchObject({ name: '沈砚', age: first.age, attributes: { cultivation: first.hiddenTalents.rootBone, physique: first.hiddenTalents.constitution } });
  game.getState().clearRecruitCandidates();
  expect(useReformStore.getState().roster.candidates[second.id].status).toBe('returned');
  expect(population()).toBe(before - 1);
  useReformStore.getState().inspectCandidates({ year: 1, month: 12 });
  const annual = Object.values(useReformStore.getState().roster.candidates).find(c => c.id.startsWith('candidate:'))!;
  expect(game.getState().nameReformCandidate(annual.id, '青竹').ok).toBe(true);
  expect(game.getState().nameReformCandidate(annual.id, '青竹').ok).toBe(false);
  expect(game.getState().disciples.filter(d => d.name === '青竹')).toHaveLength(1);
  const named = game.getState().disciples.find(d => d.name === '青竹')!;
  expect(useReformStore.getState().organization.characters[named.id]).toMatchObject({ age: named.age, attributes: { cultivation: named.hiddenTalents.rootBone, physique: named.hiddenTalents.constitution } });
  expect(population()).toBe(before - 2);
});

it('损坏槽位不会部分覆盖当前宗门或人物', () => {
  const data = new Map<string, string>();
  const storage = { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => data.set(key, value) };
  vi.stubGlobal('window', { localStorage: storage });
  vi.stubGlobal('localStorage', storage);
  try {
    const game = useGameStore.getState();
    game.newGame('存档宗');
    game.saveToSlot(0);
    const original = data.get('sect-save-slots')!;
    game.newGame('当前宗');
    const before = useReformStore.getState().exportSnapshot();
    for (const patch of [{ reformSnapshot: {} }, { recruitCandidates: null }, { disciples: null }]) {
      const slots = JSON.parse(original);
      Object.assign(slots[0].snapshot, patch);
      data.set('sect-save-slots', JSON.stringify(slots));
      expect(game.loadFromSlot(0)).toBe(false);
      expect(useGameStore.getState().sectName).toBe('当前宗');
      expect(useReformStore.getState().exportSnapshot()).toEqual(before);
    }
  } finally { vi.unstubAllGlobals(); }
});

it('自动档必须同时匹配内外版本，缺失版本也提示重开', async () => {
  const data = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => data.set(k, v) });
  try {
    vi.resetModules();
    const { useGameStore: game } = await import('./gameStore');
    game.getState().newGame('版本宗');
    const current = JSON.parse(data.get('sect-game-save')!);
    for (const envelope of [{ ...current, version: 22 }, { state: current.state }, { ...current, state: { ...current.state, saveFormatVersion: 0 } }, { ...current, state: { ...current.state, settlementGuard: { lastSettlementId: 42 } } }]) {
      data.set('sect-game-save', JSON.stringify(envelope));
      await game.persist.rehydrate();
      expect(game.getState()).toMatchObject({ showMainMenu: true, unsupportedSaveNotice: true });
    }
    data.set('sect-game-save', JSON.stringify(current));
    await game.persist.rehydrate();
    expect(game.getState()).toMatchObject({ sectName: '版本宗', unsupportedSaveNotice: false });
  } finally { vi.unstubAllGlobals(); }
});
