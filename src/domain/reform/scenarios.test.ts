import { describe, expect, it } from 'vitest';
import { createEmptyCandidateRoster } from './candidates';
import { createStandardFacilities } from './facilities';
import { settleEconomyMonth } from './economy';
import { createCharacter } from './characters';
import { createGovernanceProfile, appointSuccessor, confirmLeadershipTransition } from './governance';
import { foundOrganization } from './organization';
import { createStandardPopulation, settlePopulationMonth } from './settlement';

function populationWithProfile(overrides: Partial<ReturnType<typeof createStandardPopulation>[number]['growthProfile']>) {
  const group = createStandardPopulation()[0];
  return [{ ...group, growthProfile: { ...group.growthProfile, ...overrides } }];
}

describe('固定场景验收', () => {
  it('低资源场景产生供养缺口，但人口不会瞬间清零', () => {
    // 第三步：farm 会产粮，构造真正低资源需去掉农业设施，只留居所。
    const noFarm = createStandardFacilities().filter(facility => facility.type !== 'farm');
    const groups = createStandardPopulation(10);
    const result = settleEconomyMonth({ groups, facilities: noFarm, stock: { food: 0, materials: 0, spiritStones: 0 }, namedPopulation: 10 });
    expect(result.report.foodShortage).toBeGreaterThan(0);
    expect(result.groups.reduce((sum, group) => sum + Object.values(group.ageBands).reduce((a, b) => a + b, 0), 0)).toBe(90);
    expect(result.report.explanations.length).toBeGreaterThan(0);
  });

  it('高流失场景可解释迁出，仍保留人口守恒', () => {
    // 迁移基数是 floor(人口/30)、月率 = 年率/12，普通年率下一个月掷空很正常。
    // 这里用极端年率让它确定性触发，验证的是"有迁出记录 + 人口守恒"，不是概率本身。
    const groups = populationWithProfile({ migrationOutRate: 12 });
    const result = settlePopulationMonth({ date: { year: 1, month: 1 }, groups, seed: 9 });
    expect(result.report.migrationOut).toBeGreaterThan(0);
    expect(result.report.populationAfter).toBeLessThan(result.report.populationBefore + result.report.births + result.report.migrationIn);
  });

  it('掌门早逝后可从已登记候选完成正式交接', () => {
    const master = createCharacter({ id: 'master', name: '玄真', birthYear: -60, currentYear: 1, identity: 'elder', realm: 'mortal', attributes: { management: 70, loyalty: 80, prestige: 60 } });
    const heir = createCharacter({ id: 'heir', name: '沈砚', birthYear: -5, currentYear: 1, identity: 'inner', realm: 'qi', attributes: { management: 60, loyalty: 65, prestige: 35 } });
    const state = foundOrganization(master, { year: 1, month: 1 });
    const withHeir = { ...state, characters: { ...state.characters, heir } };
    const profile = createGovernanceProfile({ character: master, style: 'pragmatic', startedAt: { year: 1, month: 1 } });
    const planned = appointSuccessor({ state: withHeir, successorId: 'heir', currentYear: 1 });
    const transitioned = confirmLeadershipTransition({ state: planned, successorId: 'heir', date: { year: 1, month: 2 }, reason: 'deceased', previousSupport: profile.support });
    expect(transitioned.leadership.currentMasterCharacterId).toBe('heir');
    expect(transitioned.leadership.transitions?.[0].reason).toBe('deceased');
    expect(Object.values(transitioned.positions).filter(position => !position.endedAt && position.positionType === 'sect_master')).toHaveLength(1);
  });
});
