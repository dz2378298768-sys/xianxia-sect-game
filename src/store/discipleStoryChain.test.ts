import { describe, expect, it } from 'vitest';
import { collectFacts, deriveChainTags, advanceHistoryMonth, createEmptyHistoryState, emptyChains } from './historyBridge';
import type { GameDate } from '@/domain/reform/types';
import { defaultChainTemplates } from '@/types/eventChain';
import { useGameStore } from './gameStore';
import { useReformStore } from './reformStore';

const date = (year: number, month: number): GameDate => ({ year, month });

describe('弟子人生链 · 里程碑进入历史事实与事件链', () => {
  const milestones = [
    { id: 'j1', date: { year: 1, month: 1 }, type: 'joined', title: '入门', description: '正式入门。' },
    { id: 'p1', date: { year: 2, month: 1 }, type: 'promotion', title: '晋升内门', description: '凭贡献晋升。' },
    { id: 'b1', date: { year: 3, month: 1 }, type: 'breakthrough', title: '突破至筑基', description: '修为精进。' },
  ];

  it('弟子里程碑被提取为带 disciple:* 标签、可归因到人的历史事实', () => {
    const facts = collectFacts({
      date: date(3, 6), sectHistory: [],
      disciples: [{ id: 'd1', name: '张三', milestones }],
    });
    expect(facts.length).toBeGreaterThanOrEqual(3);
    expect(facts.some(f => f.tags.includes('disciple:joined'))).toBe(true);
    expect(facts.some(f => f.tags.includes('disciple:promotion'))).toBe(true);
    expect(facts.some(f => f.tags.includes('disciple:breakthrough'))).toBe(true);
    expect(facts.every(f => f.characterIds?.includes('d1'))).toBe(true);
    expect(facts.every(f => f.id.startsWith('dmilestone:d1:'))).toBe(true);
  });

  it('亲传出师类 event 被识别为 taught 标签', () => {
    const facts = collectFacts({
      date: date(3, 6), sectHistory: [],
      disciples: [{ id: 'd1', name: '张三', milestones: [
        { id: 't1', date: date(2, 1), type: 'event', title: '亲传出师', description: '学成师父秘籍' },
      ] }],
    });
    expect(facts.some(f => f.tags.includes('disciple:taught'))).toBe(true);
  });

  it('里程碑标签被派生为链推进标签', () => {
    const tags = deriveChainTags({
      date: date(3, 6), sectHistory: [],
      disciples: [{ id: 'd1', name: '张三', milestones }],
    });
    expect(tags).toContain('disciple:joined');
    expect(tags).toContain('disciple:promotion');
    expect(tags).toContain('disciple:breakthrough');
  });

  it('草根登云链能从入门逐步推进到 resolved', () => {
    // 持续多月推进：里程碑都在档案里，标签持续可见，链按阶段逐月前进。
    let chains = emptyChains();
    for (let month = 1; month <= 12; month++) {
      chains = advanceHistoryMonth(createEmptyHistoryState(), chains, {
        date: date(3, month), sectHistory: [],
        disciples: [{ id: 'd1', name: '张三', milestones }],
      }).chains;
    }
    const rise = chains.chains.find(c => c.chainId === 'chain:disciple-rise');
    expect(rise).toBeDefined();
    expect(rise?.status).toBe('resolved');
    expect(rise?.outcome).toContain('名留宗史');
  });

  it('无弟子里程碑时不凭空启动弟子链', () => {
    let chains = emptyChains();
    for (let i = 0; i < 6; i++) {
      chains = advanceHistoryMonth(createEmptyHistoryState(), chains, { date: date(1, i + 1), sectHistory: [] }).chains;
    }
    expect(chains.chains.some(c => c.chainId.startsWith('chain:disciple-'))).toBe(false);
    expect(defaultChainTemplates().some(t => t.id === 'chain:disciple-ascension')).toBe(true);
  });

  it('宗门/外事类标签从真实状态派生（晋升、战事、商路、离心）', () => {
    const emptyWorld = { regions: [], powers: [], treaties: [], intel: [], actions: [], relationLog: [], tradeRoutes: [] };
    const tags = deriveChainTags({
      date: date(3, 6),
      sectHistory: [
        { id: 'h1', date: date(2, 1), type: 'sect_promote', title: '晋升', description: '' },
        { id: 'h2', date: date(2, 5), type: 'building_upgrade', title: '扩建', description: '' },
        { id: 'h3', date: date(3, 1), type: 'war_victory', title: '战捷', description: '' },
        { id: 'h4', date: date(3, 2), type: 'war_defeat', title: '败绩', description: '' },
        { id: 'h5', date: date(3, 3), type: 'disciple_defect', title: '叛逃', description: '' },
      ],
      worldState: {
        ...emptyWorld,
        actions: [
          { id: 'a1', powerId: 'p', date: date(3, 1), kind: 'conflict', regionId: 'vein', basis: '', effects: {}, clue: '' },
          { id: 'a2', powerId: 'p', date: date(3, 2), kind: 'trade', regionId: 'vein', basis: '', effects: {}, clue: '' },
        ],
        tradeRoutes: [
          { id: 'r1', fromRegionId: 'home', toRegionId: 'vein', resourceId: 'herbs', monthlyAmount: 3, status: 'active', createdAt: date(3, 1) },
          { id: 'r2', fromRegionId: 'home', toRegionId: 'vein', resourceId: 'iron', monthlyAmount: 2, status: 'disrupted', createdAt: date(3, 1) },
        ],
      },
    });
    for (const tag of ['sect_promote', 'building_upgrade', 'war_victory', 'war_defeat', 'disciple_defect', 'world_conflict', 'world_trade', 'trade_route_active', 'trade_disrupted']) {
      expect(tags).toContain(tag);
    }
  });
});

describe('弟子人生链 · 达成后兑现为宗门增益（store 层）', () => {
  it('弟子走完入门→晋升→突破后，草根登云链达成并提升声望、写入大事记', () => {
    let s = 42 >>> 0;
    const originalRandom = Math.random;
    Math.random = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 0x100000000; };
    try {
      useGameStore.getState().newGame('人生链测试宗');
      useReformStore.getState().resetForNewGame(useGameStore.getState().disciples.length);
      const target = useGameStore.getState().disciples[0];
      const fullMilestones = [
        { id: 'm-join', date: { year: 1, month: 1 }, type: 'joined' as const, title: '拜入宗门', description: '正式入门。' },
        { id: 'm-promo', date: { year: 1, month: 2 }, type: 'promotion' as const, title: '晋升内门', description: '凭贡献晋升。' },
        { id: 'm-break', date: { year: 1, month: 3 }, type: 'breakthrough' as const, title: '突破至筑基', description: '修为精进。' },
      ];
      useGameStore.setState(state => ({
        disciples: state.disciples.map(d => d.id === target.id ? { ...d, milestones: fullMilestones } : d),
      }));
      const repBefore = useGameStore.getState().reputation;
      for (let i = 0; i < 6; i++) {
        useGameStore.getState().nextMonth();
        useGameStore.setState({ reportView: null, activeEventId: null, choiceEvent: null, pendingEncounters: [] });
      }
      const after = useGameStore.getState();
      const rise = after.eventChains.chains.find(c => c.chainId === 'chain:disciple-rise');
      expect(rise, '草根登云链应已启动').toBeDefined();
      expect(rise?.status).toBe('resolved');
      expect(after.reputation).toBeGreaterThan(repBefore);
      expect(after.sectHistory.some(h => h.title.includes('人生链达成') && h.title.includes('草根登云'))).toBe(true);
    } finally {
      Math.random = originalRandom;
    }
  });
});
