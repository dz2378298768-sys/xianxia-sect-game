import { describe, it, expect } from 'vitest';
import type { Building } from '@/types/building';
import { useGameStore } from './gameStore';
import { seedInitialSettlement, createEmptySectSpace } from './spaceBridge';
import {
  createInitialSpace,
  facilityRegionEfficiencyBonus,
  facilityRegionEfficiencyMultiplier,
  seedSpaceFromBuildings,
  syncSpaceWithBuildings,
} from '@/domain/spacePlanning';
import { createInitialBuildings, calculateBuildingOutput } from '@/utils/gameLogic';
import { BUILDING_CONFIGS } from '@/data/buildings';

const seededSpace = () => seedInitialSettlement(syncSpaceWithBuildings(createInitialSpace(), createInitialBuildings()));

describe('落位区域效率加成（北岭 +8% / 东市坊 +4% / 后山药圃 +10%）', () => {
  it('按设施所在区域取加成；山谷与未落位设施为 0', () => {
    const space = seededSpace();
    expect(facilityRegionEfficiencyBonus(space, 'material_workshop_5')).toBe(8);
    expect(facilityRegionEfficiencyMultiplier(space, 'material_workshop_5')).toBeCloseTo(1.08);
    expect(facilityRegionEfficiencyBonus(space, 'servant_hall_2')).toBe(0);
    expect(facilityRegionEfficiencyMultiplier(space, 'servant_hall_2')).toBe(1);
    expect(facilityRegionEfficiencyBonus(space, 'not-placed-at-all')).toBe(0);
    // 未开垦区域也已在空间定义里登记了各自的加成，开垦后落位即生效
    const regions = createInitialSpace().regions;
    expect(regions.find(r => r.id === 'east_market')?.efficiencyBonus).toBe(4);
    expect(regions.find(r => r.id === 'back_mountain')?.efficiencyBonus).toBe(10);
    expect(regions.find(r => r.id === 'valley')?.efficiencyBonus).toBe(0);
    // 空空间没有任何落位，全部为 0
    expect(facilityRegionEfficiencyMultiplier(createEmptySectSpace(), 'material_workshop_5')).toBe(1);
  });

  it('月结真实按区域加成放大产出：北岭灵材作坊比无加成多出 8%', () => {
    useGameStore.getState().newGame('加成测试宗');
    const st = useGameStore.getState();
    // 临时调高灵材作坊配置产出使 8% 在取整后仍可分辨；实例只信 type+level，配置为唯一读取源
    const origIron = BUILDING_CONFIGS.material_workshop.baseOutput.iron;
    BUILDING_CONFIGS.material_workshop.baseOutput.iron = 100;
    try {
      const workerIds = st.disciples.map(d => d.id);
      useGameStore.setState({
        buildings: st.buildings.map(b => b.id === 'material_workshop_5'
          ? { ...b, level: 1, assignedDisciples: workerIds }
          : b),
        disciples: st.disciples.map(d => ({ ...d, assignedBuilding: 'material_workshop_5' })),
      });
      const before = useGameStore.getState();
      const workshop = before.buildings.find(b => b.id === 'material_workshop_5')!;
      const crew = before.disciples.filter(d => workshop.assignedDisciples.includes(d.id));
      const rawIron = calculateBuildingOutput(workshop, crew).iron;
      const expectedWithBonus = Math.floor(rawIron * 1.08);
      const expectedWithoutBonus = Math.floor(rawIron);
      expect(expectedWithBonus).toBeGreaterThan(expectedWithoutBonus);
      // 北岭驿道已通，运输 100%，无变故/治理修正 → 月结倍率恰为 1.08
      expect(before.sectSpace.placements.find(p => p.facilityId === 'material_workshop_5')?.plotIds[0]).toBe('north_ridge:0,1');

      before.nextMonth();
      const after = useGameStore.getState();
      const ironGain = after.ironInventory - before.ironInventory;
      expect(ironGain).toBe(expectedWithBonus);
      expect(ironGain).not.toBe(expectedWithoutBonus);
    } finally {
      BUILDING_CONFIGS.material_workshop.baseOutput.iron = origIron;
    }
  });

  it('统一修正链同时包含区域效率与运输：未通路北岭设施 = 0.5 × 1.08', async () => {
    const { buildingOutputMultiplier, calculateIntegratedModifiers } = await import('@/domain/integratedModifiers');
    const space = seedSpaceFromBuildings(createInitialSpace(), createInitialBuildings());
    const disconnected = { ...space, roads: space.roads.filter(r => r.id !== 'initial-ridge-lane') };
    const modifiers = calculateIntegratedModifiers({
      space: disconnected,
      buildings: [{ id: 'material_workshop_5', type: 'material_workshop', level: 1, status: 'active' } as unknown as Building],
      population: 10,
    });
    const mul = buildingOutputMultiplier(
      { id: 'material_workshop_5', type: 'material_workshop' },
      { space: disconnected, integratedModifiers: modifiers },
    );
    expect(mul).toBeCloseTo(0.5 * 1.08);
  });
});

