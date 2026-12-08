import { expect, it, vi } from 'vitest';
import { getTraditionRequirement, restoreAscension } from '@/domain/sectContinuity';
import { createInitialDisciple } from '@/utils/gameLogic';
import { useGameStore } from './gameStore';

it('飞升后遗泽只发一次，其他弟子继续经历 36 个月', () => {
  const store = useGameStore;
  store.getState().newGame('传承测试宗');
  const before = store.getState();
  const disciple = createInitialDisciple('elder', 'spirit');
  disciple.hiddenTalents.rootBone = 1000000;
  const tower = { ...before.buildings[0], type: 'skyscraper_tower' as const, status: 'active' as const };
  store.setState({ buildings: [...before.buildings, { ...tower, id: 'test-tower' }], disciples: [...before.disciples, disciple], spiritStones: 100000 });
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
  store.setState({ disciples: [teacher, student], libraryBooks: [], taskCounters: {} });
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
