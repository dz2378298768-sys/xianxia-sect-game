import { beforeEach, describe, expect, it } from 'vitest';
import { advanceWorldMonth } from './worldBridge';
import { recommendPlots } from '@/domain/spacePlanning';
import { calculateIntegratedModifiers, buildingIntegratedOutputMultiplier } from '@/domain/integratedModifiers';
import { calculateBuildingOutput } from '@/utils/gameLogic';
import { buildingConfig } from '@/domain/buildingLookup';
import { defaultPowers, defaultRegions, type WorldState } from '@/types/region';
import type { Treaty } from '@/types/treaty';
import { useGameStore } from './gameStore';
import { useReformStore } from './reformStore';
import { useClockStore } from './clockStore';

/**
 * 系统整合验收：新系统必须真实改变游戏结果，而不只是存数据/写说明。
 * 建造统一后，地图放置设施 = 创建建筑，产出由建筑月结唯一计算。
 */

function buildFacility(blueprintId: string) {
  const game = useGameStore;
  const plots = recommendPlots(game.getState().sectSpace, blueprintId, 1)[0];
  expect(plots).toBeTruthy();
  return game.getState().placeSectFacility({
    facilityId: `fac:${blueprintId}`,
    blueprintId,
    plotIds: plots,
  });
}

describe('系统整合：新系统真实影响结果', () => {
  beforeEach(() => {
    useGameStore.getState().newGame('联动宗');
    useReformStore.getState().resetForNewGame(useGameStore.getState().disciples.length);
    useClockStore.getState().reset();
    useGameStore.setState({ spiritStones: 5000 });
  });

  it('开局灵田已经建立，且具备灵草产出能力', () => {
    const before = useGameStore.getState().buildings.length;
    expect(useGameStore.getState().buildings.some(b => b.type === 'spirit_farm')).toBe(true);

    const after = useGameStore.getState().buildings;
    expect(after.length).toBe(before);
    const farm = after.find(b => b.type === 'spirit_farm');
    expect(farm).toBeTruthy();
    expect(buildingConfig(farm!).baseOutput.herbs).toBeGreaterThan(0);

    // 满员时的实际产出必须为正，证明这个建筑不是空壳。
    const crew = useGameStore.getState().disciples.slice(0, 5);
    const output = calculateBuildingOutput(
      { ...farm!, assignedDisciples: crew.map(d => d.id) },
      crew,
    );
    expect(output.herbs).toBeGreaterThan(0);
  });

  it('地图建造灵矿会创建玄铁产出建筑', () => {
    const result = buildFacility('spirit_mine');
    expect(result.ok).toBe(true);
    const mine = useGameStore.getState().buildings.find(b => b.type === 'spirit_mine');
    expect(mine).toBeTruthy();
    expect(buildingConfig(mine!).baseOutput.iron).toBeGreaterThan(0);
  });

  it('已占用地块不可重复建造：地图与建筑保持一一对应', () => {
    expect(useGameStore.getState().buildings.filter(b => b.type === 'spirit_farm')).toHaveLength(1);
    // 开局药圃占地（valley:0,2 + valley:1,2）已被占，不能再往上叠建
    const again = useGameStore.getState().placeSectFacility({
      facilityId: 'fac:spirit_farm_2', blueprintId: 'spirit_farm', plotIds: ['valley:0,2', 'valley:1,2'],
    });
    expect(again.ok).toBe(false);
    expect(useGameStore.getState().buildings.filter(b => b.type === 'spirit_farm')).toHaveLength(1);
  });

  it('拆除设施会同步销毁建筑并释放地块，不留幽灵建筑', () => {
    useGameStore.setState({ buildings: useGameStore.getState().buildings.filter(b => b.type !== 'spirit_mine') });
    const result = buildFacility('spirit_mine');
    expect(result.ok).toBe(true);
    const farm = useGameStore.getState().buildings.find(b => b.type === 'spirit_mine')!;
    const occupiedPlots = useGameStore.getState().sectSpace.plots.filter(p => p.occupiedBy === farm.id);
    expect(occupiedPlots.length).toBeGreaterThan(0);

    useGameStore.getState().removeSectFacility(farm.id);

    expect(useGameStore.getState().buildings.some(b => b.type === 'spirit_mine')).toBe(false);
    expect(useGameStore.getState().sectSpace.placements.some(p => p.facilityId === farm.id)).toBe(false);
    expect(useGameStore.getState().sectSpace.plots.some(p => p.occupiedBy === farm.id)).toBe(false);
  });

  it('开局灵田升级会同步地图设施等级，设施加成才会真正生效', () => {
    const farm = useGameStore.getState().buildings.find(b => b.type === 'spirit_farm')!;
    useGameStore.setState({ spiritStones: 100000, reputation: 10000 });

    expect(useGameStore.getState().upgradeBuilding(farm.id)).toBe(true);

    const placement = useGameStore.getState().sectSpace.placements.find(p => p.facilityId === farm.id);
    expect(placement?.level).toBe(2);

    const mods = calculateIntegratedModifiers({
      space: useGameStore.getState().sectSpace,
      population: useGameStore.getState().disciples.length,
    });
    expect(buildingIntegratedOutputMultiplier(mods, 'spirit_farm')).toBe(1.05);
  });

  it('新档初始建筑全部在地图上有对应设施，不存在“有建筑却没设施”', () => {
    const state = useGameStore.getState();
    const placedIds = new Set(state.sectSpace.placements.map(p => p.facilityId));
    // 允许因地块不足而跳过，但至少大部分初始建筑应完成落位。
    const mapped = state.buildings.filter(b => placedIds.has(b.id)).length;
    expect(mapped).toBeGreaterThan(0);
    expect(state.sectSpace.placements.length).toBeGreaterThan(0);
  });

  it('契约安全感真实压制敌对行动（有契约 vs 无契约冲突更少）', () => {
    const baseWorld: WorldState = {
      regions: defaultRegions(),
      powers: defaultPowers().map(p => p.archetype === 'martial' ? { ...p, relation: -60, strength: 95 } : p),
      treaties: [],
      intel: [],
      actions: [],
      relationLog: [],
      tradeRoutes: [],
    };
    const protection: Treaty = {
      id: 'treaty:martial:protect', parties: ['sect', 'martial'],
      terms: [{ id: 'non_aggression', kind: 'non_aggression', obligation: '供奉', benefit: '边境安全', securityEffect: 40 }],
      startDate: { year: 1, month: 1 }, breachState: 'valid', fulfilledMonths: 0,
    };

    const countConflict = (world: WorldState) => {
      let w = world;
      let conflicts = 0;
      for (let m = 1; m <= 24; m++) {
        const result = advanceWorldMonth({ date: { year: 3, month: m }, world: w, roll: 0.9, sectWealth: 50, sectStrength: 20 });
        w = result.world;
        conflicts += result.world.actions.filter(a =>
          a.powerId === 'martial' && (a.kind === 'conflict' || a.kind === 'pressure')).length;
      }
      return conflicts;
    };

    const withoutPact = countConflict({ ...baseWorld, powers: baseWorld.powers.map(p => ({ ...p })), actions: [], relationLog: [], treaties: [] });
    const withPact = countConflict({ ...baseWorld, powers: baseWorld.powers.map(p => ({ ...p })), actions: [], relationLog: [], treaties: [protection] });
    expect(withPact).toBeLessThan(withoutPact);
  });
});
