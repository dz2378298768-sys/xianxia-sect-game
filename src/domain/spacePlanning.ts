import type { GameDate } from '@/domain/reform/types';
import { BUILDING_CONFIGS } from '@/data/buildings';
import { computeMaintenance } from '@/domain/balance';
import { isResidenceType } from '@/types/building';
import type { BuildingType } from '@/types/building';
import type {
  FacilityBlueprint,
  FacilityPlacement,
  PlacementIssue,
  PlacementPreview,
  RoadSegment,
  SectPlot,
  SectRegion,
  SectSpaceState,
} from '@/types/space';

/**
 * 空间规划（批次 B）：地块合法性、邻接、占用与放置。
 * 纯函数，不读写 store；配置（蓝图/区域）与放置状态分离，存档只保存放置。
 */

export const DEFAULT_REGIONS: SectRegion[] = [
  { id: 'valley', name: '山谷总部', tags: ['valley', 'soil', 'spirit'], efficiencyBonus: 0 },
  {
    id: 'north_ridge', name: '北岭灵脉', tags: ['ridge', 'spirit', 'ore'], efficiencyBonus: 8,
    // 北岭不只有矿脉：山坳（末两行）可建居所与药园，让需要"谷地/沃土"的建筑
    // 也能分流到北岭，山谷不再因为独占地形而爆满无处可建。
    plotTagLayers: [
      { rows: [3, 4], tags: ['valley', 'soil'] },
    ],
  },
];

/**
 * 可开垦的新区域（随宗门成长解锁）。
 * 区域定义里 locked=true 表示未解锁：读档时不会生成地块，
 * 需调用 unlockSectRegion 花费灵石开垦后才会有地。
 */
export const UNLOCKABLE_REGIONS: SectRegion[] = [
  {
    id: 'east_market', name: '东市坊', tags: ['valley', 'spirit'], efficiencyBonus: 4,
    locked: true,
    plotTagLayers: [
      { cols: [0, 1, 2, 3], rows: [2, 3, 4], tags: ['soil'] },
    ],
    unlockRequirement: { sectLevel: 'famous', reputation: 300, cost: 3000 },
  },
  {
    id: 'back_mountain', name: '后山药圃', tags: ['ridge', 'soil', 'spirit'], efficiencyBonus: 10,
    locked: true,
    unlockRequirement: { sectLevel: 'dominant', reputation: 800, cost: 8000 },
  },
];

/**
 * 空间标签与放置冲突的中文文案是唯一事实源——UI 只做展示，不再自行拼英文 key。
 * tag 是数据层的匹配键（valley/soil…），这里提供人类可读名；映射缺失时才回退 key。
 */
export const SPACE_TAG_LABEL: Record<string, string> = {
  valley: '山谷', soil: '沃土', spirit: '灵脉', ridge: '山岭', ore: '矿脉',
};

export const PLACEMENT_ISSUE_LABEL: Record<PlacementIssue, string> = {
  out_of_bounds: '地块越界',
  occupied: '地块已被占用',
  wrong_region: '跨区域建造',
  missing_tag: '地形不符',
  wrong_plot_count: '占地格数不符',
  not_adjacent: '地块不相连',
  unknown_facility: '未知设施',
};

/** 展示用地块/区域标签：把英文 key 转成中文，未知键不外露。 */
export const spaceTagText = (tags: string[]): string =>
  tags.map(t => SPACE_TAG_LABEL[t] ?? '未知地形').join('、');

/** 展示用放置冲突原因：英文枚举转中文。 */
export const placementIssueText = (issues: PlacementIssue[]): string =>
  issues.map(i => PLACEMENT_ISSUE_LABEL[i] ?? i).join('、');

/**
 * 设施蓝图 = 建筑在地图上的落位形态。
 * 约束：blueprint.id 必须与 BuildingType 完全一致，一种建筑对应且只对应一处设施，
 * 这样“地图放置”与“建筑实例”才能一一绑定，不再存在两套建造体系。
 * 产出仍由 buildings 的月度结算唯一计算；蓝图只描述占地、标签、容量、劳力与维护。
 */
/**
 * 地块与区域约束（这些是空间维度独有的信息，建筑配置里没有）。
 * 其余数值（名称、容量、居住、维护）一律从 BUILDING_CONFIGS 派生，
 * 避免蓝图与建筑各写一套容量，玩家看到「预览 120 人、建成 10 人」这种矛盾。
 */
