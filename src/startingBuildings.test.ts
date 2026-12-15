import { describe, expect, it } from 'vitest';
import { createInitialBuildings } from '@/utils/gameLogic';
import { INITIAL_BUILDING_TYPES } from '@/data/buildings';
import { useGameStore } from '@/store/gameStore';

/**
 * 开局建筑 = "完整新手村"：玩家一进门就该看到一座有分工的宗门，
 * 而不是三间破屋 + 一个万能杂役堂。这组断言是防止规格回退的哨兵。
 */
describe('开局建筑：完整新手村', () => {
  const buildings = createInitialBuildings();
  const types = buildings.map(b => b.type);

  it('生产端已细分：药园、灵材作坊开局给齐（不再只靠杂役堂包产）', () => {
    expect(INITIAL_BUILDING_TYPES).toContain('herb_garden');
    expect(INITIAL_BUILDING_TYPES).toContain('material_workshop');
    expect(types).toContain('herb_garden');
    expect(types).toContain('material_workshop');
  });

  it('开局十名苗子专注修炼，不占用普通生产岗位', () => {
    useGameStore.getState().newGame('开局建筑测试');
    const state = useGameStore.getState();
    expect(state.disciples).toHaveLength(10);
    const production = state.buildings.filter(b => ['servant_hall', 'herb_garden', 'material_workshop'].includes(b.type));
    for (const building of production) {
      expect(building.assignedDisciples, `${building.type} 不应吞进开局苗子`).toHaveLength(0);
    }
  });

  it('骨架建筑齐全：山门、讲经堂、杂役堂、藏经阁都在', () => {
    for (const t of ['mountain_gate', 'lecture_hall', 'servant_hall', 'secret_library']) {
      expect(types).toContain(t);
    }
  });

  it('外门居所开局即开放（具名弟子有床位，不必等自动复活）', () => {
    const outer = buildings.find(b => b.type === 'outer_residence');
    expect(outer).toBeDefined();
    expect(outer!.status).toBe('active');
  });

  it('开局没有重复建筑：每种类型恰好一座', () => {
    const counts: Record<string, number> = {};
    for (const t of types) counts[t] = (counts[t] ?? 0) + 1;
    for (const [t, n] of Object.entries(counts)) {
      expect(n, `${t} 出现 ${n} 次`).toBe(1);
    }
  });

  it('开局建筑数量 = 基础清单 + 后勤署 + 藏经阁 + 百人居所', () => {
    expect(buildings.length).toBe(INITIAL_BUILDING_TYPES.length + 2);
    expect(types).toContain('logistics_hall');
  });
});
