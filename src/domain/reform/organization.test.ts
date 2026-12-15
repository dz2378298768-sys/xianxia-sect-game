import { describe, expect, it } from 'vitest';
import { createCharacter } from './characters';
import { foundOrganization, archiveCharacter } from './organization';
import { appointPosition, endPosition } from './positions';

const date = { year: 1, month: 1 };
const disciple = createCharacter({ id: 'lin', name: '林青', birthYear: -22, currentYear: 1, identity: 'outer', realm: 'qi' });
const steward = { id: 'farm:1', characterId: disciple.id, positionType: 'steward' as const,
  facilityId: 'farm', authority: 20, performance: 0, date };

describe('组织任期', () => {
  it('掌门沿用原角色身份，掌门和代理不能同时占位', () => {
    const state = foundOrganization(disciple, date);
    expect(state.characters.lin.identity).toBe('outer');
    expect(state.leadership.currentMasterCharacterId).toBe('lin');
    expect(() => appointPosition(state, { ...steward, positionType: 'acting_sect_master' })).toThrow();
  });
  it('管事离任保留任期，重复离任不改历史', () => {
    const state = appointPosition(foundOrganization(disciple, date), steward);
    const next = endPosition(state, steward.id, { year: 1, month: 2 });
    expect(next.positions[steward.id].endedAt?.month).toBe(2);
    expect(state.positions[steward.id].endedAt).toBeUndefined();
    expect(endPosition(next, steward.id, date)).toBe(next);
  });
  it('寿终一次结束所有任期，保存身份和履历，禁止再次任命', () => {
    const state = appointPosition(foundOrganization(disciple, date), steward);
    const next = archiveCharacter(state, disciple.id, 'deceased', date, '寿终');
    expect(next.leadership.currentMasterCharacterId).toBeUndefined();
    expect(next.characters.lin.positionIds).toEqual([]);
    expect(next.characters.lin.history).toHaveLength(1);
    expect(archiveCharacter(next, disciple.id, 'deceased', date, '寿终')).toBe(next);
    expect(() => appointPosition(next, { ...steward, id: 'new' })).toThrow();
  });
});
