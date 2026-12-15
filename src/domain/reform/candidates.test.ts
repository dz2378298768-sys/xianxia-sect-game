import { describe, expect, it } from 'vitest';
import type { CandidateRoster, Character, SectLeadership } from './types';
import { canDemoteCharacter, createEmptyCandidateRoster, demoteCharacterToCandidate, focusCandidate, generateAnnualCandidates, nameCandidate, returnCandidate } from './candidates';
import { createCharacter } from './characters';
import { createStandardPopulation } from './settlement';
import { populationTotal } from './population';

const date = { year: 1, month: 12 };

describe('年度测灵与候选名册', () => {
  it('同一人口和种子产生相同候选与发现理由', () => {
    const groups = createStandardPopulation();
    const a = generateAnnualCandidates({ date, groups, seed: 123 });
    const b = generateAnnualCandidates({ date, groups, seed: 123 });
    expect(b).toEqual(a);
    expect(a.candidates.length).toBeGreaterThanOrEqual(3);
    expect(a.candidates.length).toBeLessThanOrEqual(8); // specs/04 §1：每年候选 3~8
    expect(a.candidates.every(candidate => candidate.discoveryReason.includes('建议继续观察'))).toBe(true);
  });

  it('重点关注最多 24 名，候选可以退回名册', () => {
    const generated = generateAnnualCandidates({ date, groups: createStandardPopulation(), seed: 9, maxCandidates: 8 });
    const template = generated.candidates[0];
    const candidates = Object.fromEntries(Array.from({ length: 25 }, (_, index) => {
      const id = `candidate:capacity:${index}`;
      return [id, { ...template, id, status: 'observing' as const }];
    }));
    let roster: CandidateRoster = { candidates, focusedIds: [] };
    for (let index = 0; index < 24; index += 1) roster = focusCandidate(roster, `candidate:capacity:${index}`);
    expect(roster.focusedIds).toHaveLength(24);
    expect(() => focusCandidate(roster, 'candidate:capacity:24')).toThrow();
    roster = returnCandidate(roster, 'candidate:capacity:0');
    expect(roster.focusedIds).toHaveLength(23);
    expect(roster.candidates['candidate:capacity:0'].status).toBe('returned');
  });

  it('具名化时从来源人口组扣除一人，不会重复计算人口', () => {
    const groups = createStandardPopulation(10);
    const generated = generateAnnualCandidates({ date, groups, seed: 99, maxCandidates: 3 });
    const candidate = generated.candidates[0];
    const result = nameCandidate({
      roster: generated.roster,
      candidateId: candidate.id,
      name: '沈砚',
      currentYear: 2,
      groups,
      createCharacter: (item, name, currentYear) => `${item.id}:${name}:${currentYear}`,
    });
    expect(result.characterId).toContain('沈砚');
    // 普通人口 90 中扣出 1 人成为具名角色；主线随后以具名名册承接这 1 人。
    expect(result.groups.reduce((sum, group) => sum + populationTotal(group), 0)).toBe(89);
    expect(result.roster.candidates[candidate.id].status).toBe('named');
  });

  it('空名册可以安全创建，空名字不能具名化', () => {
    expect(createEmptyCandidateRoster()).toEqual({ candidates: {}, focusedIds: [] });
    const generated = generateAnnualCandidates({ date, groups: createStandardPopulation(), seed: 4, maxCandidates: 3 });
    expect(() => nameCandidate({ roster: generated.roster, candidateId: generated.candidates[0].id, name: ' ', currentYear: 2, groups: createStandardPopulation(), createCharacter: () => 'x' })).toThrow();
  });
});

function makeActiveCharacter(id: string, name = '沈砚'): Character {
  return { ...createCharacter({ id, name, birthYear: 20, currentYear: 40, identity: 'outer', realm: 'qi' }), originGroupId: 'group:0' };
}

function makeLeadership(overrides: Partial<SectLeadership> = {}): SectLeadership {
  return { successionCandidateIds: [], ...overrides };
}

