import type { GameDate } from '@/domain/reform/types';

/** 月结账本的条目分类。只记录对玩家解释结果有用的主要变化。 */
export type LedgerCategory = 'population' | 'facility' | 'resource' | 'character' | 'diplomacy' | 'event';

/** 账本来源，用于区分规则产出、事件修正、契约变化和玩家手动操作。 */
export type LedgerSource = 'rule' | 'event' | 'contract' | 'trade' | 'manual';

export interface LedgerEntry {
  id: string;
  settlementId: string;
  date: GameDate;
  category: LedgerCategory;
  subjectId?: string;
  resourceId?: string;
  amount?: number;
  reason: string;
  source: LedgerSource;
}

export interface LedgerAggregate {
  category: LedgerCategory;
  resourceId?: string;
  income: number;
  expense: number;
  net: number;
}

/** 一次月结产生的账本切片。批次 A 再接入最终资源余额一致性校验。 */
export interface MonthlyLedger {
  settlementId: string;
  date: GameDate;
  entries: LedgerEntry[];
  aggregates: LedgerAggregate[];
}

// ===== 贡献点统一账户与日账 =====

/** 弟子使用贡献点的个人目标。晋升储蓄者为晋升费留余额，只用结余做日常消费。 */
export type ContributionGoal = 'daily' | 'promotion';

export interface ContributionNeed {
  /** 紧急治伤允许动用储蓄；享有基本救治待遇者优先免费救治。 */
  urgentHeal: boolean;
  basicCareEntitled: boolean;
  goal: ContributionGoal;
  /** 晋升需保留的余额；goal=promotion 时只有 balance-reserve >= price 才买日常用品。 */
  promotionReserve: number;
}

/** 一个弟子的贡献钱包。具名弟子单独结算；普通弟子按身份+余额区间+目标批量结算。 */
export interface ContributionWallet {
  discipleId: string;
  named: boolean;
  balance: number;
  /** 身份标签，用于普通弟子分组（杂役/外门/内门/核心/长老）。 */
  identity: string;
  need: ContributionNeed;
}

export interface ContributionGood {
  id: string;
  name: string;
  price: number;
  /** 可用库存数量；0 表示缺货。 */
  stock: number;
  purpose: 'heal' | 'daily';
}

export type ContributionDayEntryKind = 'grant' | 'spend' | 'basic_care' | 'promotion' | 'refund';

export interface ContributionDayEntry {
  id: string;
  date: GameDate;
  discipleId: string;
  kind: ContributionDayEntryKind;
  /** 正=发行/返还，负=消耗。 */
  amount: number;
  balanceAfter: number;
  goodId?: string;
  reason: string;
}

export type ContributionUnmetReason = 'shortage' | 'insufficient' | 'saving';

export interface ContributionTransaction {
  discipleId: string;
  goodId: string;
  amount: number;
}

/** 一次贡献点日结算的账本切片，可直接进入月报统计。 */
export interface ContributionDayLedger {
  date: GameDate;
  entries: ContributionDayEntry[];
  transactions: ContributionTransaction[];
  issued: number;
  consumed: number;
  /** 有购买意愿但缺货的人数。 */
  shortageCount: number;
  /** 余额（扣保留后）不足的人数。 */
  insufficientCount: number;
  /** 主动留点（晋升储蓄）人数。 */
  savingCount: number;
  /** 等候晋升人数。 */
  waitingPromotion: number;
}

/** 贡献点结算的单人决策，纯函数产物，便于测试与批量汇总。 */
export interface ContributionDecision {
  discipleId: string;
  bought: ContributionTransaction[];
  unmet: { goodId: string; reason: ContributionUnmetReason }[];
  balanceAfter: number;
  usedBasicCare: boolean;
}

// ===== 实时摘要与事件账本 =====

/** 游戏日运行的事实快照，用于 diff 出账本条目。 */
export interface SectFactsSnapshot {
  date: GameDate & { day: number };
  resources: Record<string, number>;
  population: number;
  populationByStatus: Record<string, number>;
  facilityCount: number;
  activeFacilityCount: number;
  namedCharacterIds: string[];
}

/** 宗务面板的实时摘要：一眼看到本月预计与风险。 */
export interface RealtimeSummary {
  date: GameDate & { day: number };
  population: number;
  spiritStones: number;
  housingShortage: number;
  foodMonths: number | null;
  pendingEventCount: number;
  /** 风险提示文案，最多数条。 */
  risks: string[];
}

/** 事件账本持久化状态，含稳定 ID 与读档幂等。 */
export interface EventLedgerState {
  events: import('@/types/settlement').LedgerPendingEvent[];
  /** 已经产生过稳定 ID 的事件指纹，防止读档刷新后重复生成。 */
  seenIds: string[];
}

/** 存档中的账本总状态。 */
export interface SectLedgerState {
  currentMonth: MonthlyLedger | null;
  history: MonthlyLedger[];
  contribution: ContributionDayLedger | null;
  events: EventLedgerState;
  summary: RealtimeSummary | null;
  /** 年度统计的最小接口。 */
  annual: { year: number; months: number; netSpiritStones: number; populationDelta: number; eventCount: number }[];
}
