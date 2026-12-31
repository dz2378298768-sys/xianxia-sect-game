import type { GameDate } from '@/domain/reform/types';
import { BUILDING_CONFIGS } from '@/data/buildings';
import { computeMaintenance } from '@/domain/balance';
import { getBuildingCapacityAtLevel } from '@/domain/buildingLookup';
import { isResidenceType } from '@/types/building';
import type { BuildingType } from '@/types/building';
import type {
  DecorationType,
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

/**
 * 地块网格尺寸：每区 8x8 = 64 格，初始两区（山谷/北岭）共 128 格，开垦后每区再 +64。
 *
 * 6x6 时代两区共 72 格：开局 9 座建筑占掉 16 格，剩下的地既不够铺开格局，
 * 也放不下装饰点缀。扩到 8x8 后，开局建筑只占山谷 14 格 + 北岭 2 格，
 * 山谷还留出 50 格（含中轴神道与两侧巷道）给玩家自己规划与点缀。
 * 建筑占整格（2×2 世界单位）；道路与装饰都落在每格 3×3 的细分小格上（见 ROAD_SUBDIV）。
 */
export const REGION_GRID = { cols: 8, rows: 8 } as const;

/** 细分小格：每个建筑地块细分为 3×3 = 9 个小格，边长是建筑格的 1/3；道路与装饰都落在小格上。 */
export const ROAD_SUBDIV = 3;

export const DEFAULT_REGIONS: SectRegion[] = [
  { id: 'valley', name: '山谷总部', tags: ['valley', 'soil', 'spirit'], efficiencyBonus: 0 },
  {
    id: 'north_ridge', name: '北岭灵脉', tags: ['ridge', 'spirit', 'ore'], efficiencyBonus: 8,
    // 北岭不只有矿脉：山坳（末两行）可建居所与药园，让需要"谷地/沃土"的建筑
    // 也能分流到北岭，山谷不再因为独占地形而爆满无处可建。
    plotTagLayers: [
      { rows: [REGION_GRID.rows - 2, REGION_GRID.rows - 1], tags: ['valley', 'soil'] },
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
      { rows: [2, 3, 4, 5, 6, 7], tags: ['soil'] },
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
  // 第三阶段：机制型建筑（观星台占 1 格、百草庐占 2 格需沃土、招贤馆占 1 格）
  observatory: { plotCount: 1, requiredTags: ['spirit'], category: 'organization_hub' },
  herb_cottage: { plotCount: 2, requiredTags: ['soil'], category: 'specialized_production' },
  recruit_hall: { plotCount: 1, requiredTags: [], category: 'organization_hub' },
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
export const UNIQUE_FACILITY_TYPES: ReadonlySet<BuildingType> = new Set(['mountain_gate', 'secret_library', 'skyscraper_tower', 'observatory', 'herb_cottage', 'recruit_hall']);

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

/** 道路小格的稳定 id，例如 valley:r4,1 表示山谷区第 5 列第 2 行的小格。 */
export const roadCellId = (regionId: string, sx: number, sy: number): string => `${regionId}:r${sx},${sy}`;

/** 解析道路小格 id；旧存档里的整格地块 id（valley:1,4）返回 null，由迁移逻辑处理。 */
export function parseRoadCell(id: string): { regionId: string; sx: number; sy: number } | null {
  const match = /^(.+):r(\d+),(\d+)$/.exec(id);
  if (!match) return null;
  return { regionId: match[1], sx: Number(match[2]), sy: Number(match[3]) };
}

/** 本区道路小格网格的列数/行数。 */
export function roadGridSize(): { cols: number; rows: number } {
  return { cols: REGION_GRID.cols * ROAD_SUBDIV, rows: REGION_GRID.rows * ROAD_SUBDIV };
}

/**
 * 开局宗门格局：新档按"中轴对称"的手工格局落位——南缘山门与后勤署并立为门面，
 * 中轴神道直上讲经堂前的广场，东西两巷串起两侧院落，全部初始建筑开局即由石板路接通。
 *
 * 山谷区（8×8，x 自左向右、y 自北向南；画面下方是南/近镜头一侧，中轴在两列之间的缝 x=3|4）：
 *
 *          x: 0      1      2      3      4      5      6      7
 *   y=0..1:       .      .      .      .      .      .      .      .   （后山留白，待扩建）
 *   y=2:        药圃   药圃    巷    讲经堂 讲经堂   巷    藏经阁 藏经阁
 *   y=3:         .      .     巷     广场   广场    巷      .      .
 *   y=4:        杂役   杂役    巷     神道   神道    巷     灵田   灵田
 *   y=5:         .      .     巷     神道   神道    巷      .      .
 *   y=6:        外门   外门    巷     神道   神道    巷      .      .
 *   y=7:         .      .      .     山门   后勤署   .      .      .
 *
 * 神道宽 2 小格（中轴缝两侧各 1 小格），北端展开成 6×3 小格的广场正对讲经堂；
 * 西巷沿 x=2 列西沿（紧贴西侧院落的东墙）、东巷沿 x=5 列东沿（紧贴东侧院落的西墙），
 * 由广场东西两侧各 2 小格横巷接通。北岭灵脉只放一座灵材作坊（(0,1)-(1,1)），
 * 一条驿道自其南沿直下南缘，接山谷驿道。坐标是建筑左上角地块，2 格建筑横向排布。
 */
export const INITIAL_FACILITY_LAYOUT: Record<string, { regionId: string; plots: [number, number][] }> = {
  mountain_gate: { regionId: 'valley', plots: [[3, 7]] },
  logistics_hall: { regionId: 'valley', plots: [[4, 7]] },
  lecture_hall: { regionId: 'valley', plots: [[3, 2], [4, 2]] },
  secret_library: { regionId: 'valley', plots: [[6, 2], [7, 2]] },
  herb_garden: { regionId: 'valley', plots: [[0, 2], [1, 2]] },
  servant_hall: { regionId: 'valley', plots: [[0, 4], [1, 4]] },
  outer_residence: { regionId: 'valley', plots: [[0, 6], [1, 6]] },
  spirit_farm: { regionId: 'valley', plots: [[6, 4], [7, 4]] },
  material_workshop: { regionId: 'north_ridge', plots: [[0, 1], [1, 1]] },
};

const roadCellSpan = (regionId: string, xs: number[], ys: number[]): string[] =>
  ys.flatMap(sy => xs.map(sx => roadCellId(regionId, sx, sy)));
const cellRange = (from: number, to: number): number[] => Array.from({ length: to - from + 1 }, (_, i) => from + i);

/**
 * 开局路网：新档自动铺好的四段石板路（存小格 id），全部初始建筑因此开局即 100% 运输。
 * - 中轴神道：讲经堂前广场（6×3 小格）+ 2 小格宽的神道直通山门，同时贴着山门与后勤署的北沿；
 * - 西巷 / 东巷：各 15 小格纵巷 + 2 小格横巷接广场，紧贴两侧院落的门脸；
 * - 北岭驿道：自灵材作坊南沿直下南缘，接山谷驿道。
 */
export const INITIAL_ROADS: readonly { id: string; name: string; cells: string[] }[] = [
  {
    id: 'initial-avenue', name: '中轴神道', cells: [
      ...roadCellSpan('valley', cellRange(9, 14), cellRange(9, 11)),
      ...roadCellSpan('valley', [11, 12], cellRange(12, 20)),
    ],
  },
  {
    id: 'initial-west-lane', name: '西巷', cells: [
      ...roadCellSpan('valley', [6], cellRange(6, 20)),
      ...roadCellSpan('valley', [7, 8], [10]),
    ],
  },
  {
    id: 'initial-east-lane', name: '东巷', cells: [
      ...roadCellSpan('valley', [17], cellRange(6, 20)),
      ...roadCellSpan('valley', [15, 16], [10]),
    ],
  },
  { id: 'initial-ridge-lane', name: '北岭驿道', cells: roadCellSpan('north_ridge', [2], cellRange(6, 23)) },
];

/** 开局点缀：神道两侧各三盏石灯、广场北角两株赤枫。都落在已铺路的地块里，不占可建空地。 */
export const INITIAL_DECORATIONS: readonly { type: DecorationType; cellId: string }[] = [
  { type: 'stone_lantern', cellId: roadCellId('valley', 10, 13) },
  { type: 'stone_lantern', cellId: roadCellId('valley', 10, 16) },
  { type: 'stone_lantern', cellId: roadCellId('valley', 10, 19) },
  { type: 'stone_lantern', cellId: roadCellId('valley', 13, 13) },
  { type: 'stone_lantern', cellId: roadCellId('valley', 13, 16) },
  { type: 'stone_lantern', cellId: roadCellId('valley', 13, 19) },
  { type: 'red_maple', cellId: roadCellId('valley', 8, 9) },
  { type: 'red_maple', cellId: roadCellId('valley', 15, 9) },
];

/**
 * 预留通道：开局路网压到的地块（山谷 18 格 + 北岭 6 格）。
 * 自动推荐与自动落位都会跳过它们；路网本身开局已铺好，玩家仍可拆改。
 */
export const INITIAL_CORRIDORS: readonly string[] = [...new Set(INITIAL_ROADS.flatMap(road =>
  road.cells.map(id => {
    const cell = parseRoadCell(id)!;
    return `${cell.regionId}:${Math.floor(cell.sx / ROAD_SUBDIV)},${Math.floor(cell.sy / ROAD_SUBDIV)}`;
  }),
))];

/** 已摆装饰的小格 id 集合。 */
export function decoratedCellSet(space: SectSpaceState): Set<string> {
  return new Set((space.decorations ?? []).map(d => d.cellId));
}

/** 内有装饰的地块 id 集合（有装饰的整块地不能再建楼，但仍可在其余小格铺路、继续点缀）。 */
export function decoratedPlotIds(space: SectSpaceState): Set<string> {
  const ids = new Set<string>();
  for (const d of space.decorations ?? []) {
    const cell = parseRoadCell(d.cellId);
    if (cell) ids.add(`${cell.regionId}:${Math.floor(cell.sx / ROAD_SUBDIV)},${Math.floor(cell.sy / ROAD_SUBDIV)}`);
  }
  return ids;
}

/** 由道路记录推导"哪些地块上有路"：任一小格落在该地块内，整块地就不能再建建筑。 */
function roadPlotMap(roads: RoadSegment[]): Map<string, string> {
  const map = new Map<string, string>();
  for (const road of roads) {
    for (const id of road.plotIds) {
      const cell = parseRoadCell(id);
      if (!cell) continue;
      map.set(`${cell.regionId}:${Math.floor(cell.sx / ROAD_SUBDIV)},${Math.floor(cell.sy / ROAD_SUBDIV)}`, road.id);
    }
  }
  return map;
}

/** 用道路记录重算每块地的 roadId（派生字段，不单独持久化）。 */
function withRoadOccupancy(space: SectSpaceState): SectSpaceState {
  const byPlot = roadPlotMap(space.roads);
  return {
    ...space,
    plots: space.plots.map(plot => {
      const roadId = byPlot.get(plot.id);
      return roadId === plot.roadId ? plot : { ...plot, roadId };
    }),
  };
}

/**
 * 旧存档迁移：过去道路直接占用整块地块（如 valley:1,4）。
 * 现在道路铺在 3×3 小格上，读档时把每个旧地块换成穿过它中心的一排 3 个小格：
 * 横向路段取中线横排，纵向路段取中线竖排，保证旧路仍然连通。
 */
function migrateLegacyRoads(roads: RoadSegment[]): RoadSegment[] {
  return roads.map(road => {
    if (road.plotIds.every(id => parseRoadCell(id))) return road;
    const cells: string[] = [];
    const legacy = new Map<string, { x: number; y: number }[]>();
    for (const id of road.plotIds) {
      if (parseRoadCell(id)) { cells.push(id); continue; }
      const match = /^(.+):(\d+),(\d+)$/.exec(id);
      if (!match) continue;
      const list = legacy.get(match[1]) ?? [];
      list.push({ x: Number(match[2]), y: Number(match[3]) });
      legacy.set(match[1], list);
    }
    const mid = Math.floor(ROAD_SUBDIV / 2);
    for (const [regionId, list] of legacy) {
      const xs = list.map(p => p.x), ys = list.map(p => p.y);
      const horizontal = Math.max(...xs) - Math.min(...xs) >= Math.max(...ys) - Math.min(...ys);
      for (const p of list) {
        for (let i = 0; i < ROAD_SUBDIV; i++) {
          cells.push(horizontal
            ? roadCellId(regionId, p.x * ROAD_SUBDIV + i, p.y * ROAD_SUBDIV + mid)
            : roadCellId(regionId, p.x * ROAD_SUBDIV + mid, p.y * ROAD_SUBDIV + i));
        }
      }
    }
    return { ...road, plotIds: [...new Set(cells)] };
  });
}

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
        // 中轴神道属于预留通道：自动推荐与自动落位都跳过它，玩家仍可手动铺路、摆装饰或硬建。
        const reserved = prev?.reserved || INITIAL_CORRIDORS.includes(id);
        plots.push(prev ? { ...prev, tags: prev.tags ?? tags, ...(reserved ? { reserved: true } : {}) }
          : { id, regionId: region.id, x, y, tags, ...(reserved ? { reserved: true } : {}) });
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
  return { regions, plots: buildPlots(regions), placements: [], construction: [], roads: [], decorations: [] };
}

/** 补齐区域与地块（老存档/旧网格读档时调用），保持 x,y 顺序稳定且复用已有格子。 */
export function ensurePlotGrid(space: SectSpaceState): SectSpaceState {
  const regions = [...space.regions];
  for (const region of [...DEFAULT_REGIONS, ...UNLOCKABLE_REGIONS]) {
    if (!regions.some(r => r.id === region.id)) regions.push({ ...region, tags: [...region.tags] });
  }
  const roads = migrateLegacyRoads(space.roads ?? []);
  const roadByPlot = roadPlotMap(roads);
  const plots = buildPlots(regions, space.plots).map(plot => ({ ...plot, roadId: roadByPlot.get(plot.id) }));
  return { ...space, regions, plots, roads, decorations: space.decorations ?? [] };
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
    space.roads.some(road => road.plotIds.includes(p.id)) || decoratedPlotIds(space).has(p.id))) issues.push('occupied');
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
  const placement: FacilityPlacement = {
    facilityId: input.facilityId,
    blueprintId: input.blueprintId,
    plotIds: [...input.plotIds],
    level: input.level ?? 1,
    operational: true,
    capacity: getBuildingCapacityAtLevel(input.blueprintId, input.level ?? 1),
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

/**
 * 道路是否合法：道路铺在 3×3 细分小格上，必须在同一区域、按共边连成一片，
 * 不能落在建筑占用的地块里，也不能与已有道路重叠。
 */
export function validateRoad(space: SectSpaceState, plotIds: string[], ignoreRoadId?: string): string[] {
  if (!plotIds.length) return ['请选择铺路地块'];
  if (new Set(plotIds).size !== plotIds.length) return ['不能重复选取地块'];
  const cells = plotIds.map(parseRoadCell);
  if (cells.some(cell => !cell)) return ['地块不存在'];
  const parsed = cells as NonNullable<ReturnType<typeof parseRoadCell>>[];
  if (new Set(parsed.map(cell => cell.regionId)).size > 1) return ['道路不能跨区域铺设'];
  const { cols, rows } = roadGridSize();
  if (parsed.some(cell => cell.sx < 0 || cell.sy < 0 || cell.sx >= cols || cell.sy >= rows)) return ['地块不存在'];
  const regionId = parsed[0].regionId;
  // 建筑占整格：小格落在任何已占用地块里都不许铺路（建筑优先，路要绕行）。
  const occupiedPlots = new Set(space.plots.filter(plot => plot.regionId === regionId && plot.occupiedBy)
    .map(plot => `${plot.x},${plot.y}`));
  if (parsed.some(cell => occupiedPlots.has(`${Math.floor(cell.sx / ROAD_SUBDIV)},${Math.floor(cell.sy / ROAD_SUBDIV)}`))) {
    return ['道路不能穿过建筑占地'];
  }
  const taken = new Set(space.roads.filter(road => road.id !== ignoreRoadId).flatMap(road => road.plotIds));
  if (parsed.some(cell => taken.has(roadCellId(regionId, cell.sx, cell.sy)))) return ['道路地块已被占用'];
  // 装饰也落在小格上：道路与装饰不能同占一小格（同一块地的其余小格不受影响）
  const decorated = decoratedCellSet(space);
  if (parsed.some(cell => decorated.has(roadCellId(regionId, cell.sx, cell.sy)))) return ['此处已有装饰，先移开再铺路'];
  // 小格共边连通（上下左右），不认对角
  const selected = new Set(parsed.map(cell => `${cell.sx},${cell.sy}`));
  const visited = new Set<string>([`${parsed[0].sx},${parsed[0].sy}`]);
  const queue: [number, number][] = [[parsed[0].sx, parsed[0].sy]];
  while (queue.length) {
    const [x, y] = queue.shift()!;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const next = `${x + dx},${y + dy}`;
      if (selected.has(next) && !visited.has(next)) { visited.add(next); queue.push([x + dx, y + dy]); }
    }
  }
  if (visited.size !== selected.size) return ['道路地块必须相连'];
  return [];
}

export function placeRoad(space: SectSpaceState, input: { roadId: string; plotIds: string[]; date: GameDate; level?: number }): SectSpaceState {
  if (!input.roadId || space.roads.some(r => r.id === input.roadId)) throw new Error('道路编号无效或已存在');
  const issues = validateRoad(space, input.plotIds);
  if (issues.length) throw new Error(`铺路失败：${issues.join('、')}`);
  const road: RoadSegment = { id: input.roadId, plotIds: [...input.plotIds], level: input.level ?? 1, placedAt: { ...input.date } };
  return withRoadOccupancy({ ...space, roads: [...space.roads, road] });
}

export function removeRoad(space: SectSpaceState, roadId: string): SectSpaceState {
  return withRoadOccupancy({ ...space, roads: space.roads.filter(road => road.id !== roadId) });
}

/** 某区域内铺设的道路段：按小格所属区域判断（道路 plotIds 存的是小格 id，不能拿地块 id 直接比对）。 */
export function roadsInRegion(space: SectSpaceState, regionId: string): RoadSegment[] {
  return space.roads.filter(road => road.plotIds.some(id => parseRoadCell(id)?.regionId === regionId));
}

/**
 * 道路规划起始小格：给空地详情里的「规划道路」预选 1 个合法小格。
 * 优先地块中心小格；中心被装饰占用时按由中向外的顺序找第一块既没铺路、也没装饰的小格。
 * 地块已有建筑/道路，或 9 个小格都被占满时返回 null。
 */
export function roadPlanningSeed(space: SectSpaceState, plotId: string): string | null {
  const plot = space.plots.find(p => p.id === plotId);
  if (!plot || plot.occupiedBy || plot.roadId) return null;
  const taken = new Set<string>(space.roads.flatMap(road => road.plotIds));
  const decorated = decoratedCellSet(space);
  const x0 = plot.x * ROAD_SUBDIV, y0 = plot.y * ROAD_SUBDIV;
  for (const [dx, dy] of [[1, 1], [0, 1], [2, 1], [1, 0], [1, 2], [0, 0], [2, 0], [0, 2], [2, 2]]) {
    const id = roadCellId(plot.regionId, x0 + dx, y0 + dy);
    if (!taken.has(id) && !decorated.has(id)) return id;
  }
  return null;
}

/** 建筑是否接入山门道路网络：找到山门入口，再沿道路和建筑边缘做连通搜索。 */
export function facilityTransportMultiplier(space: SectSpaceState, facilityId: string): number {
  return isFacilityRoadConnected(space, facilityId) ? 1 : 0.5;
}

/** 设施所在区域的产出效率加成（百分比，如北岭 8 表示 +8%）。未落位或区域未知时返回 0。 */
export function facilityRegionEfficiencyBonus(space: SectSpaceState, facilityId: string): number {
  const placement = space.placements.find(entry => entry.facilityId === facilityId);
  if (!placement) return 0;
  const plot = space.plots.find(entry => placement.plotIds.includes(entry.id));
  const region = space.regions.find(entry => entry.id === plot?.regionId);
  return region ? Math.max(0, region.efficiencyBonus ?? 0) : 0;
}

/**
 * 设施所在区域的产出效率倍率（1 + 加成/100）。
 * 与运输系数同属"空间落位"事实：北岭灵脉 +8%、东市坊 +4%、后山药圃 +10%，山谷为 1。
 * 月结与各面板展示共用这一个入口，避免再出现"界面写着 +8%、结算却不认"。
 */
export function facilityRegionEfficiencyMultiplier(space: SectSpaceState, facilityId: string): number {
  return 1 + facilityRegionEfficiencyBonus(space, facilityId) / 100;
}

/** 山门/驿道接驳的"入口地块"（UI 高亮与提示用）：本区有山门取山门四邻地块，否则取靠近山谷的整条边缘。 */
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

/** 建筑占地外沿紧贴的道路小格 id（四面共边相邻，不含对角），路通到这些格子就算通到门口。 */
function perimeterRoadCells(space: SectSpaceState, plotIds: string[]): string[] {
  const { cols, rows } = roadGridSize();
  const cells: string[] = [];
  const push = (regionId: string, sx: number, sy: number) => {
    if (sx >= 0 && sy >= 0 && sx < cols && sy < rows) cells.push(roadCellId(regionId, sx, sy));
  };
  for (const plotId of plotIds) {
    const plot = space.plots.find(entry => entry.id === plotId);
    if (!plot) continue;
    const x0 = plot.x * ROAD_SUBDIV, y0 = plot.y * ROAD_SUBDIV;
    const x1 = x0 + ROAD_SUBDIV - 1, y1 = y0 + ROAD_SUBDIV - 1;
    for (let y = y0; y <= y1; y++) { push(plot.regionId, x0 - 1, y); push(plot.regionId, x1 + 1, y); }
    for (let x = x0; x <= x1; x++) { push(plot.regionId, x, y0 - 1); push(plot.regionId, x, y1 + 1); }
  }
  return cells;
}

export function isFacilityRoadConnected(space: SectSpaceState, facilityId: string): boolean {
  const placement = space.placements.find(entry => entry.facilityId === facilityId);
  if (!placement) return false;
  const gate = space.placements.find(entry => entry.blueprintId === 'mountain_gate');
  if (!gate) return false;
  if (facilityId === gate.facilityId) return true;
  const regionId = space.plots.find(plot => placement.plotIds.includes(plot.id))?.regionId;
  if (!regionId) return false;
  const { rows } = roadGridSize();
  const roadCells = new Set<string>();
  for (const road of space.roads) {
    for (const id of road.plotIds) {
      const cell = parseRoadCell(id);
      if (cell && cell.regionId === regionId) roadCells.add(`${cell.sx},${cell.sy}`);
    }
  }
  if (!roadCells.size) return false;
  const keyOf = (id: string): string | null => {
    const cell = parseRoadCell(id);
    return cell && cell.regionId === regionId ? `${cell.sx},${cell.sy}` : null;
  };
  // 起点：本区有山门时，是山门四面紧贴的小格；无山门的异区（北岭等）以靠近山谷的整条边缘小格为驿道出口。
  const gatePlot = space.plots.find(plot => gate.plotIds.includes(plot.id));
  const start = gatePlot?.regionId === regionId
    ? perimeterRoadCells(space, gate.plotIds).map(keyOf).filter((key): key is string => !!key && roadCells.has(key))
    : [...roadCells].filter(key => Number(key.split(',')[1]) === (regionId === 'north_ridge' ? rows - 1 : 0));
  // 终点：紧贴设施占地外沿、且已铺路的小格
  const target = perimeterRoadCells(space, placement.plotIds).map(keyOf)
    .filter((key): key is string => !!key && roadCells.has(key));
  if (start.length === 0 || target.length === 0) return false;
  const visited = new Set(start);
  const queue = [...start];
  while (queue.length) {
    const current = queue.shift()!;
    const [x, y] = current.split(',').map(Number);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const next = `${x + dx},${y + dy}`;
      if (!roadCells.has(next) || visited.has(next)) continue;
      visited.add(next);
      queue.push(next);
    }
  }
  return target.some(key => visited.has(key));
}

/**
 * 路段的玩家可读名称：开局四段用既定名字（中轴神道/西巷/…），玩家自铺的按本区出现顺序叫「新筑路段 N」。
 * 道路面板只展示这个名字，不再把 valley:r11,12 之类的内部小格坐标倒给玩家。
 */
export function roadDisplayName(space: SectSpaceState, roadId: string, regionRoads?: RoadSegment[]): string {
  const initial = INITIAL_ROADS.find(road => road.id === roadId);
  if (initial) return initial.name;
  const siblings = regionRoads ?? space.roads;
  const index = siblings.findIndex(road => road.id === roadId);
  return `新筑路段 ${index + 1}`;
}

/**
 * 一段路紧邻（贴着门口）的设施名：把该路段的小格与每座设施占地外沿求交集。
 * 用于「拆除此段」时提示会牵连哪些堂口，替代无意义的坐标串。
 */
export function facilitiesBesideRoad(space: SectSpaceState, roadId: string): string[] {
  const road = space.roads.find(entry => entry.id === roadId);
  if (!road) return [];
  const cells = new Set(road.plotIds);
  const names: string[] = [];
  for (const placement of space.placements) {
    if (perimeterRoadCells(space, placement.plotIds).some(id => cells.has(id))) {
      names.push(blueprintById(placement.blueprintId)?.name ?? '未名设施');
    }
  }
  return [...new Set(names)];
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
  // 预留格（中轴神道、山门入口通道）与已摆装饰的地块不参与自动推荐，
  // 免得新档一落地就把主道堵死、或把推荐位推到花木石碑身上。
  const decorated = decoratedPlotIds(space);
  const free = space.plots.filter(p => !p.occupiedBy && !p.reserved && !decorated.has(p.id));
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
 *  开局建筑优先按 INITIAL_FACILITY_LAYOUT 的手工格局落位（留出神道与巷道），
 *  格局位被占或没有预设的建筑才退回自动推荐；找不到合法地块时跳过（由玩家手动规划）。 */
export function seedSpaceFromBuildings(
  space: SectSpaceState,
  buildings: { id: string; type: string; level?: number }[],
): SectSpaceState {
  let result = space;
  for (const building of buildings) {
    if (!blueprintById(building.type)) continue;
    if (result.placements.some(p => p.facilityId === building.id)) continue;
    let plots: string[] | undefined;
    const slot = INITIAL_FACILITY_LAYOUT[building.type];
    if (slot) {
      const ids = slot.plots.map(([x, y]) => `${slot.regionId}:${x},${y}`);
      if (validatePlacement(result, building.type, ids).length === 0) plots = ids;
    }
    if (!plots) plots = recommendPlots(result, building.type, 1)[0];
    if (!plots) continue;
    try {
      result = placeFacility(result, {
        facilityId: building.id,
        blueprintId: building.type,
        plotIds: plots,
        date: { year: 1, month: 1 },
        level: building.level ?? 1,
      });
      // 没有预设格局而退回自动推荐的山门（例如自定义/旧数据）：仍把它朝聚落内侧的一格留作入口通道，
      // 保证山门至少有一面紧贴空地。走预设格局的山门不需要，神道与巷道已经留好。
      if (building.type === 'mountain_gate' && plots.length === 1 && !slot) {
        const gate = result.plots.find(p => p.id === plots![0]);
        if (gate) {
          const inward = gate.regionId === 'north_ridge' ? gate.y - 1 : gate.y + 1;
          const spare = [[gate.x, inward], [gate.x + 1, gate.y], [gate.x - 1, gate.y]]
            .map(([x, y]) => result.plots.find(p => p.regionId === gate.regionId && p.x === x && p.y === y && !p.occupiedBy))
            .find((p): p is SectPlot => !!p);
          if (spare) result = { ...result, plots: result.plots.map(p => p.id === spare.id ? { ...p, reserved: true } : p) };
        }
      }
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
  buildings: { id: string; type: string; level?: number; status?: string }[],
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
      capacity: getBuildingCapacityAtLevel(b.type, b.level ?? p.level),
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
  return Array.isArray(s.regions) && Array.isArray(s.plots) && Array.isArray(s.placements) && Array.isArray(s.construction) && Array.isArray(s.roads)
    && (s.decorations === undefined || Array.isArray(s.decorations));
}

export function normalizeSpaceState(value: unknown): SectSpaceState {
  if (!validSpaceState(value)) return createInitialSpace();
  return ensurePlotGrid({
    regions: value.regions,
    plots: value.plots,
    placements: value.placements.filter(p => !!p && typeof p.facilityId === 'string' && Array.isArray(p.plotIds)),
    construction: value.construction.filter(c => !!c && typeof c.id === 'string' && Array.isArray(c.plotIds)),
    roads: Array.isArray(value.roads) ? value.roads.filter(road => !!road && typeof road.id === 'string' && Array.isArray(road.plotIds)) : [],
    decorations: Array.isArray(value.decorations)
      ? value.decorations.filter(d => !!d && typeof d.id === 'string' && typeof d.type === 'string' && typeof d.cellId === 'string' && !!parseRoadCell(d.cellId))
      : [],
  });
}