describe('三层升降：具名角色降层', () => {
  const leadership = makeLeadership();

  it('守卫：掌门/长老/继任候选/核心关注不可降，普通在册可降', () => {
    const ordinary = makeActiveCharacter('character:plain');
    expect(canDemoteCharacter({ character: ordinary, leadership })).toEqual({ ok: true });
    expect(canDemoteCharacter({ character: undefined, leadership }).ok).toBe(false);
    expect(canDemoteCharacter({ character: { ...ordinary, status: 'retired' }, leadership }).ok).toBe(false);
    expect(canDemoteCharacter({ character: { ...ordinary, identity: 'elder' }, leadership }).ok).toBe(false);
    expect(canDemoteCharacter({ character: { ...ordinary, attention: 'core' }, leadership }).ok).toBe(false);
    expect(canDemoteCharacter({ character: ordinary, leadership: makeLeadership({ currentMasterCharacterId: ordinary.id }) }).ok).toBe(false);
    expect(canDemoteCharacter({ character: ordinary, leadership: makeLeadership({ successionCandidateIds: [ordinary.id] }) }).ok).toBe(false);
  });

  it('降层保留姓名/资质/履历，ID 连续且回到可观察候选', () => {
    const groups0 = createStandardPopulation();
    const generated = generateAnnualCandidates({ date, groups: groups0, seed: 7, maxCandidates: 3 });
    const candidate = generated.candidates[0];
    const named = nameCandidate({
      roster: generated.roster, candidateId: candidate.id, name: '陆青', currentYear: 40,
      groups: groups0, createCharacter: () => `character:${candidate.id}`,
    });
    // 造一个带履历的具名角色（模拟 gameStore 投影）
    const character: Character = {
      ...makeActiveCharacter(`character:${candidate.id}`, '陆青'),
      originGroupId: candidate.sourceGroupId,
      knownTalents: [{ key: 'rootBone', label: '根骨上乘', confidence: 'confirmed', source: '测灵' }],
      history: [{ id: 'h1', date, type: 'milestone', summary: '筑基', importance: 'major' }],
    };
    const result = demoteCharacterToCandidate({ character, roster: named.roster, groups: named.groups, date: { year: 40, month: 6 } });
    const restored = result.roster.candidates[result.candidateId];
    expect(result.candidateId).toBe(candidate.id); // ID 连续
    expect(restored.displayName).toBe('陆青');
    expect(restored.status).toBe('observing'); // 回到名册层，可再次具名
    expect(restored.knownTags.some(tag => tag.key === 'rootBone')).toBe(true);
    expect(restored.discoveryReason).toContain('1 条履历');
  });

  it('人口守恒：具名化扣一人、降层加回一人，往返后总人口回到原点', () => {
    const groups0 = createStandardPopulation(10);
    const before = groups0.reduce((sum, group) => sum + populationTotal(group), 0);
    const generated = generateAnnualCandidates({ date, groups: groups0, seed: 11, maxCandidates: 3 });
    const candidate = generated.candidates[0];
    const named = nameCandidate({
      roster: generated.roster, candidateId: candidate.id, name: '苏木', currentYear: 40,
      groups: groups0, createCharacter: () => `character:${candidate.id}`,
    });
    const afterName = named.groups.reduce((sum, group) => sum + populationTotal(group), 0);
    expect(afterName).toBe(before - 1);
    const character: Character = { ...makeActiveCharacter(`character:${candidate.id}`, '苏木'), originGroupId: candidate.sourceGroupId };
    const demoted = demoteCharacterToCandidate({ character, roster: named.roster, groups: named.groups, date: { year: 40, month: 6 } });
    const afterDemote = demoted.groups.reduce((sum, group) => sum + populationTotal(group), 0);
    expect(afterDemote).toBe(before);
  });

  it('降层角色可被再次具名化（升降往返闭环）', () => {
    const groups0 = createStandardPopulation();
    const generated = generateAnnualCandidates({ date, groups: groups0, seed: 13, maxCandidates: 3 });
    const candidate = generated.candidates[0];
    const named = nameCandidate({
      roster: generated.roster, candidateId: candidate.id, name: '顾澜', currentYear: 40,
      groups: groups0, createCharacter: () => `character:${candidate.id}`,
    });
    const character: Character = { ...makeActiveCharacter(`character:${candidate.id}`, '顾澜'), originGroupId: candidate.sourceGroupId };
    const demoted = demoteCharacterToCandidate({ character, roster: named.roster, groups: named.groups, date: { year: 40, month: 6 } });
    expect(() => nameCandidate({
      roster: demoted.roster, candidateId: demoted.candidateId, name: '顾澜', currentYear: 42,
      groups: demoted.groups, createCharacter: () => `character:${demoted.candidateId}`,
    })).not.toThrow();
  });
});
