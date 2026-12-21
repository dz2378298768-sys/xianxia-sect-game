import type { Character, GameDate, ReformOrganizationState } from '@/domain/reform/types';
import type { Faction, FactionDemand, FactionStanding } from '@/types/faction';

/**
 * 派系影响力与诉求（批次 C）。
 * 影响力由成员数量、关键岗位、贡献（资历/劳绩）、角色关系和资源支持共同计算，
 * 每一项都设软上限与边际递减，避免某单一指标直接决定全部政治结果。
 */

export interface InfluenceInput {
  state: ReformOrganizationState;
  faction: Faction;
  /** 成员的累计劳绩/贡献，键为 characterId。 */
  contributionByCharacter?: Record<string, number>;
  /** 成员私产/资源支持，键为 characterId。 */
  resourceSupportByCharacter?: Record<string, number>;
  /** 宗门治理方向对派系利益基础的影响。 */
  policyAffinity?: number;
}

/** 边际递减：前 N 个单位全额，其后按平方根衰减，软上限 softCap。 */
export function diminishing(value: number, linearUntil: number, softCap: number): number {
  const v = Math.max(0, value);
  if (v <= linearUntil) return v;
  return Math.min(softCap, linearUntil + (softCap - linearUntil) * (1 - Math.exp(-(v - linearUntil) / Math.max(1, linearUntil))));
}

const KEY_POSITIONS = ['sect_master', 'acting_sect_master', 'elder', 'hall_master'];

/** 派系成员在任且未结束的关键岗位。 */
export function heldKeyPositions(state: ReformOrganizationState, memberIds: Set<string>): string[] {
  return Object.values(state.positions)
    .filter(pos => !pos.endedAt && memberIds.has(pos.characterId) && KEY_POSITIONS.includes(pos.positionType))
    .map(pos => `${pos.positionType}${pos.facilityId ? ':' + pos.facilityId : ''}`);
}

/**
 * 关系分原始值：忠诚 + 同派系师承/好友加权。
 * 抽成纯函数便于直接验证"师承好友确实加深凝聚力"，不受整数化与边际递减掩盖。
 */
export function relationTotalFromMembers(
  members: Character[],
  factionMemberIds: readonly string[],
): number {
  const memberIds = new Set(factionMemberIds);
  return members.reduce((sum, c) => {
    const mentorTie = c.mentorId && memberIds.has(c.mentorId) ? 25 : 0;
    const friendTies = (c.friendIds ?? []).filter(id => memberIds.has(id)).length * 12;
    return sum + c.attributes.loyalty + mentorTie + friendTies;
  }, 0);
}

/** 计算派系影响力（0-100）。五项加权，各带边际递减。 */
export function computeFactionInfluence(input: InfluenceInput): number {
  const { state, faction } = input;
  const members = faction.memberIds.map(id => state.characters[id]).filter((c): c is Character => !!c && c.status === 'active');
  const memberScore = diminishing(members.length, 5, 30) / 30 * 30;
  const positions = heldKeyPositions(state, new Set(faction.memberIds));
  const positionScore = diminishing(positions.length, 2, 6) / 6 * 25;
  const contributionTotal = members.reduce((s, c) => s + (input.contributionByCharacter?.[c.id] ?? 0), 0);
  const contributionScore = diminishing(contributionTotal, 300, 1200) / 1200 * 20;
  // 关系分：忠诚是基础，同派系内的师承与好友关系额外加权——
  // 让「师父带徒弟、同窗结党」真正成为派系凝聚力的来源，而非面板上的一句空话。
  const relationTotal = relationTotalFromMembers(members, faction.memberIds);
  const relationScore = diminishing(relationTotal, 200, 600) / 600 * 15;
  const resourceTotal = members.reduce((s, c) => s + (input.resourceSupportByCharacter?.[c.id] ?? 0), 0);
  const resourceScore = diminishing(resourceTotal, 200, 800) / 800 * 10;
  const raw = memberScore + positionScore + contributionScore + relationScore + resourceScore + (input.policyAffinity ?? 0);
  return Math.max(0, Math.min(100, Math.round(raw)));
}

