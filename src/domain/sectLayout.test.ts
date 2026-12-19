import { describe, it, expect } from 'vitest';
import { createInitialBuildings } from '@/utils/gameLogic';
import {
  FACILITY_BLUEPRINTS,
  INITIAL_CORRIDORS,
  INITIAL_DECORATIONS,
  INITIAL_FACILITY_LAYOUT,
  INITIAL_ROADS,
  REGION_GRID,
  createInitialSpace,
  decoratedPlotIds,
  ensurePlotGrid,
  facilityTransportMultiplier,
  isFacilityRoadConnected,
  parseRoadCell,
  placeRoad,
  recommendPlots,
  removeRoad,
  roadCellId,
  roadPlanningSeed,
  roadsInRegion,
  seedSpaceFromBuildings,
  validateRoad,
} from './spacePlanning';
import { placeDecoration, validateDecoration } from './decorations';
import { seedInitialSettlement } from '@/store/spaceBridge';
import type { SectSpaceState } from '@/types/space';

const initial = () => seedSpaceFromBuildings(createInitialSpace(), createInitialBuildings());
/** 新档完整开局：初始建筑 + 开局路网 + 沿路点缀 */
const newGameSpace = () => seedInitialSettlement(initial());

const roadCellsIn = (space: SectSpaceState, regionId: string) =>
  space.roads.flatMap(road => road.plotIds).filter(id => parseRoadCell(id)?.regionId === regionId);

