import { describe, it, expect } from 'vitest';
import { useGameStore } from '@/store/gameStore';
import {
  createInitialDisciple,
  calculateDiscipleCombatPower,
  getEquipmentWearMultiplier,
} from '@/utils/gameLogic';

function makeDisciple() {
  const disciple = createInitialDisciple('outer', 'qi');
  disciple.id = 'wear-disciple';
  disciple.name = '试剑弟子';
  disciple.equippedArtifact = 'flying_sword';
  disciple.equipmentWear = { artifact: 0, talisman: 0, beast: 0 };
  return disciple;
}

describe('战后装备磨损与保养', () => {
  it('磨损 0～3 级对应 100% / 95% / 85% / 70% 战力发挥', () => {
    expect(getEquipmentWearMultiplier(0)).toBe(1);
    expect(getEquipmentWearMultiplier(1)).toBeCloseTo(0.95);
    expect(getEquipmentWearMultiplier(2)).toBeCloseTo(0.85);
    expect(getEquipmentWearMultiplier(3)).toBeCloseTo(0.7);
    expect(getEquipmentWearMultiplier(9)).toBeCloseTo(0.7);
  });

  it('满磨损的法器提供的战力低于保养完好的法器', () => {
    // 复用同一个弟子对象，仅改磨损字段，避免随机天赋让两次构造的基础战力不可比。
    const clean = makeDisciple();
    const worn = { ...clean, equipmentWear: { artifact: 3, talisman: 0, beast: 0 } };
    expect(calculateDiscipleCombatPower(worn)).toBeLessThan(calculateDiscipleCombatPower(clean));
  });

  it('保养消耗灵石并清除对应槽位磨损', () => {
    const disciple = makeDisciple();
    disciple.equipmentWear = { artifact: 2 };
    useGameStore.setState({ disciples: [disciple], spiritStones: 1000 });
    const result = useGameStore.getState().maintainEquipment(disciple.id, 'artifact');
    expect(result.ok).toBe(true);
    expect(result.cost).toBe(120);
    expect(useGameStore.getState().spiritStones).toBe(880);
    expect(useGameStore.getState().disciples[0].equipmentWear?.artifact).toBe(0);
  });

  it('灵石不足时拒绝保养且不改动磨损', () => {
    const disciple = makeDisciple();
    disciple.equipmentWear = { artifact: 3 };
    useGameStore.setState({ disciples: [disciple], spiritStones: 10 });
    const result = useGameStore.getState().maintainEquipment(disciple.id, 'artifact');
    expect(result.ok).toBe(false);
    expect(useGameStore.getState().spiritStones).toBe(10);
    expect(useGameStore.getState().disciples[0].equipmentWear?.artifact).toBe(3);
  });
});
