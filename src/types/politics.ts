import type { GameDate } from '@/domain/reform/types';

/** 法令种类：两部相互作用的宗门法令。 */
export type DecreeKind =
  | 'private_tribute'   // 私产纳贡令：什么能换贡献
  | 'promotion';        // 晋升法：哪些来源计入资历

/** 私产纳贡令的征收模式。 */
export type LevyMode =
  | 'labor_only'        // 劳役取功：只奖励履职、任务、功绩
  | 'on_demand'         // 按需征集（新档默认）：公布品类/报价/数量/期限，收满即止
  | 'open_treasury';    // 开库纳资：扩大收取范围，可收私人灵石，设本期发行上限

/**
 * 政务物资口径（阶段 5 收口）：公库 / 征集 / 临时授权用的物资键。
 *
 * ⚠ 与材料 `ResourceId`（types/resource.ts）不是同一命名空间：
 * - 这里是「政务账的口袋名」：`herbs / iron / paper` 是公库三品，`spiritStones / food / materials` 是政务账其他物资；
 * - 材料账是 `herb / iron / paper` + 20 种特殊材料（`herbs` 复数、与 `herb` 拼写不同）；
 * - 两者对应关系显式登记在 `domain/tribute.ts` 的 `TRIBUTE_TO_MATERIAL_ID`，禁止再互相套用。
 * 取值沿用旧档字符串，不升版本。
 */
export type TributeResourceId = 'herbs' | 'iron' | 'paper' | 'spiritStones' | 'food' | 'materials';

/** 私产纳贡令条款。 */
export interface PrivateTributeClause {
  kind: 'private_tribute';
  mode: LevyMode;
  /** 征集的物资品类与报价。 */
  items: Array<{ resourceId: TributeResourceId; pricePerContribution: number; quota: number; collected: number }>;
  /** 开库纳资时的本期贡献发行上限；其他模式为 undefined。 */
  issuanceCap?: number;
  /** 征集期限，到期停止接受新交易。 */
  deadline?: GameDate;
}

/** 晋升法条款。 */
export interface PromotionLawClause {
  kind: 'promotion';
  /** 纳贡所得是否计入晋升资历；默认允许。 */
  tributeCountsForSeniority: boolean;
  /** 捐输折算资历的年度上限；未启用折算为 undefined。 */
  donationCreditCap?: number;
  /** 适用身份。 */
  applicableIdentities: string[];
  /** 条款生效/截止日。 */
  effectiveFrom?: GameDate;
  deadline?: GameDate;
}

export type DecreeClause = PrivateTributeClause | PromotionLawClause;

/** 一部已生效或历史版本的法令。 */
export interface Decree {
  id: string;
  kind: DecreeKind;
  title: string;
  clause: DecreeClause;
  /** 生效日；换届后现行法持续有效，直到被修法/废止。 */
  effectiveFrom: GameDate;
  repealedAt?: GameDate;
  /** 通过时的议事记录 ID。 */
  enactedBy?: string;
}

/** 提案状态。 */
export type ProposalStatus = 'draft' | 'agenda' | 'negotiating' | 'passed' | 'shelved' | 'rejected';

/** 提案状态中文名——UI 展示唯一来源，避免英文枚举直显。 */
export const ProposalStatusNames: Record<ProposalStatus, string> = {
  draft: '草案',
  agenda: '已列议程',
  negotiating: '谈判中',
  passed: '已通过',
  shelved: '已搁置',
  rejected: '已否决',
};

/** 一项提案。执政联盟决定能否列入正式议程。 */
export interface Proposal {
  id: string;
  title: string;
  kind: DecreeKind;
  proposedByFactionId: string;
  /** 提案方希望修改的条款（以目标法令为基础）。 */
  desiredClause: DecreeClause;
  status: ProposalStatus;
  createdAt: GameDate;
  /** 提案方理由与反对条款。 */
  rationale: string;
  /** 哪项让步能争取支持。 */
  possibleConcession?: string;
  /** 表决记录；通过后写入。 */
  vote?: VoteRecord;
}