/** 由派系立场与宗门现状生成诉求；诉求有目标、权重与到期日。 */
export function generateFactionDemands(input: {
  faction: Faction;
  state: ReformOrganizationState;
  date: GameDate;
  /** 当前宗门资源，用于生成资源类诉求。 */
  resources?: Record<string, number>;
}): FactionDemand[] {
  const { faction, state, date } = input;
  const demands: FactionDemand[] = [];
  const held = heldKeyPositions(state, new Set(faction.memberIds));
  const expiresAt = { year: date.year + 1, month: date.month };

  switch (faction.stance) {
    case 'martial':
      demands.push({ id: `${faction.id}:position:guard`, kind: 'position', targetId: 'defense', weight: 8, satisfactionBonus: 12, expiresAt });
      demands.push({ id: `${faction.id}:resource:materials`, kind: 'resource', targetId: 'materials', weight: 6, satisfactionBonus: 8, expiresAt });
      break;
    case 'scholarly':
      demands.push({ id: `${faction.id}:facility:library`, kind: 'facility', targetId: 'secret_library', weight: 7, satisfactionBonus: 10, expiresAt });
      demands.push({ id: `${faction.id}:policy:teaching`, kind: 'policy', targetId: 'promotion', weight: 5, satisfactionBonus: 8, expiresAt });
      break;
    case 'mercantile':
      demands.push({ id: `${faction.id}:resource:spiritStones`, kind: 'resource', targetId: 'spiritStones', weight: 8, satisfactionBonus: 10, expiresAt });
      demands.push({ id: `${faction.id}:policy:tribute`, kind: 'policy', targetId: 'private_tribute', weight: 7, satisfactionBonus: 12, expiresAt });
      break;
    case 'reform':
      demands.push({ id: `${faction.id}:policy:promotion`, kind: 'policy', targetId: 'promotion', weight: 9, satisfactionBonus: 14, expiresAt });
      break;
    case 'traditional':
    default:
      demands.push({ id: `${faction.id}:position:elder`, kind: 'position', targetId: 'elder', weight: 6, satisfactionBonus: 10, expiresAt });
      break;
  }
  // 未掌握任何关键岗位时追加一个岗位诉求，解释「被排除」的不满来源。
  if (held.length === 0) {
    demands.push({ id: `${faction.id}:position:seat`, kind: 'position', targetId: 'any_seat', weight: 9, satisfactionBonus: 15, expiresAt });
  }
  return demands;
}

/** 派系满意度：基于诉求满足程度与影响力落差。 */
export function computeSatisfaction(input: {
  faction: Faction;
  influence: number;
  satisfiedDemandIds: string[];
  date: GameDate;
}): number {
  const { faction, influence, satisfiedDemandIds, date } = input;
  const active = faction.demands.filter(d => !d.expiresAt || d.expiresAt.year > date.year || (d.expiresAt.year === date.year && d.expiresAt.month >= date.month));
  const satisfiedWeight = active.filter(d => satisfiedDemandIds.includes(d.id)).reduce((s, d) => s + d.weight, 0);
  const totalWeight = active.reduce((s, d) => s + d.weight, 0) || 1;
  const demandSatisfaction = satisfiedWeight / totalWeight * 60;
  const influenceRecognition = Math.min(40, influence * 0.4);
  return Math.max(0, Math.min(100, Math.round(demandSatisfaction + influenceRecognition)));
}

/** 派系关系：立场相近倾向联盟，诉求目标冲突倾向竞争。 */
export function computeFactionRelations(factions: Faction[]): FactionStanding['relations'] {
  const output: FactionStanding['relations'] = [];
  for (const a of factions) {
    for (const b of factions) {
      if (a.id === b.id) continue;
      const sameStance = a.stance === b.stance;
      const sharedDemands = a.demands.filter(d => b.demands.some(x => x.targetId === d.targetId)).length;
      const relation = sameStance || sharedDemands >= 2 ? 'ally' : sharedDemands > 0 ? 'rival' : 'neutral';
      output.push({ otherFactionId: b.id, relation, strength: Math.min(100, (sameStance ? 40 : 0) + sharedDemands * 20) });
    }
  }
  return output;
}

/** 构建派系态势快照，供面板一次读取。 */
export function buildFactionStanding(input: InfluenceInput & { satisfiedDemandIds?: string[]; date: GameDate }): FactionStanding {
  const { faction, state, date } = input;
  const influence = computeFactionInfluence(input);
  const members = faction.memberIds.map(id => state.characters[id]).filter((c): c is Character => !!c && c.status === 'active');
  const satisfaction = computeSatisfaction({
    faction, influence,
    satisfiedDemandIds: input.satisfiedDemandIds ?? [],
    date,
  });
  return {
    factionId: faction.id,
    memberCount: members.length,
    heldPositions: heldKeyPositions(state, new Set(faction.memberIds)),
    influence,
    satisfaction,
    topDemands: [...faction.demands].sort((a, b) => b.weight - a.weight).slice(0, 3),
    relations: [],
  };
}