const FACILITY_LAYOUT: Record<BuildingType, {
  plotCount: number;
  requiredTags: string[];
  category: FacilityBlueprint['category'];
}> = {
  mountain_gate: { plotCount: 1, requiredTags: [], category: 'organization_hub' },
  lecture_hall: { plotCount: 2, requiredTags: [], category: 'organization_hub' },
  servant_hall: { plotCount: 2, requiredTags: [], category: 'basic_production' },
  spirit_farm: { plotCount: 2, requiredTags: ['soil'], category: 'basic_production' },
  spirit_mine: { plotCount: 1, requiredTags: ['ore'], category: 'basic_production' },
  secret_library: { plotCount: 2, requiredTags: ['spirit'], category: 'organization_hub' },
  pill_hall: { plotCount: 2, requiredTags: ['spirit'], category: 'specialized_production' },
  forge_hall: { plotCount: 2, requiredTags: ['ore'], category: 'specialized_production' },
  talisman_hall: { plotCount: 2, requiredTags: ['spirit'], category: 'specialized_production' },
  array_hall: { plotCount: 1, requiredTags: ['spirit'], category: 'defense_public' },
  spirit_beast_garden: { plotCount: 2, requiredTags: ['valley'], category: 'specialized_production' },
  skyscraper_tower: { plotCount: 1, requiredTags: ['spirit'], category: 'organization_hub' },
  training_ground: { plotCount: 2, requiredTags: [], category: 'residence_cultivation' },
  outer_residence: { plotCount: 2, requiredTags: ['valley'], category: 'residence_cultivation' },
  inner_residence: { plotCount: 2, requiredTags: ['valley'], category: 'residence_cultivation' },
  core_residence: { plotCount: 2, requiredTags: ['valley'], category: 'residence_cultivation' },
  cave_mansion: { plotCount: 1, requiredTags: ['spirit'], category: 'residence_cultivation' },
  enshrinement_hall: { plotCount: 1, requiredTags: ['spirit'], category: 'defense_public' },
  herb_garden: { plotCount: 2, requiredTags: ['soil'], category: 'basic_production' },
  material_workshop: { plotCount: 2, requiredTags: ['ore'], category: 'specialized_production' },
  logistics_hall: { plotCount: 1, requiredTags: [], category: 'organization_hub' },
};

/**
 * 设施蓝图 = 建筑在地图上的落位形态。
 * 约束：blueprint.id 必须与 BuildingType 完全一致，一种建筑对应且只对应一处设施，
 * 这样“地图放置”与“建筑实例”才能一一绑定，不再存在两套建造体系。
 * 产出仍由 buildings 的月度结算唯一计算；蓝图只描述占地、标签、容量、劳力与维护。
 */
/** 蓝图上的产出说明：只列基础产出，不含在岗与配方加成。 */
const OUTPUT_LABELS: Record<string, string> = {
  spiritStones: '灵石', herbs: '灵草', iron: '玄铁', paper: '灵纸', reputation: '声望',
};

function describeOutput(output: Record<string, number | undefined>): string | undefined {
  const parts = Object.entries(output)
    .filter(([, value]) => (value ?? 0) > 0)
    .map(([key, value]) => `${OUTPUT_LABELS[key] ?? '其他产出'} ${value}`);
  return parts.length > 0 ? parts.join(' · ') : undefined;
}

/** 建筑类型唯一性：生产/居住设施可重复建造，组织核心保持唯一。 */
export const UNIQUE_FACILITY_TYPES: ReadonlySet<BuildingType> = new Set(['mountain_gate', 'secret_library', 'skyscraper_tower']);

export const FACILITY_BLUEPRINTS: FacilityBlueprint[] = (Object.keys(BUILDING_CONFIGS) as BuildingType[]).map(id => {
  const config = BUILDING_CONFIGS[id];
  const layout = FACILITY_LAYOUT[id];
  const residence = isResidenceType(id);
  return {
    id,
    name: config.name,
    category: layout.category,
    plotCount: layout.plotCount,
    requiredTags: [...layout.requiredTags],
    // 容量与建筑同一来源：弟子能住/能干活的格子数
    baseCapacity: config.discipleCapacity,
    housing: residence ? config.discipleCapacity : 0,
    laborSlots: residence ? 0 : config.discipleCapacity,
    // 与月结同一口径：按维护表 × 月度折算，不再直接用原始 baseMaintenanceCost
    maintenance: computeMaintenance(id, 1),
    // 产出说明只做解释：真实产出与配方消耗都由月结的建筑结算执行。
    outputNote: describeOutput(config.baseOutput as Record<string, number | undefined>),
  };
});

