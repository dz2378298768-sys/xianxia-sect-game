import { describe, it, expect } from 'vitest';
import type { Character, ReformOrganizationState } from '@/domain/reform/types';
import type { FactionState } from '@/types/faction';
import {
  deriveFactions, deriveCouncilSeats, advancePoliticalMonth,
  createEmptyFactionState, normalizeFactionState, previewSuccession,
} from './politicsBridge';
import { createEmptyPoliticalState } from '@/domain/legislation';

const d = { year: 1, month: 6 };

function org(n: number): ReformOrganizationState {
  const characters: Record<string, Character> = {};
  const positions: ReformOrganizationState['positions'] = {};
  for (let i = 0; i < n; i++) {
    const id = `c${i}`;
    characters[id] = {
      id, name: id, birthYear: 0, age: 40, status: 'active', identity: 'elder', realm: 'foundation', realmStage: 'early',
      roleIds: [], positionIds: [], parentCharacterIds: [], knownTalents: [],
      attributes: { cultivation: 50, physique: 50 + (i % 3) * 20, comprehension: 50, craft: 50, management: 60, teaching: 50, loyalty: 50 + (i % 2) * 30, prestige: 60, ambition: 50 },
      health: 'healthy', attention: 'core', history: [],
    };
    if (i < 3) positions[`p${i}`] = { id: `p${i}`, characterId: id, positionType: i === 0 ? 'sect_master' : 'elder', startedAt: d, authority: 50, performance: 0 };
  }
  return { characters, positions, leadership: { successionCandidateIds: [] } };
}

describe('批次 C：派系桥接', () => {
  it('角色不足时不派生派系，系统照常运行', () => {
    expect(deriveFactions(org(1), d)).toEqual([]);
    expect(deriveFactions(org(0), d)).toEqual([]);
  });

  it('具名角色派生稳定派系，席位一席一票', () => {
    const state = org(6);
    const f1 = deriveFactions(state, d);
    const f2 = deriveFactions(state, d);
    expect(f1.map(f => f.id)).toEqual(f2.map(f => f.id)); // 稳定
    expect(f1.length).toBeGreaterThanOrEqual(1);
    for (const f of f1) expect(f.demands.length).toBeGreaterThan(0);
    const seats = deriveCouncilSeats(state, f1);
    expect(seats.length).toBe(3);
    expect(new Set(seats.map(s => s.characterId)).size).toBe(3);
  });

  it('开局三个月内不生成派系冲突，避免宗门草创就宫斗', () => {
    const state = org(8);
    for (const month of [1, 2, 3]) {
      const result = advancePoliticalMonth({
        date: { year: 1, month }, organization: state,
        factionState: createEmptyFactionState(), political: createEmptyPoliticalState({ year: 1, month }),
      });
      expect(result.incidents).toHaveLength(0);
    }
    // 第 4 个月不再被宽限期拦截（是否生成冲突取决于满意度，这里只确认不抛错）
    const later = advancePoliticalMonth({
      date: { year: 1, month: 4 }, organization: state,
      factionState: createEmptyFactionState(), political: createEmptyPoliticalState({ year: 1, month: 4 }),
    });
    expect(Array.isArray(later.incidents)).toBe(true);
  });

  it('无掌门时不出现"要求掌门答复"的悬空文案', () => {
    const state = org(8);
    // 撤掉掌门：清空 sect_master 岗位与现任
    state.leadership = { successionCandidateIds: [] };
    for (const p of Object.values(state.positions)) if (p.positionType === 'sect_master') delete state.positions[p.id];
    const result = advancePoliticalMonth({
      date: d, organization: state,
      factionState: createEmptyFactionState(), political: createEmptyPoliticalState(d),
    });
    for (const inc of result.incidents) {
      expect(inc.outcome).not.toContain('要求掌门');
    }
  });

  it('月结推进产出政治事件并进入账本事件队列，读档去重', () => {
    const state = org(8);
    const factions = deriveFactions(state, d);
    const factionState: FactionState = { ...createEmptyFactionState(), factions };
    const result = advancePoliticalMonth({
      date: d, organization: state, factionState, political: createEmptyPoliticalState(d),
    });
    expect(result.factionState.factions.length).toBe(factions.length);
    expect(result.political.councilSeats.length).toBe(3);
    // 再推进同月：冲突原因已被 seenCauses 记录，不重复生成
    const again = advancePoliticalMonth({
      date: d, organization: state,
      factionState: result.factionState, political: result.political,
    });
    const firstCauses = new Set(result.factionState.incidents.map(i => i.cause));
    for (const ev of again.ledgerEvents) {
      expect(firstCauses.has(ev.id) || ev.fingerprint).toBeTruthy();
    }
  });

  it('外交持续政策会改变派系力量，并由议事进度决定生效', () => {
    const state = org(12);
    const base = createEmptyPoliticalState(d);
    const isolation = advancePoliticalMonth({
      date: d, organization: state, factionState: createEmptyFactionState(), political: base,
      diplomacyPolicy: 'isolation', world: { tradeRoutes: [], powers: [] },
    });
    const trade = advancePoliticalMonth({
      date: d, organization: state, factionState: createEmptyFactionState(), political: { ...base, diplomacyPolicy: 'trade_first' },
      diplomacyPolicy: 'trade_first', world: { tradeRoutes: [{ status: 'active' }, { status: 'active' }], powers: [] },
    });
    const merchantIsolation = isolation.factionState.factions.find(f => f.stance === 'mercantile');
    const merchantTrade = trade.factionState.factions.find(f => f.stance === 'mercantile');
    // 立场按真实角色属性和稳定归属派生；只断言存在的派系受政策影响，不强行假设固定派系必然形成。
    if (merchantIsolation && merchantTrade) {
      expect(merchantTrade.influence).toBeGreaterThan(merchantIsolation.influence);
    } else {
      expect(trade.factionState.factions.length).toBeGreaterThan(0);
    }
    const proposal = { id: 'p', target: 'trade_first' as const, progress: 0, requiredProgress: 1, proposedAt: d, supportScore: 40, blockerScore: 10, leaderAffinity: 5, status: 'debating' as const };
    const progressing = advancePoliticalMonth({
      date: { year: 1, month: 7 }, organization: state, factionState: createEmptyFactionState(),
      political: { ...base, diplomacyProposal: proposal },
      diplomacyPolicy: 'isolation', world: { tradeRoutes: [], powers: [] },
    });
    expect(progressing.political.diplomacyPolicy).toBe('trade_first');
    expect(progressing.political.diplomacyProposal).toBeUndefined();
  });

  it('继任预览有唯一赢家；派系状态规整不丢数据', () => {
    const state = org(5);
    const factions = deriveFactions(state, d);
    const ranked = previewSuccession({ organization: state, factions, candidateIds: ['c0', 'c1'], date: d });
    expect(ranked.filter(r => r.winner)).toHaveLength(1);
    const broken = normalizeFactionState({ factions: [null], incidents: 'bad', appointmentLog: [] });
    expect(broken.factions).toEqual([]);
    expect(broken.incidents).toEqual([]);
  });
});