describe('开局宗门格局：中轴对称、开局即通路的 8×8 沙盘', () => {
  it('9 座初始建筑按中轴对称格局落位：山门与后勤署并立南缘，讲经堂居中轴北端', () => {
    const space = initial();
    expect(space.placements).toHaveLength(9);
    for (const [type, slot] of Object.entries(INITIAL_FACILITY_LAYOUT)) {
      const placement = space.placements.find(p => p.blueprintId === type);
      expect(placement, `${type} 应落位`).toBeTruthy();
      expect(placement!.plotIds.sort()).toEqual(slot.plots.map(([x, y]) => `${slot.regionId}:${x},${y}`).sort());
    }
    // 中轴（两列之间的缝 x=3|4）：山门(3,7) 与后勤署(4,7) 成对；讲经堂(3,2)-(4,2) 骑在中轴上
    expect(space.placements.find(p => p.blueprintId === 'mountain_gate')!.plotIds).toEqual(['valley:3,7']);
    expect(space.placements.find(p => p.blueprintId === 'logistics_hall')!.plotIds).toEqual(['valley:4,7']);
    expect(space.placements.find(p => p.blueprintId === 'lecture_hall')!.plotIds.sort()).toEqual(['valley:3,2', 'valley:4,2']);
    // 两翼院落左右镜像：西侧 x=0..1，东侧 x=6..7，同一行成对
    expect(space.placements.find(p => p.blueprintId === 'herb_garden')!.plotIds.sort()).toEqual(['valley:0,2', 'valley:1,2']);
    expect(space.placements.find(p => p.blueprintId === 'secret_library')!.plotIds.sort()).toEqual(['valley:6,2', 'valley:7,2']);
    expect(space.placements.find(p => p.blueprintId === 'servant_hall')!.plotIds.sort()).toEqual(['valley:0,4', 'valley:1,4']);
    expect(space.placements.find(p => p.blueprintId === 'spirit_farm')!.plotIds.sort()).toEqual(['valley:6,4', 'valley:7,4']);
    expect(space.placements.find(p => p.blueprintId === 'outer_residence')!.plotIds.sort()).toEqual(['valley:0,6', 'valley:1,6']);
  });

  it('开局路网四段：中轴神道 + 东西两巷 + 北岭驿道，全部合法且 9 座建筑运输 100%', () => {
    // 每段路单独在空格局上校验合法（共边连通、不压建筑、不越界）
    const blank = initial();
    for (const road of INITIAL_ROADS) {
      expect(validateRoad(blank, [...road.cells]), `${road.name} 应合法`).toEqual([]);
    }
    expect(INITIAL_ROADS.map(r => r.id)).toEqual(['initial-avenue', 'initial-west-lane', 'initial-east-lane', 'initial-ridge-lane']);

    const space = newGameSpace();
    expect(space.roads).toHaveLength(4);
    // 山谷：广场 18 + 神道 18 + 西巷 17 + 东巷 17 = 70 小格；北岭驿道 18 小格
    expect(roadCellsIn(space, 'valley')).toHaveLength(70);
    expect(roadCellsIn(space, 'north_ridge')).toHaveLength(18);
    for (const p of space.placements) {
      expect(isFacilityRoadConnected(space, p.facilityId), `${p.blueprintId} 应已通路`).toBe(true);
      expect(facilityTransportMultiplier(space, p.facilityId), `${p.blueprintId} 运输应为 100%`).toBe(1);
    }
  });

  it('开局路网与建筑互不重叠：山谷仍留 32 格可建空地、北岭留 56 格', () => {
    const space = newGameSpace();
    const occupied = space.plots.filter(p => p.occupiedBy);
    const roadPlots = space.plots.filter(p => p.roadId);
    const free = space.plots.filter(p => !p.occupiedBy && !p.roadId);
    expect(space.plots).toHaveLength(REGION_GRID.cols * REGION_GRID.rows * 2);
    expect(occupied).toHaveLength(16); // 山谷 14 + 北岭 2
    expect(roadPlots).toHaveLength(24); // 山谷 18 + 北岭 6
    expect(occupied.some(p => p.roadId)).toBe(false);
    expect(free.filter(p => p.regionId === 'valley')).toHaveLength(32);
    expect(free.filter(p => p.regionId === 'north_ridge')).toHaveLength(56);
    // 空地仍够把剩余 15 种设施（观星台1 + 百草庐2 + 招贤馆1，共 23 格）各建一遍，还余 65 格给分院、装饰与后续扩建
    const needForEveryFacilityOnce = FACILITY_BLUEPRINTS.reduce((sum, b) => sum + b.plotCount, 0);
    expect(needForEveryFacilityOnce).toBe(39);
    expect(free.length - (needForEveryFacilityOnce - 16)).toBeGreaterThanOrEqual(65);
  });

  it('开局点缀 8 件：神道两侧石灯 + 广场北角赤枫，都落在已铺路地块里，不占可建空地', () => {
    const space = newGameSpace();
    expect(space.decorations).toHaveLength(INITIAL_DECORATIONS.length);
    expect(space.decorations.filter(d => d.type === 'stone_lantern')).toHaveLength(6);
    expect(space.decorations.filter(d => d.type === 'red_maple')).toHaveLength(2);
    let paved = initial();
    for (const road of INITIAL_ROADS) paved = placeRoad(paved, { roadId: road.id, plotIds: [...road.cells], date: { year: 1, month: 1 } });
    for (const d of space.decorations) {
      // 每一件都摆得合法（不压路、不压建筑、不越界）
      expect(validateDecoration(paved, d.cellId), `${d.id} 应可摆放`).toEqual([]);
    }
    // 点缀全在道路已占用的地块里：装饰不会额外锁掉可建空地
    const roadPlots = new Set(space.plots.filter(p => p.roadId).map(p => p.id));
    for (const id of decoratedPlotIds(space)) expect(roadPlots.has(id), `${id} 应已是道路地块`).toBe(true);
    expect(space.plots.filter(p => p.regionId === 'valley' && !p.occupiedBy && !p.roadId)).toHaveLength(32);
  });

  it('中轴神道、两巷与北岭驿道都是预留通道，自动推荐不会占用', () => {
    const space = newGameSpace();
    // 山谷 18 格 + 北岭 6 格 = 24 格
    expect(INITIAL_CORRIDORS).toHaveLength(24);
    for (const id of INITIAL_CORRIDORS) {
      const plot = space.plots.find(p => p.id === id)!;
      expect(plot.reserved, `${id} 应为预留通道`).toBe(true);
      expect(plot.roadId, `${id} 开局应已铺路`).toBeTruthy();
    }
    for (const blueprint of FACILITY_BLUEPRINTS) {
      for (const option of recommendPlots(space, blueprint.id, 3)) {
        for (const id of option) {
          expect(INITIAL_CORRIDORS.includes(id), `${blueprint.id} 的推荐位不应压开局路网`).toBe(false);
        }
      }
    }
  });

  it('开局布置幂等：已铺过路或不是初始格局时不再重复铺，旧档补落位也不加路', () => {
    const seeded = newGameSpace();
    expect(seedInitialSettlement(seeded).roads).toHaveLength(4);
    expect(seedInitialSettlement(seeded).decorations).toHaveLength(INITIAL_DECORATIONS.length);
    // 旧档补落位（syncSpaceWithBuildings）不会自己长出路来：路只在新档开局由 seedInitialSettlement 铺
    expect(initial().roads).toHaveLength(0);
    expect(initial().decorations).toHaveLength(0);
    // 山门不在初始位置的自由格局：不自动铺路
    const custom = createInitialSpace();
    expect(seedInitialSettlement(custom).roads).toHaveLength(0);
  });

  it('旧存档（6×6 网格）读档后补齐到 8×8，仍按格局落位、不重复', () => {
    const old = {
      ...createInitialSpace(),
      plots: createInitialSpace().plots.filter(p => p.x < 6 && p.y < 6),
    };
    const grown = ensurePlotGrid(old);
    expect(grown.plots).toHaveLength(128);
    const seeded = seedSpaceFromBuildings(grown, createInitialBuildings());
    expect(seeded.placements).toHaveLength(9);
    // 再次 seed 不会重复
    expect(seedSpaceFromBuildings(seeded, createInitialBuildings()).placements).toHaveLength(9);
  });
});

