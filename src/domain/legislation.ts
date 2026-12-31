import type { GameDate } from '@/domain/reform/types';
import type {
  Decree,
  DecreeClause,
  PoliticalState,
  Proposal,
  TemporaryAuthorization,
  VoteRecord,
  GovernancePolicies,
  TributeResourceId,
} from '@/types/politics';

/**
 * 立法程序（批次 C）：议程、协商、一席一票表决、临时授权、换届延续。
 * 参考《维多利亚 3》利益集团：执政联盟决定议程，在野派可倡议并以让步争取支持。
 */

/** 日期先后比较（含年/月）。 */
export function dateBefore(a: GameDate, b: GameDate): boolean {
  return a.year < b.year || (a.year === b.year && a.month < b.month);
}
export function dateEqual(a: GameDate, b: GameDate): boolean {
  return a.year === b.year && a.month === b.month;
}

/** 临时授权是否仍有效：未到期、额度未用尽、active。 */
export function authorizationActive(auth: TemporaryAuthorization, date: GameDate): boolean {
  return auth.active && auth.remainingQuota > 0 &&
    (dateBefore(date, auth.expiresAt) || dateEqual(date, auth.expiresAt));
}

/** 按游戏日收敛授权：到期或额度用尽即停止接受新交易。 */
export const DEFAULT_GOVERNANCE_POLICIES: GovernancePolicies = {
  production: 'production_efficiency',
  cultivation: 'cultivation_talent',
  construction: 'construction_conservation',
  defense: 'defense_diplomacy',
  welfare: 'welfare_protection',
};

export function advanceGovernanceProposal(state: PoliticalState): PoliticalState {
  const proposal = state.governanceProposal;
  if (!proposal || proposal.status !== 'debating') return state;
  const supportScore = Math.max(0, Math.min(100, proposal.supportScore));
  const blockerScore = Math.max(0, Math.min(100, proposal.blockerScore));
  const leaderAffinity = Math.max(-20, Math.min(20, proposal.leaderAffinity));
  const delta = Math.max(1, Math.min(2, 1 + Math.floor((supportScore - blockerScore + leaderAffinity) / 40)));
  const progress = proposal.progress + delta;
  const passed = progress >= proposal.requiredProgress;
  const policies = state.governancePolicies ?? DEFAULT_GOVERNANCE_POLICIES;
  return {
    ...state,
    governancePolicies: passed ? { ...policies, [proposal.domain]: proposal.target } : policies,
    governanceProposal: { ...proposal, progress: passed ? proposal.requiredProgress : progress, status: passed ? 'passed' : 'debating' },
  };
}

export function expireAuthorizations(state: PoliticalState, date: GameDate): PoliticalState {
  const proposal = state.diplomacyProposal;
  const authorizations = state.authorizations.map(auth => authorizationActive(auth, date) ? auth : { ...auth, active: false });
  const withGovernance = advanceGovernanceProposal({ ...state, authorizations });
  if (!proposal || proposal.status !== 'debating') return withGovernance;

  // 派系与掌门偏向在议案存续期间都可能变化；每月重估一次净支持。
  const supportScore = Math.max(0, Math.min(100, proposal.supportScore));
  const blockerScore = Math.max(0, Math.min(100, proposal.blockerScore));
  const leaderAffinity = Math.max(-20, Math.min(20, proposal.leaderAffinity));
  const progressDelta = Math.max(1, Math.min(2, 1 + Math.floor((supportScore - blockerScore + leaderAffinity) / 40)));
  const progress = proposal.progress + progressDelta;
  const passed = progress >= proposal.requiredProgress;
  return {
    ...withGovernance,
    diplomacyPolicy: passed ? proposal.target : (state.diplomacyPolicy ?? 'isolation'),
    diplomacyProposal: { ...proposal, progress: passed ? proposal.requiredProgress : progress, status: passed ? 'passed' : 'debating' },
    authorizations,
  };
}

