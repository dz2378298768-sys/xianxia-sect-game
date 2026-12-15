import type { Character, GameDate, ReformOrganizationState } from './types';
import { appointPosition, endPosition } from './positions';

export type GovernanceStyle = 'conservative' | 'expansionist' | 'teacher' | 'pragmatic' | 'adventurous';
export type GovernanceCommandType = 'resource_priority' | 'focus_candidate' | 'appoint_position' | 'major_action' | 'succession_preference';
export type CommandPriority = 'low' | 'normal' | 'high' | 'critical';

export interface GovernanceProfile {
  characterId: string;
  style: GovernanceStyle;
  prestige: number;
  legitimacy: number;
  support: number;
  execution: number;
  riskTolerance: number;
  teachingBias: number;
  successionPreferenceIds: string[];
  tenureStartedAt: GameDate;
  lastEvaluatedAt?: GameDate;
}

export interface GovernanceCommand {
  id: string;
  type: GovernanceCommandType;
  issuedAt: GameDate;
  priority: CommandPriority;
  payload: Record<string, string | number | boolean>;
  requiresMasterApproval: boolean;
}

export interface GovernanceOutcome {
  commandId: string;
  accepted: boolean;
  executedBy: string;
  deviation: number;
  reason: string;
  resourcePreference: 'reserve' | 'growth' | 'teaching' | 'efficiency' | 'opportunity';
  riskChoice: 'avoid' | 'balanced' | 'take';
  talentPreference: 'steady' | 'balanced' | 'highPotential';
}

export interface LeadershipRisk {
  characterId: string;
  yearsToRetirementRisk: number;
  healthRisk: boolean;
  warning: string;
}

export interface SuccessionCandidateScore {
  characterId: string;
  score: number;
  support: number;
  legitimacy: number;
  strengths: string[];
  risks: string[];
}

const STYLE_BIASES: Record<GovernanceStyle, Omit<GovernanceProfile, 'characterId' | 'style' | 'prestige' | 'legitimacy' | 'support' | 'execution' | 'successionPreferenceIds' | 'tenureStartedAt' | 'lastEvaluatedAt'>> = {
  conservative: { riskTolerance: 20, teachingBias: 25 },
  expansionist: { riskTolerance: 65, teachingBias: 15 },
  teacher: { riskTolerance: 30, teachingBias: 85 },
  pragmatic: { riskTolerance: 45, teachingBias: 45 },
  adventurous: { riskTolerance: 90, teachingBias: 35 },
};

export function createGovernanceProfile(input: {
  character: Character;
  style: GovernanceStyle;
  startedAt: GameDate;
}): GovernanceProfile {
  const bias = STYLE_BIASES[input.style];
  return {
    characterId: input.character.id,
    style: input.style,
    prestige: input.character.attributes.prestige,
    legitimacy: Math.max(0, Math.min(100, 45 + input.character.attributes.loyalty * 0.35 + input.character.attributes.prestige * 0.25)),
    support: Math.max(0, Math.min(100, 40 + input.character.attributes.loyalty * 0.45)),
    execution: Math.max(0, Math.min(100, 35 + input.character.attributes.management * 0.5 + input.character.attributes.loyalty * 0.15)),
    ...bias,
    successionPreferenceIds: [],
    tenureStartedAt: { ...input.startedAt },
  };
}

export function issueGovernanceCommand(input: {
  type: GovernanceCommandType;
  issuedAt: GameDate;
  priority: CommandPriority;
  payload?: Record<string, string | number | boolean>;
}): GovernanceCommand {
  const requiresMasterApproval = input.priority === 'critical' || input.type === 'major_action' || input.type === 'appoint_position';
  return {
    id: `command:${input.issuedAt.year}:${input.issuedAt.month}:${input.type}`,
    type: input.type,
    issuedAt: { ...input.issuedAt },
    priority: input.priority,
    payload: { ...input.payload },
    requiresMasterApproval,
  };
}

