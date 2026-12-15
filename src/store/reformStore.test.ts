import { beforeEach, describe, expect, it } from 'vitest';
import { useReformStore } from './reformStore';

function totalPopulation() {
  return useReformStore.getState().population.reduce((sum, group) => sum + Object.values(group.ageBands).reduce((inner, value) => inner + value, 0), 0);
}

describe('重构 PC 存档状态', () => {
  beforeEach(() => {
    useReformStore.setState({
      population: [{
        id: 'origin:commoners', locationId: 'sect:valley', identity: 'mortal',
        ageBands: { child: 12, youth: 24, adult: 52, elder: 12 },
        realmBands: { mortal: 90, qi: 8, foundation: 2, goldenPlus: 0 },
        householdCount: 25, morale: 70, health: 85,
        assignedJobType: 'farming', assignedFacilityId: 'farm:main',
        growthProfile: { birthRate: 0.11, migrationInRate: 0.02, migrationOutRate: 0.01, mortalityModifier: 1, cultivationRate: 0.015 },
      }],
      roster: { candidates: {}, focusedIds: [] },
      organization: { characters: {}, positions: {}, leadership: { successionCandidateIds: [] } },
      governance: null, randomSeed: 1, lastCandidateYear: 0, lastEconomy: null, lastPopulationReport: null, lastAnnualPopulationReport: null, yearToDate: null, hydrated: false,
    });
  });

  it('年度测灵结果保留在候选名册并可重点关注', () => {
    const store = useReformStore.getState();
    store.inspectCandidates({ year: 1, month: 12 });
    const candidate = Object.values(useReformStore.getState().roster.candidates)[0];
    expect(candidate).toBeDefined();
    useReformStore.getState().focusCandidate(candidate.id);
    expect(useReformStore.getState().roster.focusedIds).toContain(candidate.id);
  });

  it('候选具名化会创建重构角色并保持人口守恒', () => {
    useReformStore.getState().inspectCandidates({ year: 1, month: 12 });
    const candidate = Object.values(useReformStore.getState().roster.candidates)[0];
    const before = totalPopulation();
    const result = useReformStore.getState().nameCandidate(candidate.id, '沈砚', 1);
    expect(result.ok).toBe(true);
    expect(totalPopulation()).toBe(before - 1);
    expect(Object.values(useReformStore.getState().organization.characters).some(character => character.name === '沈砚')).toBe(true);
    expect(useReformStore.getState().roster.candidates[candidate.id].status).toBe('named');
  });

  it('推进月份会更新人口经济，并在年末生成候选', () => {
    const store = useReformStore.getState();
    store.advanceMonth({ year: 1, month: 1, spiritStones: 1000 });
    expect(useReformStore.getState().lastEconomy?.report.population).toBeGreaterThan(0);
    expect(useReformStore.getState().lastCandidateYear).toBe(0);
    store.advanceMonth({ year: 1, month: 12, spiritStones: 1000 });
    expect(useReformStore.getState().lastCandidateYear).toBe(1);
    expect(Object.keys(useReformStore.getState().roster.candidates).length).toBeGreaterThan(0);
  });
});

it('年报跨槽恢复累计十二个月并在下一年重新起算', () => {
  const store = useReformStore.getState();
  store.resetForNewGame();
  const months = [];
  for (let month = 1; month <= 12; month++) {
    store.advanceMonth({ year: 1, month, spiritStones: 1000 });
    months.push(useReformStore.getState().lastPopulationReport!);
    if (month === 6) {
      const snapshot = store.exportSnapshot();
      store.resetForNewGame();
      store.restoreSnapshot(snapshot);
    }
  }
  const annual = useReformStore.getState().lastAnnualPopulationReport!;
  for (const field of ['births', 'deaths', 'migrationIn', 'migrationOut', 'cultivationUpgrades'] as const) {
    expect(annual[field]).toBe(months.reduce((sum, m) => sum + m[field], 0));
  }
  expect(annual.flows).toEqual(months.flatMap(m => m.flows));
  expect(annual.populationBefore).toBe(months[0].populationBefore);
  expect(annual.populationAfter).toBe(months[11].populationAfter);
  store.advanceMonth({ year: 2, month: 1, spiritStones: 1000 });
  expect(useReformStore.getState().yearToDate).toEqual(useReformStore.getState().lastPopulationReport);
});

describe('掌门治理指令（specs/03 §6）', () => {
  it('下达方针后掌门按风格执行，结果真的改变候选筛选偏好', () => {
    // 构造一个有掌门、有治理档案的状态
    const character = {
      id: 'master-test', name: '测试掌门', status: 'active',
      attributes: { prestige: 70, loyalty: 80, management: 75, teaching: 85, ambition: 40, cultivation: 50 },
    };
    useReformStore.setState({
      organization: {
        characters: { 'master-test': character },
        positions: {},
        leadership: { currentMasterCharacterId: 'master-test', successionCandidateIds: [] },
      } as never,
      governance: {
        characterId: 'master-test', style: 'teacher',
        prestige: 70, legitimacy: 70, support: 70, execution: 70,
        riskTolerance: 30, teachingBias: 85, successionPreferenceIds: [],
        tenureStartedAt: { year: 1, month: 1 },
      },
      lastGovernanceOutcome: null,
    });

    const outcome = useReformStore.getState().issueGovernanceDirective('normal', { year: 3, month: 6 });
    expect(outcome).not.toBeNull();
    expect(useReformStore.getState().lastGovernanceOutcome).toEqual(outcome);
    // 重教风格 → 人才偏好必须是 highPotential 或与教学倾向一致，不再是死数据
    expect(['highPotential', 'balanced']).toContain(outcome!.talentPreference);
    expect(outcome!.deviation).toBeGreaterThanOrEqual(0);
  });

  it('无掌门时方针不擅自执行', () => {
    useReformStore.setState({ governance: null });
    expect(useReformStore.getState().issueGovernanceDirective('normal', { year: 1, month: 1 })).toBeNull();
  });
});
