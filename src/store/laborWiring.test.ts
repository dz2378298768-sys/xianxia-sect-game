import { describe, expect, it, beforeEach } from 'vitest';
import { useGameStore } from './gameStore';
import { useReformStore } from './reformStore';
import { populationTotal } from '@/domain/reform/population';
import { buildingCapacity } from '@/domain/buildingLookup';
import { settleEconomyMonth } from '@/domain/reform/economy';
import { createStandardFacilities } from '@/domain/reform/facilities';
import { movePopulationJob } from '@/domain/reform/laborRules';

/** 第一阶段权威名册：10名修炼苗子与90名普通成员共同构成100人。 */
describe('第一阶段百人岗位接线', () => {
  beforeEach(() => { useGameStore.getState().newGame('百人测试宗'); });

  it('新局严格有10名苗子和90名普通成员，住房容量100，不将苗子派进生产岗位', () => {
    const game = useGameStore.getState();
    const population = useReformStore.getState().population;
    const ordinary = population.reduce((sum, group) => sum + populationTotal(group), 0);
    expect(game.disciples).toHaveLength(10);
    expect(ordinary).toBe(90);
    expect(ordinary + game.disciples.length).toBe(100);
    const housing = game.buildings.filter(b => b.type === 'outer_residence').reduce((sum, b) => sum + buildingCapacity(b), 0);
    expect(housing).toBeGreaterThanOrEqual(100);
    for (const d of game.disciples) {
      expect(game.buildings.some(b => !['outer_residence', 'inner_residence', 'core_residence', 'cave_mansion'].includes(b.type) && b.assignedDisciples.includes(d.id))).toBe(false);
    }
  });

  it('开局普通成员班次守恒：58凡民务农、20杂役接工、12外门待安排', () => {
    const groups = useReformStore.getState().population;
    const total = (identity: string) => groups.filter(g => g.identity === identity).reduce((sum, g) => sum + populationTotal(g), 0);
    expect(total('mortal')).toBe(58);
    expect(total('servant')).toBe(20);
    expect(total('outer')).toBe(12);
    expect(useReformStore.getState().laborOverview(useGameStore.getState().buildings)).toEqual({ farming: 32, servantWork: 12, idle: 8, total: 90, farmSlots: 60, servantSlots: 30, carryingCapacity: 240 });
  });

  it('调班改变同一组岗位而非复制人，并且班次/全宗人口守恒', () => {
    const groups = useReformStore.getState().population;
    const mortal = groups.find(g => g.identity === 'mortal')!;
    const originalTotal = groups.reduce((sum, g) => sum + populationTotal(g), 0);
    const moved = movePopulationJob(groups, mortal.id, 'servant_work', 5);
    expect(moved.moved).toBe(5);
    expect(moved.groups.reduce((sum, g) => sum + populationTotal(g), 0)).toBe(originalTotal);
    expect(moved.groups.filter(g => g.assignedJobType === 'servant_work').reduce((sum, g) => sum + g.ageBands.adult + Math.floor(g.ageBands.youth / 2), 0)).toBe(17);
  });

  it('调五个成年农工到杂役堂：产粮少20，灵石不因人口调班而增减', () => {
    const groups = useReformStore.getState().population;
    const mortal = groups.find(g => g.identity === 'mortal')!;
    const moved = movePopulationJob(groups, mortal.id, 'servant_work', 5);
    const settle = (source: typeof groups) => settleEconomyMonth({ groups: source, facilities: createStandardFacilities(), stock: { food: 600, materials: 80, spiritStones: 100 }, namedPopulation: 10 });
    const before = settle(groups);
    const after = settle(moved.groups);
    expect(before.report.farmWorkers - after.report.farmWorkers).toBe(5);
    expect(before.report.foodProduced - after.report.foodProduced).toBe(20);
    expect(before.stock.spiritStones).toBe(100);
    expect(after.stock.spiritStones).toBe(100);
    expect(after.report.servantWorkers - before.report.servantWorkers).toBe(5);
    expect(before.report.foodDemand).toBe(100);
    expect(after.report.population).toBe(100);
  });

  it('升级灵田会提升农业岗位与承载力（UI 与月结同源）', () => {
    const game = useGameStore.getState();
    const farm = game.buildings.find(b => b.type === 'spirit_farm')!;
    const lv1Overview = useReformStore.getState().laborOverview(game.buildings);
    useGameStore.setState({
      buildings: game.buildings.map(b => b.id === farm.id ? { ...b, level: 3 } : b),
    });
    const lv3Overview = useReformStore.getState().laborOverview(useGameStore.getState().buildings);
    expect(lv3Overview.farmSlots).toBeGreaterThan(lv1Overview.farmSlots);
    expect(lv3Overview.carryingCapacity).toBeGreaterThan(lv1Overview.carryingCapacity);
  });

  it('重复建设杂役堂会累加岗位上限，但不虚增未调入的劳力', () => {
    const game = useGameStore.getState();
    const hall = game.buildings.find(b => b.type === 'servant_hall')!;
    useGameStore.setState({ buildings: [...game.buildings, { ...hall, id: 'servant:second', assignedDisciples: [], managerId: null }] });
    const overview = useReformStore.getState().laborOverview(useGameStore.getState().buildings);
    expect(overview.servantSlots).toBe(60);
    expect(overview.servantWork).toBe(12);
  });

  it('采购口粮会扣灵石并增加主线粮仓，数量非法时不改状态', () => {
    const before = useGameStore.getState();
    const bought = before.buyFood(100);
    expect(bought.success).toBe(true);
    expect(useGameStore.getState().foodInventory).toBe(before.foodInventory + 100);
    expect(useGameStore.getState().spiritStones).toBe(before.spiritStones - 100);
    const invalid = useGameStore.getState().buyFood(0);
    expect(invalid.success).toBe(false);
  });

  it('主线月报不再出现普通劳务收入与工钱，人口只影响口粮', () => {
    const before = useGameStore.getState().spiritStones;
    useGameStore.getState().nextMonth();
    const report = useGameStore.getState().monthlyReport;
    expect(report?.spiritStoneIncome.some(item => item.source === '杂役堂劳务')).toBe(false);
    expect(report?.spiritStoneExpense.some(item => item.source === '普通成员工钱')).toBe(false);
    // 月报明细合计必须与真实余额变化逐分对齐
    const income = report!.spiritStoneIncome.reduce((sum, item) => sum + item.amount, 0);
    const expense = report!.spiritStoneExpense.reduce((sum, item) => sum + item.amount, 0);
    expect(useGameStore.getState().spiritStones - before).toBeCloseTo(income - expense, 6);
    expect(report?.food?.population).toBe(useReformStore.getState().population.reduce((sum, group) => sum + populationTotal(group), 0) + useGameStore.getState().disciples.length);
    expect(report?.food?.produced).toBe(useReformStore.getState().lastEconomy?.report.foodProduced);
    expect(report?.food?.consumed).toBe(useReformStore.getState().lastEconomy?.report.foodConsumed);
  });

  it('具名苗子不重复占用普通劳务；旧档建筑assignedLabor不作为新排班权威', () => {
    const game = useGameStore.getState();
    const ordinary = useReformStore.getState().population;
    expect(game.disciples.length + ordinary.reduce((sum, g) => sum + populationTotal(g), 0)).toBe(100);
    const hall = game.buildings.find(b => b.type === 'servant_hall')!;
    expect(hall.assignedLabor ?? 0).toBe(0);
  });
});
