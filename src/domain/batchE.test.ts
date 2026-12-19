import { describe, it, expect } from 'vitest';
import type { GameDate } from '@/domain/reform/types';
import { createEmptyHistory, normalizeHistory } from '@/types/history';
import { defaultChainTemplates, createEmptyChains } from '@/types/eventChain';
import {
  aggregateFacts, nodeIdOf, characterChronicle, majorEvents, yearNodes, decadeNodes, traceable,
  type HistoryFact,
} from './historySimulation';
import { startChain, advanceChain, isActive } from './eventChains';
import {
  buildPeriodSummary, upsertPeriod, resolveEnding, upsertEndings, styleTagsOf,
  type SummaryInput,
} from './narrativeSummary';

const d = (year: number, month = 1): GameDate => ({ year, month });

function fact(id: string, year: number, kind: HistoryFact['kind'], tags: string[] = [], chars: string[] = []): HistoryFact {
  return { id, date: d(year), kind, title: id, characterIds: chars, tags };
}

function metrics(partial: Partial<SummaryInput['metrics']> = {}): SummaryInput['metrics'] {
  return { spiritDelta: 0, populationDelta: 0, eventCount: 0, successionCount: 0, treatyCount: 0, factionConflictCount: 0, explorationCount: 0, ...partial };
}

