import type { GameDate } from '@/domain/reform/types';
import type { SectHistoryEntry } from '@/types/game';
import type { FactionState } from '@/types/faction';
import type { PoliticalState } from '@/types/politics';
import type { WorldState } from '@/types/region';
import type { HistoryState, HistoryNodeKind } from '@/types/history';
import { createEmptyHistory, normalizeHistory } from '@/types/history';
import {
  aggregateFacts, type HistoryFact,
} from '@/domain/historySimulation';
import {
  startChain, advanceChain,
} from '@/domain/eventChains';
import { defaultChainTemplates, createEmptyChains } from '@/types/eventChain';
import type { EventChainStateStore } from '@/types/eventChain';
import {
  buildPeriodSummary, upsertPeriod, resolveEnding, upsertEndings,
  type SummaryInput,
} from '@/domain/narrativeSummary';

/**
 * 历史与叙事桥接（批次 E）：从 A-D 已产生的事实（sectHistory、派系事件、契约、账本）
 * 聚合成可追溯历史节点，推进事件链，并在年/十年节点生成摘要与多结局。
 * 只读既有事实，不改写游戏状态；稳定 ID 保证读档不重复。
 */

export function createEmptyHistoryState(): HistoryState {
  return createEmptyHistory();
}

export function normalizeHistoryState(value: unknown): HistoryState {
  return normalizeHistory(value);
}

/** sectHistory 类型映射到历史节点类型。 */
const SECT_HISTORY_KIND: Record<string, HistoryNodeKind> = {
  ascension: 'milestone',
  building_upgrade: 'milestone',
  sect_promote: 'milestone',
  war_victory: 'milestone',
  war_defeat: 'disaster',
  disciple_death: 'death',
  disciple_defect: 'politics',
  building_event: 'disaster',
  disciple_choice: 'milestone',
  ceremony: 'milestone',
  region_develop: 'milestone',
  relation_action: 'milestone',
};

export interface HistoryFactsInput {
  date: GameDate;
  sectHistory: SectHistoryEntry[];
  factionState?: FactionState;
  politicalState?: PoliticalState;
  worldState?: WorldState;
  /** 弟子个人里程碑：让弟子一生的大事也进入历史事实与事件链。 */
  disciples?: { id: string; name: string; milestones?: { id: string; date: GameDate; type: string; title: string; description: string }[] }[];
}

/** 弟子里程碑 type → 事件链因果标签；"出师"类 event 单列为 taught。 */
function discipleMilestoneTag(m: { type: string; title: string }): string | null {
  if (m.type === 'event' && (m.title.includes('出师') || m.title.includes('传艺'))) return 'disciple:taught';
  const known = new Set(['joined', 'promotion', 'breakthrough', 'exploration', 'tournament', 'death', 'ascension']);
  return known.has(m.type) ? `disciple:${m.type}` : null;
}

/** 把多源事实转成历史原子事实，fact.id 保持稳定。 */
export function collectFacts(input: HistoryFactsInput): HistoryFact[] {
  const facts: HistoryFact[] = [];
  // 宗门大事记：已有稳定 id 与叙事描述。
  for (const entry of input.sectHistory) {
    facts.push({
      id: `secthist:${entry.id}`,
      date: entry.date,
      kind: SECT_HISTORY_KIND[entry.type] ?? 'milestone',
      title: entry.title,
      narrative: entry.description,
      tags: [entry.type],
    });
  }
  // 派系政治事件：继任/冲突/任命都作为政治节点。
  for (const incident of input.factionState?.incidents ?? []) {
    facts.push({
      id: `incident:${incident.id}`,
      date: incident.date,
      kind: incident.cause.includes('继任') || incident.cause.includes('succession') ? 'succession' : 'politics',
      title: `${incident.factionIds.length} 派系事件：${incident.cause}`,
      narrative: incident.outcome,
      characterIds: incident.characterIds,
      tags: [incident.severity, 'politics'],
    });
  }
  // 关键任命：影响持续一月以上，作为政治节点。
  for (const appt of input.factionState?.appointmentLog ?? []) {
    if (appt.positionType === 'sect_master' || appt.positionType === 'acting_sect_master') {
      facts.push({
        id: `appt:${appt.id}`,
        date: appt.date,
        kind: 'succession',
        title: '掌门任命',
        characterIds: [appt.characterId],
        tags: ['succession'],
      });
    }
  }
  // 契约签订/续签：区域关系转折。
  for (const treaty of input.worldState?.treaties ?? []) {
    facts.push({
      id: `treaty:${treaty.id}`,
      date: treaty.startDate,
      kind: 'treaty',
      title: '契约签订',
      tags: [treaty.breachState, 'treaty'],
    });
  }
  // 弟子个人里程碑：每个弟子的一生节点也作为可追溯的历史原子事实。
  // id 含弟子 ID 与里程碑 ID，保证稳定、读档不重复；characterIds 让叙事可归因到具体的人。
  for (const disciple of input.disciples ?? []) {
    for (const m of disciple.milestones ?? []) {
      const tag = discipleMilestoneTag(m);
      if (!tag) continue;
      facts.push({
        id: `dmilestone:${disciple.id}:${m.id}`,
        date: m.date,
        kind: m.type === 'ascension' || m.type === 'breakthrough' ? 'milestone' : m.type === 'death' ? 'death' : 'milestone',
        title: `${disciple.name} · ${m.title}`,
        narrative: m.description,
        characterIds: [disciple.id],
        tags: [tag, 'disciple'],
      });
    }
  }
  return facts;
}

