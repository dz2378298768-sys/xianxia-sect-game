import { describe, expect, it } from 'vitest';
import {
  LABOR_OUTPUT_EFFICIENCY,
  LABOR_STIPEND_PER_HEAD,
  availableLaborFromPopulation,
  computeLaborOutput,
  computeLaborStipend,
  laborCapacityOf,
  totalAssignedLabor,
  totalLaborCapacity,
} from './laborPool';
import type { Building } from '@/types/building';

const servant = (over: Partial<Building> = {}): Building => ({
  id: 'servant_hall_0', type: 'servant_hall', name: '杂役堂', level: 1, maxLevel: 10,
  status: 'active', baseOutput: { spiritStones: 40, herbs: 10, iron: 6, paper: 4 },
  baseMaintenanceCost: 15, upgradeCosts: [], elderBonus: 0, discipleCapacity: 10,
  assignedDisciples: [], managerId: null, description: '', category: 'production',
  primaryOutput: 'spiritStones', ...over,
});

describe('无名劳力池：岗位与产出', () => {
  it('杂役堂是劳力主战场，藏经阁/居所不接无名劳力', () => {
    expect(laborCapacityOf('servant_hall')).toBeGreaterThanOrEqual(40);
    expect(laborCapacityOf('herb_garden')).toBeGreaterThan(0);
    expect(laborCapacityOf('secret_library')).toBe(0);
    expect(laborCapacityOf('outer_residence')).toBe(0);
  });

  it('空岗不产出（无人白拿钱不成立）', () => {
    expect(computeLaborOutput(servant(), 0).spiritStones).toBe(0);
  });

  it('产出按人数一次性折算后取整，不因逐人取整而失真', () => {
    const b = servant();
    const one = computeLaborOutput(b, 1).spiritStones;
    const ten = computeLaborOutput(b, 10).spiritStones;
    const twenty = computeLaborOutput(b, 20).spiritStones;
    expect(one).toBe(Math.floor(40 / 10 * LABOR_OUTPUT_EFFICIENCY));
    expect(ten).toBe(Math.floor(40 / 10 * LABOR_OUTPUT_EFFICIENCY * 10));
    expect(twenty).toBe(ten * 2);
  });

  it('上工是正收益：单人产出 > 单人月俸', () => {
    const b = servant();
    const perHeadOutput = computeLaborOutput(b, 1).spiritStones;
    expect(perHeadOutput).toBeGreaterThan(LABOR_STIPEND_PER_HEAD);
  });

  it('关停建筑不产出', () => {
    expect(computeLaborOutput(servant({ status: 'closed' }), 40).spiritStones).toBe(0);
  });

  it('旧档缺 laborSlots 时按类型派生，不崩', () => {
    const b = servant({ laborSlots: undefined });
    expect(computeLaborOutput(b, 40).spiritStones).toBeGreaterThan(0);
  });
});

describe('三道防爆炸阀门', () => {
  it('月俸随在岗人数线性上涨：人多产出多的同时支出也大', () => {
    expect(computeLaborStipend(0)).toBe(0);
    expect(computeLaborStipend(40)).toBe(Math.floor(40 * LABOR_STIPEND_PER_HEAD));
    expect(computeLaborStipend(90)).toBeGreaterThan(computeLaborStipend(40));
  });

  it('岗位封顶：塞超过岗位数的人，产出不再增长，但月俸照扣（硬顶不爆）', () => {
    const b = servant();
    const slots = laborCapacityOf('servant_hall');
    const full = computeLaborOutput(b, slots).spiritStones;
    const over = computeLaborOutput(b, slots + 100).spiritStones;
    expect(over).toBe(full);
    expect(computeLaborStipend(slots + 100)).toBeGreaterThan(computeLaborStipend(slots));
  });

  it('可派劳力按成年全计、青年折半', () => {
    expect(availableLaborFromPopulation(40, 20)).toBe(50);
    expect(availableLaborFromPopulation(0, 0)).toBe(0);
  });

  it('全宗汇总口径：容量/已派驻分开统计', () => {
    const a = servant();
    const b = servant({ id: 'herb_garden_0', type: 'herb_garden', laborSlots: 16, assignedLabor: 5 });
    expect(totalLaborCapacity([a, b])).toBe(laborCapacityOf('servant_hall') + 16);
    expect(totalAssignedLabor([a, b])).toBe(5);
  });
});
