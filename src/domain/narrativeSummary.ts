import type { GameDate } from '@/domain/reform/types';
import type { HistoryEnding, HistoryNode, HistoryState, PeriodHistory } from '@/types/history';

/** 摘要输入：历史状态 + 期间统计指标。 */
export interface SummaryInput {
  state: HistoryState;
  date: GameDate;
  kind: 'annual' | 'decade';
  year: number;
  endYear?: number;
  /** 期间指标，来自账本/人口/派系/契约的真实统计。 */
  metrics: {
    spiritDelta: number;
    populationDelta: number;
    eventCount: number;
    successionCount: number;
    treatyCount: number;
    factionConflictCount: number;
    explorationCount: number;
  };
}

/** 从节点标签归纳经营风格（不同经营方式得到不同标签）。 */
export function styleTagsOf(nodes: HistoryNode[], metrics: SummaryInput['metrics']): string[] {
  const tags: string[] = [];
  if (metrics.treatyCount > 0) tags.push('外交活跃');
  if (metrics.factionConflictCount > 0) tags.push('派系纷争');
  if (metrics.successionCount > 0) tags.push('代际更替');
  if (metrics.explorationCount > 0) tags.push('向外开拓');
  if (metrics.spiritDelta > 100) tags.push('积蓄丰厚');
  if (metrics.spiritDelta < -50) tags.push('财政紧张');
  if (metrics.populationDelta > 5) tags.push('人丁兴旺');
  if (metrics.eventCount > 8) tags.push('多事之秋');
  const tagSet = new Set(nodes.flatMap(n => n.tags));
  if (tagSet.has('disaster')) tags.push('劫后余生');
  return tags.length ? [...new Set(tags)] : ['平稳守成'];
}

/** 基于真实统计生成摘要句子；没有可用数据时降级为事实列表。 */
export function buildPeriodSummary(input: SummaryInput): PeriodHistory {
  const inPeriod = input.state.nodes.filter(n =>
    input.kind === 'annual' ? n.date.year === input.year
      : n.date.year >= input.year && n.date.year <= (input.endYear ?? input.year + 9));
  const tags = styleTagsOf(inPeriod, input.metrics);
  const m = input.metrics;
  const label = input.kind === 'annual' ? `${input.year} 年` : `${input.year}—${input.endYear ?? input.year + 9} 年`;
  const parts: string[] = [];
  if (inPeriod.length) parts.push(`这${input.kind === 'annual' ? '一年' : '十年'}宗门留下 ${inPeriod.length} 条可考记录`);
  else parts.push(`这${input.kind === 'annual' ? '一年' : '十年'}暂无可考大事`);
  if (m.spiritDelta !== 0) parts.push(`灵石${m.spiritDelta > 0 ? '净增' : '净减'} ${Math.abs(m.spiritDelta)}`);
  if (m.populationDelta !== 0) parts.push(`人口${m.populationDelta > 0 ? '增加' : '减少'} ${Math.abs(m.populationDelta)}`);
  if (m.successionCount) parts.push(`经历 ${m.successionCount} 次掌门更替`);
  if (m.treatyCount) parts.push(`签订 ${m.treatyCount} 项契约`);
  if (m.factionConflictCount) parts.push(`爆发 ${m.factionConflictCount} 次派系冲突`);
  if (m.explorationCount) parts.push(`完成 ${m.explorationCount} 次探索`);
  const degraded = inPeriod.length === 0 && parts.length <= 1;
  const summary = degraded
    ? `${label}：暂无足够事实，仅能确认时间流转。`
    : `${label}：${parts.join('，')}。风格：${tags.join('、')}。`;
  return {
    id: `${input.kind}:${input.year}`,
    kind: input.kind,
    year: input.year,
    endYear: input.endYear,
    title: input.kind === 'annual' ? `${input.year} 年宗门大事` : `${input.year}—${input.endYear ?? input.year + 9} 年十年史`,
    summary,
    nodeIds: inPeriod.map(n => n.id),
    factRefs: inPeriod.flatMap(n => n.factRefs),
    styleTags: tags,
  };
}

/** 把摘要写入历史状态（同年覆盖，不重复）。 */
export function upsertPeriod(state: HistoryState, period: PeriodHistory): HistoryState {
  const periods = [...state.periods.filter(p => !(p.kind === period.kind && p.year === period.year)), period];
  return { ...state, periods };
}

/** 多结局摘要：条件标签匹配时生成，不把胜利作为唯一结局。 */
export function resolveEnding(state: HistoryState, periods: PeriodHistory[], date: GameDate): HistoryEnding[] {
  const endings: HistoryEnding[] = [];
  const tags = new Set(periods.flatMap(p => p.styleTags));
  const factRefs = periods.flatMap(p => p.factRefs).slice(0, 50);
  const defs: { id: string; title: string; condition: string; text: string }[] = [
    { id: 'ending:institutional', title: '制度长存', condition: '代际更替', text: '宗门历经掌门更替而制度延续，组织已能自我维系。' },
    { id: 'ending:frontier', title: '开疆拓土', condition: '向外开拓', text: '宗门以探索与契约拓展了生存空间，边界比初创时更辽阔。' },
    { id: 'ending:turmoil', title: '风雨飘摇', condition: '派系纷争', text: '派系冲突贯穿这段历史，宗门在争论中艰难前行。' },
    { id: 'ending:steady', title: '守成有序', condition: '平稳守成', text: '宗门未遇大起大落，稳守山门亦是一种结局。' },
  ];
  for (const def of defs) {
    if (tags.has(def.condition)) {
      endings.push({ id: `${def.id}:${date.year}`, title: def.title, description: def.text, conditionTags: [def.condition], factRefs });
    }
  }
  if (!endings.length) {
    endings.push({
      id: `ending:unwritten:${date.year}`, title: '历史未定',
      description: '尚无足够事实归纳宗门结局，十年之后或有分晓。',
      conditionTags: [], factRefs,
    });
  }
  return endings;
}

/** 把结局写入历史状态（按 id 去重）。 */
export function upsertEndings(state: HistoryState, endings: HistoryEnding[]): HistoryState {
  const existing = new Set(state.endings.map(e => e.id));
  const added = endings.filter(e => !existing.has(e.id));
  return added.length ? { ...state, endings: [...state.endings, ...added] } : state;
}