/** 由当前状态派生事件链标签，用于推进链状态机。 */
export function deriveChainTags(input: HistoryFactsInput): string[] {
  const tags = new Set<string>();
  const treaties = input.worldState?.treaties ?? [];
  if (treaties.some(t => t.breachState === 'valid')) tags.add('treaty_signed');
  if (treaties.some(t => t.breachState === 'strained')) tags.add('treaty_strained');
  if (treaties.some(t => t.breachState === 'breached')) tags.add('treaty_breached');
  if (treaties.some(t => t.id.includes('renew'))) tags.add('treaty_renewed');
  const hasMasterAppointment = (input.factionState?.appointmentLog ?? []).some(a => a.positionType === 'sect_master' || a.positionType === 'acting_sect_master');
  if (hasMasterAppointment) { tags.add('succession_open'); tags.add('succession_done'); }
  if ((input.factionState?.incidents ?? []).some(i => i.factionIds.length >= 2)) tags.add('faction_support');
  // 宗门大事记：晋升、扩建、战事、弟子离心等，为兴衰类事件链提供因果标签。
  const historyTypes = new Set(input.sectHistory.map(h => h.type));
  if (historyTypes.has('sect_promote')) tags.add('sect_promote');
  if (historyTypes.has('building_upgrade')) tags.add('building_upgrade');
  if (historyTypes.has('war_victory')) tags.add('war_victory');
  if (historyTypes.has('war_defeat')) tags.add('war_defeat');
  if (historyTypes.has('disciple_defect')) tags.add('disciple_defect');
  if (historyTypes.has('disciple_choice')) tags.add('disciple_choice');
  // 世界行动与商路：冲突、通商、中断，分别驱动兵戈与商路两条链。
  for (const action of input.worldState?.actions ?? []) {
    if (action.kind === 'conflict') tags.add('world_conflict');
    if (action.kind === 'trade') tags.add('world_trade');
  }
  if (input.worldState?.tradeRoutes?.some(r => r.status === 'active')) tags.add('trade_route_active');
  if (input.worldState?.tradeRoutes?.some(r => r.status === 'disrupted')) tags.add('trade_disrupted');
  if (input.worldState?.intel.some(i => i.level === 'rumor')) tags.add('intel_rumor');
  if (input.sectHistory.some(h => h.type === 'building_event')) tags.add('explore_disaster');
  // 弟子个人里程碑标签：并入链推进的因果标签集合。
  for (const disciple of input.disciples ?? []) {
    for (const m of disciple.milestones ?? []) {
      const tag = discipleMilestoneTag(m);
      if (tag) tags.add(tag);
    }
  }
  return [...tags];
}

/** 月结历史推进：聚合事实 + 推进事件链。 */
export function advanceHistoryMonth(
  history: HistoryState,
  chains: EventChainStateStore,
  input: HistoryFactsInput,
): { history: HistoryState; chains: EventChainStateStore } {
  const facts = collectFacts(input);
  const nextHistory = aggregateFacts(history, facts);
  const tags = deriveChainTags(input);
  let nextChains = chains;
  for (const template of defaultChainTemplates()) {
    if (!nextChains.chains.some(c => c.chainId === template.id)) {
      // 只有出现对应线索才启动链。
      const shouldStart = template.stages[0].requires.some(req => tags.includes(req));
      if (shouldStart) nextChains = startChain(nextChains, template, input.date, `tag:${template.stages[0].requires[0]}`);
    }
    nextChains = advanceChain(nextChains, template, tags, input.date);
  }
  return { history: nextHistory, chains: nextChains };
}

/** 年度/十年节点：生成摘要与结局，写入历史状态。 */
export function closePeriod(
  history: HistoryState,
  input: SummaryInput,
): HistoryState {
  let next = upsertPeriod(history, buildPeriodSummary(input));
  const endings = resolveEnding(next, next.periods.filter(p => p.kind === 'decade' || p.kind === 'annual').slice(-3), input.date);
  next = upsertEndings(next, endings);
  return next;
}

/** 空事件链状态工厂。 */
export function emptyChains(): EventChainStateStore {
  return createEmptyChains();
}
