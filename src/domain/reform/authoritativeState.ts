import type { Candidate, CandidateRoster, Character, PopulationGroup, ReformOrganizationState } from './types';

/**
 * A 前权威字段盘点：这些字段是运行时事实的唯一来源。
 * 旧 Disciple、Building.assignedDisciples 与月度报告只作为兼容投影或派生结果。
 */
export const REFORM_AUTHORITATIVE_FIELDS = {
  population: ['id', 'ageBands', 'realmBands', 'householdCount', 'assignedJobType', 'growthProfile'],
  candidate: ['id', 'sourceGroupId', 'status', 'discoveredAt', 'hiddenPotential'],
  character: ['id', 'birthYear', 'age', 'status', 'identity', 'positionIds', 'history'],
  organization: ['characters', 'positions', 'leadership'],
  economy: ['stock.food', 'stock.materials', 'stock.spiritStones'],
} as const;

export interface AuthoritySnapshotLike {
  population: PopulationGroup[];
  roster: CandidateRoster;
  organization: ReformOrganizationState;
}

export interface AuthorityIssue {
  path: string;
  reason: string;
}

export interface AuthorityAuditResult {
  ok: boolean;
  issues: AuthorityIssue[];
}

function duplicates(values: string[]): string[] {
  const seen = new Set<string>();
  const repeated = new Set<string>();
  values.forEach(value => {
    if (seen.has(value)) repeated.add(value);
    seen.add(value);
  });
  return [...repeated];
}

/** 检查权威 ID 不重复、来源关系可追溯，避免读档后出现两套互相矛盾的事实。 */
export function auditReformAuthority(
  snapshot: AuthoritySnapshotLike,
  legacyProjectionIds: string[] = [],
): AuthorityAuditResult {
  const issues: AuthorityIssue[] = [];
  const groupIds = new Set(snapshot.population.map(group => group.id));
  const candidateIds = new Set(Object.keys(snapshot.roster.candidates));
  const characterIds = new Set(Object.keys(snapshot.organization.characters));

  duplicates(snapshot.population.map(group => group.id)).forEach(id =>
    issues.push({ path: `population.${id}`, reason: '人口组 ID 重复' }));
  duplicates(Object.keys(snapshot.roster.candidates)).forEach(id =>
    issues.push({ path: `roster.candidates.${id}`, reason: '候选 ID 重复' }));
  duplicates(Object.keys(snapshot.organization.characters)).forEach(id =>
    issues.push({ path: `organization.characters.${id}`, reason: '角色 ID 重复' }));

  Object.values(snapshot.roster.candidates).forEach((candidate: Candidate) => {
    if (!groupIds.has(candidate.sourceGroupId)) {
      issues.push({ path: `roster.candidates.${candidate.id}`, reason: `来源人口组 ${candidate.sourceGroupId} 不存在` });
    }
  });

  Object.values(snapshot.organization.characters).forEach((character: Character) => {
    if (character.originGroupId && !groupIds.has(character.originGroupId)) {
      issues.push({ path: `organization.characters.${character.id}`, reason: `来源人口组 ${character.originGroupId} 不存在` });
    }
  });

  snapshot.roster.focusedIds.forEach(id => {
    if (!candidateIds.has(id)) issues.push({ path: 'roster.focusedIds', reason: `关注候选 ${id} 不存在` });
  });

  legacyProjectionIds.forEach(id => {
    if (id.startsWith('character:') && !characterIds.has(id)) {
      issues.push({ path: 'organization.characters', reason: `具名投影 ${id} 缺少权威角色` });
    }
  });

  return { ok: issues.length === 0, issues };
}
