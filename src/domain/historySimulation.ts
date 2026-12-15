import type { GameDate } from '@/domain/reform/types';
import type { HistoryNode, HistoryNodeKind, HistoryState } from '@/types/history';
import { createEmptyHistory } from '@/types/history';

/** 一条待聚合的原子事实。 */
export interface HistoryFact {
  id: string;
  date: GameDate;
  kind: HistoryNodeKind;
  title: string;
  characterIds?: string[];
  regionIds?: string[];
  tags?: string[];
  /** 已写好的叙事；缺失时由模板按事实列表降级。 */
  narrative?: string;
}

/** 由事实 ID 生成稳定节点 ID，读档重复聚合不会产生第二个节点。 */
export function nodeIdOf(factId: string): string {
  return `hist:${factId}`;
}

/** 把事实聚合为历史节点，已见过的事实跳过。 */
export function aggregateFacts(state: HistoryState, facts: HistoryFact[]): HistoryState {
  const seen = new Set(state.seenFactIds);
  const nodes: HistoryNode[] = [];
  const newSeen: string[] = [];
  for (const fact of facts) {
    if (seen.has(fact.id)) continue;
    seen.add(fact.id);
    newSeen.push(fact.id);
    const hasNarrative = !!fact.narrative && fact.narrative.trim().length > 0;
    nodes.push({
      id: nodeIdOf(fact.id),
      date: fact.date,
      kind: fact.kind,
      title: fact.title,
      narrative: hasNarrative ? fact.narrative! : factListNarrative(fact),
      factRefs: [fact.id],
      characterIds: fact.characterIds ?? [],
      regionIds: fact.regionIds ?? [],
      tags: fact.tags ?? [],
      degraded: !hasNarrative,
    });
  }
  if (!nodes.length) return state;
  return {
    ...state,
    nodes: [...nodes, ...state.nodes].slice(0, 500),
    seenFactIds: [...newSeen, ...state.seenFactIds].slice(0, 2000),
  };
}

/** 缺叙事时降级为事实列表，不生成虚假细节。 */
export function factListNarrative(fact: HistoryFact): string {
  const parts = [fact.title];
  if (fact.characterIds?.length) parts.push(`涉及 ${fact.characterIds.length} 位人物`);
  if (fact.regionIds?.length) parts.push(`涉及 ${fact.regionIds.length} 处区域`);
  if (fact.tags?.length) parts.push(`标签：${fact.tags.join('、')}`);
  return parts.join(' · ');
}

/** 角色履历：按人物筛选并按时间倒序。 */
export function characterChronicle(state: HistoryState, characterId: string): HistoryNode[] {
  return state.nodes
    .filter(n => n.characterIds.includes(characterId))
    .sort((a, b) => (b.date.year - a.date.year) || (b.date.month - a.date.month));
}

/** 宗门大事记：按时间倒序。 */
export function majorEvents(state: HistoryState, limit = 40): HistoryNode[] {
  return [...state.nodes]
    .sort((a, b) => (b.date.year - a.date.year) || (b.date.month - a.date.month))
    .slice(0, limit);
}

/** 某年的历史节点。 */
export function yearNodes(state: HistoryState, year: number): HistoryNode[] {
  return state.nodes.filter(n => n.date.year === year);
}

/** 十年区间历史节点。 */
export function decadeNodes(state: HistoryState, startYear: number): HistoryNode[] {
  return state.nodes.filter(n => n.date.year >= startYear && n.date.year < startYear + 10);
}

/** 空历史状态工厂（供 store 初始化）。 */
export function freshHistory(): HistoryState {
  return createEmptyHistory();
}

/** 事实依据是否可追溯：节点必须有 factRef。 */
export function traceable(node: HistoryNode): boolean {
  return node.factRefs.length > 0;
}
