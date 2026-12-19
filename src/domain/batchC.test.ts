import { describe, it, expect } from 'vitest';
import type { GameDate, ReformOrganizationState, Character } from '@/domain/reform/types';
import type { Faction } from '@/types/faction';
import {
  diminishing, computeFactionInfluence, generateFactionDemands,
} from './factionPolitics';
import { evaluateSuccessionSupport, chooseSuccessor } from './succession';
import { generatePoliticalIncidents } from './politicalIncidents';
import {
  castVote, resolveProposal, createEmptyPoliticalState, grantAuthorization,
  expireAuthorizations, authorizationActive, activeDecree, normalizePoliticalState,
} from './legislation';
import { settleTribute, redeemGoods, canPromote, computeSeniority } from './tribute';
import type { Proposal } from '@/types/politics';

const d = (year = 1, month = 6): GameDate => ({ year, month });

function makeChar(id: string, overrides: Partial<Character> = {}): Character {
  return {
    id, name: id, birthYear: 0, age: 40, status: 'active', identity: 'elder', realm: 'foundation', realmStage: 'early',
    roleIds: [], positionIds: [], parentCharacterIds: [], knownTalents: [],
    attributes: { cultivation: 50, physique: 50, comprehension: 50, craft: 50, management: 60, teaching: 50, loyalty: 70, prestige: 60, ambition: 50 },
    health: 'healthy', attention: 'core', history: [], ...overrides,
  };
}

function makeOrg(chars: Character[], withPositions = false): ReformOrganizationState {
  const characters: Record<string, Character> = {};
  chars.forEach(c => { characters[c.id] = c; });
  const positions: ReformOrganizationState['positions'] = {};
  if (withPositions) {
    chars.forEach((c, i) => {
      positions[`pos:${c.id}`] = {
        id: `pos:${c.id}`, characterId: c.id, positionType: i === 0 ? 'sect_master' : 'elder',
        startedAt: d(1, 1), authority: 50, performance: 0,
      };
    });
  }
  return { characters, positions, leadership: { successionCandidateIds: [] } };
}

function makeFaction(id: string, stance: Faction['stance'], members: string[]): Faction {
  return { id, name: id, doctrineTags: [], memberIds: members, influence: 0, satisfaction: 50,
    demands: [], stance };
}

