import { beforeEach, describe, expect, it } from 'vitest';
import { useGameStore } from './gameStore';
import { useReformStore } from './reformStore';
import { useClockStore } from './clockStore';
import { sectHousingCapacity, sectJobSlots, buildCapacityReport } from '@/domain/capacity';
import { buildingCapacity } from '@/domain/buildingLookup';
import { recommendPlots } from '@/domain/spacePlanning';
import type { Disciple } from '@/types/disciple';

/**
 * 新旧系统一致性回归。
 * 这些用例锁死的不是某个功能，而是「同一件事只能有一个结果」：
 * 地图/建筑/账本/人口面板必须共用同一份事实，否则玩家会看到两套互相打架的数字。
 */
describe('新旧系统一致性', () => {
  beforeEach(() => {
    useGameStore.getState().newGame('一致性宗');
    useReformStore.getState().resetForNewGame(useGameStore.getState().disciples.length);
    useClockStore.getState().reset();
    useGameStore.setState({ spiritStones: 20000, reputation: 500 });
  });

  it('地图停用与建筑停运是同一个开关：双向同步', () => {
    const game = useGameStore;
    const plots = recommendPlots(game.getState().sectSpace, 'spirit_mine', 1)[0];
    game.setState({ buildings: game.getState().buildings.filter(b => b.type !== 'spirit_mine') });
    expect(game.getState().placeSectFacility({ facilityId: 'mine:sync', blueprintId: 'spirit_mine', plotIds: plots }).ok).toBe(true);

    // 地图停用 → 建筑同步停运（否则地图说停摆、月结照发产出）
    game.getState().toggleSectFacility('mine:sync');
    expect(game.getState().sectSpace.placements.find(p => p.facilityId === 'mine:sync')?.operational).toBe(false);
    expect(game.getState().buildings.find(b => b.id === 'mine:sync')?.status).toBe('closed');

    // 建筑重新启用 → 地图同步恢复
    game.getState().toggleBuilding('mine:sync');
    expect(game.getState().buildings.find(b => b.id === 'mine:sync')?.status).toBe('active');
    expect(game.getState().sectSpace.placements.find(p => p.facilityId === 'mine:sync')?.operational).toBe(true);

    // 建筑面板停运 → 地图同步停摆（否则容量报告仍把它算作在用）
    game.getState().toggleBuilding('mine:sync');
    expect(game.getState().sectSpace.placements.find(p => p.facilityId === 'mine:sync')?.operational).toBe(false);
  });

  it('升级/降级后地图设施容量与建筑容量一致', () => {
    const game = useGameStore;
    const residence = game.getState().buildings.find(b => b.type === 'outer_residence')!;
    expect(residence).toBeTruthy();

    expect(game.getState().upgradeBuilding(residence.id)).toBe(true);
    const upgraded = game.getState().buildings.find(b => b.id === residence.id)!;
    const placement = game.getState().sectSpace.placements.find(p => p.facilityId === residence.id)!;
    expect(placement.level).toBe(upgraded.level);
    expect(placement.capacity).toBe(buildingCapacity(upgraded));

    game.getState().downgradeBuilding(residence.id);
    const downgraded = game.getState().buildings.find(b => b.id === residence.id)!;
    const placementAfter = game.getState().sectSpace.placements.find(p => p.facilityId === residence.id)!;
    expect(placementAfter.level).toBe(downgraded.level);
    expect(placementAfter.capacity).toBe(buildingCapacity(downgraded));
  });

  it('住房/岗位只有建筑一个口径，地图容量报告与弟子面板同数', () => {
    const state = useGameStore.getState();
    const housing = sectHousingCapacity(state.buildings);
    expect(housing).toBeGreaterThan(0);
    const report = buildCapacityReport({
      date: { year: state.year, month: state.month },
      population: state.disciples.length,
      space: state.sectSpace,
      buildings: state.buildings,
    });
    expect(report.housingCapacity).toBe(housing);
    expect(report.laborDemand).toBe(sectJobSlots(state.buildings));
    // 住房超员必须按建筑口径算：人口 - 居所容量，不凭空多算也不因外围户口漏算。
    expect(report.housingOverflow).toBe(Math.max(0, state.disciples.length - housing));
  });

  it('未解锁设施不能在地图上建造，且与解锁条件同源', () => {
    const game = useGameStore;
    expect(game.getState().sectLevel).toBe('founding');
    const plots = recommendPlots(game.getState().sectSpace, 'skyscraper_tower', 1)[0];
    const result = game.getState().placeSectFacility({
      facilityId: 'tower:1', blueprintId: 'skyscraper_tower', plotIds: plots,
    });
    expect(result.ok).toBe(false);
    expect(result.reason).toContain('尚未解锁');
    expect(game.getState().buildings.some(b => b.type === 'skyscraper_tower')).toBe(false);
  });

  it('长老开洞府也走地图唯一入口，不会出现没有落位的幽灵建筑', () => {
    const game = useGameStore;
    const state = game.getState();
    const gate = state.buildings.find(b => b.type === 'mountain_gate')!;
    // 洞府前置：山门 Lv.2
    game.setState({ buildings: state.buildings.map(b => (b.id === gate.id ? { ...b, level: 2 } : b)) });
    const base = game.getState().disciples[0];
    const elder: Disciple = { ...base, id: 'elder:cave', status: 'elder', contributionPoints: 3000 };
    game.setState({ disciples: [elder, ...game.getState().disciples.slice(1)], spiritStones: 20000 });

    expect(game.getState().buyCaveMansion(elder.id)).toBe(true);
    const cave = game.getState().buildings.find(b => b.type === 'cave_mansion');
    expect(cave).toBeTruthy();
    expect(game.getState().sectSpace.placements.some(p => p.facilityId === cave!.id)).toBe(true);
    // 洞府已在地图上，重复建造必须被“同类唯一”挡住，而不是造出第二座
    const plots = recommendPlots(game.getState().sectSpace, 'cave_mansion', 1)[0];
    const again = game.getState().placeSectFacility({ facilityId: 'cave:2', blueprintId: 'cave_mansion', plotIds: plots });
    expect(again.ok).toBe(false);
  });

  it('具名化与山门招募同价，不再有免费招弟子的第二条路径', () => {
    const game = useGameStore;
    // 初始外门居所正好住满，先扩容（与山门招募同一道门槛）
    const residence = game.getState().buildings.find(b => b.type === 'outer_residence')!;
    expect(game.getState().upgradeBuilding(residence.id)).toBe(true);
    useReformStore.getState().hydrateFromGame({ year: game.getState().year, month: game.getState().month, spiritStones: game.getState().spiritStones, disciples: game.getState().disciples });
    useReformStore.getState().inspectCandidates({ year: game.getState().year, month: 12 });
    const candidate = Object.values(useReformStore.getState().roster.candidates).find(c => c.status === 'observing');
    expect(candidate).toBeTruthy();

    const before = game.getState().spiritStones;
    const result = game.getState().nameReformCandidate(candidate!.id, '试剑');
    expect(result.ok).toBe(true);
    expect(result.cost).toBeGreaterThan(0);
    expect(game.getState().spiritStones).toBe(before - (result.cost ?? 0));
  });
});