describe('道路面板与规划起始小格（回归：拆路列表筛空 / 地块 id 混进小格选区）', () => {
  it('roadsInRegion 按小格所属区域列出道路段：山谷 3 段、北岭 1 段，新铺的 1 小格路段也能列出并拆除', () => {
    const space = newGameSpace();
    expect(roadsInRegion(space, 'valley').map(r => r.id)).toEqual(['initial-avenue', 'initial-west-lane', 'initial-east-lane']);
    expect(roadsInRegion(space, 'north_ridge').map(r => r.id)).toEqual(['initial-ridge-lane']);
    // 道路 plotIds 存的是小格 id，不能用地块 id 去比对（旧实现永远筛空，导致拆路按钮消失）
    for (const road of roadsInRegion(space, 'valley')) {
      expect(road.plotIds.every(id => parseRoadCell(id)?.regionId === 'valley')).toBe(true);
    }
    // 在山谷空地中心新铺 1 小格路段：出现在山谷列表里，拆除后回到 3 段
    const cell = roadCellId('valley', 1, 1);
    const paved = placeRoad(space, { roadId: 'test-single', plotIds: [cell], date: { year: 1, month: 1 } });
    expect(roadsInRegion(paved, 'valley').map(r => r.id)).toContain('test-single');
    expect(roadsInRegion(paved, 'north_ridge').map(r => r.id)).not.toContain('test-single');
    const removed = removeRoad(paved, 'test-single');
    expect(roadsInRegion(removed, 'valley')).toHaveLength(3);
    expect(removed.roads.some(r => r.id === 'test-single')).toBe(false);
  });

  it('roadPlanningSeed 给出合法的 1 小格起始选区：优先中心小格，中心被装饰占用时换到其余空格', () => {
    const space = newGameSpace();
    // 山谷 (0,0) 是空地：起始格 = 中心小格 valley:r1,1，可直接铺路
    const seed = roadPlanningSeed(space, 'valley:0,0');
    expect(seed).toBe(roadCellId('valley', 1, 1));
    expect(parseRoadCell(seed!)).toEqual({ regionId: 'valley', sx: 1, sy: 1 });
    expect(validateRoad(space, [seed!])).toEqual([]);
    // 中心小格摆了灵松后，起始格退到同地块的另一个空格，仍然可铺路
    const planted = placeDecoration(space, { id: 'decor:test', type: 'spirit_pine', cellId: seed!, date: { year: 1, month: 1 } });
    const alt = roadPlanningSeed(planted, 'valley:0,0');
    expect(alt).toBeTruthy();
    expect(alt).not.toBe(seed);
    expect(parseRoadCell(alt!)?.regionId).toBe('valley');
    expect(Math.floor(parseRoadCell(alt!)!.sx / 3)).toBe(0);
    expect(Math.floor(parseRoadCell(alt!)!.sy / 3)).toBe(0);
    expect(validateRoad(planted, [alt!])).toEqual([]);
    // 建筑占地（山门 valley:3,7）与已有道路的地块（神道 valley:3,4）不产生起始格
    expect(roadPlanningSeed(space, 'valley:3,7')).toBeNull();
    expect(roadPlanningSeed(space, 'valley:3,4')).toBeNull();
  });
});