/**
 * 一席一票表决：普通法案须获全体在任席位过半赞成，平票维持现行法。
 * 空缺不计入分母（不在 councilSeats 中），缺席不算赞成（vote='absent'）。
 */
export function castVote(input: {
  proposalId: string;
  date: GameDate;
  seats: PoliticalState['councilSeats'];
  /** 每个有席位角色的立场，键为 characterId。 */
  positions: Record<string, 'for' | 'against' | 'absent'>;
  factionByCharacter?: Record<string, string>;
}): VoteRecord {
  const { proposalId, date, seats, positions } = input;
  const resolved = seats.map(seat => ({
    characterId: seat.characterId,
    positionType: seat.positionType,
    factionId: input.factionByCharacter?.[seat.characterId] ?? seat.factionId,
    vote: positions[seat.characterId] ?? 'absent',
  }));
  const forVotes = resolved.filter(s => s.vote === 'for').length;
  const againstVotes = resolved.filter(s => s.vote === 'against').length;
  // 分母为在任席位数（含缺席，但缺席不算赞成）；过半 = 赞成 > 席位/2。
  const totalSeats = resolved.length;
  const passed = totalSeats > 0 && forVotes > totalSeats / 2;
  const reason = totalSeats === 0
    ? '无在任议席，维持现行法'
    : passed
      ? `在任 ${totalSeats} 席，赞成 ${forVotes} 票过半，法案通过`
      : forVotes * 2 === totalSeats
        ? `在任 ${totalSeats} 席，赞成 ${forVotes} 票平票，维持现行法`
        : `在任 ${totalSeats} 席，赞成 ${forVotes} 票未过半，法案否决`;
  return { proposalId, date: { ...date }, seats: resolved, forVotes, againstVotes, passed, reason };
}

/** 表决后应用结果：通过则颁布法令并换届保留，否则搁置/否决。 */
export function resolveProposal(input: {
  state: PoliticalState;
  proposal: Proposal;
  vote: VoteRecord;
  date: GameDate;
}): PoliticalState {
  const { state, proposal, vote, date } = input;
  const proposals = state.proposals.map(p =>
    p.id === proposal.id ? { ...p, status: vote.passed ? 'passed' as const : 'rejected' as const, vote } : p);
  if (!vote.passed) {
    return { ...state, proposals, agendaProposalId: undefined };
  }
  const decree: Decree = {
    id: `decree:${proposal.kind}:${date.year}-${date.month}:${proposal.id}`,
    kind: proposal.kind,
    title: proposal.title,
    clause: proposal.desiredClause,
    effectiveFrom: { ...date },
    enactedBy: proposal.id,
  };
  // 新法生效时，同类的旧法标记为废止（换届不废止，只有新法才替换）。
  const decrees = state.decrees.map(d =>
    d.kind === proposal.kind && !d.repealedAt ? { ...d, repealedAt: { ...date } } : d);
  return {
    ...state,
    proposals,
    decrees: [...decrees, decree],
    agendaProposalId: undefined,
  };
}

/** 当前有效的某类法令；换届后持续有效直到被修法/废止。 */
export function activeDecree(state: PoliticalState, kind: Decree['kind']): Decree | undefined {
  return state.decrees.find(d => d.kind === kind && !d.repealedAt);
}

/** 掌门掌握议程：把提案列入正式议程。 */
export function setAgenda(state: PoliticalState, proposalId: string): PoliticalState {
  const proposal = state.proposals.find(p => p.id === proposalId);
  if (!proposal) return state;
  return {
    ...state,
    agendaProposalId: proposalId,
    proposals: state.proposals.map(p =>
      p.id === proposalId && p.status === 'draft' ? { ...p, status: 'agenda' } : p),
  };
}

/** 创建临时授权（只能由现行法预先授予的权限派生）。 */
export function grantAuthorization(input: {
  sourceDecreeId: string;
  situation: string;
  resourceIds: TributeResourceId[];
  expiresAt: GameDate;
  quota: number;
}): TemporaryAuthorization {
  return {
    id: `auth:${input.sourceDecreeId}:${input.expiresAt.year}-${input.expiresAt.month}`,
    situation: input.situation,
    resourceIds: [...input.resourceIds],
    expiresAt: { ...input.expiresAt },
    remainingQuota: input.quota,
    sourceDecreeId: input.sourceDecreeId,
    active: true,
  };
}

