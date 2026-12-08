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

it('旧胜利档和已点继续的旧档都恢复飞升记录，重复读取只记一次', () => {
  for (const gameWon of [false, true]) {
    const saved = { gameWon, victoryInfo: { discipleName: '青竹', year: 8, month: 2 } };
    const restored = restoreAscension(saved);
    expect(restored.gameWon).toBe(true);
    expect(restored.sectHistory).toHaveLength(1);
    expect(restoreAscension(restored)).toEqual(restored);
  }
});

it('供奉英灵或完成流派研习都能满足万古长青的传承条件', () => {
  const state = { unlockedTalents: [], fallenDisciples: [] };
  expect(getTraditionRequirement('eternal', state)?.current).toBe(0);
  expect(getTraditionRequirement('eternal', { ...state, fallenDisciples: [{ enshrined: true }] })?.current).toBe(1);
  expect(getTraditionRequirement('eternal', { ...state, unlockedTalents: ['a', 'b', 'c', 'd'] })?.current).toBe(1);
});
