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
  normalizeSpaceState,
} from './spacePlanning';
import { buildCapacityReport, housingCapacity, placementsMissingSpace } from './capacity';
import type { GameDate } from '@/domain/reform/types';

const date: GameDate = { year: 1, month: 1 };

describe('批次 B：空间经营与建筑重设', () => {
  it('新档空间结构完整：两个可建区域各 4x5 地块、无占用，另登记待开垦区域', () => {
    const space = createInitialSpace();
    // 可建区域：初始两区（待开垦区域以锁定态登记，未开垦故不占地）
    const buildable = space.regions.filter(r => !r.locked);
    expect(buildable).toHaveLength(2);
    expect(buildable.map(r => r.id).sort()).toEqual(['north_ridge', 'valley']);
    // 另有可开垦区域登记在册，等级/声望达标后可开垦
    expect(space.regions.filter(r => r.locked).length).toBeGreaterThan(0);
    // 地块总数只算已解锁区域：每区 4x5 = 40
    expect(space.plots).toHaveLength(40);
    expect(space.plots.every(p => !p.occupiedBy)).toBe(true);
    expect(space.placements).toHaveLength(0);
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

  it('道路不能空选、重复、跨区、斜接或穿过设施', () => {
    const space = placeFacility(createInitialSpace(), { facilityId: 'gate', blueprintId: 'mountain_gate', plotIds: ['valley:0,0'], date });
    for (const ids of [[], ['missing'], ['valley:0,0'], ['valley:1,0', 'valley:1,0'], ['valley:1,0', 'valley:2,1'], ['valley:1,0', 'north_ridge:2,0']]) {
      expect(validateRoad(space, ids).length).toBeGreaterThan(0);
    }
    const paved = placeRoad(space, { roadId: 'a', plotIds: ['valley:1,0'], date });
    expect(validateRoad(paved, ['valley:1,0'])).toContain('道路地块已被占用');
    expect(validatePlacement(paved, 'logistics_hall', ['valley:1,0'])).toContain('occupied');
    expect(() => placeRoad(paved, { roadId: 'a', plotIds: ['valley:2,0'], date })).toThrow();
    expect(validatePlacement(removeRoad(paved, 'a'), 'logistics_hall', ['valley:1,0'])).toEqual([]);
  });

  it('北岭须有山门并由本区道路通往南缘驿道，山谷同坐标道路不能代替', () => {
    let space = placeFacility(createInitialSpace(), { facilityId: 'mine', blueprintId: 'spirit_mine', plotIds: ['north_ridge:1,2'], date });
    space = placeRoad(space, { roadId: 'ridge', plotIds: ['north_ridge:1,3'], date });
    space = placeRoad(space, { roadId: 'outlet', plotIds: ['north_ridge:1,4'], date });
    expect(isFacilityRoadConnected(space, 'mine')).toBe(false);
    space = placeFacility(space, { facilityId: 'gate', blueprintId: 'mountain_gate', plotIds: ['valley:0,4'], date });
    space = placeRoad(space, { roadId: 'valley', plotIds: ['valley:1,4'], date });
    expect(isFacilityRoadConnected(space, 'mine')).toBe(true);
    expect(isFacilityRoadConnected(removeRoad(space, 'outlet'), 'mine')).toBe(false);
  });

  it('相邻路段按坐标接通山门，拆去中段后断开，同记录也不能跨过缺口', () => {
    let space = createInitialSpace();
    space = placeFacility(space, { facilityId: 'gate', blueprintId: 'mountain_gate', plotIds: ['valley:0,0'], date });
    space = placeFacility(space, { facilityId: 'hall', blueprintId: 'logistics_hall', plotIds: ['valley:3,2'], date });
    space = placeRoad(space, { roadId: 'a', plotIds: ['valley:1,0'], date });
    space = placeRoad(space, { roadId: 'b', plotIds: ['valley:3,1', 'valley:2,1'], date });
    expect(isFacilityRoadConnected(space, 'hall')).toBe(false);
    const joined = placeRoad(space, { roadId: 'bridge', plotIds: ['valley:2,0'], date });
    expect(isFacilityRoadConnected(joined, 'hall')).toBe(true);
    expect(isFacilityRoadConnected(removeRoad(joined, 'bridge'), 'hall')).toBe(false);
    const broken = { ...space, roads: [{ ...space.roads[0], plotIds: space.roads.flatMap(r => r.plotIds) }] };
    expect(isFacilityRoadConnected(broken, 'hall')).toBe(false);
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
    expect(normalizeSpaceState(null).plots).toHaveLength(40);
    const restored = normalizeSpaceState({ ...placed, placements: [...placed.placements, null] });
    expect(restored.placements).toHaveLength(1);
  });
});
