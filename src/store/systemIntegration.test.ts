import { beforeEach, describe, expect, it } from 'vitest';
import { advanceWorldMonth } from './worldBridge';
import { calculateIntegratedModifiers, buildingIntegratedOutputMultiplier } from '@/domain/integratedModifiers';
import { calculateBuildingOutput } from '@/utils/gameLogic';
import { buildingConfig } from '@/domain/buildingLookup';
import { districtOfBuilding } from '@/domain/sectDistricts';
import { defaultPowers, defaultRegions, type WorldState } from '@/types/region';
import type { Treaty } from '@/types/treaty';
import { useGameStore } from './gameStore';
import { useReformStore } from './reformStore';
import { useClockStore } from './clockStore';

/**
 * 系统整合验收：新系统必须真实改变游戏结果，而不只是存数据/写说明。
 * 阶段 11 去空间化后：建筑直接建造（constructBuilding），没有地块/道路/落位，
 * 产出由建筑月结唯一计算。
 */

function buildFacility(blueprintId: string) {
  return useGameStore.getState().constructBuilding({
    facilityId: `fac:${blueprintId}`,
    blueprintId: blueprintId as never,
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

  it('直接建造灵矿会扣除灵石并创建玄铁产出建筑', () => {
    const beforeStones = useGameStore.getState().spiritStones;
    const cost = buildingConfig({ type: 'spirit_mine' }).buildCost?.spiritStones ?? 0;
    const result = buildFacility('spirit_mine');
    expect(result.ok).toBe(true);
    const mine = useGameStore.getState().buildings.find(b => b.type === 'spirit_mine');
    expect(mine).toBeTruthy();
    expect(buildingConfig(mine!).baseOutput.iron).toBeGreaterThan(0);
    expect(useGameStore.getState().spiritStones).toBe(beforeStones - cost);
  });

  it('已有唯一建筑不可再建（山门全宗仅可一座）', () => {
    expect(useGameStore.getState().buildings.filter(b => b.type === 'mountain_gate')).toHaveLength(1);
    const again = useGameStore.getState().constructBuilding({ blueprintId: 'mountain_gate' });
    expect(again.ok).toBe(false);
    expect(again.reason).toContain('仅可建造一座');
    expect(useGameStore.getState().buildings.filter(b => b.type === 'mountain_gate')).toHaveLength(1);
  });

  it('拆除建筑会同步销毁建筑并解除弟子任职，不留幽灵数据', () => {
    const result = buildFacility('spirit_mine');
    expect(result.ok).toBe(true);
    const mine = useGameStore.getState().buildings.find(b => b.type === 'spirit_mine')!;
    const someDisciple = useGameStore.getState().disciples.find(d => d.status !== 'mortal');
    if (someDisciple) {
      useGameStore.setState({
        disciples: useGameStore.getState().disciples.map(d =>
          d.id === someDisciple.id ? { ...d, assignedBuilding: mine.id } : d),
      });
    }

    useGameStore.getState().demolishBuilding(mine.id);

    expect(useGameStore.getState().buildings.some(b => b.type === 'spirit_mine')).toBe(false);
    if (someDisciple) {
      expect(useGameStore.getState().disciples.find(d => d.id === someDisciple.id)?.assignedBuilding).toBeNull();
    }
  });

  it('灵田升级后建筑等级加成真正生效（修正链按建筑取等级）', () => {
    const farm = useGameStore.getState().buildings.find(b => b.type === 'spirit_farm')!;
    useGameStore.setState({ spiritStones: 100000, reputation: 10000 });

    expect(useGameStore.getState().upgradeBuilding(farm.id)).toBe(true);

    const mods = calculateIntegratedModifiers({
      buildings: useGameStore.getState().buildings,
      population: useGameStore.getState().disciples.length,
    });
    expect(buildingIntegratedOutputMultiplier(mods, 'spirit_farm')).toBe(1.05);
  });

  it('开局每座建筑都在配置表且有所属片区（地图上找得到）', () => {
    const state = useGameStore.getState();
    expect(state.buildings.length).toBeGreaterThan(0);
    for (const b of state.buildings) {
      expect(buildingConfig(b)).toBeTruthy();
      expect(districtOfBuilding(b.type)).toBeDefined();
    }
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
