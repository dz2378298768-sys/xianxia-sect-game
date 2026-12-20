import { describe, expect, it } from 'vitest';
import {
  availableLaborFromPopulation,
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

describe('无名劳力岗位容量', () => {
  it('杂役堂是劳力主战场，藏经阁/居所不接无名劳力', () => {
    expect(laborCapacityOf('servant_hall')).toBeGreaterThanOrEqual(40);
    expect(laborCapacityOf('herb_garden')).toBeGreaterThan(0);
    expect(laborCapacityOf('secret_library')).toBe(0);
    expect(laborCapacityOf('outer_residence')).toBe(0);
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
