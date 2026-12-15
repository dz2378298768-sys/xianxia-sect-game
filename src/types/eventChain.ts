import type { GameDate } from '@/domain/reform/types';

/** 事件链阶段定义（模板）：前置、后续窗口、因果标签。 */
export interface EventChainTemplate {
  id: string;
  title: string;
  stages: EventChainStage[];
  /** 因果标签，用于历史叙事归因。 */
  causalTag: string;
}

export interface EventChainStage {
  stage: string;
  /** 进入该阶段的前置条件标签。 */
  requires: string[];
  /** 允许的后续阶段。 */
  next: string[];
  /** 距上一阶段的时间窗口（月）；超过则错过。 */
  windowMonths?: number;
  /** 阶段结果标签。 */
  outcome?: string;
}

/** 进行中/已结束的事件链实例。 */
export interface EventChainState {
  chainId: string;
  stage: string;
  startedAt: GameDate;
  lastResolvedAt?: GameDate;
  /** 链上已发生的事实 ID。 */
  factRefs: string[];
  outcome?: string;
  status: 'active' | 'resolved' | 'missed';
}

/** 事件链状态（存档）。 */
export interface EventChainStateStore {
  chains: EventChainState[];
}

export function createEmptyChains(): EventChainStateStore {
  return { chains: [] };
}

export function normalizeChains(value: unknown): EventChainStateStore {
  if (!value || typeof value !== 'object') return createEmptyChains();
  const c = value as Partial<EventChainStateStore>;
  return { chains: Array.isArray(c.chains) ? c.chains : [] };
}

/** 预置事件链模板：契约转折、继任、秘境探索。 */
export function defaultChainTemplates(): EventChainTemplate[] {
  return [
    {
      id: 'chain:treaty', title: '契约转折', causalTag: 'treaty',
      stages: [
        { stage: 'signed', requires: ['treaty_signed'], next: ['strained'], windowMonths: 24 },
        { stage: 'strained', requires: ['treaty_strained'], next: ['breached', 'renewed'], windowMonths: 12 },
        { stage: 'breached', requires: ['treaty_breached'], next: [], outcome: '契约破裂，关系转冷' },
        { stage: 'renewed', requires: ['treaty_renewed'], next: [], outcome: '契约续签，关系延续' },
      ],
    },
    {
      id: 'chain:succession', title: '掌门更替', causalTag: 'politics',
      stages: [
        { stage: 'candidate', requires: ['succession_open'], next: ['faction_backed'], windowMonths: 6 },
        { stage: 'faction_backed', requires: ['faction_support'], next: ['installed'], windowMonths: 6 },
        { stage: 'installed', requires: ['succession_done'], next: [], outcome: '新掌门上位，派系格局延续' },
      ],
    },
    {
      id: 'chain:ruins', title: '秘境发现', causalTag: 'exploration',
      stages: [
        { stage: 'clue', requires: ['intel_rumor'], next: ['expedition'], windowMonths: 12 },
        { stage: 'expedition', requires: ['explore_ruins'], next: ['relic', 'disaster'], windowMonths: 12 },
        { stage: 'relic', requires: ['relic_found'], next: [], outcome: '获得上古遗物，声望大增' },
        { stage: 'disaster', requires: ['explore_disaster'], next: [], outcome: '探索受挫，弟子伤亡' },
      ],
    },
  ];
}
