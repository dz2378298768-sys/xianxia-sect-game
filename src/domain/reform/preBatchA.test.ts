import { describe, expect, it } from 'vitest';
import type { BuildingType } from '@/types/building';
import type { LedgerEntry } from '@/types/ledger';
import type { MonthlySettlementContext } from '@/types/settlement';
import { allocateLaborQuota, createStandardFacilities, facilityCategory, mapLegacyBuildingCategory } from './facilities';
import { createPopulationGroup } from './population';
import { auditReformAuthority } from './authoritativeState';
import { auditContributionEntries } from './contributionAudit';
import {
  beginDayRunBatch, beginMonthlySettlement, commitDayRunBatch,
  createEmptySettlementGuard, makeMonthlySettlementId, validSettlementGuard,
} from '@/domain/settlementIdentity';

const legacyBuildingTypes: BuildingType[] = [
  'mountain_gate', 'lecture_hall', 'servant_hall', 'pill_hall', 'forge_hall', 'talisman_hall',
  'secret_library', 'array_hall', 'spirit_beast_garden', 'skyscraper_tower', 'training_ground',
  'outer_residence', 'inner_residence', 'core_residence', 'cave_mansion', 'enshrinement_hall',
];

function sampleGroup(id: string, adults: number) {
  return createPopulationGroup({
    id,
    locationId: 'sect:valley',
    identity: 'outer',
    ageBands: { child: 0, youth: 20, adult: adults, elder: 0 },
    realmBands: { mortal: adults + 20, qi: 0, foundation: 0, goldenPlus: 0 },
    assignedJobType: 'farming',
    growthProfile: { birthRate: 0, migrationInRate: 0, migrationOutRate: 0, mortalityModifier: 1, cultivationRate: 0 },
  });
}

describe('进入批次 A 前的领域收敛', () => {
  it('旧建筑类型全部归入五类职能，新标准设施不需要逐人岗位分配', () => {
    const categories = new Set(legacyBuildingTypes.map(type => mapLegacyBuildingCategory(type)));
    expect([...categories].sort()).toEqual([
      'basic_production', 'defense_public', 'organization_hub', 'residence_cultivation', 'specialized_production',
    ]);
    const facilities = createStandardFacilities();
    expect(facilities.every(facility => Boolean(facility.category && facility.rule && facility.regionTags?.length))).toBe(true);
    expect(facilities.map(facility => facilityCategory(facility))).toEqual([
      'residence_cultivation', 'basic_production', 'specialized_production',
    ]);
  });

  it('人口组劳动力配额按总量计算，不生成逐人建筑分配', () => {
    const quota = allocateLaborQuota([sampleGroup('workers', 80), sampleGroup('students', 20)], createStandardFacilities());
    // 当前标准设施岗位需求为 90，正好由两个样本组提供的劳动力满足。
    expect(quota.totalLabor).toBe(120);
    expect(quota.totalDemand).toBe(90);
    expect(quota.fulfillmentRatio).toBe(1);
    expect(quota.byFacility.find(entry => entry.facilityId === 'farm:main')?.allocated).toBe(60);
    expect(quota.byFacility.every(entry => !('groupId' in entry))).toBe(true);
  });

  it('月结与日批次 ID 可重复推导，重复提交被幂等游标拦住', () => {
    const input = { saveFormatVersion: 2, date: { year: 1, month: 12 }, seed: 7 };
    const firstId = makeMonthlySettlementId(input);
    expect(makeMonthlySettlementId(input)).toBe(firstId);
    const first = beginMonthlySettlement(createEmptySettlementGuard(), input);
    const second = beginMonthlySettlement(first.guard, input);
    expect(first.allowed).toBe(true);
    expect(second.allowed).toBe(false);
    expect(second.id).toBe(firstId);
    expect(validSettlementGuard(first.guard)).toBe(true);

    const dayInput = { saveFormatVersion: 2, date: { year: 1, month: 1, day: 29 }, seed: 7 };
    const day = beginDayRunBatch(createEmptySettlementGuard(), dayInput);
    expect(day.allowed).toBe(true);
    expect(commitDayRunBatch(day.batch).status).toBe('committed');
    expect(beginDayRunBatch(day.guard, dayInput).allowed).toBe(false);
  });

  it('账本与结算上下文类型可以承载可追溯的条目', () => {
    const entry: LedgerEntry = {
      id: 'ledger:1', settlementId: 'month:v2:1-01:7:0', date: { year: 1, month: 1 },
      category: 'resource', resourceId: 'spiritStones', amount: -12,
      reason: '设施维护', source: 'rule',
    };
    const context: MonthlySettlementContext = {
      saveFormatVersion: 2, date: { year: 1, month: 1 }, randomSeed: 7,
      dayBatches: [], facts: { population: 100 }, effects: [], ledgerEntries: [entry], pendingEvents: [],
      settlementId: entry.settlementId,
    };
    expect(context.ledgerEntries).toHaveLength(1);
    expect(context.ledgerEntries[0].source).toBe('rule');
  });

  it('权威字段审计能识别重复 ID 与悬空来源', () => {
    const group = sampleGroup('group:1', 40);
    const snapshot = {
      population: [group],
      roster: { candidates: {}, focusedIds: [] },
      organization: { characters: {}, positions: {}, leadership: { successionCandidateIds: [] } },
    };
    expect(auditReformAuthority(snapshot, []).ok).toBe(true);
    const broken = auditReformAuthority({
      ...snapshot,
      population: [group, { ...group, id: group.id }],
      roster: {
        candidates: {
          'candidate:1': {
            id: 'candidate:1', displayName: '测试候选', sourceGroupId: 'group:missing', ageBand: 'adult',
            realmBand: 'qi', discoveredAt: { year: 1, month: 1 }, observationUntilYear: 2, status: 'observing',
            discoverySource: 'spirit_test', knownTags: [], estimatedCeiling: 'golden' as const,
            potentialRange: { min: 0, max: 10 }, discoveryReason: '测试', hiddenPotential: { cultivationCeiling: 'golden' as const, breakthroughBias: 0, hiddenTraits: [] },
          },
        },
        focusedIds: ['candidate:missing'],
      },
    });
    expect(broken.ok).toBe(false);
    expect(broken.issues.map(issue => issue.reason)).toContain('人口组 ID 重复');
  });

  it('贡献点盘点覆盖发点、扣点、晋升与物资归属入口', () => {
    const result = auditContributionEntries({
      disciples: [{ contributionPoints: 10 }, { contributionPoints: 0 }],
      buildings: [
        { contributionSettings: { monthlyGainPerDisciple: 2 } },
        { contributionSettings: { monthlyCostPerDisciple: 1 } },
      ],
      contributionLogs: [{}, {}],
    });
    expect(result.counts).toEqual({ grant: 2, spend: 2, promotion: 1, custody: 1 });
    expect(result.observations.disciplesWithPositivePoints).toBe(1);
    expect(result.entries.map(entry => entry.id)).toContain('promotion');
    expect(result.entries.map(entry => entry.id)).toContain('custody');
  });
});