describe('灵石亏空反馈（完整月结口径）', () => {
  it('无开山贺仪的月份月结亏空即提示「入不敷出」，含净亏、余额可撑月数、开销大头与无人驻守堂口', () => {
    useGameStore.getState().newGame('反馈测试宗');
    // 开山第一年有「开山贺仪」把首月拉平（见 openingSubsidy.test.ts）；这里把日期拨到次年同月验证亏空反馈链路
    useGameStore.setState({ year: 2, month: 1 });
    const startStones = useGameStore.getState().spiritStones;
    useGameStore.getState().nextMonth();
    const after = useGameStore.getState();
    const deficit = after.notifications.find(n => n.title === '入不敷出');
    expect(deficit).toBeTruthy();
    expect(deficit!.content).toContain('堂口无人驻守');
    expect(deficit!.content).toContain('开销大头');
    expect(deficit!.content).toContain('按此速度约可支撑');
    // 文案里的收入/支出/净亏与月报明细完全一致
    const report = after.monthlyReport!;
    const income = report.spiritStoneIncome.reduce((sum, e) => sum + e.amount, 0);
    const expense = report.spiritStoneExpense.reduce((sum, e) => sum + e.amount, 0);
    expect(expense).toBeGreaterThan(income);
    expect(deficit!.content).toContain(`本月净亏 ${Math.round(expense - income)} 灵石（收入 ${Math.round(income)}，支出 ${Math.round(expense)}）`);
    // 历史「月净」等于真实余额变化，不再与顶栏/余额各说各话
    const last = after.spiritStoneHistory[after.spiritStoneHistory.length - 1];
    expect(last.spiritStones).toBeCloseTo(after.spiritStones, 6);
    expect(last.netIncome).toBeCloseTo(after.spiritStones - startStones, 6);
    expect(after.monthsConsecutiveNegative).toBe(1);
  });

  it('无贺仪后连续亏空首月提醒、第二月不重复刷屏、第三月再次提醒', () => {
    useGameStore.getState().newGame('节流测试宗');
    useGameStore.setState({ year: 2, month: 1 });
    const countDeficit = () => useGameStore.getState().notifications.filter(n => n.title === '入不敷出').length;
    useGameStore.getState().nextMonth();
    expect(countDeficit()).toBe(1);
    useGameStore.getState().nextMonth();
    // 第二个月没有新增（仍是首月那一条），但连续赤字计数已累加
    expect(countDeficit()).toBe(1);
    expect(useGameStore.getState().monthsConsecutiveNegative).toBe(2);
    useGameStore.getState().nextMonth();
    expect(countDeficit()).toBe(2);
    expect(useGameStore.getState().monthsConsecutiveNegative).toBe(3);
  });
});