export function executeGovernanceCommand(input: { profile: GovernanceProfile; command: GovernanceCommand }): GovernanceOutcome {
  const { profile, command } = input;
  const commandRisk = command.priority === 'critical' ? 80 : command.priority === 'high' ? 60 : command.priority === 'normal' ? 35 : 15;
  const mismatch = Math.abs(commandRisk - profile.riskTolerance);
  const deviation = Math.max(0, Math.min(100, Math.round(mismatch * 0.55 + (100 - profile.execution) * 0.35)));
  const accepted = !command.requiresMasterApproval || profile.execution >= 35;
  const reason = !accepted
    ? '掌门执行力不足，重大指令暂缓并请求玩家重新确认'
    : deviation > 45
      ? `掌门治理风格偏${styleLabel(profile.style)}，与宗门意志存在明显偏差`
      : deviation > 20
        ? '掌门接受指令，但按自身经验调整了执行方式'
        : '掌门基本按宗门意志执行';
  return {
    commandId: command.id,
    accepted,
    executedBy: profile.characterId,
    deviation,
    reason,
    resourcePreference: resourcePreference(profile.style),
    riskChoice: profile.riskTolerance >= 65 ? 'take' : profile.riskTolerance <= 30 ? 'avoid' : 'balanced',
    talentPreference: profile.teachingBias >= 70 ? 'highPotential' : profile.style === 'conservative' ? 'steady' : 'balanced',
  };
}

export function styleLabel(style: GovernanceStyle): string {
  return ({ conservative: '守成', expansionist: '扩张', teacher: '重教', pragmatic: '务实', adventurous: '冒险' })[style];
}

function resourcePreference(style: GovernanceStyle): GovernanceOutcome['resourcePreference'] {
  const preferences: Record<GovernanceStyle, GovernanceOutcome['resourcePreference']> = {
    conservative: 'reserve', expansionist: 'growth', teacher: 'teaching', pragmatic: 'efficiency', adventurous: 'opportunity',
  };
  return preferences[style];
}

export function evaluateLeadershipRisk(character: Character, currentYear: number): LeadershipRisk {
  const expectedRetirementAge = character.realm === 'mortal' ? 70 : character.realm === 'qi' ? 100 : character.realm === 'foundation' ? 180 : 300;
  // 防御旧档里未取整的浮点年龄，保证预警文案是整数年
  const yearsToRetirementRisk = Math.round(expectedRetirementAge - character.age);
  const healthRisk = ['frail', 'critical', 'ill'].includes(character.health);
  return {
    characterId: character.id,
    yearsToRetirementRisk,
    healthRisk,
    warning: healthRisk
      ? '健康状态已进入高风险，建议提前准备代理与继任交接'
      : yearsToRetirementRisk <= 5
        ? `预计 ${Math.max(0, yearsToRetirementRisk)} 年内进入晚年风险，已达到继任预警窗口`
        : `距晚年风险约 ${yearsToRetirementRisk} 年`,
  };
}

export function scoreSuccessionCandidates(input: {
  state: ReformOrganizationState;
  profile: GovernanceProfile;
  candidateIds: string[];
}): SuccessionCandidateScore[] {
  return input.candidateIds.map(characterId => {
    const character = input.state.characters[characterId];
    if (!character || character.status !== 'active') throw new Error(`不可作为继任候选: ${characterId}`);
    const strengths: string[] = [];
    const risks: string[] = [];
    const score = Math.max(0, Math.min(100,
      character.attributes.management * 0.25 + character.attributes.prestige * 0.2 + character.attributes.loyalty * 0.2 +
      character.attributes.teaching * 0.1 + (character.realm === 'foundation' ? 18 : character.realm === 'qi' ? 8 : 0),
    ));
    if (character.attributes.management >= 60) strengths.push('管理能力可靠'); else risks.push('管理经验不足');
    if (character.attributes.loyalty >= 60) strengths.push('宗门忠诚度较高'); else risks.push('忠诚度存在疑问');
    if (character.attributes.prestige >= 50) strengths.push('已有声望'); else risks.push('声望尚未建立');
    return { characterId, score, support: Math.max(0, Math.min(100, input.profile.support + character.attributes.loyalty * 0.2 - 20)), legitimacy: Math.max(0, Math.min(100, character.attributes.prestige * 0.7 + character.attributes.loyalty * 0.3)), strengths, risks };
  }).sort((a, b) => b.score - a.score);
}

export function appointSuccessor(input: { state: ReformOrganizationState; successorId: string; currentYear: number }): ReformOrganizationState {
  const successor = input.state.characters[input.successorId];
  if (!successor || successor.status !== 'active') throw new Error('只有在册角色可以接任掌门');
  return { ...input.state, leadership: { ...input.state.leadership, successionCandidateIds: Array.from(new Set([input.successorId, ...input.state.leadership.successionCandidateIds])) } };
}

