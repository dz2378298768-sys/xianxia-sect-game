import { beforeEach, describe, expect, it } from 'vitest';
import { useGameStore } from './gameStore';
import { useReformStore } from './reformStore';
import { useClockStore } from './clockStore';
import { saveToSlot, loadFromSlot } from '@/utils/saveSlots';
import { normalizeSectSpace } from './spaceBridge';
import { isFacilityRoadConnected, recommendPlots, REGION_GRID } from '@/domain/spacePlanning';

function makeStorage(): Storage {
  const storage = new Map<string, string>();
  return {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => { storage.set(key, value); },
    removeItem: (key: string) => { storage.delete(key); },
  } as Storage;
}

describe('批次 B：空间经营端到端', () => {
  beforeEach(() => {
    useGameStore.getState().newGame('空间宗');
    useReformStore.getState().resetForNewGame(useGameStore.getState().disciples.length);
    useClockStore.getState().reset();
    useGameStore.setState({ spiritStones: 5000 });
  });

  it('新档初始建筑已落位到地图，地块与区域结构完整', () => {
    const { sectSpace, buildings } = useGameStore.getState();
    expect(sectSpace.plots).toHaveLength(REGION_GRID.cols * REGION_GRID.rows * 2); // 6×6×2 = 72
    // 初始两区可建；另有待开垦区域以锁定态登记（开垦后才产生地块）
    expect(sectSpace.regions.filter(r => !r.locked)).toHaveLength(2);
    expect(sectSpace.regions.filter(r => r.locked).length).toBeGreaterThan(0);
    // 初始建筑应尽量落位，但不会超过建筑总数（一建筑一设施）。
    expect(sectSpace.placements.length).toBeGreaterThan(0);
    expect(sectSpace.placements.length).toBeLessThanOrEqual(buildings.length);
    // 山门至少有一面紧贴空地（预留入口通道），否则开局无路可铺、全宗运输减半
    const gate = sectSpace.placements.find(p => p.blueprintId === 'mountain_gate')!;
    const gatePlot = sectSpace.plots.find(p => gate.plotIds.includes(p.id))!;
    const freeNeighbor = sectSpace.plots.some(p => p.regionId === gatePlot.regionId
      && Math.abs(p.x - gatePlot.x) + Math.abs(p.y - gatePlot.y) === 1 && !p.occupiedBy);
    expect(freeNeighbor).toBe(true);
    // 开局即铺好中轴神道、东西两巷与北岭驿道，并沿神道摆上石灯与赤枫；全部初始建筑运输 100%
    expect(sectSpace.roads).toHaveLength(4);
    expect(sectSpace.decorations).toHaveLength(8);
    for (const p of sectSpace.placements) {
      expect(isFacilityRoadConnected(sectSpace, p.facilityId), `${p.blueprintId} 应已通路`).toBe(true);
    }
  });

  it('生产建筑允许同类多实例，唯一核心设施仍禁止重复', () => {
    const game = useGameStore;
    const space = game.getState().sectSpace;
    const farmPlots = recommendPlots(space, 'spirit_farm', 1)[0];
    expect(farmPlots).toBeTruthy();
    const farm = game.getState().placeSectFacility({ facilityId: 'farm:second', blueprintId: 'spirit_farm', plotIds: farmPlots });
    expect(farm.ok).toBe(true);
    expect(game.getState().buildings.filter(b => b.type === 'spirit_farm')).toHaveLength(2);

    const gatePlots = recommendPlots(game.getState().sectSpace, 'mountain_gate', 1)[0];
    const duplicateGate = game.getState().placeSectFacility({ facilityId: 'gate:second', blueprintId: 'mountain_gate', plotIds: gatePlots });
    expect(duplicateGate.ok).toBe(false);
    expect(duplicateGate.reason).toContain('仅可建造一座');
  });

  it('玩家在地图建造：占用地块并同步建楼，启停与拆除可还原', () => {
    const game = useGameStore;
    const plots = recommendPlots(game.getState().sectSpace, 'spirit_mine', 1)[0];
    expect(plots).toBeTruthy();

    const r = game.getState().placeSectFacility({
      facilityId: 'mine:1', blueprintId: 'spirit_mine', plotIds: plots,
    });
    expect(r.ok, r.reason).toBe(true);
    // 地图设施与建筑一一绑定
    expect(game.getState().buildings.some(b => b.type === 'spirit_mine')).toBe(true);
    expect(game.getState().sectSpace.placements.some(p => p.facilityId === 'mine:1')).toBe(true);

    // 同类建筑已存在时，重复建造被拒绝
    const bad = game.getState().placeSectFacility({
      facilityId: 'mine:2', blueprintId: 'spirit_mine', plotIds: plots,
    });
    expect(bad.ok).toBe(false);

    game.getState().toggleSectFacility('mine:1');
    expect(game.getState().sectSpace.placements.find(p => p.facilityId === 'mine:1')?.operational).toBe(false);

    game.getState().removeSectFacility('mine:1');
    expect(game.getState().sectSpace.placements.some(p => p.facilityId === 'mine:1')).toBe(false);
    expect(game.getState().buildings.some(b => b.type === 'spirit_mine')).toBe(false);
    expect(game.getState().sectSpace.plots.find(p => p.id === plots[0])?.occupiedBy).toBeUndefined();
  });

  it('存档往返保留空间状态，损坏或缺字段用初始空间兜底', () => {
    const game = useGameStore;
    const before = game.getState().sectSpace.placements.length;
    game.setState({ buildings: game.getState().buildings.filter(b => b.type !== 'spirit_mine') });
    const plots = recommendPlots(game.getState().sectSpace, 'spirit_mine', 1)[0];
    game.getState().placeSectFacility({ facilityId: 'mine:1', blueprintId: 'spirit_mine', plotIds: plots });
    expect(game.getState().sectSpace.placements.length).toBe(before + 1);

    const storage = makeStorage();
    saveToSlot(0, useGameStore.getState() as never, storage, useClockStore.getState().getSnapshot());
    const loaded = loadFromSlot(0, storage);
    expect(loaded.ok).toBe(true);
    if (!loaded.ok) return;
    const restored = normalizeSectSpace(loaded.snapshot.sectSpace);
    expect(restored.placements.length).toBe(before + 1);
    expect(normalizeSectSpace(null).plots).toHaveLength(REGION_GRID.cols * REGION_GRID.rows * 2);
  });
});
