import { describe, it, expect, vi } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { generateDiscipleName, generateChildName } from '@/utils/random';
import * as growth from '@/data/discipleGrowth';
import * as sectLevels from '@/data/sectLevels';
import * as talents from '@/data/talents';
import * as tournaments from '@/data/tournaments';
import * as eventsData from '@/data/events';
import { BUILDING_CONFIGS } from '@/data/buildings';
import { UNIQUE_FACILITY_TYPES } from '@/types/building';
import { getCaveMansionUpgradeCost } from '@/utils/gameLogic';

/**
 * 阶段 1「搬家」守卫：
 * 1) 同名导出类型只允许一处定义（派生别名白名单除外）；
 * 2) 数值表不得再住在 src/types；
 * 3) 功法书体系只在 data/books.ts，建筑文件只管建筑；
 * 4) 取名去重已接入所有新弟子 / 候选 / 新生儿生成点。
 */

const SRC_ROOT = join(process.cwd(), 'src');

function collectSources(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      collectSources(full, out);
    } else if (/\.(ts|tsx)$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

const SOURCE_FILES = collectSources(SRC_ROOT).map(full => {
  const file = full.replace(/\\/g, '/');
  return { file, rel: file.slice(file.indexOf('/src/') + 1), content: readFileSync(full, 'utf8') };
});

/** 允许同名复用的派生别名：文件 → 类型名（必须是派生而非手抄值） */
const DERIVED_ALIAS_ALLOWLIST: Record<string, string[]> = {
  'src/domain/reform/types.ts': ['SectIdentity'],
};

describe('类型卫生：同名导出只允许一处定义', () => {
  it('全仓非测试源码里，同名导出声明只出现一次（派生别名除外）', () => {
    const defs = new Map<string, Set<string>>();
    for (const { rel, content } of SOURCE_FILES) {
      for (const line of content.split(/\r?\n/)) {
        const m = /^\s*export\s+(?:declare\s+)?(interface|type|enum|class|const)\s+([A-Za-z_$][\w$]*)/.exec(line);
        if (!m) continue;
        // `export type { X } from ...` 这类再导出不算定义
        if (m[1] === 'type' && /\bexport\s+type\s*\{/.test(line)) continue;
        const name = m[2];
        if (!defs.has(name)) defs.set(name, new Set());
        defs.get(name)!.add(rel);
      }
    }
    const unexplained: string[] = [];
    for (const [name, files] of defs) {
      if (files.size <= 1) continue;
      // 允许「一处权威定义 + 若干白名单派生别名」，两处独立定义即报错
      const derived = [...files].filter(f => (DERIVED_ALIAS_ALLOWLIST[f] ?? []).includes(name));
      const canonical = [...files].filter(f => !derived.includes(f));
      if (canonical.length > 1) unexplained.push(`${name}: ${[...files].join(', ')}`);
    }
    expect(unexplained).toEqual([]);
  });

  it('reform 的 SectIdentity 是弟子 SectIdentity 的显式 Exclude 子集，不再手抄值集合', () => {
    const file = SOURCE_FILES.find(f => f.file.endsWith('/src/domain/reform/types.ts'));
    expect(file).toBeTruthy();
    expect(file!.content).toMatch(/export type SectIdentity = Exclude<\s*DiscipleSectIdentity,\s*'master' \| 'departed' \| 'deceased'\s*>;/);
    expect(file!.content).toContain("import type { Realm, RealmStage, SectIdentity as DiscipleSectIdentity } from '@/types/disciple';");
  });

  it('GameDate / BuildingDiscipleEffect / DiplomacyPolicyId 均由权威类型再导出或导入', () => {
    const reform = SOURCE_FILES.find(f => f.file.endsWith('/src/domain/reform/types.ts'))!.content;
    const buildings = SOURCE_FILES.find(f => f.file.endsWith('/src/data/buildings.ts'))!.content;
    const bridge = SOURCE_FILES.find(f => f.file.endsWith('/src/store/worldBridge.ts'))!.content;
    expect(reform).toContain("export type { GameDate } from '@/types/game';");
    expect(reform).not.toMatch(/export interface GameDate/);
    const buildingTypes = SOURCE_FILES.find(f => f.file.endsWith('/src/types/building.ts'))!.content;
    expect(buildings).not.toMatch(/export interface BuildingDiscipleEffect/);
    expect(buildingTypes).toMatch(/export interface BuildingDiscipleEffect\b/);
    expect(bridge).not.toMatch(/export type DiplomacyPolicyId\s*=/);
    expect(bridge).toContain("export type { DiplomacyPolicyId } from '@/types/politics';");
  });
});

describe('数值表归位：src/types 只留类型、名称映射与顺序表', () => {
  it('src/types 下不再有数值配置表（Record<..., number> 常量）', () => {
    const offenders: string[] = [];
    for (const { file, content } of SOURCE_FILES) {
      if (!file.includes('/src/types/')) continue;
      const lines = content.split(/\r?\n/);
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        if (/^export const \w+\s*:\s*Record<[^>]*,\s*number(\s*\|\s*null)?\s*>/.test(line)) {
          offenders.push(`${file}:${i + 1}: ${line.trim()}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  it('迁出的数值表都在 src/data 下可导入', () => {
    expect(Object.keys(growth.PERSONALITY_CULTIVATION_MULT).length).toBeGreaterThan(0);
    expect(growth.PERSONALITY_SATISFACTION_MOD).toBeDefined();
    expect(growth.PERSONALITY_DEFECTION_MULT).toBeDefined();
    expect(growth.PERSONALITY_FRIEND_MULT).toBeDefined();
    expect(growth.BACKGROUND_EFFECTS).toBeDefined();
    expect(growth.AMBITION_EFFECTS).toBeDefined();
    expect(growth.BreakthroughData).toBeDefined();

    expect(sectLevels.SectLevelRequirementsMap).toBeDefined();
    expect(sectLevels.SectLevelDiscipleCap).toBeDefined();
    expect(sectLevels.SectLevelReputationCap).toBeDefined();
    expect(sectLevels.ReputationGrowthConfig).toBeDefined();

    expect(talents.SCHOOL_TALENT_TREES).toBeDefined();
    expect(tournaments.TournamentFrequencyIntervals).toBeDefined();
    expect(tournaments.TournamentFrequencyMonths).toBeDefined();
    expect(eventsData.EventRarityWeights).toBeDefined();
  });

  it('建筑文件只管建筑：功法书体系只在 data/books.ts', () => {
    const buildings = SOURCE_FILES.find(f => f.file.endsWith('/src/data/buildings.ts'))!.content;
    const books = SOURCE_FILES.find(f => f.file.endsWith('/src/data/books.ts'))!.content;
    for (const sym of ['BookType', 'BookConfig', 'BOOK_TIER_COSTS', 'INITIAL_LIBRARY_BOOKS', 'LECTURE_CONFIG', 'getRootBoneEffectiveness']) {
      expect(buildings, `${sym} 不应再定义在 buildings.ts`).not.toMatch(new RegExp(`export (const|type|interface|function) ${sym}\\b`));
      expect(books, `${sym} 应在 books.ts`).toMatch(new RegExp(`export (const|type|interface|function) ${sym}\\b`));
    }
  });
});

describe('取名止血：新弟子不撞名', () => {
  it('generateDiscipleName 撞名时换一个未占用的名字', () => {
    const spy = vi.spyOn(Math, 'random').mockReturnValue(0);
    try {
      expect(generateDiscipleName()).toBe('李青云');
      expect(generateDiscipleName(new Set(['李青云']))).toBe('李子墨');
    } finally {
      spy.mockRestore();
    }
  });

  it('generateDiscipleName 未传已用名集合时行为与随机流保持旧样', () => {
    const spy = vi.spyOn(Math, 'random').mockReturnValue(0.5);
    try {
      expect(generateDiscipleName()).toBe(generateDiscipleName());
    } finally {
      spy.mockRestore();
    }
  });

  it('generateChildName 撞名时换名并保留父母姓氏', () => {
    const spy = vi.spyOn(Math, 'random').mockReturnValue(0);
    try {
      const picked = generateChildName(['李青云', '王子墨'], new Set(['李青云']));
      expect(picked).not.toBe('李青云');
      expect(picked.startsWith('李')).toBe(true);
    } finally {
      spy.mockRestore();
    }
  });

  it('全部撞名（1600 个组合占满）时仍能给出未占用名字', () => {
    const surnames = ['李', '王', '张', '刘', '陈', '杨', '赵', '黄', '周', '吴', '徐', '孙', '胡', '朱', '高', '林', '何', '郭', '马', '罗', '梁', '宋', '郑', '谢', '韩', '唐', '冯', '于', '董', '萧', '程', '曹', '袁', '邓', '许', '傅', '沈', '曾', '彭', '吕'];
    const givens = ['青云', '子墨', '风眠', '雪落', '星辰', '月影', '凌天', '傲雪', '惊鸿', '游龙', '飞凤', '逐鹿', '望月', '听风', '观雨', '踏雪', '凌霄', '紫烟', '玉衡', '瑶光', '璇玑', '天枢', '玄武', '白虎', '朱雀', '青龙', '清玄', '道一', '无尘', '忘机', '浩然', '长歌', '思远', '知微', '守拙', '怀瑾', '握瑜', '云帆', '沧海', '巫山'];
    const used = new Set<string>();
    for (const s of surnames) for (const g of givens) used.add(s + g);
    const spy = vi.spyOn(Math, 'random').mockReturnValue(0);
    try {
      const picked = generateDiscipleName(used);
      expect(used.has(picked)).toBe(false);
    } finally {
      spy.mockRestore();
    }
  });

  it('生成新弟子 / 候选 / 新生儿的调用点都传了已用名集合', () => {
    const gameLogic = SOURCE_FILES.find(f => f.file.endsWith('/src/utils/gameLogic.ts'))!.content;
    const reformStore = SOURCE_FILES.find(f => f.file.endsWith('/src/store/reformStore.ts'))!.content;
    const gameStore = SOURCE_FILES.find(f => f.file.endsWith('/src/store/gameStore.ts'))!.content;
    expect(gameLogic).toContain('generateDiscipleName(usedNames)');
    expect(gameLogic).toContain('generateChildName([parentA.name, parentB.name], usedNames)');
    expect(gameLogic).toContain('createChildDisciple(parentA, parentB, gameDate, sectLevel, random, usedNames)');
    expect(reformStore).toContain('generateDiscipleName(usedNames)');
    // 事件收徒与招贤馆保底两条 createInitialDisciple 落库路径必须带上已用名集合
    expect((gameStore.match(/createInitialDisciple\('outer', 'qi', 'founding', undefined, undefined, new Set\(/g) ?? []).length).toBe(1);
    expect(gameStore).toContain("createInitialDisciple('servant', 'qi', state.sectLevel, undefined, undefined, usedNames)");
  });
});

describe('B0 设定收编：文案同源、死表清理与去空间化残留', () => {
  const src = (tail: string) => SOURCE_FILES.find(f => f.file.endsWith(tail))!.content;

  it('契约 9：24 座 tagline 唯一真相源在 buildings.ts，两个组件不再手抄职责表', () => {
    const types = Object.keys(BUILDING_CONFIGS) as (keyof typeof BUILDING_CONFIGS)[];
    expect(types.length).toBe(24);
    for (const type of types) {
      const tag = BUILDING_CONFIGS[type].tagline;
      expect(tag, `${type} 缺 tagline`).toBeTruthy();
      expect(tag!.length).toBeGreaterThan(6);
    }
    const economyCard = src('/src/components/BuildingEconomyCard.tsx');
    const buildingsPanel = src('/src/components/BuildingsPanel.tsx');
    expect(economyCard).not.toMatch(/\bPURPOSE_BY_TYPE\b/);
    expect(buildingsPanel).not.toMatch(/\bBUILDING_PURPOSES\b/);
    expect(economyCard).toContain('buildingConfig(building).tagline');
    expect(buildingsPanel).toContain('buildingConfig(building).tagline');
  });

  it('死表已清除：SectLevelUnlockBuildings / SectLevelUnlockFeatures 零残留', () => {
    const offenders = SOURCE_FILES.filter(f => /SectLevelUnlockBuildings|SectLevelUnlockFeatures/.test(f.content)).map(f => f.rel);
    expect(offenders).toEqual([]);
  });

  it('去空间化残留已清零：无选址/道路/运输链路错话', () => {
    const banned = ['需灵土地形', '需矿脉地形', '选址开垦', '选址开凿', '道路不通时运输效率减半', '运输链路不通会拖慢交付'];
    const offenders: string[] = [];
    for (const f of SOURCE_FILES) {
      for (const w of banned) if (f.content.includes(w)) offenders.push(`${f.rel}: ${w}`);
    }
    expect(offenders).toEqual([]);
  });

  it('D7：洞府升级费只从配置读取，函数输出与 upgradeCosts 逐项一致', () => {
    const costs = BUILDING_CONFIGS.cave_mansion.upgradeCosts;
    expect(src('/src/utils/gameLogic.ts')).not.toMatch(/const COSTS:\s*Record<number,\s*number>/);
    for (let lv = 1; lv <= costs.length + 1; lv++) {
      expect(getCaveMansionUpgradeCost(lv)).toEqual(
        costs[lv - 1] ? { spiritStones: costs[lv - 1].spiritStones } : null,
      );
    }
  });

  it('D2/D3：唯一设施集合收编洞府，委托 UI 与结算共用 orderProgressPerMonth', () => {
    for (const t of ['mountain_gate', 'secret_library', 'skyscraper_tower', 'observatory', 'herb_cottage',
      'recruit_hall', 'array_hall', 'enshrinement_hall', 'spirit_beast_garden', 'cave_mansion'] as const) {
      expect(UNIQUE_FACILITY_TYPES.has(t), `${t} 应唯一`).toBe(true);
    }
    expect(src('/src/domain/buildEligibility.ts')).not.toContain("blueprintId === 'cave_mansion'");
    expect(src('/src/components/EconomyPanel.tsx')).toContain('orderProgressPerMonth');
  });
});