/** 一席一票的表决记录。空缺不计入分母，缺席不算赞成。 */
export interface VoteRecord {
  proposalId: string;
  date: GameDate;
  /** 有表决权的在任席位。 */
  seats: Array<{ characterId: string; positionType: string; factionId?: string; vote: 'for' | 'against' | 'absent' }>;
  forVotes: number;
  againstVotes: number;
  /** 普通法案须全体在任席位过半赞成，平票维持现行法。 */
  passed: boolean;
  reason: string;
}

/** 临时授权：紧急处置只能动用现行法预先授予的权限。 */
export interface TemporaryAuthorization {
  id: string;
  /** 适用情形。 */
  situation: string;
  /** 授权物资品类（政务物资口径）。 */
  resourceIds: TributeResourceId[];
  /** 到期日，按游戏日计算。 */
  expiresAt: GameDate;
  /** 剩余额度。 */
  remainingQuota: number;
  /** 授权来源法令。 */
  sourceDecreeId: string;
  active: boolean;
}

/** 政治持久化状态。 */
export type DiplomacyPolicyId = 'isolation' | 'allies' | 'trade_first';

/** 跨领域持续施政法案。数值只描述行为倾向，由唯一权威月结实际兑现。 */
export type GovernanceDomain = 'production' | 'cultivation' | 'construction' | 'defense' | 'welfare';
export type GovernancePolicyId =
  | 'production_growth' | 'production_efficiency'
  | 'cultivation_talent' | 'cultivation_reserve'
  | 'construction_expansion' | 'construction_conservation'
  | 'defense_readiness' | 'defense_diplomacy'
  | 'welfare_protection' | 'welfare_austerity';

export interface GovernancePolicyProposal {
  id: string;
  target: GovernancePolicyId;
  /** 提案时选出的支持派系立场，用于月结动态重估。 */
  supporterStance?: 'traditional' | 'reform' | 'martial' | 'scholarly' | 'mercantile';
  domain: GovernanceDomain;
  progress: number;
  requiredProgress: number;
  proposedAt: GameDate;
  supportScore: number;
  blockerScore: number;
  leaderAffinity: number;
  status: 'debating' | 'passed' | 'stalled';
}

export interface GovernancePolicies {
  production: 'production_growth' | 'production_efficiency';
  cultivation: 'cultivation_talent' | 'cultivation_reserve';
  construction: 'construction_expansion' | 'construction_conservation';
  defense: 'defense_readiness' | 'defense_diplomacy';
  welfare: 'welfare_protection' | 'welfare_austerity';
}

export interface DiplomacyPolicyProposal {
  id: string;
  target: DiplomacyPolicyId;
  progress: number;
  requiredProgress: number;
  proposedAt: GameDate;
  supportScore: number;
  blockerScore: number;
  status: 'debating' | 'passed' | 'stalled';
  leaderAffinity: number;
}

export interface PoliticalState {
  /** 长期外交方针：持续生效，变更需经过议案推进。 */
  diplomacyPolicy?: DiplomacyPolicyId;
  diplomacyProposal?: DiplomacyPolicyProposal;
  /** 五大治理领域当前持续方针；老存档缺失时由规整器补默认值。 */
  governancePolicies?: GovernancePolicies;
  /** 同时只推进一项普通持续法案。 */
  governanceProposal?: GovernancePolicyProposal;
  decrees: Decree[];
  proposals: Proposal[];
  authorizations: TemporaryAuthorization[];
  /** 议事席位规则：一席一票，掌门掌握议程。 */
  councilSeats: Array<{ characterId: string; positionType: string; factionId?: string }>;
  /** 当前掌门掌握的议程提案 ID。 */
  agendaProposalId?: string;
}