export function blueprintById(id: string): FacilityBlueprint | undefined {
  return FACILITY_BLUEPRINTS.find(b => b.id === id);
}

/**
 * 地块网格尺寸：每区 4x5 = 20 格，两个区（山谷/北岭）共 40 格。
 *
 * 旧版每区 4x3 = 12 格（两区共 24 格）装不下全部 18 类设施——18 类共需 30 格，
 * 且灵田/居所只能建在山谷，结果是「地图是唯一建造入口，但地图永远建不全」。
 * 扩到两区共 40 格后仍有取舍，但不会被地形卡死。
 */
export const REGION_GRID = { cols: 4, rows: 5 } as const;

function buildPlots(regions: SectRegion[], existing: SectPlot[] = []): SectPlot[] {
  const byId = new Map(existing.map(p => [p.id, p]));
  const plots: SectPlot[] = [];
  const seen = new Set<string>();
  for (const region of regions) {
    // 未解锁区域不生成地块：地要靠开垦才有，不能白送。
    if (region.locked) continue;
    for (let y = 0; y < REGION_GRID.rows; y++) {
      for (let x = 0; x < REGION_GRID.cols; x++) {
        const id = `${region.id}:${x},${y}`;
        seen.add(id);
        const prev = byId.get(id);
        // 区域标签 + 命中的分层标签
        const layerTags = (region.plotTagLayers ?? [])
          .filter(layer =>
            (!layer.rows || layer.rows.includes(y)) &&
            (!layer.cols || layer.cols.includes(x)))
          .flatMap(layer => layer.tags);
        const tags = [...new Set([...region.tags, ...layerTags])];
        plots.push(prev ? { ...prev, tags: prev.tags ?? tags } : { id, regionId: region.id, x, y, tags });
      }
    }
  }
  // 保留任何非标准网格的旧地块，避免老存档放置记录指向不存在的格子
  for (const plot of existing) {
    if (!seen.has(plot.id)) plots.push(plot);
  }
  return plots;
}

/** 生成新档地块网格：初始两区可建，可开垦区域以锁定态登记（未解锁故不生成地块）。 */
export function createInitialSpace(): SectSpaceState {
  const regions = [...DEFAULT_REGIONS, ...UNLOCKABLE_REGIONS].map(r => ({ ...r, tags: [...r.tags] }));
  return { regions, plots: buildPlots(regions), placements: [], construction: [], roads: [] };
}

/** 补齐区域与地块（老存档/旧网格读档时调用），保持 x,y 顺序稳定且复用已有格子。 */
export function ensurePlotGrid(space: SectSpaceState): SectSpaceState {
  const regions = [...space.regions];
  for (const region of [...DEFAULT_REGIONS, ...UNLOCKABLE_REGIONS]) {
    if (!regions.some(r => r.id === region.id)) regions.push({ ...region, tags: [...region.tags] });
  }
  const roads = space.roads ?? [];
  const roadByPlot = new Map(roads.flatMap(road => road.plotIds.map(id => [id, road.id] as const)));
  const plots = buildPlots(regions, space.plots).map(plot => ({ ...plot, roadId: roadByPlot.get(plot.id) }));
  return { ...space, regions, plots, roads };
}

export function areAdjacent(a: SectPlot, b: SectPlot): boolean {
  return a.regionId === b.regionId && Math.abs(a.x - b.x) + Math.abs(a.y - b.y) === 1;
}

/** 一组地块必须通过边相邻连成一片，不允许对角拼接或飞地。 */
export function isContiguous(plots: SectPlot[], ids: string[]): boolean {
  if (ids.length === 0) return true;
  const selected = ids.map(id => plots.find(p => p.id === id)).filter((p): p is SectPlot => !!p);
  if (selected.length !== ids.length) return false;
  const visited = new Set<string>([selected[0].id]);
  const queue = [selected[0]];
  while (queue.length) {
    const current = queue.shift()!;
    for (const candidate of selected) {
      if (visited.has(candidate.id)) continue;
      if (areAdjacent(current, candidate)) { visited.add(candidate.id); queue.push(candidate); }
    }
  }
  return visited.size === selected.length;
}

