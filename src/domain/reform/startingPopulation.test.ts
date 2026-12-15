import { describe, expect, it } from 'vitest';
import { createStandardPopulation, normalizePopulationGroups, STARTING_POPULATION_BASELINE } from './settlement';
import { populationTotal } from './population';
import { settleEconomyMonth } from './economy';
import { createStandardFacilities, assignPopulationToFacilities } from './facilities';

const total = (groups: ReturnType<typeof createStandardPopulation>) =>
  groups.reduce((sum, group) => sum + populationTotal(group), 0);

const byIdentity = (groups: ReturnType<typeof createStandardPopulation>, identity: string) =>
  groups.filter(group => group.identity === identity).reduce((sum, group) => sum + populationTotal(group), 0);

describe('开局人口结构（固定100人，其中10名具名苗子从杂役中扣出）', () => {
  it('普通人口是凡民 / 杂役 / 外门三组，总数90，具名后全宗100', () => {
    const groups = createStandardPopulation(10);
    expect(groups).toHaveLength(3);
    expect(total(groups)).toBe(90);
    expect(total(groups) + STARTING_POPULATION_BASELINE.namedCultivationProspects).toBe(STARTING_POPULATION_BASELINE.total);
    expect(byIdentity(groups, 'mortal')).toBe(58);
    expect(byIdentity(groups, 'servant')).toBe(20);
    expect(byIdentity(groups, 'outer')).toBe(12);
  });

  it('普通人口分层、10名修炼苗子与总人口100守恒', () => {
    const groups = createStandardPopulation(10);
    const ordinary = total(groups);
    expect(ordinary).toBe(90);
    expect(byIdentity(groups, 'mortal')).toBe(58);
    expect(byIdentity(groups, 'servant')).toBe(20);
    expect(byIdentity(groups, 'outer')).toBe(12);
    expect(ordinary + 10).toBe(100);
  });

  it('外门以修炼为主，不占农业岗位', () => {
    const outer = createStandardPopulation(10).find(group => group.identity === 'outer');
    expect(outer?.assignedFacilityId).toBeUndefined();
    expect(outer?.assignedJobType).toBeUndefined();
  });

  it('每组年龄段与境界段人数严格相等', () => {
    for (const group of createStandardPopulation(10)) {
      expect(Object.values(group.realmBands).reduce((sum, value) => sum + value, 0))
        .toBe(Object.values(group.ageBands).reduce((sum, value) => sum + value, 0));
    }
  });
});

describe('具名角色是人口的一部分，不是额外的人', () => {
  it('10 名具名弟子从杂役组扣出，组内剩 90，全宗仍是 100', () => {
    const groups = createStandardPopulation(10);
    expect(total(groups)).toBe(90);
    expect(byIdentity(groups, 'servant')).toBe(20);
    // 组内 90 + 具名 10 = 100
    expect(total(groups) + 10).toBe(STARTING_POPULATION_BASELINE.total);
  });

  it('旧档具名超过10名时保留所有人物并保持总人口可推导', () => {
    const groups = createStandardPopulation(14);
    expect(byIdentity(groups, 'servant')).toBe(16);
    expect(total(groups) + 14).toBe(100);
  });

  it('具名数超出杂役总数时被截断，不会出现负人口', () => {
    const groups = createStandardPopulation(999);
    expect(total(groups)).toBeGreaterThanOrEqual(0);
    expect(byIdentity(groups, 'servant')).toBe(0);
    expect(groups.every(group => Object.values(group.ageBands).every(value => value >= 0))).toBe(true);
  });

  it('具名弟子真实吃粮：总人口计入 foodDemand', () => {
    const groups = createStandardPopulation(10);
    const result = settleEconomyMonth({
      groups,
      facilities: createStandardFacilities(),
      stock: { food: 600, materials: 80, spiritStones: 0 },
      namedPopulation: 10,
    });
    // 组内 90 + 具名 10 = 100，而不是漏算成 90
    expect(result.report.population).toBe(100);
    expect(result.report.namedPopulation).toBe(10);
    expect(result.report.foodDemand).toBe(100);
  });

  it('不传具名数时保持旧口径（只算人口组），避免老调用点被静默改行为', () => {
    const groups = createStandardPopulation(10);
    const result = settleEconomyMonth({ groups, facilities: createStandardFacilities(), stock: { food: 600, materials: 80, spiritStones: 0 } });
    expect(result.report.population).toBe(90);
    expect(result.report.namedPopulation).toBe(0);
  });
});

describe('岗位容量是设施级共享资源', () => {
  it('农田只计实际务农者，不把杂役堂工人和苗子重复算成农工', () => {
    const groups = createStandardPopulation(10);
    const facilities = createStandardFacilities();
    const assignments = assignPopulationToFacilities(groups, facilities);
    const farming = assignments.filter(item => item.jobType === 'farming');
    const assigned = farming.reduce((sum, item) => sum + item.assigned, 0);
    const capacity = facilities.find(facility => facility.id === 'farm:main')!.jobSlots[0].capacity;
    expect(capacity).toBe(60);
    expect(assigned).toBe(32); // 24成年 + 16名青年折半
    expect(farming.reduce((sum, item) => sum + item.overflow, 0)).toBe(0);
  });

  it('容量不足时不会出现"每组各自拿满"的虚报产出', () => {
    const groups = createStandardPopulation(10);
    const facilities = createStandardFacilities().map(facility => facility.id === 'farm:main'
      ? { ...facility, jobSlots: [{ ...facility.jobSlots[0], capacity: 10 }] }
      : facility);
    const result = settleEconomyMonth({ groups, facilities, stock: { food: 100, materials: 10, spiritStones: 0 } });
    expect(result.report.workerCount).toBe(22); // 农田10名、杂役12名，分别进入独立岗位
    expect(result.report.farmWorkers).toBe(10);
    expect(result.report.foodProduced).toBe(40); // 10 × 4，与单农田岗位容量相符
  });
});

describe('读档规整：旧档单一凡民组会长出社会结构', () => {
  it('只有一组凡民的旧档，重切成三组且总人口不变', () => {
    const legacy = [{
      id: 'origin:commoners',
      locationId: 'sect:valley',
      identity: 'mortal' as const,
      ageBands: { child: 12, youth: 24, adult: 52, elder: 12 },
      realmBands: { mortal: 90, qi: 8, foundation: 2, goldenPlus: 0 },
      growthProfile: { birthRate: 0.11, migrationInRate: 0.02, migrationOutRate: 0.01, mortalityModifier: 1, cultivationRate: 0.015 },
      householdCount: 25, morale: 70, health: 85,
      assignedJobType: 'farming' as const, assignedFacilityId: 'farm:main',
    }];
    const normalized = normalizePopulationGroups(legacy);
    expect(normalized.length).toBe(3);
    expect(total(normalized)).toBe(100);
  });

  it('已经分好三组的存档原样返回，一个字节都不动', () => {
    const groups = createStandardPopulation(10);
    expect(normalizePopulationGroups(groups)).toEqual(groups);
  });

  it('空数组或非法数据回退到标准开局，不抛异常', () => {
    expect(total(normalizePopulationGroups(undefined, 10)) + 10).toBe(100);
    expect(total(normalizePopulationGroups([], 10)) + 10).toBe(100);
    expect(total(normalizePopulationGroups([{ id: 'x' } as never], 10)) + 10).toBe(100);
  });
});