describe('批次 C：派系政治', () => {
  it('影响力边际递减，无单一指标永久最优', () => {
    expect(diminishing(5, 5, 30)).toBe(5);
    expect(diminishing(50, 5, 30)).toBeLessThan(30);
    expect(diminishing(500, 5, 30)).toBeLessThanOrEqual(30);
    const chars = [makeChar('a'), makeChar('b'), makeChar('c')];
    const state = makeOrg(chars, true);
    const few = makeFaction('few', 'traditional', ['a']);
    const many = makeFaction('many', 'traditional', ['a', 'b', 'c']);
    const fewScore = computeFactionInfluence({ state, faction: few, contributionByCharacter: { a: 10000 } });
    const manyScore = computeFactionInfluence({ state, faction: many });
    // 单纯堆一个人的贡献不能超过靠成员+岗位均衡发展的派系太多（软上限）。
    expect(fewScore).toBeLessThanOrEqual(manyScore + 25);
    expect(fewScore).toBeLessThanOrEqual(100);
  });

  it('无派系或角色不足时不生成无对象事件', () => {
    const state = makeOrg([makeChar('a')]);
    expect(generatePoliticalIncidents({ state, factions: [], standings: {}, date: d() })).toEqual([]);
    expect(generatePoliticalIncidents({ state, factions: [makeFaction('solo', 'martial', ['a'])], standings: {}, date: d() })).toEqual([]);
  });

  it('冲突事件有原因、对象、结果', () => {
    const a = makeFaction('A', 'martial', ['a']);
    const b = makeFaction('B', 'scholarly', ['b']);
    a.demands = generateFactionDemands({ faction: a, state: makeOrg([makeChar('a')]), date: d() });
    const incidents = generatePoliticalIncidents({
      state: makeOrg([makeChar('a'), makeChar('b')]), factions: [a, b],
      standings: { A: { satisfaction: 20, influence: 50, heldPositions: [] }, B: { satisfaction: 80, influence: 50, heldPositions: ['elder'] } },
      date: d(),
    });
    expect(incidents.length).toBe(1);
    expect(incidents[0].cause).toContain('A');
    expect(incidents[0].characterIds).toContain('a');
    expect(incidents[0].outcome.length).toBeGreaterThan(0);
  });

  it('继任结果与派系支持一致，无候选不生成事件', () => {
    const state = makeOrg([makeChar('a'), makeChar('b'), makeChar('c')]);
    const factions = [makeFaction('A', 'traditional', ['a']), makeFaction('B', 'reform', ['b'])];
    const ranked = evaluateSuccessionSupport({ state, factions, candidateIds: ['a', 'b', 'c'], date: d(), scores: { a: 60, b: 70, c: 50 } });
    expect(ranked[0].winner).toBe(true);
    expect(ranked.filter(r => r.winner)).toHaveLength(1);
    expect(chooseSuccessor({ state, factions, candidateIds: [], date: d() })).toBeUndefined();
  });

  it('继任理由不泄漏英文岗位标识（含旧档 army_seat/defense）', () => {
    const state = makeOrg([makeChar('a'), makeChar('b')]);
    const faction = makeFaction('A', 'martial', ['a']);
    // 模拟旧档里的高权重英文岗位诉求
    faction.demands = [
      { id: 'd1', kind: 'position', targetId: 'army_seat', weight: 9, satisfactionBonus: 15 },
      { id: 'd2', kind: 'position', targetId: 'defense', weight: 8, satisfactionBonus: 12 },
    ];
    const ranked = evaluateSuccessionSupport({ state, factions: [faction], candidateIds: ['a'], date: d() });
    const reason = ranked[0].byFaction[0].reason;
    expect(reason).toContain('军务席位');
    expect(reason).not.toMatch(/army_seat|defense|any_seat/);
  });

  it('一席一票：过半通过、平票维持、缺席不算赞成', () => {
    const seats = [
      { characterId: 'a', positionType: 'elder' }, { characterId: 'b', positionType: 'elder' },
      { characterId: 'c', positionType: 'elder' }, { characterId: 'd', positionType: 'elder' },
    ];
    const passed = castVote({ proposalId: 'p1', date: d(), seats, positions: { a: 'for', b: 'for', c: 'for', d: 'against' } });
    expect(passed.passed).toBe(true);
    const tie = castVote({ proposalId: 'p2', date: d(), seats, positions: { a: 'for', b: 'for', c: 'against', d: 'against' } });
    expect(tie.passed).toBe(false);
    expect(tie.reason).toContain('平票');
    const absent = castVote({ proposalId: 'p3', date: d(), seats, positions: { a: 'for', b: 'for', c: 'absent', d: 'absent' } });
    expect(absent.passed).toBe(false); // 2/4 不 > 半数
  });

  it('换届后已通过的法令持续有效，只有修法才替换', () => {
    let political = createEmptyPoliticalState(d());
    const proposal: Proposal = {
      id: 'p1', title: '开库纳资', kind: 'private_tribute', proposedByFactionId: 'A',
      desiredClause: { kind: 'private_tribute', mode: 'open_treasury', items: [], issuanceCap: 100 },
      status: 'agenda', createdAt: d(), rationale: '筹款',
    };
    political = { ...political, proposals: [proposal] };
    const vote = castVote({ proposalId: 'p1', date: d(), seats: [{ characterId: 'a', positionType: 'elder' }], positions: { a: 'for' } });
    political = resolveProposal({ state: political, proposal, vote, date: d() });
    expect((activeDecree(political, 'private_tribute')!.clause as { mode: string }).mode).toBe('open_treasury');
    // 换一届（新日期）后仍有效
    expect(activeDecree(political, 'private_tribute')!.effectiveFrom.year).toBe(1);
    // 换届延续：规整不丢法令
    const reloaded = normalizePoliticalState(JSON.parse(JSON.stringify(political)), d());
    expect(activeDecree(reloaded, 'private_tribute')).toBeDefined();
  });

  it('临时授权按游戏日到期，到期停止交易', () => {
    let political = createEmptyPoliticalState(d());
    const auth = grantAuthorization({ sourceDecreeId: 'decree:private_tribute:default', situation: '药荒', resourceIds: ['food'], expiresAt: d(1, 8), quota: 50 });
    political = { ...political, authorizations: [auth] };
    expect(authorizationActive(auth, d(1, 8))).toBe(true);
    expect(authorizationActive(auth, d(1, 9))).toBe(false);
    const expired = expireAuthorizations(political, d(1, 9));
    expect(expired.authorizations[0].active).toBe(false);
  });

  it('纳贡守恒：扣私产、增公库、发贡献，收满停兑', () => {
    const political = createEmptyPoliticalState(d());
    const decree = political.decrees.find(x => x.kind === 'private_tribute')!;
    // 新档默认是劳役取功（不抽公库），这里显式改为按需征集再验证收满停兑
    const clause = decree.clause as {
      mode: string;
      items: { resourceId: string; pricePerContribution: number; quota: number }[];
    };
    clause.mode = 'on_demand';
    clause.items = [{ resourceId: 'herbs', pricePerContribution: 2, quota: 4 }];
    const item = clause.items[0];
    // 只留两个贡献单位的额度，验证「收满停兑」而不是按愿望无限收
    item.quota = item.pricePerContribution * 2;
    const stock = { [item.resourceId]: 50 };
    const result = settleTribute({
      date: d(), political,
      privateStock: { a: { ...stock }, b: { ...stock } },
      offered: { a: { [item.resourceId]: 5 }, b: { [item.resourceId]: 5 } },
      balances: { a: 0, b: 0 },
      treasury: { [item.resourceId]: 0 },
    });
    expect(result.treasury[item.resourceId]).toBeLessThanOrEqual(item.quota);
    expect(result.issued).toBeGreaterThan(0);
    expect(result.balances.a).toBeGreaterThan(0);
    // 守恒：实收数量 / 贡献点 = 报价，不多收也不少收
    for (const tx of result.transactions) {
      expect(tx.amount / tx.contribution).toBeCloseTo(item.pricePerContribution, 5);
    }
  });

  it('兑换缺货不扣点；晋升无名额不扣点', () => {
    const balances = { a: 10 };
    const stock = { pill: 0 };
    const fail = redeemGoods({ discipleId: 'a', balances, stock, goodId: 'pill', price: 5 });
    expect(fail.ok).toBe(false);
    expect(balances.a).toBe(10);
    const noQuota = canPromote({ seniority: 100, requiredSeniority: 50, balance: 100, cost: 20, quotaRemaining: 0 });
    expect(noQuota.ok).toBe(false);
    expect(noQuota.reason).toContain('不扣点');
    const ok = canPromote({ seniority: 100, requiredSeniority: 50, balance: 100, cost: 20, quotaRemaining: 1 });
    expect(ok.ok).toBe(true);
  });

  it('晋升法：纳贡折资历受年度上限约束', () => {
    const law = {
      id: 'l', kind: 'promotion' as const, title: '晋升法',
      clause: { kind: 'promotion' as const, tributeCountsForSeniority: true, donationCreditCap: 5, applicableIdentities: ['outer'] },
      effectiveFrom: d(),
    };
    const capped = computeSeniority({ law, baseSeniority: 10, tributeContribution: 1000, donationThisYear: 3, date: d() });
    const uncapped = computeSeniority({ law, baseSeniority: 10, tributeContribution: 1000, donationThisYear: 0, date: d() });
    expect(capped).toBeLessThan(uncapped);
  });
});
