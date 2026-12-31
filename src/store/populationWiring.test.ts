import { beforeEach, describe, expect, it } from 'vitest';
import { useGameStore } from './gameStore';
import { useReformStore } from './reformStore';
import { populationTotal } from '@/domain/reform/population';

const abstractTotal = () =>
  useReformStore.getState().population.reduce((sum, group) => sum + populationTotal(group), 0);

/**
 * 接线验证：人口结构改对了，还得确认"参数真的从 gameStore 传到了 reformStore"。
 * 这一段守的是接线，不是规则（规则见 domain/reform/startingPopulation.test.ts）。
 */
describe('开局人口接线', () => {
  beforeEach(() => {
    useGameStore.getState().newGame('测试宗门');
  });

  it('newGame 后：人口组 + 具名弟子 = 全宗 100（具名从人口中切出，不重复计数）', () => {
    const disciples = useGameStore.getState().disciples;
    // 具名人数按设计大纲 9~14 浮动，断言守"总量守恒"而非写死魔法数字
    expect(disciples.length).toBeGreaterThanOrEqual(9);
    expect(disciples.length).toBeLessThanOrEqual(14);
    expect(abstractTotal() + disciples.length).toBe(100);
    // 三组齐全，不是单一凡民组
    expect(useReformStore.getState().population.map(group => group.identity).sort()).toEqual(['mortal', 'outer', 'servant']);
  });

  it('推进一月后：经济报告的总人口 = 人口组 + 具名弟子', () => {
    const namedAtStart = useGameStore.getState().disciples.length;
    useGameStore.getState().nextMonth();
    const report = useReformStore.getState().lastEconomy?.report;
    expect(report).toBeDefined();
    const groupTotal = abstractTotal();
    // 人口每月会有生死迁出，所以不写死具体数字；守的是「具名被计入总人口」这条口径
    expect(report!.namedPopulation).toBe(namedAtStart);
    expect(report!.population).toBe(groupTotal + namedAtStart);
    expect(report!.foodDemand).toBe(groupTotal + namedAtStart);
  });

  it('重开新局不会累加人口（两次 newGame 仍是 100）', () => {
    useGameStore.getState().newGame('另一个宗门');
    expect(abstractTotal() + useGameStore.getState().disciples.length).toBe(100);
  });

  it('旧档单一凡民组经 restoreSnapshot 长出三组，总人口不变', () => {
    const legacy = [{
      id: 'origin:commoners' as const,
      locationId: 'sect:valley',
      identity: 'mortal' as const,
      ageBands: { child: 12, youth: 24, adult: 52, elder: 12 },
      realmBands: { mortal: 90, qi: 8, foundation: 2, goldenPlus: 0 },
      growthProfile: { birthRate: 0.11, migrationInRate: 0.02, migrationOutRate: 0.01, mortalityModifier: 1, cultivationRate: 0.015 },
      householdCount: 25,
      morale: 70,
      health: 85,
      assignedJobType: 'farming' as const,
      assignedFacilityId: 'farm:main',
    }];
    const snapshot = useReformStore.getState().exportSnapshot();
    useReformStore.getState().restoreSnapshot({ ...snapshot, population: legacy });

    const restored = useReformStore.getState().population;
    expect(restored.length).toBe(3);
    // 旧档单一凡民组的 100 是「含具名人口的总人口」。newGame 现在立即水合治理层，
    // snapshot.organization.characters 已含开局具名弟子，普通组应切出 100 - 具名数，
    // 加上具名人数后全宗总人口仍守恒为 100（此前能拿到 100 普通组恰因 Bug #5 未水合）。
    const namedCount = Object.keys(snapshot.organization.characters).length;
    const abstractRestored = restored.reduce((sum, group) => sum + populationTotal(group), 0);
    expect(abstractRestored).toBe(100 - namedCount);
    expect(abstractRestored + namedCount).toBe(100);
    expect(restored.some(group => group.identity === 'servant')).toBe(true);
    expect(restored.some(group => group.identity === 'outer')).toBe(true);
  });
});