export function validatePlacement(
  space: SectSpaceState,
  blueprintId: string,
  plotIds: string[],
  ignoreFacilityId?: string,
): PlacementIssue[] {
  const issues: PlacementIssue[] = [];
  const blueprint = blueprintById(blueprintId);
  if (!blueprint) return ['unknown_facility'];
  if (plotIds.length !== blueprint.plotCount) issues.push('wrong_plot_count');
  if (!isContiguous(space.plots, plotIds)) issues.push('not_adjacent');
  const plots = plotIds.map(id => space.plots.find(p => p.id === id)).filter((p): p is SectPlot => !!p);
  if (plots.length !== plotIds.length) issues.push('out_of_bounds');
  if (plots.some(p => p.roadId || (p.occupiedBy && p.occupiedBy !== ignoreFacilityId) ||
    space.roads.some(road => road.plotIds.includes(p.id)))) issues.push('occupied');
  const regionIds = new Set(plots.map(p => p.regionId));
  if (regionIds.size > 1) issues.push('wrong_region');
  const region = space.regions.find(r => r.id === [...regionIds][0]);
  const combinedTags = new Set([...(region?.tags ?? []), ...plots.flatMap(p => p.tags)]);
  if (blueprint.requiredTags.some(tag => !combinedTags.has(tag))) issues.push('missing_tag');
  return [...new Set(issues)];
}

/** 建造前预览：占地、容量、维护、区域效率。冲突时不产生部分放置。 */
export function previewPlacement(
  space: SectSpaceState,
  blueprintId: string,
  plotIds: string[],
  ignoreFacilityId?: string,
): PlacementPreview {
  const blueprint = blueprintById(blueprintId);
  const issues = validatePlacement(space, blueprintId, plotIds, ignoreFacilityId);
  if (!blueprint) {
    return { ok: false, issues, blueprintName: '未知设施', plotIds, capacity: 0, housing: 0, laborSlots: 0, maintenance: 0, efficiencyBonus: 0, reason: '设施类型不存在' };
  }
  const region = space.regions.find(r => r.id === space.plots.find(p => p.id === plotIds[0])?.regionId);
  const efficiencyBonus = region?.efficiencyBonus ?? 0;
  const ok = issues.length === 0;
  return {
    ok,
    issues,
    blueprintName: blueprint.name,
    plotIds: [...plotIds],
    capacity: blueprint.baseCapacity,
    housing: blueprint.housing,
    laborSlots: blueprint.laborSlots,
    maintenance: blueprint.maintenance,
    efficiencyBonus,
    reason: ok ? '地块合法，可建造' : `冲突：${placementIssueText(issues)}`,
  };
}

/** 放置设施：占用地块并写入放置记录；第一次放置的状态为 operational。 */
export function placeFacility(
  space: SectSpaceState,
  input: { facilityId: string; blueprintId: string; plotIds: string[]; date: GameDate; level?: number },
): SectSpaceState {
  const issues = validatePlacement(space, input.blueprintId, input.plotIds, input.facilityId);
  if (issues.length) throw new Error(`放置失败：${placementIssueText(issues)}`);
  const blueprint = blueprintById(input.blueprintId)!;
  const placement: FacilityPlacement = {
    facilityId: input.facilityId,
    blueprintId: input.blueprintId,
    plotIds: [...input.plotIds],
    level: input.level ?? 1,
    operational: true,
    capacity: blueprint.baseCapacity * (input.level ?? 1),
    inputLinks: [],
    outputLinks: [],
    placedAt: { ...input.date },
  };
  const occupied = new Set(input.plotIds);
  return {
    ...space,
    plots: space.plots.map(p => occupied.has(p.id) ? { ...p, occupiedBy: input.facilityId } : p),
    placements: [...space.placements, placement],
  };
}

/** 道路是否合法：道路必须在同一区域、连成一片，并且不能穿过建筑地块。 */
export function validateRoad(space: SectSpaceState, plotIds: string[], ignoreRoadId?: string): string[] {
  if (!plotIds.length) return ['请选择铺路地块'];
  if (new Set(plotIds).size !== plotIds.length) return ['不能重复选取地块'];
  const selected = space.plots.filter(plot => plotIds.includes(plot.id));
  if (selected.length !== plotIds.length) return ['地块不存在'];
  if (new Set(selected.map(plot => plot.regionId)).size > 1) return ['道路不能跨区域铺设'];
  if (!isContiguous(selected, plotIds)) return ['道路地块必须相连'];
  if (selected.some(plot => plot.occupiedBy)) return ['道路不能穿过建筑占地'];
  if (selected.some(plot => (plot.roadId && plot.roadId !== ignoreRoadId) ||
    space.roads.some(road => road.id !== ignoreRoadId && road.plotIds.includes(plot.id)))) return ['道路地块已被占用'];
  return [];
}

