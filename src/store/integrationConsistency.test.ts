import { beforeEach, describe, expect, it } from 'vitest';
import { useGameStore } from './gameStore';
import { useReformStore } from './reformStore';
import { useClockStore } from './clockStore';
import { sectHousingCapacity, sectJobSlots, buildCapacityReport } from '@/domain/capacity';
import { buildingCapacity } from '@/domain/buildingLookup';
import type { Disciple } from '@/types/disciple';

/**
 * 新旧系统一致性回归。
 * 这些用例锁死的不是某个功能，而是「同一件事只能有一个结果」：
 * 建筑/账本/人口面板必须共用同一份事实，否则玩家会看到两套互相打架的数字。
 * 阶段 11 去空间化后，地图不再持有第二份"设施"事实，只剩 buildings 一个来源。
 */
describe('新旧系统一致性', () => {
  beforeEach(() => {
    useGameStore.getState().newGame('一致性宗');
    useReformStore.getState().resetForNewGame(useGameStore.getState().disciples.length);
    useClockStore.getState().reset();
    useGameStore.setState({ spiritStones: 20000, reputation: 500 });
  });

  it('建筑停运开关只需要管 buildings 一份事实：停用→停摆，启用→恢复', () => {
    const game = useGameStore;
    game.setState({ buildings: game.getState().buildings.filter(b => b.type !== 'spirit_mine') });
    expect(game.getState().constructBuilding({ facilityId: 'mine:sync', blueprintId: 'spirit_mine' }).ok).toBe(true);

    game.getState().toggleBuilding('mine:sync');
    expect(game.getState().buildings.find(b => b.id === 'mine:sync')?.status).toBe('closed');

    game.getState().toggleBuilding('mine:sync');
    expect(game.getState().buildings.find(b => b.id === 'mine:sync')?.status).toBe('active');
  });

  it('升级/降级后建筑实例的等级与容量口径一致', () => {
    const game = useGameStore;
    const residence = game.getState().buildings.find(b => b.type === 'outer_residence')!;
    expect(residence).toBeTruthy();

    expect(game.getState().upgradeBuilding(residence.id)).toBe(true);
    const upgraded = game.getState().buildings.find(b => b.id === residence.id)!;
    expect(upgraded.level).toBe(residence.level + 1);
    expect(buildingCapacity(upgraded)).toBe(residence.level * 10 + 10);

    game.getState().downgradeBuilding(residence.id);
    const downgraded = game.getState().buildings.find(b => b.id === residence.id)!;
    expect(downgraded.level).toBe(residence.level);
    expect(buildingCapacity(downgraded)).toBe(buildingCapacity(residence));
  });

  it('住房/岗位只有建筑一个口径，容量报告与弟子面板同数', () => {
    const state = useGameStore.getState();
    const housing = sectHousingCapacity(state.buildings);
    expect(housing).toBeGreaterThan(0);
    const report = buildCapacityReport({
      date: { year: state.year, month: state.month },
      population: state.disciples.length,
      buildings: state.buildings,
    });
    expect(report.housingCapacity).toBe(housing);
    expect(report.laborDemand).toBe(sectJobSlots(state.buildings));
    // 住房超员必须按建筑口径算：人口 - 居所容量，不凭空多算也不因外围户口漏算。
    expect(report.housingOverflow).toBe(Math.max(0, state.disciples.length - housing));
  });

  it('未解锁建筑不能建造，且与解锁条件同源', () => {
    const game = useGameStore;
    expect(game.getState().sectLevel).toBe('founding');
    const result = game.getState().constructBuilding({ facilityId: 'tower:1', blueprintId: 'skyscraper_tower' });
    expect(result.ok).toBe(false);
    expect(result.reason).toContain('尚未解锁');
    expect(game.getState().buildings.some(b => b.type === 'skyscraper_tower')).toBe(false);
  });

  it('长老开洞府也走唯一建造入口，且洞府全宗仅可一座', () => {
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
    // 洞府已建成，重复建造必须被"全宗唯一"挡住，而不是造出第二座
    const again = game.getState().constructBuilding({ facilityId: 'cave:2', blueprintId: 'cave_mansion' });
    expect(again.ok).toBe(false);
    expect(again.reason).toContain('仅可建造一座');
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
