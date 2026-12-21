import { describe, it, expect } from 'vitest';
import type { SectSpaceState } from '@/types/space';
import { createInitialBuildings } from '@/utils/gameLogic';
import {
  createInitialSpace,
  seedSpaceFromBuildings,
  syncSpaceWithBuildings,
} from '@/domain/spacePlanning';
import { createEmptySectSpace, repairLoadedSettlement, seedInitialSettlement } from './spaceBridge';

/** 有开局建筑、已落位、但从未铺路的空间——模拟道路系统上线前的旧存档规整结果。 */
const legacySpaceWithoutRoads = (): SectSpaceState => {
  const placed = seedSpaceFromBuildings(createInitialSpace(), createInitialBuildings());
  return { ...placed, roads: [], decorations: [] };
};

describe('读档自愈：旧存档缺失路网时补铺开局石板路', () => {
  it('原始存档没有 roads 字段时，补铺开局路网（石板消失 bug 的根治）', () => {
    const space = legacySpaceWithoutRoads();
    expect(space.roads).toHaveLength(0);

    const repaired = repairLoadedSettlement(space, { ...space, roads: undefined });
    expect(repaired.roads.length).toBeGreaterThan(0);
    expect(repaired.roads.flatMap(r => r.plotIds).length).toBeGreaterThan(0);
  });

  it('原始存档明确记录空 roads（玩家主动拆光）时不补，尊重玩家操作', () => {
    const space = legacySpaceWithoutRoads();
    const kept = repairLoadedSettlement(space, { ...space, roads: [] });
    expect(kept.roads).toHaveLength(0);
  });

  it('原始存档缺失 sectSpace 时也能兜底补铺', () => {
    const space = legacySpaceWithoutRoads();
    const repaired = repairLoadedSettlement(space, undefined);
    expect(repaired.roads.length).toBeGreaterThan(0);
  });

  it('山门不在开局位（玩家改过格局）时 seedInitialSettlement 守卫不误补', () => {
    const space = seedInitialSettlement(syncSpaceWithBuildings(createInitialSpace(), createInitialBuildings()));
    // 山门被挪走后，即便 roads 被清空也不应补铺（守卫保护自定义格局）
    const gateMoved: SectSpaceState = {
      ...space,
      roads: [],
      decorations: [],
      placements: space.placements.map(p => p.blueprintId === 'mountain_gate' ? { ...p, plotIds: ['valley:0,0'] } : p),
    };
    const repaired = repairLoadedSettlement(gateMoved, undefined);
    expect(repaired.roads).toHaveLength(0);
  });

  it('空宗门（无山门）不会被凭空铺路', () => {
    const empty = createEmptySectSpace();
    const repaired = repairLoadedSettlement(empty, undefined);
    expect(repaired.roads).toHaveLength(0);
  });
});
