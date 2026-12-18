import { describe, it, expect, beforeEach } from 'vitest';
import {
  createInitialSpace, ensurePlotGrid, validatePlacement, FACILITY_BLUEPRINTS,
  DEFAULT_REGIONS, UNLOCKABLE_REGIONS, REGION_GRID,
} from '@/domain/spacePlanning';
import { useGameStore } from '@/store/gameStore';
import { useReformStore } from '@/store/reformStore';
import type { SectPlot, SectSpaceState } from '@/types/space';

/** 在给定空间里贪心放置一批建筑，返回放不下的 id。 */
function placeAll(space: SectSpaceState, want: string[]): { failed: string[]; space: SectSpaceState } {
  const s: SectSpaceState = {
    ...space,
    plots: space.plots.map(p => ({ ...p })),
    placements: [...space.placements],
  };
  const failed: string[] = [];
  for (const id of want) {
    const bp = FACILITY_BLUEPRINTS.find(b => b.id === id)!;
    let ok = false;
    for (const region of s.regions) {
      if (region.locked) continue;
      const rp = s.plots.filter(p => p.regionId === region.id && !p.occupiedBy && !p.roadId);
      const combos: string[][] = bp.plotCount === 1
        ? rp.map(p => [p.id])
        : rp.flatMap((a, ai) => rp.slice(ai + 1).map(b2 => [a.id, b2.id])).filter(c => {
            const p1 = s.plots.find(x => x.id === c[0])!;
            const p2 = s.plots.find(x => x.id === c[1])!;
            return Math.abs(p1.x - p2.x) + Math.abs(p1.y - p2.y) === 1;
          });
      for (const combo of combos) {
        if (validatePlacement(s, id, combo, 'test').length === 0) {
          s.plots = s.plots.map(p => (combo.includes(p.id) ? { ...p, occupiedBy: `x-${id}` } : p));
          ok = true;
          break;
        }
      }
      if (ok) break;
    }
    if (!ok) failed.push(id);
  }
  return { failed, space: s };
}

describe('地图容量 · 山谷不再爆满', () => {
  it('新档初始只有两个可用区域，可开垦区域以锁定态登记', () => {
    const space = createInitialSpace();
    const locked = space.regions.filter(r => r.locked);
    expect(locked.map(r => r.id).sort()).toEqual(['back_mountain', 'east_market']);
    // 锁定区域不生成地块：地要开垦才有
    expect(space.plots.filter(p => locked.some(r => r.id === p.regionId))).toHaveLength(0);
    // 初始两区各 6x6（共 72 格）
    expect(space.plots.filter(p => p.regionId === 'valley')).toHaveLength(REGION_GRID.cols * REGION_GRID.rows);
    expect(space.plots.filter(p => p.regionId === 'north_ridge')).toHaveLength(REGION_GRID.cols * REGION_GRID.rows);
  });

  it('北岭山坳可建居所与药园：原本只能建在山谷的建筑能分流到北岭', () => {
    const space = createInitialSpace();
    const ridge = space.plots.filter(p => p.regionId === 'north_ridge');
    const withValley = ridge.filter(p => p.tags.includes('valley'));
    const withSoil = ridge.filter(p => p.tags.includes('soil'));
    expect(withValley.length).toBeGreaterThan(0);
    expect(withSoil.length).toBeGreaterThan(0);
    // 外门居所需要 valley 标签 → 现在能在北岭落位
    const ridgePlots = ridge.filter(p => p.tags.includes('valley'));
    const combo = [ridgePlots[0].id, ridgePlots[1].id];
    expect(validatePlacement(space, 'outer_residence', combo, 'test')).not.toContain('missing_tag');
  });

  it('每种建筑各建一座：修复后全部放得下（此前 4 座因地形卡死）', () => {
    const space = createInitialSpace();
    const { failed } = placeAll(space, FACILITY_BLUEPRINTS.map(b => b.id));
    expect(failed).toEqual([]);
  });

  it('开垦新区后容量足够容纳额外居所与药园', () => {
    let space = createInitialSpace();
    space = ensurePlotGrid({
      ...space,
      regions: space.regions.map(r => (r.id === 'east_market' ? { ...r, locked: false } : r)),
    });
    expect(space.plots.filter(p => p.regionId === 'east_market')).toHaveLength(REGION_GRID.cols * REGION_GRID.rows);
    const base = placeAll(space, FACILITY_BLUEPRINTS.map(b => b.id));
    expect(base.failed).toEqual([]);
    const extra = placeAll(base.space, ['outer_residence', 'outer_residence', 'inner_residence', 'herb_garden', 'herb_garden']);
    expect(extra.failed).toEqual([]);
  });

  it('旧档读档：ensurePlotGrid 保留已有地块并补齐可开垦区域', () => {
    const old = createInitialSpace();
    // 模拟旧档：只有两区，无新区登记
    const legacy: SectSpaceState = {
      ...old,
      regions: old.regions.filter(r => !r.locked).map(r => ({ ...r })),
    };
    const normalized = ensurePlotGrid(legacy);
    expect(normalized.regions.map(r => r.id).sort()).toEqual(['back_mountain', 'east_market', 'north_ridge', 'valley']);
    // 旧地块位置不变（坐标引用不能漂移）
    const legacyPos = legacy.plots.map(p => `${p.id}:${p.x},${p.y}`).sort();
    const normalizedPos = normalized.plots.map(p => `${p.id}:${p.x},${p.y}`).sort();
    expect(normalizedPos).toEqual(legacyPos);
  });
});

