import { beforeEach, describe, expect, it } from 'vitest';
import { mergeSavedGame, useGameStore } from './gameStore';
import { useReformStore } from './reformStore';
import { sectHousingCapacity, sectJobSlots, sectWorkers } from '@/domain/capacity';
import { buildingCapacity } from '@/domain/buildingLookup';
import { migrateLegacyStarterResidence } from '@/utils/gameLogic';
import { CURRENT_SAVE_FORMAT_VERSION } from '@/utils/saveSlots';

/**
 * 山门容纳口径与旧档居所迁移：
 * - 在岗只算工作堂口，居所住宿不算在岗；
 * - 旧档 Lv1/10 床的起始外门居所读档补到 Lv10/100 床，且补过一次后玩家降级不会被反复补回。
 */
describe('山门容纳口径与旧档居所迁移', () => {
  beforeEach(() => {
    useGameStore.getState().newGame('容纳宗');
    useReformStore.getState().resetForNewGame(useGameStore.getState().disciples.length);
  });

  it('在岗人数不含居所住宿：居所里住满弟子也不会被算成在岗', () => {
    const state = useGameStore.getState();
    const residence = state.buildings.find(b => b.type === 'outer_residence')!;
    const residentIds = state.disciples.map(d => d.id);
    // 旧逻辑会把居所 assignedDisciples 也计入 sectWorkers
    const buildings = state.buildings.map(b => (b.id === residence.id ? { ...b, assignedDisciples: residentIds } : b));
    const workers = sectWorkers(buildings);
    expect(workers).toBeLessThanOrEqual(state.disciples.length);
    expect(workers).toBe(0);
  });

  it('新局床位为 100，能覆盖全宗 100 人；具名岗位只统计非居所建筑', () => {
    const state = useGameStore.getState();
    expect(sectHousingCapacity(state.buildings)).toBe(100);
    const namedSlots = state.buildings.filter(b => b.type !== 'outer_residence' && b.type !== 'inner_residence' && b.type !== 'core_residence' && b.type !== 'cave_mansion').reduce((sum, b) => sum + buildingCapacity(b), 0);
    expect(sectJobSlots(state.buildings)).toBe(namedSlots);
    const residence = state.buildings.find(b => b.type === 'outer_residence')!;
    expect(residence.starterBedsGranted).toBe(true);
    // 开局 10 名具名弟子都住在居所：住客不算在岗，当前没有弟子挂靠工作堂口
    expect(residence.assignedDisciples.length).toBe(state.disciples.length);
    expect(sectWorkers(state.buildings)).toBe(0);
  });

  it('旧档起始外门居所 Lv1/10 床：读档一次性补到 Lv10/100 床并同步空间设施', () => {
    const state = useGameStore.getState();
    const legacyBuildings = state.buildings.map(b => {
      if (b.id !== 'outer_residence_0') return b;
      const copy = { ...b, level: 1 };
      delete copy.starterBedsGranted;
      return copy;
    });
    const legacySpace = {
      ...state.sectSpace,
      placements: state.sectSpace.placements.map(p => (p.facilityId === 'outer_residence_0' ? { ...p, level: 1, capacity: 10 } : p)),
    };
    const snapshot = {
      ...state,
      saveFormatVersion: CURRENT_SAVE_FORMAT_VERSION,
      buildings: legacyBuildings,
      sectSpace: legacySpace,
    };
    const restored = mergeSavedGame(snapshot, state);
    const residence = restored.buildings.find(b => b.id === 'outer_residence_0')!;
    expect(residence.level).toBe(10);
    expect(buildingCapacity(residence)).toBe(100);
    expect(residence.starterBedsGranted).toBe(true);
    const placement = restored.sectSpace.placements.find(p => p.facilityId === 'outer_residence_0')!;
    expect(placement.level).toBe(10);
    expect(placement.capacity).toBe(100);
    expect(sectHousingCapacity(restored.buildings)).toBe(100);
  });

  it('补过床后玩家把起始居所降级，再次读档不会被重新补回', () => {
    const state = useGameStore.getState();
    const downgraded = state.buildings.map(b => (b.id === 'outer_residence_0' ? { ...b, level: 1 } : b));
    expect(downgraded.find(b => b.id === 'outer_residence_0')?.starterBedsGranted).toBe(true);
    // 迁移函数本身必须幂等，且尊重已打标的建筑
    const once = migrateLegacyStarterResidence(downgraded);
    expect(once.find(b => b.id === 'outer_residence_0')?.level).toBe(1);
    const restored = mergeSavedGame({ ...state, saveFormatVersion: CURRENT_SAVE_FORMAT_VERSION, buildings: downgraded }, state);
    expect(restored.buildings.find(b => b.id === 'outer_residence_0')?.level).toBe(1);
    expect(buildingCapacity(restored.buildings.find(b => b.id === 'outer_residence_0')!)).toBe(10);
  });

  it('已成为新局口径（Lv10/100 床）的旧档只补标记，不改数值', () => {
    const migrated = migrateLegacyStarterResidence([
      { id: 'outer_residence_0', type: 'outer_residence', level: 10, discipleCapacity: 100 },
    ]);
    expect(migrated[0]).toEqual({ id: 'outer_residence_0', type: 'outer_residence', level: 10, discipleCapacity: 100, starterBedsGranted: true });
  });
});