describe('批次 E：历史事件与涌现叙事', () => {
  it('历史节点每个关键结论都能点回事实记录', () => {
    const state = aggregateFacts(createEmptyHistory(), [
      fact('asc:1', 2, 'succession', ['代际更替'], ['char:1']),
      { ...fact('treaty:1', 3, 'treaty', ['契约转折'], []), narrative: '宗门为守住灵脉与商会签订供货契约' },
    ]);
    expect(state.nodes).toHaveLength(2);
    for (const node of state.nodes) {
      expect(traceable(node)).toBe(true);
      expect(node.factRefs.length).toBeGreaterThan(0);
    }
    expect(state.nodes.find(n => n.id === 'hist:treaty:1')?.narrative).toContain('守住灵脉');
  });

  it('同一事实不会因读档或重复结算写入两次（稳定 ID 去重）', () => {
    const facts = [fact('death:1', 4, 'death', [], ['char:2'])];
    let state = aggregateFacts(createEmptyHistory(), facts);
    state = normalizeHistory(JSON.parse(JSON.stringify(state)));
    const again = aggregateFacts(state, facts);
    expect(again.nodes).toHaveLength(1);
    expect(again.seenFactIds).toEqual(['death:1']);
    expect(nodeIdOf('death:1')).toBe('hist:death:1');
  });

  it('角色履历、大事记、年度与十年史按时间组织', () => {
    const state = aggregateFacts(createEmptyHistory(), [
      fact('a', 1, 'founding', [], ['char:1']),
      fact('b', 5, 'succession', [], ['char:1']),
      fact('c', 12, 'death', [], ['char:2']),
    ]);
    expect(characterChronicle(state, 'char:1').map(n => n.id)).toEqual(['hist:b', 'hist:a']);
    expect(majorEvents(state)[0].id).toBe('hist:c');
    expect(yearNodes(state, 5)).toHaveLength(1);
    expect(decadeNodes(state, 1)).toHaveLength(2);
    expect(decadeNodes(state, 11)).toHaveLength(1);
  });

  it('不同经营方式生成不同年度/十年摘要', () => {
    const diplomatic = aggregateFacts(createEmptyHistory(), [fact('t', 3, 'treaty', ['契约转折'])]);
    const martial = aggregateFacts(createEmptyHistory(), [fact('s', 3, 'politics', ['派系冲突'])]);
    const inputD: SummaryInput = { state: diplomatic, date: d(1), kind: 'annual', year: 3, metrics: metrics({ treatyCount: 2, spiritDelta: 120 }) };
    const inputM: SummaryInput = { state: martial, date: d(1), kind: 'annual', year: 3, metrics: metrics({ factionConflictCount: 3, successionCount: 1 }) };
    const summaryD = buildPeriodSummary(inputD);
    const summaryM = buildPeriodSummary(inputM);
    expect(summaryD.summary).not.toBe(summaryM.summary);
    expect(summaryD.styleTags).toContain('外交活跃');
    expect(summaryM.styleTags).toContain('派系纷争');
    expect(styleTagsOf([], metrics())).toEqual(['平稳守成']);
    const withPeriod = upsertPeriod(createEmptyHistory(), summaryD);
    expect(upsertPeriod(withPeriod, buildPeriodSummary(inputD)).periods).toHaveLength(1);
  });

  it('角色死亡、继任、派系冲突、契约转折都能在历史中保留', () => {
    const state = aggregateFacts(createEmptyHistory(), [
      fact('succession', 3, 'succession', ['代际更替'], ['char:1']),
      fact('death', 6, 'death', [], ['char:2']),
      fact('politics', 7, 'politics', ['派系冲突']),
      fact('treaty', 8, 'treaty', ['契约转折']),
    ]);
    const kinds = new Set(state.nodes.map(n => n.kind));
    expect(kinds.has('succession')).toBe(true);
    expect(kinds.has('death')).toBe(true);
    expect(kinds.has('politics')).toBe(true);
    expect(kinds.has('treaty')).toBe(true);
  });

  it('文案模板缺少数据时降级为事实列表，不生成虚假细节', () => {
    const state = aggregateFacts(createEmptyHistory(), [fact('only:fact', 2, 'milestone')]);
    const node = state.nodes[0];
    expect(node.degraded).toBe(true);
    expect(node.narrative).toContain('only:fact');
    const summary = buildPeriodSummary({ state, date: d(1), kind: 'annual', year: 9, metrics: metrics() });
    expect(summary.styleTags).toEqual(['平稳守成']);
    expect(summary.summary).toContain('暂无足够事实');
  });

  it('多结局摘要不把胜利绑定为唯一结局，按 id 去重', () => {
    const state = aggregateFacts(createEmptyHistory(), [fact('s', 1, 'succession', ['代际更替'])]);
    const period = buildPeriodSummary({ state, date: d(10), kind: 'decade', year: 1, endYear: 10, metrics: metrics({ successionCount: 2 }) });
    const endings = resolveEnding(state, [period], d(10));
    expect(endings.some(e => e.title === '制度长存')).toBe(true);
    expect(endings.length).toBeGreaterThanOrEqual(1);
    const withEndings = upsertEndings(state, endings);
    expect(upsertEndings(withEndings, endings).endings).toHaveLength(withEndings.endings.length);
  });

  it('事件链状态机：前置、后续窗口、因果结果', () => {
    const templates = defaultChainTemplates();
    const treaty = templates.find(t => t.id === 'chain:treaty')!;
    let chains = startChain(createEmptyChains(), treaty, d(1), 'treaty:sign');
    expect(isActive(chains, treaty.id)).toBe(true);
    chains = advanceChain(chains, treaty, ['treaty_strained'], d(3), 'treaty:strain');
    expect(chains.chains[0].stage).toBe('strained');
    chains = advanceChain(chains, treaty, ['treaty_breached'], d(4), 'treaty:break');
    expect(chains.chains[0].status).toBe('resolved');
    expect(chains.chains[0].outcome).toContain('契约破裂');
    // 超时窗口错过
    const ruins = templates.find(t => t.id === 'chain:ruins')!;
    let late = startChain(createEmptyChains(), ruins, d(1), 'clue');
    late = advanceChain(late, ruins, ['explore_ruins'], d(20));
    expect(late.chains[0].status).toBe('missed');
  });

  it('事件链模板共 12 条：阶段引用闭合、因果标签与结果齐全', () => {
    const templates = defaultChainTemplates();
    expect(templates).toHaveLength(12);
    expect(new Set(templates.map(t => t.id)).size).toBe(12);
    for (const template of templates) {
      const stages = new Set(template.stages.map(s => s.stage));
      expect(stages.size).toBe(template.stages.length);
      expect(template.stages[0].requires.length).toBeGreaterThan(0);
      for (const stage of template.stages) {
        for (const next of stage.next) expect(stages.has(next), `${template.id}: 未知后续阶段 ${next}`).toBe(true);
        if (stage.next.length === 0) expect(!!stage.outcome, `${template.id}/${stage.stage} 缺结局文案`).toBe(true);
      }
    }
    // 新链可正常推进：外事冲突 → 战捷结案。
    const war = templates.find(t => t.id === 'chain:war')!;
    let chains = startChain(createEmptyChains(), war, d(1), 'conflict:1');
    chains = advanceChain(chains, war, ['war_victory'], d(2, 6), 'war:victory');
    expect(chains.chains[0].status).toBe('resolved');
    expect(chains.chains[0].outcome).toContain('得胜');
  });
});
