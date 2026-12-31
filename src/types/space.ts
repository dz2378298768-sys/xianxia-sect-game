import type { GameDate } from '@/domain/reform/types';
import type { SectLevel } from '@/types/game';

/** 宗门区域：限制可建造地块与区域加成，纯数据配置。 */
export interface SectRegion {
  id: string;
  name: string;
  /** 区域标签，设施放置时用于匹配 regionTags。 */
  tags: string[];
  efficiencyBonus: number;
  /**
   * 地块标签分层：让区域内部分地块额外带某些地形标签。
   * 用于"北岭既有矿脉、也有山坳可建居所"这类混合地形，
   * 避免整区同标签导致居所/药园等专属地形建筑无处可建。
   */
  plotTagLayers?: PlotTagLayer[];
  /** 未解锁区域（随宗门成长开垦）。已解锁/初始区域不设此字段。 */
  locked?: boolean;
  /** 解锁条件：宗门等级 + 声望 + 灵石花费。 */
  unlockRequirement?: {
    sectLevel: SectLevel;
    reputation: number;
    cost: number;
  };
}

/** 地块标签分层：命中指定行或列的地块额外获得 tags。 */
export interface PlotTagLayer {
  /** 命中的行号（0 起）。不填表示不限行。 */
  rows?: number[];
  /** 命中的列号（0 起）。不填表示不限列。 */
  cols?: number[];
  /** 该层附加的地形标签。 */
  tags: string[];
}

/** 一块可建造地块。occupiedBy 保存占用它的 facilityId，空置为 undefined。 */
export interface SectPlot {
  id: string;
  regionId: string;
  x: number;
  y: number;
  tags: string[];
  occupiedBy?: string;
  roadId?: string;
  /** 预留格：中轴神道等特意留出的通道，自动推荐与自动落位会跳过它，玩家仍可手动建造、铺路或摆装饰。 */
  reserved?: boolean;
}

/** 宗门道路：铺在建筑地块细分出的 3×3 小格上（plotIds 存小格 id，如 valley:r4,1），
 *  只占 1/9 格宽的小格；所在整块地会被标记 roadId，不能再建建筑。 */
export interface RoadSegment {
  id: string;
  plotIds: string[];
  level: number;
  placedAt: GameDate;
}

/** 装饰类型：摆在 3×3 细分小格上的点缀物，不产出资源，只为宗门添景。 */
export type DecorationType =
  | 'spirit_pine' | 'red_maple' | 'bamboo' | 'flower_bed'
  | 'stele' | 'stone_lantern' | 'rockery' | 'lotus_pond';

/** 已摆放的装饰：只占 1 个小格，可与道路同处一块地（不同小格）。 */
export interface Decoration {
  id: string;
  type: DecorationType;
  /** 所在小格 id，与道路小格同一坐标系（如 valley:r10,17） */
  cellId: string;
  placedAt: GameDate;
}

/** 设施的一次具体放置。配置（占地/标签/容量规则）与放置状态分离。 */
export interface FacilityPlacement {
  facilityId: string;
  /** 对应的设施蓝图 id，决定类型/容量/配方；存档据此还原设施行为。 */
  blueprintId: string;
  plotIds: string[];
  level: number;
  operational: boolean;
  capacity: number;
  inputLinks: string[];
  outputLinks: string[];
  placedAt: GameDate;
}

/** 设施静态配置：占几格、需要什么标签、提供什么容量。新档从此派生初始放置。 */
export interface FacilityBlueprint {
  id: string;
  name: string;
  category: 'organization_hub' | 'residence_cultivation' | 'basic_production' | 'specialized_production' | 'defense_public';
  plotCount: number;
  requiredTags: string[];
  baseCapacity: number;
  housing: number;
  laborSlots: number;
  /** 基础产出说明（不含在岗与配方加成），仅用于地图解释。 */
  outputNote?: string;
  maintenance: number;
}

/** 放置冲突原因。用于建造前冲突提示和设施停摆解释。 */
export type PlacementIssue =
  | 'out_of_bounds'
  | 'occupied'
  | 'wrong_region'
  | 'missing_tag'
  | 'wrong_plot_count'
  | 'not_adjacent'
  | 'unknown_facility';

/** 建设队列项，支持规划预览与可撤销/可重建。 */
export interface ConstructionItem {
  id: string;
  blueprintId: string;
  plotIds: string[];
  status: 'planned' | 'building' | 'done' | 'cancelled';
  createdAt: GameDate;
}

/** 空间持久化状态：只保存区域、地块占用、具体放置与建设队列。 */
export interface SectSpaceState {
  regions: SectRegion[];
  plots: SectPlot[];
  placements: FacilityPlacement[];
  construction: ConstructionItem[];
  roads: RoadSegment[];
  /** 小格装饰（灵松、石碑、石灯…）。旧存档缺此字段时读档补 []。 */
  decorations: Decoration[];
}

/** 放置预览：建造前展示占地、容量、维护和产出影响。 */
export interface PlacementPreview {
  ok: boolean;
  issues: PlacementIssue[];
  blueprintName: string;
  plotIds: string[];
  capacity: number;
  housing: number;
  laborSlots: number;
  maintenance: number;
  efficiencyBonus: number;
  reason: string;
}