/** 默认两部法令（新档）：按需征集 + 纳贡可计晋升资历。 */
export function createDefaultDecrees(date: GameDate): Decree[] {
  return [
    {
      id: 'decree:private_tribute:default',
      kind: 'private_tribute',
      // 默认「劳役取功」：不自动从公库抽物资。要收东西，得玩家自己立按需征集。
      title: '私产纳贡令（劳役取功）',
      clause: {
        kind: 'private_tribute',
        mode: 'labor_only',
        items: [],
      },
      effectiveFrom: { ...date },
    },
    {
      id: 'decree:promotion:default',
      kind: 'promotion',
      title: '晋升法（默认）',
      clause: {
        kind: 'promotion',
        tributeCountsForSeniority: true,
        applicableIdentities: ['servant', 'outer', 'inner'],
        effectiveFrom: { ...date },
      },
      effectiveFrom: { ...date },
    },
  ];
}

export function createEmptyPoliticalState(date: GameDate): PoliticalState {
  return {
    diplomacyPolicy: 'isolation',
    governancePolicies: { ...DEFAULT_GOVERNANCE_POLICIES },
    decrees: createDefaultDecrees(date),
    proposals: [],
    authorizations: [],
    councilSeats: [],
  };
}

export function validPoliticalState(value: unknown): value is PoliticalState {
  if (!value || typeof value !== 'object') return false;
  const p = value as PoliticalState;
  return Array.isArray(p.decrees) && Array.isArray(p.proposals)
    && Array.isArray(p.authorizations) && Array.isArray(p.councilSeats);
}

export function normalizePoliticalState(value: unknown, fallbackDate: GameDate): PoliticalState {
  if (!validPoliticalState(value)) return createEmptyPoliticalState(fallbackDate);
  return {
    decrees: value.decrees.length ? value.decrees : createDefaultDecrees(fallbackDate),
    proposals: value.proposals,
    authorizations: value.authorizations,
    councilSeats: value.councilSeats,
    agendaProposalId: value.agendaProposalId,
    diplomacyPolicy: value.diplomacyPolicy ?? 'isolation',
    diplomacyProposal: value.diplomacyProposal && ['isolation', 'allies', 'trade_first'].includes(value.diplomacyProposal.target)
      ? value.diplomacyProposal : undefined,
    governancePolicies: (() => {
      const raw = value.governancePolicies;
      const defaults = DEFAULT_GOVERNANCE_POLICIES;
      const valid = <T extends string>(candidate: unknown, choices: readonly T[], fallback: T): T =>
        typeof candidate === 'string' && choices.includes(candidate as T) ? candidate as T : fallback;
      return {
        production: valid(raw?.production, ['production_growth', 'production_efficiency'], defaults.production),
        cultivation: valid(raw?.cultivation, ['cultivation_talent', 'cultivation_reserve'], defaults.cultivation),
        construction: valid(raw?.construction, ['construction_expansion', 'construction_conservation'], defaults.construction),
        defense: valid(raw?.defense, ['defense_readiness', 'defense_diplomacy'], defaults.defense),
        welfare: valid(raw?.welfare, ['welfare_protection', 'welfare_austerity'], defaults.welfare),
      };
    })(),
    governanceProposal: value.governanceProposal && ['production', 'cultivation', 'construction', 'defense', 'welfare'].includes(value.governanceProposal.domain)
      && ['production_growth', 'production_efficiency', 'cultivation_talent', 'cultivation_reserve', 'construction_expansion', 'construction_conservation', 'defense_readiness', 'defense_diplomacy', 'welfare_protection', 'welfare_austerity'].includes(value.governanceProposal.target)
      ? value.governanceProposal : undefined,
  };
}

export type { DecreeClause, Proposal, VoteRecord };
