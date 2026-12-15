import { describe, expect, it } from 'vitest';
import { createAuthorityView, resolveSectAuthority, traceMentorshipLine } from './authority';
import type { Character, ReformOrganizationState } from './types';

const person = (id: string, mentorId?: string): Character => ({
  id, name: id, birthYear: 0, age: 20, status: 'active', identity: 'outer', realm: 'qi', realmStage: 'early',
  roleIds: [], positionIds: [], parentCharacterIds: [], mentorId, knownTalents: [], attributes: {
    cultivation: 20, physique: 20, comprehension: 20, craft: 20, management: 20, teaching: 20,
    loyalty: 50, prestige: 10, ambition: 20,
  }, health: 'healthy', attention: 'roster', history: [],
});
const date = { year: 1, month: 1 };
const base = (): ReformOrganizationState => ({
  characters: { master: person('master'), hall: person('hall'), steward: person('steward'), other: person('other', 'hall') },
  positions: {
    hall: { id: 'hall', characterId: 'hall', positionType: 'hall_master', facilityId: 'forge', startedAt: date, authority: 60, performance: 0 },
    steward: { id: 'steward', characterId: 'steward', positionType: 'steward', startedAt: date, authority: 50, performance: 0 },
  },
  leadership: { currentMasterCharacterId: 'master', successionCandidateIds: [] },
});

describe('第三阶段权限与传承边界', () => {
  it('掌门可作全宗决策，堂主只可经营所属建筑', () => {
    const organization = base();
    expect(resolveSectAuthority({ actorId: 'master', action: 'sect_policy', organization }).allowed).toBe(true);
    expect(resolveSectAuthority({ actorId: 'hall', action: 'building_operation', facilityId: 'forge', organization })).toMatchObject({ allowed: true, scope: 'facility' });
    expect(resolveSectAuthority({ actorId: 'hall', action: 'building_operation', facilityId: 'farm', organization }).allowed).toBe(false);
    expect(resolveSectAuthority({ actorId: 'hall', action: 'sect_policy', organization }).allowed).toBe(false);
  });
  it('管事可处理日常调度，但不能交接掌门', () => {
    const organization = base();
    expect(resolveSectAuthority({ actorId: 'steward', action: 'labor_assignment', organization }).scope).toBe('daily');
    expect(resolveSectAuthority({ actorId: 'steward', action: 'leadership', organization }).allowed).toBe(false);
  });
  it('传承链可追溯并在环路时安全停止', () => {
    const characters = { master: person('master'), hall: person('hall', 'master'), student: person('student', 'hall') };
    expect(traceMentorshipLine('student', characters).map(item => item.id)).toEqual(['student', 'hall', 'master']);
    characters.master.mentorId = 'student';
    expect(traceMentorshipLine('student', characters)).toHaveLength(3);
  });
  it('既有候选权威视图保持兼容', () => {
    expect(createAuthorityView({ candidates: {}, focusedIds: [] }, {}).characters).toEqual([]);
  });
});
