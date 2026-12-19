import type { WorldYearReview } from '@/domain/worldYearReview';
import type { GameDate } from '@/domain/reform/types';

/** 历史节点类型：覆盖角色、政治、契约、探索、灾难与里程碑。 */
export type HistoryNodeKind =
  | 'founding' | 'succession' | 'death' | 'politics' | 'treaty'
  | 'exploration' | 'disaster' | 'milestone';

/** 一个可追溯的历史节点。所有关键结论都通过 factRefs 点回事实记录。 */
export interface HistoryNode {
  id: string;
  date: GameDate;
  kind: HistoryNodeKind;
  title: string;
  /** 一句可读叙事；缺数据时降级为事实列表，不生成虚假细节。 */
  narrative: string;
  /** 事实来源 ID 列表（账本条目、事件、契约、任命、sectHistory 等）。 */
  factRefs: string[];
  characterIds: string[];
  regionIds: string[];
  tags: string[];
  /** 缺数据时为 true，narrative 为纯事实列表。 */
  degraded?: boolean;
}

/** 角色履历：一生中的关键节点。 */
export interface CharacterChronicle {
  characterId: string;
  name: string;
  nodes: HistoryNode[];
}

/** 年度/十年史摘要。 */
export interface PeriodHistory {
  id: string;
  kind: 'annual' | 'decade';
  year: number;
  endYear?: number;
  title: string;
  summary: string;
  /** 支撑摘要的历史节点与事实引用。 */
  nodeIds: string[];
  factRefs: string[];
  /** 经营风格标签，用于生成不同摘要。 */
  styleTags: string[];
  /** 年末事实快照；旧档无此字段，不反推历史。 */
  worldReview?: WorldYearReview;
}

/** 历史结局摘要：不把胜利绑定为唯一结局。 */
export interface HistoryEnding {
  id: string;
  title: string;
  description: string;
  /** 触发该结局的条件标签（来自 styleTags / 事件链结果）。 */
  conditionTags: string[];
  factRefs: string[];
}

/** 历史状态（存档）。 */
export interface HistoryState {
  nodes: HistoryNode[];
  periods: PeriodHistory[];
  endings: HistoryEnding[];
  /** 已聚合过的事实 ID，防止读档/重复结算写入两次。 */
  seenFactIds: string[];
}

export function createEmptyHistory(): HistoryState {
  return { nodes: [], periods: [], endings: [], seenFactIds: [] };
}

export function normalizeHistory(value: unknown): HistoryState {
  const empty = createEmptyHistory();
  if (!value || typeof value !== 'object') return empty;
  const h = value as Partial<HistoryState>;
  return {
    nodes: Array.isArray(h.nodes) ? h.nodes.filter(isNode) : [],
    periods: Array.isArray(h.periods) ? h.periods : [],
    endings: Array.isArray(h.endings) ? h.endings : [],
    seenFactIds: Array.isArray(h.seenFactIds) ? h.seenFactIds : [],
  };
}

function isNode(n: unknown): n is HistoryNode {
  if (!n || typeof n !== 'object') return false;
  const x = n as Partial<HistoryNode>;
  return typeof x.id === 'string' && typeof x.date === 'object' && typeof x.kind === 'string' && Array.isArray(x.factRefs);
}
