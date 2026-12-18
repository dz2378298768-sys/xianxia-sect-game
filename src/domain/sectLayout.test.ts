import { describe, it, expect } from 'vitest';
import { createInitialBuildings } from '@/utils/gameLogic';
import {
  FACILITY_BLUEPRINTS,
  INITIAL_CORRIDORS,
  INITIAL_FACILITY_LAYOUT,
  REGION_GRID,
  ROAD_SUBDIV,
  createInitialSpace,
  ensurePlotGrid,
  isFacilityRoadConnected,
  placeRoad,
  recommendPlots,
  roadCellId,
  roadGridSize,
  seedSpaceFromBuildings,
} from './spacePlanning';
import type { SectSpaceState } from '@/types/space';

const date = { year: 1, month: 1 };
const initial = () => seedSpaceFromBuildings(createInitialSpace(), createInitialBuildings());

/** 某建筑占地外沿紧贴的小格（四面共边，不含对角），与 isFacilityRoadConnected 的口径一致。 */
function perimeter(space: SectSpaceState, plotIds: string[]): string[] {
  const { cols, rows } = roadGridSize();
  const out: string[] = [];
  for (const id of plotIds) {
    const p = space.plots.find(q => q.id === id);
    if (!p) continue;
    const x0 = p.x * ROAD_SUBDIV, y0 = p.y * ROAD_SUBDIV, x1 = x0 + ROAD_SUBDIV - 1, y1 = y0 + ROAD_SUBDIV - 1;
    const push = (sx: number, sy: number) => {
      if (sx >= 0 && sy >= 0 && sx < cols && sy < rows) out.push(roadCellId(p.regionId, sx, sy));
    };
    for (let y = y0; y <= y1; y++) { push(x0 - 1, y); push(x1 + 1, y); }
    for (let x = x0; x <= x1; x++) { push(x, y0 - 1); push(x, y1 + 1); }
  }
  return out;
}

/** 从入口出发、在"未建建筑"的小格上做 BFS，得到所有铺得到路的小格。 */
function reachableCells(space: SectSpaceState, regionId: string): Set<string> {
  const { cols, rows } = roadGridSize();
  const occupied = new Set(space.plots.filter(p => p.regionId === regionId && p.occupiedBy).map(p => `${p.x},${p.y}`));
  const free = (sx: number, sy: number) => sx >= 0 && sy >= 0 && sx < cols && sy < rows
    && !occupied.has(`${Math.floor(sx / ROAD_SUBDIV)},${Math.floor(sy / ROAD_SUBDIV)}`);
  const gate = space.placements.find(p => p.blueprintId === 'mountain_gate');
  const gatePlot = space.plots.find(p => gate?.plotIds.includes(p.id));
  const seeds: [number, number][] = [];
  if (gatePlot?.regionId === regionId) {
    for (const id of perimeter(space, gate!.plotIds)) {
      const m = /:r(\d+),(\d+)$/.exec(id);
      if (m) seeds.push([Number(m[1]), Number(m[2])]);
    }
  } else {
    for (let x = 0; x < cols; x++) seeds.push([x, rows - 1]); // 异区南缘驿道
  }
  const seen = new Set<string>();
  const queue: [number, number][] = [];
  for (const [x, y] of seeds) {
    if (!free(x, y)) continue;
    const k = `${x},${y}`;
    if (!seen.has(k)) { seen.add(k); queue.push([x, y]); }
  }
  while (queue.length) {
    const [x, y] = queue.shift()!;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy, k = `${nx},${ny}`;
      if (seen.has(k) || !free(nx, ny)) continue;
      seen.add(k);
      queue.push([nx, ny]);
    }
  }
  return seen;
}

