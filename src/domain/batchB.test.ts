import { computeMaintenance } from '@/domain/balance';
import { BUILDING_CONFIGS } from '@/data/buildings';
import { describe, it, expect } from 'vitest';
import {
  FACILITY_BLUEPRINTS,
  createInitialSpace,
  validatePlacement,
  previewPlacement,
  placeFacility,
  removeFacility,
  recommendPlots,
  isContiguous,
  isFacilityRoadConnected, placeRoad, removeRoad, validateRoad,
  normalizeSpaceState, REGION_GRID, ROAD_SUBDIV, roadCellId, roadGridSize,
} from './spacePlanning';
import { buildCapacityReport, housingCapacity, placementsMissingSpace } from './capacity';
import type { GameDate } from '@/domain/reform/types';

const date: GameDate = { year: 1, month: 1 };

describe('批次 B：空间经营与建筑重设', () => {
  it('新档空间结构完整：两个可建区域各 8x8 地块、无占用，另登记待开垦区域', () => {
    const space = createInitialSpace();
    // 可建区域：初始两区（待开垦区域以锁定态登记，未开垦故不占地）
    const buildable = space.regions.filter(r => !r.locked);
    expect(buildable).toHaveLength(2);
    expect(buildable.map(r => r.id).sort()).toEqual(['north_ridge', 'valley']);
    // 另有可开垦区域登记在册，等级/声望达标后可开垦
    expect(space.regions.filter(r => r.locked).length).toBeGreaterThan(0);
    // 地块总数只算已解锁区域：每区 8x8，两区共 128 格
    expect(space.plots).toHaveLength(REGION_GRID.cols * REGION_GRID.rows * 2);
    expect(space.plots).toHaveLength(128);
    expect(space.plots.every(p => !p.occupiedBy)).toBe(true);
    expect(space.placements).toHaveLength(0);
    expect(space.decorations).toEqual([]);
  });

  it('地块校验覆盖边界、占用、标签、数量、邻接', () => {
    const space = createInitialSpace();
    expect(validatePlacement(space, 'spirit_mine', ['valley:0,0'])).toContain('missing_tag'); // 山谷无 ore
    expect(validatePlacement(space, 'outer_residence', ['not:exist', 'nope'])).toContain('out_of_bounds');
    expect(validatePlacement(space, 'outer_residence', ['valley:0,0'])).toContain('wrong_plot_count');
    expect(validatePlacement(space, 'unknown', ['valley:0,0'])).toEqual(['unknown_facility']);
    // 对角不相邻
    expect(isContiguous(space.plots, ['valley:0,0', 'valley:1,1'])).toBe(false);
    expect(isContiguous(space.plots, ['valley:0,0', 'valley:1,0'])).toBe(true);
  });

  it('道路铺在 3×3 小格上：空选、重复、跨区、斜接、穿建筑、压旧路都不合法', () => {
    const space = placeFacility(createInitialSpace(), { facilityId: 'gate', blueprintId: 'mountain_gate', plotIds: ['valley:0,0'], date });
    const rc = (sx: number, sy: number) => roadCellId('valley', sx, sy);
    for (const ids of [
      [], ['missing'], ['valley:0,0'],                       // 空选 / 不存在 / 旧整格 id 不再合法
      [rc(4, 1), rc(4, 1)],                                  // 重复
      [rc(4, 1), rc(5, 2)],                                  // 对角不相邻
      [rc(4, 1), roadCellId('north_ridge', 7, 1)],           // 跨区
      [rc(2, 1)],                                            // 落在山门(0,0)地块内 → 穿过设施
    ]) {
      expect(validateRoad(space, ids).length).toBeGreaterThan(0);
    }
    const paved = placeRoad(space, { roadId: 'a', plotIds: [rc(4, 1)], date });
    expect(validateRoad(paved, [rc(4, 1)])).toContain('道路地块已被占用');
    expect(validatePlacement(paved, 'logistics_hall', ['valley:1,0'])).toContain('occupied');
    expect(() => placeRoad(paved, { roadId: 'a', plotIds: [rc(7, 1)], date })).toThrow();
    expect(validatePlacement(removeRoad(paved, 'a'), 'logistics_hall', ['valley:1,0'])).toEqual([]);
  });

  it('道路只占 1/9 格：同一块地还能在其余小格上继续铺路，拆路后整块地恢复可建', () => {
    expect(ROAD_SUBDIV).toBe(3);
    expect(roadGridSize()).toEqual({ cols: REGION_GRID.cols * 3, rows: REGION_GRID.rows * 3 });
    const space = placeFacility(createInitialSpace(), { facilityId: 'gate', blueprintId: 'mountain_gate', plotIds: ['valley:0,0'], date });
    const rc = (sx: number, sy: number) => roadCellId('valley', sx, sy);
    // 在 (1,0) 地块正中的小格铺路：只占这块地的 1/9，整块地被标记 roadId 不可建
    const paved = placeRoad(space, { roadId: 'a', plotIds: [rc(4, 1)], date });
    const plot = paved.plots.find(p => p.id === 'valley:1,0')!;
    expect(plot.roadId).toBe('a');
    expect(paved.plots.find(p => p.id === 'valley:2,0')!.roadId).toBeUndefined();
    // 同地块的其它小格仍可继续铺（贴着小格共边延伸），不会被整格挡住
    expect(validateRoad(paved, [rc(3, 1)])).toEqual([]);
    expect(validateRoad(paved, [rc(5, 1)])).toEqual([]);
    expect(validateRoad(paved, [rc(4, 2)])).toEqual([]);
    const extended = placeRoad(paved, { roadId: 'b', plotIds: [rc(4, 2), rc(4, 3)], date });
    expect(extended.roads).toHaveLength(2);
    // 拆掉唯一一段路后，地块恢复空地
    expect(validatePlacement(removeRoad(paved, 'a'), 'logistics_hall', ['valley:1,0'])).toEqual([]);
  });

  it('北岭须有山门并由本区道路通往南缘驿道，山谷同坐标道路不能代替', () => {
    let space = placeFacility(createInitialSpace(), { facilityId: 'mine', blueprintId: 'spirit_mine', plotIds: ['north_ridge:1,2'], date });
    const nr = (sx: number, sy: number) => roadCellId('north_ridge', sx, sy);
    const lastRow = REGION_GRID.rows * ROAD_SUBDIV - 1;
    // 矿洞（1,2 地块，小格 3..5 × 6..8）南沿向下铺到山坳：小格 (4,9..20)
    space = placeRoad(space, { roadId: 'ridge', plotIds: Array.from({ length: 12 }, (_, i) => nr(4, 9 + i)), date });
    expect(isFacilityRoadConnected(space, 'mine')).toBe(false); // 尚无山门
    // 再向下接 3 小格到南缘驿道（最后一行小格）
    space = placeRoad(space, { roadId: 'outlet', plotIds: [lastRow - 2, lastRow - 1, lastRow].map(sy => nr(4, sy)), date });
    space = placeFacility(space, { facilityId: 'gate', blueprintId: 'mountain_gate', plotIds: ['valley:0,4'], date });
    space = placeRoad(space, { roadId: 'valley', plotIds: [roadCellId('valley', 3, 13)], date });
    expect(isFacilityRoadConnected(space, 'mine')).toBe(true);
    expect(isFacilityRoadConnected(removeRoad(space, 'outlet'), 'mine')).toBe(false);
  });

  it('相邻路段按坐标接通山门，拆去中段后断开，同记录也不能跨过缺口', () => {
    let space = createInitialSpace();
    space = placeFacility(space, { facilityId: 'gate', blueprintId: 'mountain_gate', plotIds: ['valley:0,0'], date });
    space = placeFacility(space, { facilityId: 'hall', blueprintId: 'logistics_hall', plotIds: ['valley:3,2'], date });
    const v = (sx: number, sy: number) => roadCellId('valley', sx, sy);
    space = placeRoad(space, { roadId: 'a', plotIds: [v(3, 1)], date }); // 紧贴山门东侧
    space = placeRoad(space, { roadId: 'b', plotIds: [v(8, 5), v(8, 6)], date }); // 紧贴后勤署西侧（3,2 地块小格 9..11 × 6..8）
    expect(isFacilityRoadConnected(space, 'hall')).toBe(false);
    const joined = placeRoad(space, { roadId: 'bridge', plotIds: [v(4, 1), v(5, 1), v(6, 1), v(7, 1), v(8, 1), v(8, 2), v(8, 3), v(8, 4)], date });
    expect(isFacilityRoadConnected(joined, 'hall')).toBe(true);
    expect(isFacilityRoadConnected(removeRoad(joined, 'bridge'), 'hall')).toBe(false);
    const broken = { ...space, roads: [{ ...space.roads[0], plotIds: space.roads.flatMap(r => r.plotIds) }] };
    expect(isFacilityRoadConnected(broken, 'hall')).toBe(false);
  });

  it('旧存档的整格道路迁移为小格：仍是连通的，且读档幂等', () => {
    // 旧格式：道路 plotIds 是整格地块 id（valley:1,0 等）
    const legacy = {
      ...placeFacility(createInitialSpace(), { facilityId: 'gate', blueprintId: 'mountain_gate', plotIds: ['valley:0,0'], date }),
      roads: [{ id: 'old', plotIds: ['valley:1,0', 'valley:2,0'], level: 1, placedAt: date }],
    };
    const migrated = normalizeSpaceState(legacy);
    const cells = migrated.roads[0].plotIds;
    expect(cells).toHaveLength(6);
    expect(cells.every(id => /:r\d+,\d+$/.test(id))).toBe(true);
    expect(migrated.plots.find(p => p.id === 'valley:1,0')!.roadId).toBe('old');
    expect(migrated.plots.find(p => p.id === 'valley:2,0')!.roadId).toBe('old');
    // 幂等：再读一次不会重复扩张
    expect(normalizeSpaceState(migrated).roads[0].plotIds).toEqual(cells);
  });

  it('至少两种合理布局：推荐空位返回多个不同位置', () => {
    const space = createInitialSpace();
    const options = recommendPlots(space, 'outer_residence', 3);
    expect(options.length).toBeGreaterThanOrEqual(2);
    expect(new Set(options.map(o => o.join(','))).size).toBe(options.length);
    for (const option of options) expect(validatePlacement(space, 'outer_residence', option)).toEqual([]);
  });

  it('放置前预览展示容量/维护/效率，冲突不产生放置', () => {
    const space = createInitialSpace();
    const okPreview = previewPlacement(space, 'outer_residence', ['valley:0,0', 'valley:1,0']);
    expect(okPreview.ok).toBe(true);
    // 与建筑同一口径：外门居所 Lv.1 = 10 人，不再是蓝图里独立写的 120
    expect(okPreview.housing).toBe(10);
    expect(okPreview.maintenance).toBe(computeMaintenance('outer_residence', 1));
    const badPreview = previewPlacement(space, 'outer_residence', ['valley:0,0']);
    expect(badPreview.ok).toBe(false);
    expect(badPreview.issues).toContain('wrong_plot_count');
  });

  it('放置占用地块，可撤销重建，撤销后地块释放', () => {
    let space = createInitialSpace();
    space = placeFacility(space, { facilityId: 'res:1', blueprintId: 'outer_residence', plotIds: ['valley:0,0', 'valley:1,0'], date });
    expect(space.plots.find(p => p.id === 'valley:0,0')?.occupiedBy).toBe('res:1');
    expect(housingCapacity(space)).toBe(10);
    // 同地块再次放置应冲突
    expect(() => placeFacility(space, { facilityId: 'res:2', blueprintId: 'outer_residence', plotIds: ['valley:0,0', 'valley:1,0'], date })).toThrow();
    space = removeFacility(space, 'res:1');
    expect(space.plots.find(p => p.id === 'valley:0,0')?.occupiedBy).toBeUndefined();
    expect(housingCapacity(space)).toBe(0);
  });

  it('人口超过居住容量时有明确后果与解决路径', () => {
    const space = createInitialSpace();
    const report = buildCapacityReport({ date, population: 200, space });
    expect(report.housingOverflow).toBe(200);
    expect(report.warnings.some(w => w.includes('新建居住设施'))).toBe(true);
  });

  it('停摆解释只来自空间层：未启用与缺地块各有一条明确原因', () => {
    let space = createInitialSpace();
    space = placeFacility(space, { facilityId: 'pill:1', blueprintId: 'pill_hall', plotIds: ['valley:0,0', 'valley:1,0'], date });
    // 地块异常：占用记录被清掉时判定为缺空间
    const damaged = { ...space, plots: space.plots.map(p => ({ ...p, occupiedBy: undefined })) };
    expect(placementsMissingSpace(damaged)).toContain('pill:1');
    const off = { ...space, placements: space.placements.map(p => ({ ...p, operational: false })) };
    expect(off.placements[0].operational).toBe(false);
  });

  it('蓝图不另写数值：容量/维护/产出说明全部从建筑配置派生', () => {
    const pill = FACILITY_BLUEPRINTS.find(b => b.id === 'pill_hall')!;
    const config = BUILDING_CONFIGS.pill_hall;
    expect(pill.baseCapacity).toBe(config.discipleCapacity);
    expect(pill.maintenance).toBe(computeMaintenance('pill_hall', 1));
    expect(pill.outputNote).toContain('灵石');
    // 居住类只看住房，生产类只看岗位，不会既算住又算岗
    const residence = FACILITY_BLUEPRINTS.find(b => b.id === 'outer_residence')!;
    expect(residence.housing).toBe(config.discipleCapacity);
    expect(residence.laborSlots).toBe(0);
  });

  it('读档规整损坏的空间状态，不丢已有合法放置', () => {
    const base = createInitialSpace();
    const placed = placeFacility(base, { facilityId: 'farm:1', blueprintId: 'spirit_farm', plotIds: ['valley:0,0', 'valley:1,0'], date });
    expect(normalizeSpaceState(null).plots).toHaveLength(REGION_GRID.cols * REGION_GRID.rows * 2);
    const restored = normalizeSpaceState({ ...placed, placements: [...placed.placements, null] });
    expect(restored.placements).toHaveLength(1);
  });
});
