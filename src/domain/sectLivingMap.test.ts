import { describe, expect, it } from 'vitest';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { BUILDING_CONFIGS } from '@/data/buildings';
import { districtOfBuilding } from '@/domain/sectDistricts';
import { getBuildEligibility } from '@/domain/buildEligibility';
import {
  BUILDING_SPRITE_SRC,
  BUILDING_TIER_READY,
  EMPTY_PLOT_SRC,
  SECT_BUILDING_SLOTS,
  buildingSpriteTier,
  resolveBuildingSpriteSrc,
} from '@/components/sectBuildingSlots';
import { DISTRICT_ANCHORS } from '@/components/sectBaseMapLayout';
import { SECT_AURAS, auraOf, auraRank } from '@/components/sectAura';
import {
  SECT_TIMES_OF_DAY,
  TIME_OF_DAY_ORDER,
  TOD_AUTO_INTERVAL_MS,
  advanceTimeOfDay,
  nextTimeSelection,
  timeOfDayBadge,
  timeOfDayOf,
  type SectTimeOfDay,
  type TodSelection,
} from '@/components/sectTimeOfDay';
import { WALKER_ROUTES, walkerCountForPopulation, walkersForPopulation } from '@/components/sectWalkers';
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
      if (/sectBuildingSlots|SECT_BUILDING_SLOTS|BUILDING_SPRITE_SRC|EMPTY_PLOT_SRC|resolveBuildingSpriteSrc|buildingSpriteTier|BUILDING_TIER_READY|sectWalkers|WALKER_ROUTES|walkersForPopulation|walkerCountForPopulation|sectTimeOfDay|SECT_TIMES_OF_DAY|TOD_AUTO_INTERVAL_MS|sectBaseMapLayout|DISTRICT_ANCHORS/.test(content)) hits.push(file);
    }
    expect(hits, '画位属美术：玩法层不得引用画位/立绘资产').toEqual([]);
  });

  /** 读取 WebP 画布像素宽高（兼容 VP8X 扩展容器、VP8 有损、VP8L 无损三种头） */
  function webpSize(file: string): { width: number; height: number } {
    const b = readFileSync(file);
    expect(b.subarray(0, 4).toString('ascii'), `${file} 非 RIFF`).toBe('RIFF');
    expect(b.subarray(8, 12).toString('ascii'), `${file} 非 WEBP`).toBe('WEBP');
    const fourcc = b.subarray(12, 16).toString('ascii');
    if (fourcc === 'VP8X') {
      return { width: 1 + b.readUIntLE(24, 3), height: 1 + b.readUIntLE(27, 3) };
    }
    if (fourcc === 'VP8 ') {
      return { width: b.readUInt16LE(26) & 0x3fff, height: b.readUInt16LE(28) & 0x3fff };
    }
    if (fourcc === 'VP8L') {
      const bits = b.readUInt32LE(21);
      return { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 };
    }
    throw new Error(`${file} 未知 WebP chunk: ${fourcc}`);
  }

  it('立绘资产就位：24 张 T1 + 已就绪档位立绘 + 空台基存在、体积受控', () => {
    let total = 0;
    const checkAsset = (p: string) => {
      expect(existsSync(p), `缺立绘 ${p}`).toBe(true);
      const size = statSync(p).size;
      expect(size, `${p} 过大`).toBeLessThan(120 * 1024);
      total += size;
    };
    for (const type of allTypes) checkAsset(`public${BUILDING_SPRITE_SRC(type, 1)}`);
    for (const type of BUILDING_TIER_READY) {
      checkAsset(`public${BUILDING_SPRITE_SRC(type, 2)}`);
      checkAsset(`public${BUILDING_SPRITE_SRC(type, 3)}`);
    }
    expect(existsSync(`public${EMPTY_PLOT_SRC}`), '缺通用空台基').toBe(true);
    total += statSync(`public${EMPTY_PLOT_SRC}`).size;
    expect(total, '立绘资产合计过大').toBeLessThan(2.4 * 1024 * 1024);
    expect(existsSync('public/maps/sect-base.webp')).toBe(true);
  });

  it('M2 全量就绪：23 座可升级建筑（除通天塔）三档齐备且共用像素画布', () => {
    const upgradable = allTypes.filter(t => BUILDING_CONFIGS[t].maxLevel > 1).sort();
    expect(BUILDING_TIER_READY.size).toBe(23);
    expect([...BUILDING_TIER_READY].sort()).toEqual(upgradable);
    expect(BUILDING_TIER_READY.has('skyscraper_tower')).toBe(false);
    for (const type of BUILDING_TIER_READY) {
      const t1 = webpSize(`public${BUILDING_SPRITE_SRC(type, 1)}`);
      const t2 = webpSize(`public${BUILDING_SPRITE_SRC(type, 2)}`);
      const t3 = webpSize(`public${BUILDING_SPRITE_SRC(type, 3)}`);
      expect(t1.width).toBe(420);
      expect(t2).toEqual(t1);
      expect(t3).toEqual(t1);
    }
  });

  it('三档分档规则：通天塔恒 T1；M3/M4/M5/M10/居所 999 各区间边界精确', () => {
    expect(buildingSpriteTier(1, 1)).toBe(1);
    expect(buildingSpriteTier(1, 99)).toBe(1);
    // M3：1 / 2 / 3
    expect([1, 2, 3].map(l => buildingSpriteTier(3, l))).toEqual([1, 2, 3]);
    // M4：ceil(l/4*3) → 1 / 2 / 3–4（第 3 级已进 T3）
    expect([1, 2, 3, 4].map(l => buildingSpriteTier(4, l))).toEqual([1, 2, 3, 3]);
    // M5：1 / 2–3 / 4–5
    expect([1, 2, 3, 4, 5].map(l => buildingSpriteTier(5, l))).toEqual([1, 2, 2, 3, 3]);
    // M10：1–3 / 4–6 / 7–10
    expect([1, 3, 4, 6, 7, 10].map(l => buildingSpriteTier(10, l))).toEqual([1, 1, 2, 2, 3, 3]);
    // 居所 maxLevel=999：1–3 / 4–7 / 8+
    expect([1, 3, 4, 7, 8, 30].map(l => buildingSpriteTier(999, l))).toEqual([1, 1, 2, 2, 3, 3]);
    // 非法等级兜底不越界
    expect(buildingSpriteTier(5, 0)).toBe(1);
    expect(buildingSpriteTier(5, Number.NaN)).toBe(1);
  });

  it('立绘路径解析：23 座按等级选三档，通天塔恒 T1（不裂图）', () => {
    expect(resolveBuildingSpriteSrc('mountain_gate', 1, 10)).toBe('/maps/buildings/mountain_gate.webp');
    expect(resolveBuildingSpriteSrc('mountain_gate', 5, 10)).toBe('/maps/buildings/mountain_gate_t2.webp');
    expect(resolveBuildingSpriteSrc('mountain_gate', 8, 10)).toBe('/maps/buildings/mountain_gate_t3.webp');
    expect(resolveBuildingSpriteSrc('spirit_farm', 4, 5)).toBe('/maps/buildings/spirit_farm_t3.webp');
    // M2 全覆盖：文教/丹器/灵植/居所等全部按等级换档
    expect(resolveBuildingSpriteSrc('lecture_hall', 3, 3)).toBe('/maps/buildings/lecture_hall_t3.webp');
    expect(resolveBuildingSpriteSrc('spirit_beast_garden', 2, 3)).toBe('/maps/buildings/spirit_beast_garden_t2.webp');
    expect(resolveBuildingSpriteSrc('outer_residence', 8, 999)).toBe('/maps/buildings/outer_residence_t3.webp');
    // 通天塔 maxLevel=1，不进就绪集合，恒走 T1
    expect(resolveBuildingSpriteSrc('skyscraper_tower', 1, 1)).toBe('/maps/buildings/skyscraper_tower.webp');
  });

  it('关键落点护栏：山门立在广场中轴而非路边，观星台宽度贴合转角石台，片区锚点与旗幡不出画', () => {
    const gate = SECT_BUILDING_SLOTS.mountain_gate;
    expect(gate.left).toBeGreaterThanOrEqual(45);
    expect(gate.left).toBeLessThanOrEqual(56);
    expect(gate.top).toBeGreaterThanOrEqual(70);
    expect(gate.top).toBeLessThanOrEqual(76);
    expect(SECT_BUILDING_SLOTS.observatory.width).toBeGreaterThanOrEqual(4);
    expect(SECT_BUILDING_SLOTS.observatory.width).toBeLessThanOrEqual(6);
    expect(DISTRICT_ANCHORS).toHaveLength(5);
    for (const a of DISTRICT_ANCHORS) {
      expect(a.left).toBeGreaterThan(4);
      expect(a.left).toBeLessThan(96);
      expect(a.top - 5.4).toBeGreaterThan(3);
      expect(a.top).toBeLessThan(96);
    }
  });

  it('D8 双沙盘归一与 M1 层叠/换相源码守卫：旧 MountainScene 退场，跨层 z-index 与三档立绘接通', () => {
    expect(existsSync('src/components/MountainScene.tsx'), '旧双沙盘 MountainScene 应已删除').toBe(false);
    const gameSrc = readFileSync('src/pages/Game.tsx', 'utf-8');
    expect(gameSrc).not.toContain('MountainScene');
    expect(gameSrc).toContain('<SectHomeStage');
    expect(gameSrc).toContain('portrait={isPortrait}');

    const panelSrc = readFileSync('src/components/SectMapPanel.tsx', 'utf-8');
    expect(panelSrc).toContain('resolveBuildingSpriteSrc(type, building.level, config.maxLevel)');
    expect(panelSrc).toContain('is-tier-up');
    expect(panelSrc).toContain('SectHomeStage');
    expect(panelSrc).not.toContain('0.9 + Math.min');

    const css = readFileSync('src/index.css', 'utf-8');
    expect(/\.sect-slot-layer\.is-(?:ghost|built)\s*\{[^}]*z-index:\s*[12]/.test(css)).toBe(false);
    expect(css).toContain('.sect-slot.is-tier-up .sect-slot-art');
    expect(css).toContain('.sect-home-stage');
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

describe('阶段 14 · 气象早晚与小人流（纯展示层守卫）', () => {
  it('四档天光齐全、参数合法：夜阑灯火最亮且独有星月，与五重气象配置正交', () => {
    expect([...TIME_OF_DAY_ORDER]).toEqual(['morning', 'day', 'dusk', 'night']);
    expect(Object.keys(SECT_TIMES_OF_DAY).sort()).toEqual([...TIME_OF_DAY_ORDER].sort());
    for (const id of TIME_OF_DAY_ORDER) {
      const t = timeOfDayOf(id);
      expect(t.id).toBe(id);
      expect(t.label.length).toBeGreaterThan(0);
      expect(t.sceneBrightness).toBeGreaterThan(0.7);
      expect(t.sceneBrightness).toBeLessThanOrEqual(1.1);
      expect(t.lampBoost).toBeGreaterThan(0);
      expect(t.warmBoost).toBeGreaterThan(0);
    }
    expect(timeOfDayOf('night').celestial).toBe(true);
    expect(TIME_OF_DAY_ORDER.filter(id => timeOfDayOf(id).celestial)).toEqual(['night']);
    expect(timeOfDayOf('night').lampBoost).toBeGreaterThan(timeOfDayOf('dusk').lampBoost);
    expect(timeOfDayOf('day').lampBoost).toBeLessThan(timeOfDayOf('morning').lampBoost);
    // 五重气象参数不受天光改动
    expect(SECT_AURAS.eternal.lamps).toBe(1);
    expect(SECT_AURAS.founding.lamps).toBe(0.12);
  });

  it('天光轮转与点选循环：自动一圈回原，手动依次锁定晨昼暮夜再回自动', () => {
    let cur = 'morning' as SectTimeOfDay;
    const loop = [cur];
    for (let i = 0; i < 3; i++) {
      cur = advanceTimeOfDay(cur);
      loop.push(cur);
    }
    expect(loop).toEqual(['morning', 'day', 'dusk', 'night']);
    expect(advanceTimeOfDay(cur)).toBe('morning');

    let sel: TodSelection = 'auto';
    const picks: TodSelection[] = [];
    for (let i = 0; i < 5; i++) {
      sel = nextTimeSelection(sel);
      picks.push(sel);
    }
    expect(picks).toEqual(['morning', 'day', 'dusk', 'night', 'auto']);
    expect(timeOfDayBadge('auto', 'dusk')).toContain('转');
    expect(timeOfDayBadge('night', 'night')).toBe('夜阑');
    expect(TOD_AUTO_INTERVAL_MS).toBeGreaterThan(10_000);
  });

  it('小人步道全在画幅内且向右缓行，人口映射 2–10 单调确定、路线容量不超', () => {
    expect(WALKER_ROUTES).toHaveLength(4);
    for (const r of WALKER_ROUTES) {
      expect(r.durationSec).toBeGreaterThan(20);
      expect(r.capacity).toBeGreaterThan(0);
      for (const [x, y] of r.points) {
        expect(x).toBeGreaterThan(5);
        expect(x).toBeLessThan(95);
        expect(y).toBeGreaterThan(45);
        expect(y).toBeLessThan(95);
      }
      expect(r.points[0][0]).toBeLessThan(r.points[1][0]);
      expect(r.points[1][0]).toBeLessThan(r.points[2][0]);
    }
    expect(walkerCountForPopulation(0)).toBe(2);
    expect(walkerCountForPopulation(-50)).toBe(2);
    expect(walkerCountForPopulation(Number.NaN)).toBe(2);
    expect(walkerCountForPopulation(100)).toBe(6);
    expect(walkerCountForPopulation(10_000)).toBe(10);
    let prev = 0;
    for (let p = 0; p <= 600; p += 20) {
      const c = walkerCountForPopulation(p);
      expect(c).toBeGreaterThanOrEqual(prev);
      expect(c).toBeLessThanOrEqual(10);
      prev = c;
    }
    const a = walkersForPopulation(102, 2);
    const b = walkersForPopulation(102, 2);
    expect(a).toEqual(b);
    expect(a).toHaveLength(walkerCountForPopulation(102));
    expect(new Set(a.map(w => w.key)).size).toBe(a.length);
    for (const r of WALKER_ROUTES) {
      expect(a.filter(w => w.route.id === r.id).length).toBeLessThanOrEqual(r.capacity);
    }
    expect(new Set(walkersForPopulation(300, 0).map(w => w.garb)).size).toBe(3);
  });

  it('阶段 14 源码守卫：天光/小人流接入活宗卷画布，静态降级覆盖动效，玩法层零引用', () => {
    const panel = readFileSync('src/components/SectMapPanel.tsx', 'utf-8');
    expect(panel).toContain('sect-walker-layer');
    expect(panel).toContain('walkersForPopulation');
    expect(panel).toContain('sect-hearth-tod');
    expect(panel).toContain('is-tod-${effectiveTod}');
    expect(panel).toContain('sect-hearth-tod-badge');
    expect(panel).toContain('nextTimeSelection');
    expect(panel).toContain('TOD_AUTO_INTERVAL_MS');

    const css = readFileSync('src/index.css', 'utf-8');
    expect(css).toContain('@keyframes sect-walker-route');
    expect(css).toContain('.sect-walker {');
    expect(css).toContain('.sect-hearth-frame.is-tod-night .sect-hearth-tod');
    expect(css).toContain('.sect-stars');
    expect(css).toContain('brightness(var(--tod-brightness, 1))');
    expect(css).toContain('var(--tod-lamp-boost, 1)');
    const reduced = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'));
    expect(reduced).toContain('.sect-walker,');
    expect(reduced).toContain('left: var(--wx-still)');
  });
});