describe('开局宗门格局：8×8 沙盘与可通路的留白', () => {
  it('9 座初始建筑按手工格局落位，不再挤在左上角', () => {
    const space = initial();
    expect(space.placements).toHaveLength(9);
    for (const [type, slot] of Object.entries(INITIAL_FACILITY_LAYOUT)) {
      const placement = space.placements.find(p => p.blueprintId === type);
      expect(placement, `${type} 应落位`).toBeTruthy();
      expect(placement!.plotIds.sort()).toEqual(slot.plots.map(([x, y]) => `${slot.regionId}:${x},${y}`).sort());
    }
    // 山门在南缘中轴、讲经堂在神道尽头
    expect(space.placements.find(p => p.blueprintId === 'mountain_gate')!.plotIds).toEqual(['valley:3,7']);
    expect(space.placements.find(p => p.blueprintId === 'lecture_hall')!.plotIds.sort()).toEqual(['valley:3,2', 'valley:4,2']);
  });

  it('每座初始建筑外沿都紧贴连通的空地：从山门能铺路到全部建筑', () => {
    const space = initial();
    const gate = space.placements.find(p => p.blueprintId === 'mountain_gate')!;
    const valleyReach = reachableCells(space, 'valley');
    expect(valleyReach.size).toBeGreaterThan(0);
    // 山门自己至少有一面紧贴空地（否则一步都铺不出去）
    const gateOpen = perimeter(space, gate.plotIds).filter(id => {
      const m = /:r(\d+),(\d+)$/.exec(id)!;
      return valleyReach.has(`${m[1]},${m[2]}`);
    });
    expect(gateOpen.length, '山门应至少有两小格可起步').toBeGreaterThanOrEqual(2);

    for (const p of space.placements) {
      const region = space.plots.find(q => q.id === p.plotIds[0])!.regionId;
      const reach = region === 'valley' ? valleyReach : reachableCells(space, region);
      const touches = perimeter(space, p.plotIds).some(id => {
        const m = /:r(\d+),(\d+)$/.exec(id)!;
        return reach.has(`${m[1]},${m[2]}`);
      });
      expect(touches, `${p.blueprintId} 应能由道路接入`).toBe(true);
    }
  });

  it('沿神道与两侧空巷真的能铺出一条贯通路网，让全部初始建筑运输 100%', () => {
    // 中轴神道（x=10 列）+ 东西两条纵巷（x=6 / x=17）+ 三条横巷，全部落在留白的空巷里。
    let space = initial();
    const rc = (sx: number, sy: number) => roadCellId('valley', sx, sy);
    const cells: string[] = [];
    for (let sy = 9; sy <= 20; sy++) cells.push(rc(10, sy));   // 神道：讲经堂南沿 → 山门北沿
    for (let sy = 6; sy <= 20; sy++) cells.push(rc(6, sy));    // 西巷：贴药圃、杂役堂、外门居所东沿
    for (let sy = 6; sy <= 20; sy++) cells.push(rc(17, sy));   // 东巷：贴藏经阁、灵田西沿
    for (let sx = 6; sx <= 10; sx++) cells.push(rc(sx, 13));   // 西横巷：神道 ↔ 西巷
    for (let sx = 10; sx <= 17; sx++) cells.push(rc(sx, 13));  // 东横巷：神道 ↔ 东巷
    for (let sx = 12; sx <= 17; sx++) cells.push(rc(sx, 17));  // 后勤横巷：东巷 ↔ 后勤署北沿
    const unique = [...new Set(cells)];
    expect(unique).toHaveLength(56);
    space = placeRoad(space, { roadId: 'main-road', plotIds: unique, date });
    // 北岭：灵材作坊南沿沿 (0,y) 空巷直下南缘驿道（sy=23 为最后一行）
    const ridgeCells = Array.from({ length: 18 }, (_, i) => roadCellId('north_ridge', 2, 6 + i));
    space = placeRoad(space, { roadId: 'ridge-road', plotIds: ridgeCells, date });
    for (const p of space.placements) {
      if (p.blueprintId === 'mountain_gate') continue;
      expect(isFacilityRoadConnected(space, p.facilityId), `${p.blueprintId} 应已通路`).toBe(true);
    }
    // 铺满全部 9 座初始建筑的路网：山谷 56 小格（约 6.2 块地的面积）+ 北岭 18 小格
    expect(unique.length / (ROAD_SUBDIV * ROAD_SUBDIV)).toBeLessThan(7);
  });

  it('中轴神道四格留空并标记为预留，自动推荐不会占用', () => {
    const space = initial();
    expect(INITIAL_CORRIDORS).toEqual(['valley:3,3', 'valley:3,4', 'valley:3,5', 'valley:3,6']);
    for (const id of INITIAL_CORRIDORS) {
      const plot = space.plots.find(p => p.id === id)!;
      expect(plot.reserved, `${id} 应为预留通道`).toBe(true);
      expect(plot.occupiedBy).toBeUndefined();
    }
    for (const blueprint of FACILITY_BLUEPRINTS) {
      for (const option of recommendPlots(space, blueprint.id, 3)) {
        expect(option.some(id => INITIAL_CORRIDORS.includes(id)), `${blueprint.id} 的推荐位不应压神道`).toBe(false);
      }
    }
  });

  it('留白足够：开局两区共 128 格，空出 112 格，够把 21 种设施各建一遍还剩 77 格', () => {
    const space = initial();
    const occupied = space.plots.filter(p => p.occupiedBy).length;
    const free = space.plots.filter(p => !p.occupiedBy);
    expect(space.plots).toHaveLength(REGION_GRID.cols * REGION_GRID.rows * 2);
    expect(occupied).toBe(16); // 山谷 14 + 北岭 2
    expect(free).toHaveLength(112);
    const needForEveryFacilityOnce = FACILITY_BLUEPRINTS.reduce((sum, b) => sum + b.plotCount, 0);
    expect(needForEveryFacilityOnce).toBe(35);
    // 空出的地不仅够全建一遍，还余下 77 格可做第二座分院、装饰与道路留白
    expect(free.length - needForEveryFacilityOnce).toBeGreaterThanOrEqual(70);
    // 单看山谷：50 格空地，装得下所有需要"山谷/沃土"的设施（灵田/药圃/灵兽苑/三类居所）
    const valleyFree = space.plots.filter(p => p.regionId === 'valley' && !p.occupiedBy).length;
    expect(valleyFree).toBe(50);
    expect(valleyFree).toBeGreaterThanOrEqual(12);
    // 北岭：62 格空地，够放矿洞、炼器阁、灵材作坊等矿脉设施
    const ridgeFree = space.plots.filter(p => p.regionId === 'north_ridge' && !p.occupiedBy).length;
    expect(ridgeFree).toBe(62);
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