export function placeRoad(space: SectSpaceState, input: { roadId: string; plotIds: string[]; date: GameDate; level?: number }): SectSpaceState {
  if (!input.roadId || space.roads.some(r => r.id === input.roadId)) throw new Error('道路编号无效或已存在');
  const issues = validateRoad(space, input.plotIds);
  if (issues.length) throw new Error(`铺路失败：${issues.join('、')}`);
  const road: RoadSegment = { id: input.roadId, plotIds: [...input.plotIds], level: input.level ?? 1, placedAt: { ...input.date } };
  const roadPlots = new Set(input.plotIds);
  return { ...space, plots: space.plots.map(plot => roadPlots.has(plot.id) ? { ...plot, roadId: input.roadId } : plot), roads: [...space.roads, road] };
}

export function removeRoad(space: SectSpaceState, roadId: string): SectSpaceState {
  return { ...space, plots: space.plots.map(plot => plot.roadId === roadId ? { ...plot, roadId: undefined } : plot), roads: space.roads.filter(road => road.id !== roadId) };
}

/** 建筑是否接入山门道路网络：找到山门入口，再沿道路和建筑边缘做连通搜索。 */
export function facilityTransportMultiplier(space: SectSpaceState, facilityId: string): number {
  return isFacilityRoadConnected(space, facilityId) ? 1 : 0.5;
}

export function transportEntrances(space: SectSpaceState, regionId?: string): string[] {
  const gate = space.placements.find(p => p.blueprintId === 'mountain_gate');
  if (!gate || !regionId) return [];
  const plots = space.plots.filter(p => p.regionId === regionId);
  if (plots.some(p => gate.plotIds.includes(p.id))) {
    return gate.plotIds.flatMap(id => adjacentPlotIds(space, id));
  }
  const edge = regionId === 'north_ridge' ? Math.max(...plots.map(p => p.y)) : Math.min(...plots.map(p => p.y));
  return plots.filter(p => p.y === edge).map(p => p.id);
}

export function isFacilityRoadConnected(space: SectSpaceState, facilityId: string): boolean {
  const placement = space.placements.find(entry => entry.facilityId === facilityId);
  if (!placement) return false;
  const gate = space.placements.find(entry => entry.blueprintId === 'mountain_gate');
  if (!gate) return false;
  if (facilityId === gate.facilityId) return true;
  const roadPlots = new Set(space.roads.flatMap(road => road.plotIds));
  const region = space.plots.find(plot => placement.plotIds.includes(plot.id))?.regionId;
  // 异区以靠近山谷的整条边界为驿道出口，避免旧档建筑堵住唯一入口。
  const start = new Set(transportEntrances(space, region).filter(id => roadPlots.has(id)));
  const target = new Set(placement.plotIds.flatMap(plotId => adjacentPlotIds(space, plotId)).filter(id => roadPlots.has(id)));
  if (start.size === 0 || target.size === 0) return false;
  const visited = new Set(start);
  const queue = [...start];
  while (queue.length) {
    const current = queue.shift()!;
    for (const id of adjacentPlotIds(space, current)) {
      if (!roadPlots.has(id) || visited.has(id)) continue;
      visited.add(id);
      queue.push(id);
    }
  }
  return [...target].some(id => visited.has(id));
}

function adjacentPlotIds(space: SectSpaceState, plotId: string): string[] {
  const plot = space.plots.find(entry => entry.id === plotId);
  if (!plot) return [];
  return space.plots.filter(entry => entry.regionId === plot.regionId && areAdjacent(plot, entry)).map(entry => entry.id);
}

/** 撤销/拆除：释放地块并移除放置，支持可重建路径。 */
export function removeFacility(space: SectSpaceState, facilityId: string): SectSpaceState {
  return {
    ...space,
    plots: space.plots.map(p => p.occupiedBy === facilityId ? { ...p, occupiedBy: undefined } : p),
    placements: space.placements.filter(p => p.facilityId !== facilityId),
    construction: space.construction.filter(c => c.blueprintId !== facilityId),
  };
}

