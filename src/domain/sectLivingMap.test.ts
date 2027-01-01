import { describe, expect, it } from 'vitest';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { BUILDING_CONFIGS } from '@/data/buildings';
import { districtOfBuilding } from '@/domain/sectDistricts';
import { getBuildEligibility } from '@/domain/buildEligibility';
import { SECT_BUILDING_SLOTS, EMPTY_PLOT_SRC } from '@/components/sectBuildingSlots';
import { SECT_AURAS, auraOf, auraRank } from '@/components/sectAura';
import { SectLevelOrder, type SectLevel } from '@/types/game';
import type { BuildingType } from '@/types/building';

/**
 * 阶段 12 · 活宗卷 A（立绘层 + 虚位层）守卫：
 * 画位表全量覆盖、片区一致、契约 10「画位属美术」、立绘资产就位、解锁判定与虚位同源。
 */

function collectSources(dir: string, acc: { file: string; content: string }[] = []) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) collectSources(full, acc);
    else if (/\.(ts|tsx)$/.test(name)) acc.push({ file: full.replace(/\\/g, '/'), content: readFileSync(full, 'utf-8') });
  }
  return acc;
}

describe('阶段 12 · 画位表（sectBuildingSlots）', () => {
  const allTypes = Object.keys(BUILDING_CONFIGS) as BuildingType[];

  it('24 座建筑全部有画位，且每座的画位片区与 sectDistricts 一致', () => {
    expect(allTypes).toHaveLength(24);
    expect(Object.keys(SECT_BUILDING_SLOTS).sort()).toEqual([...allTypes].sort());
    for (const type of allTypes) {
      const slot = SECT_BUILDING_SLOTS[type];
      expect(slot, `${type} 缺画位`).toBeDefined();
      expect(slot.district, `${type} 画位片区与片区表不一致`).toBe(districtOfBuilding(type)?.id);
      expect(slot.left).toBeGreaterThan(0);
      expect(slot.left).toBeLessThan(100);
      expect(slot.top).toBeGreaterThan(0);
      expect(slot.top).toBeLessThanOrEqual(100);
      expect(slot.width).toBeGreaterThanOrEqual(4);
      expect(slot.width).toBeLessThanOrEqual(24);
    }
  });

  it('画位不写进玩法层：store / domain（非测试文件）不得引用画位表（契约 10）', () => {
    const guarded = [...collectSources('src/store'), ...collectSources('src/domain')]
      .filter(({ file }) => !/\.test\.tsx?$/.test(file));
    const hits: string[] = [];
    for (const { file, content } of guarded) {
      if (/sectBuildingSlots|SECT_BUILDING_SLOTS|BUILDING_SPRITE_SRC|EMPTY_PLOT_SRC/.test(content)) hits.push(file);
    }
    expect(hits, '画位属美术：玩法层不得引用画位/立绘资产').toEqual([]);
  });

  it('立绘资产就位：24 张立绘 + 空台基存在、体积受控', () => {
    let total = 0;
    for (const type of allTypes) {
      const p = `public/maps/buildings/${type}.webp`;
      expect(existsSync(p), `缺立绘 ${p}`).toBe(true);
      const size = statSync(p).size;
      expect(size, `${p} 过大`).toBeLessThan(120 * 1024);
      total += size;
    }
    expect(existsSync(`public${EMPTY_PLOT_SRC}`), '缺通用空台基').toBe(true);
    total += statSync(`public${EMPTY_PLOT_SRC}`).size;
    expect(total, '立绘资产合计过大').toBeLessThan(2.4 * 1024 * 1024);
    expect(existsSync('public/maps/sect-base.webp')).toBe(true);
  });
});

describe('阶段 12 · 虚位解锁判定（getBuildEligibility.unlocked）', () => {
  const base = {
    sectLevel: 'founding' as const,
    reputation: 0,
    buildings: [{ type: 'mountain_gate' as BuildingType, level: 1 }],
    spiritStones: 0,
  };

  it('未解锁的建筑 unlocked=false（虚位层不画它）', () => {
    const r = getBuildEligibility('skyscraper_tower', base);
    expect(r.unlocked).toBe(false);
    expect(r.ok).toBe(false);
  });

  it('已解锁但灵石不足：unlocked=true、ok=false（虚位层照样画台基，点开提示造价不足）', () => {
    const r = getBuildEligibility('spirit_mine', base);
    expect(r.unlocked).toBe(true);
    expect(r.ok).toBe(false);
    expect(r.reason).toContain('灵石不足');
  });

  it('全满足：unlocked=true、ok=true', () => {
    const r = getBuildEligibility('spirit_mine', { ...base, spiritStones: 999999 });
    expect(r.unlocked).toBe(true);
    expect(r.ok).toBe(true);
  });

  it('唯一建筑已建：unlocked 仍为 true，但 ok=false 且原因含「仅可建造一座」', () => {
    const r = getBuildEligibility('mountain_gate', { ...base, spiritStones: 999999 });
    expect(r.unlocked).toBe(true);
    expect(r.ok).toBe(false);
    expect(r.reason).toContain('仅可建造一座');
  });
});


describe('阶段 13 · 五重气象（sectAura）', () => {
  it('五档宗门等级全部有气象配置，且与 SectLevelOrder 一一对应', () => {
    expect(SectLevelOrder).toHaveLength(5);
    expect(Object.keys(SECT_AURAS).sort()).toEqual([...SectLevelOrder].sort());
    for (const lv of SectLevelOrder) expect(auraOf(lv)).toBe(SECT_AURAS[lv]);
  });

  it('数值随等级单调不降，区间合法', () => {
    for (let i = 0; i < SectLevelOrder.length; i++) {
      const a = SECT_AURAS[SectLevelOrder[i]];
      expect(auraRank(SectLevelOrder[i])).toBe(i);
      expect(a.lamps).toBeGreaterThanOrEqual(0);
      expect(a.lamps).toBeLessThanOrEqual(1);
      expect(a.mist).toBeGreaterThan(0);
      expect(a.mist).toBeLessThanOrEqual(1);
      expect(a.warm).toBeGreaterThanOrEqual(0);
      expect(a.warm).toBeLessThanOrEqual(1);
      expect(a.sat).toBeGreaterThan(0.8);
      if (i === 0) continue;
      const prev = SECT_AURAS[SectLevelOrder[i - 1]];
      expect(a.lamps, `${SectLevelOrder[i]} 灯火回落`).toBeGreaterThanOrEqual(prev.lamps);
      expect(a.mist, `${SectLevelOrder[i]} 雾气回落`).toBeGreaterThanOrEqual(prev.mist);
      expect(a.warm, `${SectLevelOrder[i]} 暖度回落`).toBeGreaterThanOrEqual(prev.warm);
      expect(a.sat, `${SectLevelOrder[i]} 饱和回落`).toBeGreaterThanOrEqual(prev.sat);
      // 开关只许从关到开
      expect(Number(a.flags) + Number(a.birds) + Number(a.glow) + Number(a.purple))
        .toBeGreaterThanOrEqual(Number(prev.flags) + Number(prev.birds) + Number(prev.glow) + Number(prev.purple));
    }
  });

  it('两端的画面口径：草创期素墨无天象，万古长青满档全开', () => {
    const first: SectLevel = 'founding';
    const last: SectLevel = 'eternal';
    expect(SECT_AURAS[first]).toMatchObject({ flags: false, birds: false, glow: false, purple: false });
    expect(SECT_AURAS[last]).toMatchObject({ lamps: 1, flags: true, birds: true, glow: true, purple: true });
  });
});
