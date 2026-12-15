import { describe, expect, it } from 'vitest';
import { getSectDuties } from './sectDuties';

const base = {
  spiritStones: 500,
  disciples: [],
  buildings: [],
  pendingEncounters: [],
  canPromote: false,
  lastNetIncome: 20,
};

describe('getSectDuties', () => {
  it('returns no duty when the sect has no urgent issue or opportunity', () => {
    expect(getSectDuties(base)).toEqual([]);
  });

  it('prioritizes actionable risks and limits the list to three', () => {
    const duties = getSectDuties({
      ...base,
      spiritStones: 50,
      lastNetIncome: -10,
      pendingEncounters: [{}],
      canPromote: true,
      nextLevelName: '声名鹊起',
      disciples: [{
        id: 'd1', name: '青竹', realmProgress: 90, realm: 'qi', realmStage: 'early', satisfaction: 20,
        age: 80, maxAge: 81, assignedBuilding: null, managingBuilding: null,
      }],
    });

    expect(duties).toHaveLength(3);
    expect(duties.map(d => d.kind)).toContain('risk');
    expect(duties[0].id).toBe('risk-spirit-stones');
  });

  it('does not mutate state and links disciple duties to the disciple panel', () => {
    const state = {
      ...base,
      disciples: [{
        id: 'd2', name: '明心', realmProgress: 1e6, realm: 'foundation' as const, realmStage: 'late' as const, satisfaction: 75,
        age: 20, maxAge: 80, assignedBuilding: null, managingBuilding: null,
      }],
    };
    const before = structuredClone(state);
    const duties = getSectDuties(state);

    expect(state).toEqual(before);
    expect(duties[0].target).toEqual({ panel: 'people', tab: 'disciples', discipleId: 'd2' });
  });
});