/** 自动推荐空位：返回至多 limit 个合法且连片的候选，避免玩家逐格拖拽。 */
export function recommendPlots(
  space: SectSpaceState,
  blueprintId: string,
  limit = 3,
): string[][] {
  const blueprint = blueprintById(blueprintId);
  if (!blueprint) return [];
  const free = space.plots.filter(p => !p.occupiedBy);
  const results: string[][] = [];
  const seen = new Set<string>();
  for (const start of free) {
    if (results.length >= limit) break;
    const candidates = free.filter(p => p.regionId === start.regionId &&
      Math.abs(p.x - start.x) + Math.abs(p.y - start.y) <= blueprint.plotCount);
    const combos = combinations(candidates.map(p => p.id), blueprint.plotCount);
    for (const combo of combos) {
      const key = [...combo].sort().join('|');
      if (seen.has(key)) continue;
      seen.add(key);
      if (validatePlacement(space, blueprintId, combo).length === 0) {
        results.push(combo);
        if (results.length >= limit) break;
      }
    }
  }
  return results;
}

function combinations<T>(items: T[], size: number): T[][] {
  if (size === 0) return [[]];
  if (items.length < size) return [];
  const result: T[][] = [];
  const walk = (start: number, acc: T[]) => {
    if (acc.length === size) { result.push([...acc]); return; }
    for (let i = start; i < items.length; i++) { acc.push(items[i]); walk(i + 1, acc); acc.pop(); }
  };
  walk(0, []);
  return result;
}

/** 把已有建筑落位到地图：新档初始建筑必须在地图上有对应设施，避免“有建筑却没有设施”。
 *  找不到合法地块时跳过该建筑（不影响建筑本体结算），由玩家后续手动规划。 */
export function seedSpaceFromBuildings(
  space: SectSpaceState,
  buildings: { id: string; type: string; level?: number }[],
): SectSpaceState {
  let result = space;
  for (const building of buildings) {
    if (!blueprintById(building.type)) continue;
    if (result.placements.some(p => p.facilityId === building.id)) continue;
    const plots = recommendPlots(result, building.type, 1)[0];
    if (!plots) continue;
    try {
      result = placeFacility(result, {
        facilityId: building.id,
        blueprintId: building.type,
        plotIds: plots,
        date: { year: 1, month: 1 },
        level: building.level ?? 1,
      });
    } catch {
      // 地块不足时保留建筑本体，玩家可在地图面板重新规划
    }
  }
  return result;
}

/**
 * 用建筑事实校正空间镜像：等级、启停、容量一律以建筑为准，并给未落位的建筑补地块。
 *
 * 只在“建档 / 读档”时调用，用来兜住历史数据里的幽灵建筑（有建筑、无设施），
 * 保证地图永远等于建筑清单，而不是两份各自演化的数据。
 */
export function syncSpaceWithBuildings(
  space: SectSpaceState,
  buildings: { id: string; type: string; level?: number; status?: string; discipleCapacity?: number }[],
): SectSpaceState {
  const byId = new Map(buildings.map(b => [b.id, b]));
  const keptPlacements = space.placements.filter(p => byId.has(p.facilityId));
  const dropped = new Set(space.placements.filter(p => !byId.has(p.facilityId)).map(p => p.facilityId));
  const placements = keptPlacements.map(p => {
    const b = byId.get(p.facilityId)!;
    return {
      ...p,
      level: b.level ?? p.level,
      operational: (b.status ?? 'active') === 'active',
      capacity: b.discipleCapacity ?? p.capacity,
    };
  });
  const base: SectSpaceState = {
    ...space,
    plots: space.plots.map(plot =>
      plot.occupiedBy && dropped.has(plot.occupiedBy) ? { ...plot, occupiedBy: undefined } : plot,
    ),
    placements,
  };
  return seedSpaceFromBuildings(base, buildings);
}

export function validSpaceState(value: unknown): value is SectSpaceState {
  if (!value || typeof value !== 'object') return false;
  const s = value as SectSpaceState;
  return Array.isArray(s.regions) && Array.isArray(s.plots) && Array.isArray(s.placements) && Array.isArray(s.construction) && Array.isArray(s.roads);
}

export function normalizeSpaceState(value: unknown): SectSpaceState {
  if (!validSpaceState(value)) return createInitialSpace();
  return ensurePlotGrid({
    regions: value.regions,
    plots: value.plots,
    placements: value.placements.filter(p => !!p && typeof p.facilityId === 'string' && Array.isArray(p.plotIds)),
    construction: value.construction.filter(c => !!c && typeof c.id === 'string' && Array.isArray(c.plotIds)),
    roads: Array.isArray(value.roads) ? value.roads.filter(road => !!road && typeof road.id === 'string' && Array.isArray(road.plotIds)) : [],
  });
}