export function confirmLeadershipTransition(input: {
  state: ReformOrganizationState;
  successorId: string;
  date: GameDate;
  reason: 'voluntary' | 'deceased' | 'departed' | 'ascended' | 'health' | 'player_confirmed';
  previousSupport: number;
}): ReformOrganizationState {
  const previousMasterId = input.state.leadership.currentMasterCharacterId;
  if (previousMasterId === input.successorId) throw new Error('继任者已经是现任掌门');
  const successor = input.state.characters[input.successorId];
  if (!successor || successor.status !== 'active') throw new Error('只有在册角色可以接任掌门');
  let next = input.state;
  for (const tenure of Object.values(next.positions)) {
    if (!tenure.endedAt && tenure.positionType === 'sect_master') next = endPosition(next, tenure.id, input.date);
  }
  next = appointPosition(next, {
    id: `sect-master:${input.successorId}:${input.date.year}-${input.date.month}`,
    characterId: input.successorId,
    positionType: 'sect_master',
    authority: 100,
    performance: 0,
    date: input.date,
  });
  const transitions = [...(next.leadership.transitions ?? []), {
    id: `transition:${input.date.year}-${input.date.month}:${input.successorId}`,
    fromCharacterId: previousMasterId,
    toCharacterId: input.successorId,
    date: { ...input.date },
    reason: input.reason,
    supportBefore: Math.max(0, Math.min(100, input.previousSupport)),
    supportAfter: Math.max(0, Math.min(100, input.previousSupport + (successor.attributes.prestige - 50) * 0.2)),
  }];
  return { ...next, leadership: { ...next.leadership, transitions } };
}

function inferGovernanceStyle(character: Character): GovernanceStyle {
  if (character.attributes.teaching >= 70) return 'teacher';
  if (character.attributes.management >= 70) return 'pragmatic';
  if (character.attributes.ambition >= 75) return 'expansionist';
  if (character.attributes.cultivation >= 80) return 'adventurous';
  return 'conservative';
}

/**
 * 掌门单一权威桥（主线 → 治理层）。
 * 主线门人面板任命掌门后，用它把治理层的 currentMasterCharacterId / 任期 / 交接记录同步过来。
 * 幂等：治理层现任已是该角色则原样返回，避免与治理层继任 UI 互相回写造成震荡。
 * 降级：角色不存在或非在册（已归档）时原样返回——主线身份仍然生效，治理层不强同步。
 */
export function adoptMasterFromGame(input: {
  state: ReformOrganizationState;
  characterId: string;
  date: GameDate;
  previousSupport: number;
}): ReformOrganizationState {
  if (input.state.leadership.currentMasterCharacterId === input.characterId) return input.state;
  const successor = input.state.characters[input.characterId];
  if (!successor || successor.status !== 'active') return input.state;
  return confirmLeadershipTransition({
    state: input.state,
    successorId: input.characterId,
    date: input.date,
    reason: 'player_confirmed',
    previousSupport: input.previousSupport,
  });
}

/**
 * 掌门单一权威桥（主线 → 治理层，撤销）。
 * 门人面板撤销某弟子的掌门身份后，结束治理层该角色的现任掌门任期并清空现任，
 * 同时写一条无继任的交接记录；治理层无主是可承受状态（UI 显示"尚未识别掌门"）。
 * 幂等：当前掌门不是该角色则原样返回。
 */
export function clearMasterFromGame(input: {
  state: ReformOrganizationState;
  characterId: string;
  date: GameDate;
}): ReformOrganizationState {
  if (input.state.leadership.currentMasterCharacterId !== input.characterId) return input.state;
  let next = input.state;
  for (const tenure of Object.values(next.positions)) {
    if (!tenure.endedAt && tenure.positionType === 'sect_master' && tenure.characterId === input.characterId) {
      next = endPosition(next, tenure.id, input.date);
    }
  }
  const transitions = [...(next.leadership.transitions ?? []), {
    id: `transition:${input.date.year}-${input.date.month}:cleared`,
    fromCharacterId: input.characterId,
    toCharacterId: '',
    date: { ...input.date },
    reason: 'player_confirmed' as const,
    supportBefore: 0,
    supportAfter: 0,
  }];
  return {
    ...next,
    leadership: { ...next.leadership, currentMasterCharacterId: undefined, transitions },
  };
}