describe('开垦新区 · 门槛与花费', () => {
  beforeEach(() => {
    useGameStore.getState().newGame('开垦测试');
    useReformStore.getState().resetForNewGame(useGameStore.getState().disciples.length);
  });

  it('新区初始为锁定态，未开垦无地块', () => {
    const space = useGameStore.getState().sectSpace;
    expect(space.regions.some(r => r.id === 'east_market' && r.locked)).toBe(true);
    expect(space.plots.some(p => p.regionId === 'east_market')).toBe(false);
  });

  it('条件不足时开垦失败并说明原因，不扣灵石', () => {
    const before = useGameStore.getState().spiritStones;
    const r = useGameStore.getState().unlockSectRegion('east_market');
    expect(r.ok).toBe(false);
    expect(r.reason).toContain('晋升');
    expect(useGameStore.getState().spiritStones).toBe(before);
  });

  it('条件满足时开垦成功：扣灵石、生成地块、写入通知', () => {
    useGameStore.setState({
      sectLevel: 'famous',
      reputation: 500,
      spiritStones: 10000,
    });
    const before = useGameStore.getState().spiritStones;
    const r = useGameStore.getState().unlockSectRegion('east_market');
    expect(r.ok).toBe(true);
    const after = useGameStore.getState();
    expect(after.spiritStones).toBe(before - 3000);
    expect(after.sectSpace.regions.find(x => x.id === 'east_market')?.locked).toBe(false);
    expect(after.sectSpace.plots.filter(p => p.regionId === 'east_market').length)
      .toBe(REGION_GRID.cols * REGION_GRID.rows);
    expect(after.notifications.some(n => n.title.includes('开垦'))).toBe(true);
  });

  it('重复开垦同一区域会被拒绝', () => {
    useGameStore.setState({ sectLevel: 'famous', reputation: 500, spiritStones: 10000 });
    expect(useGameStore.getState().unlockSectRegion('east_market').ok).toBe(true);
    const stones = useGameStore.getState().spiritStones;
    const again = useGameStore.getState().unlockSectRegion('east_market');
    expect(again.ok).toBe(false);
    expect(useGameStore.getState().spiritStones).toBe(stones);
  });

  it('声望不足时开垦失败', () => {
    useGameStore.setState({ sectLevel: 'famous', reputation: 10, spiritStones: 10000 });
    const r = useGameStore.getState().unlockSectRegion('east_market');
    expect(r.ok).toBe(false);
    expect(r.reason).toContain('声望');
  });

  it('灵石不足时开垦失败', () => {
    useGameStore.setState({ sectLevel: 'famous', reputation: 500, spiritStones: 100 });
    const r = useGameStore.getState().unlockSectRegion('east_market');
    expect(r.ok).toBe(false);
    expect(r.reason).toContain('灵石');
  });

  it('初始区域不可开垦', () => {
    const r = useGameStore.getState().unlockSectRegion('valley');
    expect(r.ok).toBe(false);
  });
});

describe('区域效率与标签常量的一致性', () => {
  it('可开垦区域都带解锁条件', () => {
    for (const r of UNLOCKABLE_REGIONS) {
      expect(r.unlockRequirement, `${r.id} 缺解锁条件`).toBeTruthy();
      expect(r.locked).toBe(true);
    }
  });

  it('初始区域都不锁定且可建', () => {
    for (const r of DEFAULT_REGIONS) {
      expect(r.locked).toBeUndefined();
      expect(r.unlockRequirement).toBeUndefined();
    }
  });

  it('地块标签不重复', () => {
    const space = createInitialSpace();
    for (const plot of space.plots as SectPlot[]) {
      expect(new Set(plot.tags).size).toBe(plot.tags.length);
    }
  });
});
