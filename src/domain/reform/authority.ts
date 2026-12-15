import type { Candidate, CandidateRoster, Character, PositionTenure, PositionType } from './types';

/**
 * 权限事实层：掌门负责全宗方针，堂主仅负责所属建筑，管事负责日常经营。
 * 这是可执行操作的统一判定入口；UI 展示与状态动作应复用同一规则。
 */
export type SectAction = 'sect_policy' | 'leadership' | 'building_operation' | 'labor_assignment' | 'candidate_review' | 'mentorship';
export interface AuthorityDecision {
  allowed: boolean;
  reason: string;
  scope: 'sect' | 'facility' | 'daily' | 'personal' | 'none';
}

export interface ReformAuthorityView {
  candidates: Candidate[];
  focusedCandidates: Candidate[];
  characters: Character[];
}

export function createAuthorityView(roster: CandidateRoster, characters: Record<string, Character>): ReformAuthorityView {
  const candidates = Object.values(roster.candidates).filter(candidate => ['observing', 'focused'].includes(candidate.status));
  return {
    candidates,
    focusedCandidates: candidates.filter(candidate => roster.focusedIds.includes(candidate.id)),
    characters: Object.values(characters).filter(character => character.status === 'active'),
  };
}

export function resolveSectAuthority(input: {
  actorId: string;
  action: SectAction;
  organization: { characters: Record<string, Character>; positions: Record<string, PositionTenure>; leadership: { currentMasterCharacterId?: string } };
  facilityId?: string;
}): AuthorityDecision {
  const actor = input.organization.characters[input.actorId];
  if (!actor || actor.status !== 'active') return { allowed: false, scope: 'none', reason: '执行者不在册' };
  if (input.organization.leadership.currentMasterCharacterId === input.actorId) {
    return { allowed: true, scope: 'sect', reason: '现任掌门拥有全宗决策权' };
  }
  const active = Object.values(input.organization.positions).filter(position => !position.endedAt && position.characterId === input.actorId);
  const isHallMaster = active.some(position => position.positionType === 'hall_master' && !!input.facilityId && position.facilityId === input.facilityId);
  const isSteward = active.some(position => position.positionType === 'steward');
  const personalActions: SectAction[] = ['mentorship'];
  if (personalActions.includes(input.action)) return { allowed: true, scope: 'personal', reason: '角色可处理自身师承事务' };
  if (input.action === 'building_operation' && isHallMaster) return { allowed: true, scope: 'facility', reason: '堂主仅可处置所辖建筑' };
  if (['building_operation', 'labor_assignment', 'candidate_review'].includes(input.action) && isSteward) {
    return { allowed: true, scope: 'daily', reason: '管事可执行日常经营事务' };
  }
  if (input.action === 'building_operation' && isHallMaster) return { allowed: true, scope: 'facility', reason: '堂主仅可处置所辖建筑' };
  const names: Record<SectAction, string> = {
    sect_policy: '全宗方针', leadership: '掌门交接', building_operation: '建筑经营',
    labor_assignment: '人口调度', candidate_review: '候选审核', mentorship: '师承事务',
  };
  return { allowed: false, scope: 'none', reason: `${names[input.action]}超出该角色的任职权限` };
}

export function positionScopeLabel(positionType: PositionType): string {
  return ({ sect_master: '全宗决策', acting_sect_master: '代理全宗决策', elder: '议事与传承', hall_master: '所属建筑', steward: '日常经营', lecturer: '讲学培养', exploration_leader: '探索队伍', work_role: '指定岗位' })[positionType];
}

/** 传承链按师徒事实追溯；遇到循环或缺失人物时安全截断。 */
export function traceMentorshipLine(characterId: string, characters: Record<string, Character>): Character[] {
  const chain: Character[] = [];
  const visited = new Set<string>();
  let current = characters[characterId];
  while (current && !visited.has(current.id)) {
    visited.add(current.id);
    chain.push(current);
    current = current.mentorId ? characters[current.mentorId] : undefined;
  }
  return chain;
}
