import type { GameDate } from '@/domain/reform/types';
import type { EventChainState, EventChainStateStore, EventChainTemplate } from '@/types/eventChain';
import { createEmptyChains } from '@/types/eventChain';

function monthsBetween(a: GameDate, b: GameDate): number {
  return (b.year - a.year) * 12 + (b.month - a.month);
}

/** 由标签启动一条事件链（若尚未存在）。 */
export function startChain(store: EventChainStateStore, template: EventChainTemplate, date: GameDate, factRef: string): EventChainStateStore {
  if (store.chains.some(c => c.chainId === template.id)) return store;
  const first = template.stages[0];
  const chain: EventChainState = {
    chainId: template.id,
    stage: first.stage,
    startedAt: date,
    factRefs: factRef ? [factRef] : [],
    status: 'active',
  };
  return { chains: [...store.chains, chain] };
}

/** 尝试推进事件链：只有当事实标签匹配当前阶段的后续阶段时才推进。 */
export function advanceChain(
  store: EventChainStateStore,
  template: EventChainTemplate,
  tags: string[],
  date: GameDate,
  factRef?: string,
): EventChainStateStore {
  const chains = store.chains.map(chain => {
    if (chain.chainId !== template.id || chain.status !== 'active') return chain;
    const current = template.stages.find(s => s.stage === chain.stage);
    if (!current) return chain;
    // 检查时间窗口是否过期。
    if (current.windowMonths && monthsBetween(chain.lastResolvedAt ?? chain.startedAt, date) > current.windowMonths) {
      return { ...chain, status: 'missed' as const, outcome: '错过后续窗口' };
    }
    const next = current.next.find(stage => {
      const target = template.stages.find(s => s.stage === stage);
      return target?.requires.some(req => tags.includes(req));
    });
    if (!next) return chain;
    const target = template.stages.find(s => s.stage === next)!;
    return {
      ...chain,
      stage: next,
      lastResolvedAt: date,
      factRefs: factRef ? [...new Set([...chain.factRefs, factRef])] : chain.factRefs,
      status: target.next.length ? 'active' as const : 'resolved' as const,
      outcome: target.outcome ?? chain.outcome,
    };
  });
  return { chains };
}

/** 链是否仍活跃。 */
export function isActive(store: EventChainStateStore, chainId: string): boolean {
  return store.chains.some(c => c.chainId === chainId && c.status === 'active');
}

/** 读档兜底：过滤损坏链。 */
export function safeChains(value: unknown): EventChainStateStore {
  const base = createEmptyChains();
  if (!value || typeof value !== 'object') return base;
  const store = value as EventChainStateStore;
  return { chains: Array.isArray(store.chains) ? store.chains.filter(c => c && typeof c.chainId === 'string' && typeof c.stage === 'string') : [] };
}
