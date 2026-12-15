import { describe, expect, it } from 'vitest';
import { createCharacter } from './characters';
import { appointSuccessor, confirmLeadershipTransition, createGovernanceProfile, evaluateLeadershipRisk, executeGovernanceCommand, issueGovernanceCommand, scoreSuccessionCandidates, adoptMasterFromGame, clearMasterFromGame } from './governance';
import { foundOrganization } from './organization';

const date = { year: 20, month: 1 };
const master = createCharacter({ id: 'master', name: '玄真', birthYear: -42, currentYear: 20, identity: 'inner', realm: 'foundation', attributes: { management: 75, loyalty: 80, prestige: 55, teaching: 70 } });

describe('宗门治理与继任', () => {
  it('玩家发布方向而不成为掌门，重大决策需掌门执行确认', () => {
    const profile = createGovernanceProfile({ character: master, style: 'pragmatic', startedAt: date });
    const command = issueGovernanceCommand({ type: 'major_action', issuedAt: date, priority: 'critical', payload: { target: 'border' } });
    const outcome = executeGovernanceCommand({ profile, command });
    expect(command.requiresMasterApproval).toBe(true);
    expect(outcome.executedBy).toBe('master');
    expect(foundOrganization(master, date).leadership.currentMasterCharacterId).toBe('master');
  });

  it('五种治理风格在资源偏好、风险与人才判断上产生可观察差异', () => {
    const styles = ['conservative', 'expansionist', 'teacher', 'pragmatic', 'adventurous'] as const;
    const results = styles.map(style => {
      const profile = createGovernanceProfile({ character: master, style, startedAt: date });
      const command = issueGovernanceCommand({ type: 'resource_priority', issuedAt: date, priority: 'normal' });
      return executeGovernanceCommand({ profile, command });
    });
    expect(new Set(results.map(result => result.resourcePreference)).size).toBe(5);
    expect(new Set(results.map(result => result.riskChoice)).size).toBeGreaterThanOrEqual(3);
    expect(new Set(results.map(result => result.talentPreference)).size).toBeGreaterThanOrEqual(2);
  });

  it('执行偏差带有理由，晚年风险至少提前五年提示', () => {
    const profile = createGovernanceProfile({ character: master, style: 'adventurous', startedAt: date });
    const command = issueGovernanceCommand({ type: 'resource_priority', issuedAt: date, priority: 'low' });
    const outcome = executeGovernanceCommand({ profile, command });
    expect(outcome.reason.length).toBeGreaterThan(0);
    const oldMaster = { ...master, realm: 'mortal' as const, age: 66 };
    expect(evaluateLeadershipRisk(oldMaster, 20).yearsToRetirementRisk).toBe(4);
    expect(evaluateLeadershipRisk(oldMaster, 20).warning).toContain('继任预警');
  });

  it('继任评估给出优势与风险，玩家确认后保留宗门控制权', () => {
    const heir = createCharacter({ id: 'heir', name: '沈砚', birthYear: 0, currentYear: 20, identity: 'inner', realm: 'qi', attributes: { management: 35, loyalty: 45, prestige: 20 } });
    const state = foundOrganization(master, date);
    const withHeir = { ...state, characters: { ...state.characters, heir } };
    const profile = createGovernanceProfile({ character: master, style: 'teacher', startedAt: date });
    const scores = scoreSuccessionCandidates({ state: withHeir, profile, candidateIds: ['master', 'heir'] });
    expect(scores[0].strengths.length + scores[0].risks.length).toBeGreaterThan(0);
    expect(scores.find(score => score.characterId === 'heir')?.risks.length).toBeGreaterThan(0);
    const appointed = appointSuccessor({ state: withHeir, successorId: 'heir', currentYear: 20 });
    expect(appointed.leadership.currentMasterCharacterId).toBe('master');
    expect(appointed.leadership.successionCandidateIds).toContain('heir');
    const transitioned = confirmLeadershipTransition({ state: appointed, successorId: 'heir', date: { year: 21, month: 1 }, reason: 'player_confirmed', previousSupport: 70 });
    expect(transitioned.leadership.currentMasterCharacterId).toBe('heir');
    expect(transitioned.leadership.transitions?.at(-1)?.fromCharacterId).toBe('master');
    expect(Object.values(transitioned.positions).some(position => position.characterId === 'master' && position.endedAt)).toBe(true);
  });
});

describe('掌门单一权威桥（主线 ↔ 治理层）', () => {
  const mkState = () => {
    const state = foundOrganization(master, date);
    const heir = createCharacter({ id: 'heir', name: '沈砚', birthYear: 0, currentYear: 20, identity: 'inner', realm: 'qi', attributes: { management: 60, loyalty: 70, prestige: 65 } });
    return { ...state, characters: { ...state.characters, heir } };
  };

  it('主线任命掌门后治理层现任与交接记录同步更新', () => {
    const state = mkState();
    const adopted = adoptMasterFromGame({ state, characterId: 'heir', date: { year: 21, month: 2 }, previousSupport: 60 });
    expect(adopted.leadership.currentMasterCharacterId).toBe('heir');
    expect(Object.values(adopted.positions).some(p => p.characterId === 'master' && p.endedAt)).toBe(true);
    expect(adopted.leadership.transitions?.at(-1)?.toCharacterId).toBe('heir');
  });

  it('幂等：治理层现任已是该角色时不再重复交接（防双向回写震荡）', () => {
    const state = mkState();
    const adopted = adoptMasterFromGame({ state, characterId: 'heir', date: { year: 21, month: 2 }, previousSupport: 60 });
    const again = adoptMasterFromGame({ state: adopted, characterId: 'heir', date: { year: 21, month: 3 }, previousSupport: 60 });
    expect(again).toBe(adopted);
    expect(again.leadership.transitions?.length).toBe(adopted.leadership.transitions?.length);
  });

  it('撤销掌门后治理层进入无主状态，旧掌门任期收尾', () => {
    const state = mkState();
    const cleared = clearMasterFromGame({ state, characterId: 'master', date: { year: 21, month: 2 } });
    expect(cleared.leadership.currentMasterCharacterId).toBeUndefined();
    expect(Object.values(cleared.positions).some(p => p.characterId === 'master' && p.endedAt)).toBe(true);
    expect(cleared.leadership.transitions?.at(-1)?.toCharacterId).toBe('');
  });

  it('非在册角色降级跳过，不污染治理层', () => {
    const state = mkState();
    expect(adoptMasterFromGame({ state, characterId: 'ghost', date, previousSupport: 50 })).toBe(state);
    expect(clearMasterFromGame({ state, characterId: 'ghost', date })).toBe(state);
  });

  it('撤销幂等：当前掌门不是该角色时不产生多余交接记录', () => {
    const state = mkState();
    expect(clearMasterFromGame({ state, characterId: 'heir', date })).toBe(state);
  });
});
