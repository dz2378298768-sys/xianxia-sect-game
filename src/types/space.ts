import type { GameDate } from '@/domain/reform/types';

/** 宗门区域：限制可建造地块与区域加成，纯数据配置。 */
export interface SectRegion {
  id: string;
  name: string;
  /** 区域标签，设施放置时用于匹配 regionTags。 */
  tags: string[];
  efficiencyBonus: number;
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
}

/** 宗门道路：道路占用地块但不占建筑容量，连接建筑与山门运输网络。 */
export interface RoadSegment {
  id: string;
  plotIds: string[];
  level: number;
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
