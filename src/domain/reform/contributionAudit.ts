/**
 * 贡献点入口盘点，只描述当前代码中的权威入口与 A 批次待统一项。
 * A 前不实现完整日账；本模块提供可测试的清单，避免开发时漏掉发点、扣点、晋升或物资归属。
 */
export type ContributionEntryKind = 'grant' | 'spend' | 'promotion' | 'custody';

export interface ContributionEntryPoint {
  id: string;
  kind: ContributionEntryKind;
  currentAuthority: string;
  targetBatch: 'A前盘点' | 'A' | 'B' | 'C';
  note: string;
}

export const CONTRIBUTION_ENTRY_POINTS: readonly ContributionEntryPoint[] = [
  { id: 'monthly_work_grant', kind: 'grant', currentAuthority: 'nextMonth → Disciple.contributionPoints', targetBatch: 'A前盘点', note: '旧版按建筑配置每月发点；A 改为按日确认劳役报酬' },
  { id: 'building_settings', kind: 'grant', currentAuthority: 'Building.contributionSettings.monthlyGainPerDisciple', targetBatch: 'A前盘点', note: '玩家可调的每月每弟子发点/扣点配置' },
  { id: 'living_cost', kind: 'spend', currentAuthority: 'Building.contributionSettings.monthlyCostPerDisciple', targetBatch: 'A前盘点', note: '居所与讲经等月度扣点' },
  { id: 'exchange', kind: 'spend', currentAuthority: 'gameStore.exchangeItemByDisciple', targetBatch: 'A', note: '兑换时同时扣贡献与可用库存；缺货不扣点' },
  { id: 'promotion', kind: 'promotion', currentAuthority: 'promotionRules + Disciple.contributionPoints', targetBatch: 'C', note: '晋升须同时满足余额、资历与名额；确认成功才扣点' },
  { id: 'custody', kind: 'custody', currentAuthority: 'Disciple.inventory / Building.assignedDisciples / 仓库', targetBatch: 'A前盘点', note: '私产、受托公物与配发品尚未拆分；离宗清算前需先区分物主' },
] as const;

export interface LegacyContributionView {
  contributionPoints?: number;
  lifetimeContribution?: number;
  contributionLogs?: unknown[];
}

export interface ContributionAuditInput {
  disciples?: LegacyContributionView[];
  buildings?: Array<{ contributionSettings?: { monthlyGainPerDisciple?: number; monthlyCostPerDisciple?: number } }>;
  contributionLogs?: unknown[];
}

export interface ContributionAuditResult {
  entries: readonly ContributionEntryPoint[];
  counts: Record<ContributionEntryKind, number>;
  observations: {
    discipleCount: number;
    disciplesWithPositivePoints: number;
    buildingsWithGrant: number;
    buildingsWithCost: number;
    contributionLogCount: number;
  };
}

/** 汇总当前存档中能观察到的旧入口使用情况，供 A 前盘点和后续迁移对照。 */
export function auditContributionEntries(input: ContributionAuditInput): ContributionAuditResult {
  const disciples = input.disciples ?? [];
  const buildings = input.buildings ?? [];
  const logs = input.contributionLogs ?? [];
  const counts: Record<ContributionEntryKind, number> = { grant: 0, spend: 0, promotion: 0, custody: 0 };
  CONTRIBUTION_ENTRY_POINTS.forEach(entry => { counts[entry.kind] += 1; });
  return {
    entries: CONTRIBUTION_ENTRY_POINTS,
    counts,
    observations: {
      discipleCount: disciples.length,
      disciplesWithPositivePoints: disciples.filter(disciple => (disciple.contributionPoints ?? 0) > 0).length,
      buildingsWithGrant: buildings.filter(building => (building.contributionSettings?.monthlyGainPerDisciple ?? 0) > 0).length,
      buildingsWithCost: buildings.filter(building => (building.contributionSettings?.monthlyCostPerDisciple ?? 0) > 0).length,
      contributionLogCount: logs.length,
    },
  };
}
