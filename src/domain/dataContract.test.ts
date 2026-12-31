import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DiscipleStatusNames } from '@/types/disciple';
import type { DiscipleStatus } from '@/types/disciple';
import { RESIDENCE_TYPES_WITH_CAVE } from '@/types/building';
import {
  ADULT_AGE,
  RESIDENCE_STATUS_MAP,
  RESIDENCE_TIER_ORDER,
  requiredResidenceTypeOf,
  MAINTENANCE_COST_TABLE,
  getBaseMaintenanceCost,
  LECTURE_HALL_BONUS_BY_LEVEL,
  TRAINING_GROUND_LEVEL_TABLE,
  getTrainingGroundCapacityByLevel,
  getResidenceCultivationBonus,
  getResidenceCapacityByLevel,
  SKYSCRAPER_TOWER_COMBAT_POWER,
  SKYSCRAPER_ASCENSION_STONES,
  MOUNTAIN_GATE_DEFENSE_PER_LEVEL,
  ARRAY_HALL_DEFENSE_BASE,
  ARRAY_HALL_DEFENSE_PER_LEVEL,
} from '@/utils/gameLogic';
import { RELATION_ADULT_AGE } from '@/domain/discipleRelations';
import { BUILDING_CONFIGS } from '@/data/buildings';
import { BOOK_TIER_COSTS } from '@/data/books';
import { GAME_EVENTS } from '@/data/events';
import { EVENT_FLAG_DURATIONS } from '@/domain/eventFlags';
import type { EventStateView } from '@/types/event';
import { canTriggerEvent } from './eventEngine';
import { toEventView, useGameStore } from '@/store/gameStore';
import type { BuildingType } from '@/types/building';
import { computeMaintenance, BUILDING_CONTRIBUTION_BONUS, MAINTENANCE_MONTHLY_SCALE } from '@/domain/balance';
import { getEnshrinementCapacity, getSpiritBonus } from '@/domain/enshrinement';
import {
  OBSERVATORY_RISK_REDUCTION_PER_LEVEL,
  OBSERVATORY_WARNING_BONUS_MONTHS,
  HERB_COTTAGE_HERBS_PER_LEVEL,
  HERB_COTTAGE_REDUCTION_PER_LEVEL,
  RECRUIT_HALL_CANDIDATE_BONUS,
  RECRUIT_HALL_FUND_COST,
  RECRUIT_HALL_TALENT_FLOOR,
  RECRUIT_HALL_CONFLICT_REDUCTION_PER_LEVEL,
} from '@/domain/specialBuildings';

/**
 * 数据契约守卫（docs/DATA_CONTRACT_STANDARD.md）。
 * 只钉"能用断言表达"的契约：同一事实只能有一个主人；闭集映射必须全键。
 * 这里的每一条都对应过一个真实 bug（漏键 / 双份常量 / 手抄数组）。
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

const SOURCE_FILES = collectSources(SRC_ROOT).map(full => ({
  file: full.replace(/\\/g, '/'),
  content: readFileSync(full, 'utf8'),
}));

describe('数据契约：身份 → 居所闭集全键', () => {
  it('每一种弟子身份都能得到合法居所类型，映射表与身份表键完全一致', () => {
    const statuses = Object.keys(DiscipleStatusNames) as DiscipleStatus[];
    expect(statuses.length).toBe(6);
    expect(Object.keys(RESIDENCE_STATUS_MAP).sort()).toEqual([...statuses].sort());

    for (const status of statuses) {
      const type = requiredResidenceTypeOf(status);
      expect(RESIDENCE_TYPES_WITH_CAVE, `身份 ${status} 的居所类型不在居所集合内`).toContain(type);
      expect(RESIDENCE_TIER_ORDER, `身份 ${status} 的居所类型不在层级顺序内`).toContain(type);
    }
    expect(RESIDENCE_TIER_ORDER).toEqual(['outer_residence', 'inner_residence', 'core_residence', 'cave_mansion']);
  });
});

describe('数据契约：成年年龄单一主人', () => {
  it('人情往来的成年年龄直接引用 ADULT_AGE，不再另写字面量', () => {
    expect(RELATION_ADULT_AGE).toBe(ADULT_AGE);
  });

  it('全仓只允许一处把成年年龄写成数字字面量', () => {
    const hits = SOURCE_FILES.flatMap(({ file, content }) => {
      const matches = content.match(/(?:export\s+)?const\s+\w*ADULT_AGE\s*=\s*\d+/g) ?? [];
      return matches.map(m => `${file}: ${m}`);
    });
    expect(hits, '成年年龄出现了多份数字字面量定义，请引用唯一常量').toHaveLength(1);
    expect(hits[0]).toContain('ADULT_AGE = 16');
  });
});

describe('数据契约：居所类型数组单一主人', () => {
  it('除唯一常量定义处外，不再手写居所类型数组', () => {
    const hits = SOURCE_FILES.filter(
      ({ file, content }) =>
        !file.endsWith('src/types/building.ts') &&
        !file.endsWith('src/utils/gameLogic.ts') &&
        /'outer_residence',\s*'inner_residence'/.test(content),
    );
    expect(hits.map(h => h.file), '发现手写的居所类型数组，请改用 RESIDENCE_TYPES_WITH_CAVE / RESIDENCE_TIER_ORDER').toEqual([]);
  });
});

/* ─────────────────────────────────────────────────────────────
 * 建筑文案数字 ⟷ 配置/常量 守卫
 * 文案里出现的每一类数字都必须能在代码里找到同一个来源：
 * 改数值不改文案（或反过来）时这里先红。
 * ───────────────────────────────────────────────────────────── */

const BUILDING_TYPES = Object.keys(BUILDING_CONFIGS) as BuildingType[];
const descOf = (type: BuildingType) => BUILDING_CONFIGS[type].description;

describe('数据契约：建筑维护费文案 = 维护表', () => {
  it('每个建筑都有维护表条目，基础维护费 = 表首项，Lv1 月维护 = 首项 × 1/3 取整', () => {
    for (const type of BUILDING_TYPES) {
      const table = MAINTENANCE_COST_TABLE[type];
      expect(table?.length, `${type} 缺少 MAINTENANCE_COST_TABLE 条目`).toBeGreaterThan(0);
      expect(getBaseMaintenanceCost(type), `${type} 基础维护费应等于维护表首项`).toBe(table[0]);
      expect(computeMaintenance(type, 1), `${type} Lv1 月维护应等于维护表首项 × 月度折算`).toBe(
        Math.round(table[0] * MAINTENANCE_MONTHLY_SCALE),
      );
    }
  });

  it('维护表是唯一来源：建筑配置/实例不再自带 baseMaintenanceCost 副本', () => {
    const propertyAccess = SOURCE_FILES.filter(({ content }) => /\.baseMaintenanceCost/.test(content));
    expect(propertyAccess.map(h => h.file)).toEqual([]);
    const numericCopy = SOURCE_FILES.filter(({ content }) => /baseMaintenanceCost:\s*\d/.test(content));
    expect(numericCopy.map(h => h.file)).toEqual([]);
  });

  it('文案「维护约 N 灵石起」= 实际 Lv1 月维护；收维护费的建筑必须写明', () => {
    for (const type of BUILDING_TYPES) {
      const cfg = BUILDING_CONFIGS[type];
      const match = cfg.description.match(/维护约\s*(\d+)\s*灵石起/);
      if (getBaseMaintenanceCost(type) > 0) {
        expect(match, `${type} 文案未写明「维护约 N 灵石起」`).toBeTruthy();
        expect(Number(match![1]), `${type} 文案维护费与 computeMaintenance 不一致`).toBe(
          computeMaintenance(type, 1),
        );
      }
    }
  });
});

describe('数据契约：建筑产出文案 = baseOutput', () => {
  const RESOURCE_FIELD: Record<string, keyof typeof BUILDING_CONFIGS.mountain_gate.baseOutput> = {
    灵草: 'herbs',
    玄铁: 'iron',
    灵纸: 'paper',
    灵石: 'spiritStones',
    声望: 'reputation',
  };
  const FIELD_RESOURCE: Record<string, string> = {
    herbs: '灵草', iron: '玄铁', paper: '灵纸', spiritStones: '灵石', reputation: '声望',
  };

  it('文案里的「每月资源+N」「每月固定+N声望」「满编约 N 灵石」全部等于 baseOutput', () => {
    for (const type of BUILDING_TYPES) {
      const cfg = BUILDING_CONFIGS[type];
      const claims: { field: keyof typeof cfg.baseOutput; value: number; raw: string }[] = [];

      for (const m of cfg.description.matchAll(/(?:每月|、)(?:固定|代工|自种)?(灵草|玄铁|灵纸|灵石|声望)\+(\d+)/g)) {
        claims.push({ field: RESOURCE_FIELD[m[1]], value: Number(m[2]), raw: m[0] });
      }
      for (const m of cfg.description.matchAll(/每月固定\+(\d+)(灵草|玄铁|灵纸|灵石|声望)/g)) {
        claims.push({ field: RESOURCE_FIELD[m[2]], value: Number(m[1]), raw: m[0] });
      }
      for (const m of cfg.description.matchAll(/满编时每月产出约(\d+)灵石/g)) {
        claims.push({ field: 'spiritStones', value: Number(m[1]), raw: m[0] });
      }

      for (const claim of claims) {
        expect(cfg.baseOutput[claim.field] ?? 0, `${type} 文案「${claim.raw}」与 baseOutput.${claim.field} 不一致`).toBe(
          claim.value,
        );
      }

      // 反向：配置里有产出的资源，文案必须写出这个数（不漏写、不写错）
      for (const [field, value] of Object.entries(cfg.baseOutput)) {
        if (!value) continue;
        const resource = FIELD_RESOURCE[field];
        if (!resource) continue;
        expect(
          claims.some(c => c.field === field && c.value === value),
          `${type} baseOutput.${field}=${value} 未在文案里以 ${resource}+${value} 的形式出现`,
        ).toBe(true);
      }
    }
  });
});

describe('数据契约：建筑贡献文案 = BUILDING_CONTRIBUTION_BONUS', () => {
  it('文案里的「每月+N贡献」= 贡献表基础值；有正贡献的堂口必须写出该数', () => {
    for (const type of BUILDING_TYPES) {
      for (const m of descOf(type).matchAll(/每月\+(\d+)贡献/g)) {
        expect(BUILDING_CONTRIBUTION_BONUS[type], `${type} 文案贡献与 BUILDING_CONTRIBUTION_BONUS 不一致`).toBe(
          Number(m[1]),
        );
      }
    }
    for (const [type, bonus] of Object.entries(BUILDING_CONTRIBUTION_BONUS)) {
      if (bonus <= 0) continue;
      expect(descOf(type as BuildingType), `${type} 文案未写出「每月+${bonus}贡献」`).toContain(`每月+${bonus}贡献`);
    }
    // 讲经堂是唯一的负值堂口：文案写「听讲每月约耗 N 贡献」
    const lecture = descOf('lecture_hall').match(/听讲每月约耗(\d+)贡献/);
    expect(lecture, '讲经堂文案未写「听讲每月约耗 N 贡献」').toBeTruthy();
    expect(Number(lecture![1])).toBe(Math.abs(BUILDING_CONTRIBUTION_BONUS.lecture_hall));
  });
});

describe('数据契约：建筑等级/百分比/容量文案 = 代码常量', () => {
  it('讲经堂：修炼加成 20/35/55 与等级表一致', () => {
    const levels = [1, 2, 3].map(lv => `${LECTURE_HALL_BONUS_BY_LEVEL[lv]}%`).join('/');
    expect(descOf('lecture_hall')).toContain(levels);
  });

  it('演武场：三档人数/贡献/经验与容量表、经验表一致', () => {
    for (const lv of [1, 2, 3] as const) {
      const { cost, gain } = TRAINING_GROUND_LEVEL_TABLE[lv];
      expect(descOf('training_ground')).toContain(
        `Lv${lv} ${getTrainingGroundCapacityByLevel(lv)}人/${cost}贡/${gain}经验`,
      );
    }
  });

  it('居所：修炼加成与床位公式一致', () => {
    for (const type of ['outer_residence', 'inner_residence', 'core_residence'] as const) {
      expect(descOf(type)).toContain(`修炼+${getResidenceCultivationBonus(type, 1)}%`);
      expect(descOf(type)).toContain(`Lv1可住${getResidenceCapacityByLevel(type, 1)}人`);
      expect(descOf(type)).toContain(
        `每级+${getResidenceCapacityByLevel(type, 2) - getResidenceCapacityByLevel(type, 1)}人`,
      );
    }
    const caveMax = BUILDING_CONFIGS.cave_mansion.maxLevel;
    expect(descOf('cave_mansion')).toContain(
      `+${getResidenceCultivationBonus('cave_mansion', 1)}%~+${getResidenceCultivationBonus('cave_mansion', caveMax)}%`,
    );
    expect(descOf('cave_mansion')).toContain(`Lv1可住${getResidenceCapacityByLevel('cave_mansion', 1)}人`);
    expect(descOf('cave_mansion')).toContain(
      `每级+${getResidenceCapacityByLevel('cave_mansion', 2) - getResidenceCapacityByLevel('cave_mansion', 1)}人`,
    );
    expect(descOf('cave_mansion')).toContain(`最高${getResidenceCapacityByLevel('cave_mansion', caveMax)}人`);
  });

  it('英灵祠：供奉位与庇佑档位一致', () => {
    expect(descOf('enshrinement_hall')).toContain(`Lv1可供奉${getEnshrinementCapacity(1)}位`);
    expect(descOf('enshrinement_hall')).toContain(
      `每级+${getEnshrinementCapacity(2) - getEnshrinementCapacity(1)}位`,
    );
    const low = getSpiritBonus(100).reputation;
    const high = getSpiritBonus(1000).reputation;
    expect(descOf('enshrinement_hall')).toContain(`声望+${low}~${high}/月`);
    expect(descOf('enshrinement_hall')).toContain(`修炼+${low}%~${high}%`);
  });

  it('山门 / 阵堂：防御百分比与常量一致', () => {
    const gatePerLevel = Math.round(MOUNTAIN_GATE_DEFENSE_PER_LEVEL * 100);
    expect(descOf('mountain_gate')).toContain(`每级+${gatePerLevel}%防御战力`);
    expect(descOf('mountain_gate')).toContain(`10级满员+${gatePerLevel * 10}%`);

    const arrayBase = Math.round(ARRAY_HALL_DEFENSE_BASE * 100);
    const arrayPer = Math.round(ARRAY_HALL_DEFENSE_PER_LEVEL * 100);
    expect(descOf('array_hall')).toContain(`全宗防御+${arrayBase}%`);
    expect(descOf('array_hall')).toContain(`每升1级额外+${arrayPer}%`);
    expect(descOf('array_hall')).toContain(`Lv3+${arrayBase + arrayPer * 2}%`);
  });

  it('观星台 / 百草庐 / 招贤馆：机制数值与特设建筑常量一致', () => {
    const obsRisk = Math.round(OBSERVATORY_RISK_REDUCTION_PER_LEVEL * 100);
    expect(descOf('observatory')).toContain(`每级 -${obsRisk}%`);
    expect(descOf('observatory')).toContain(`Lv3 -${obsRisk * 3}%`);
    expect(descOf('observatory')).toContain(`提前 ${OBSERVATORY_WARNING_BONUS_MONTHS} 个月`);

    expect(descOf('herb_cottage')).toContain(`耗灵草 ${HERB_COTTAGE_HERBS_PER_LEVEL.slice(1).join('/')} 熬药`);
    const cottageCut = Math.round(HERB_COTTAGE_REDUCTION_PER_LEVEL * 100);
    expect(descOf('herb_cottage')).toContain(`每级 -${cottageCut}%（Lv3 -${cottageCut * 3}%）`);

    expect(descOf('recruit_hall')).toContain(RECRUIT_HALL_CANDIDATE_BONUS.slice(1).map(v => `+${v}`).join('/'));
    expect(descOf('recruit_hall')).toContain(`${RECRUIT_HALL_FUND_COST.slice(1).join('/')} 灵石`);
    expect(descOf('recruit_hall')).toContain(`≥${RECRUIT_HALL_TALENT_FLOOR.slice(1).join('/')}`);
    const conflictCut = Math.round(RECRUIT_HALL_CONFLICT_REDUCTION_PER_LEVEL * 100);
    expect(descOf('recruit_hall')).toContain(`每级 -${conflictCut}%`);
  });

  it('藏经阁 / 通天塔：学习贡献区间与飞升门槛/遗泽一致', () => {
    const costs = Object.values(BOOK_TIER_COSTS).map(c => c.learnCost);
    expect(descOf('secret_library')).toContain(`（${Math.min(...costs)}~${Math.max(...costs)}）`);
    expect(descOf('skyscraper_tower')).toContain(`战力达 ${SKYSCRAPER_TOWER_COMBAT_POWER / 10000} 万`);
    expect(descOf('skyscraper_tower')).toContain(`留下 ${SKYSCRAPER_ASCENSION_STONES} 灵石`);
  });
});

/* ─────────────────────────────────────────────────────────────
 * 配置字段必须有消费方：eventFlag 写入 ≠ 白写
 * ───────────────────────────────────────────────────────────── */

describe('数据契约：事件标记 eventFlag 必须在注册表登记', () => {
  it('所有事件选项/赌博分支里的 eventFlag 都在 EVENT_FLAG_DURATIONS 中注册了生效时长', () => {
    const used = new Map<string, string[]>();
    for (const ev of GAME_EVENTS) {
      for (const c of ev.choices) {
        const lists = [c.effects, c.gamble?.successEffects ?? [], c.gamble?.failureEffects ?? []];
        for (const eff of lists.flat()) {
          if (!eff.eventFlag) continue;
          const sites = used.get(eff.eventFlag) ?? [];
          sites.push(`${ev.id}.${c.id}`);
          used.set(eff.eventFlag, sites);
        }
      }
    }
    expect(used.size, '没有任何事件使用 eventFlag，说明扫描可能失效').toBeGreaterThan(0);
    for (const [flag, sites] of used) {
      expect(
        EVENT_FLAG_DURATIONS[flag],
        `eventFlag「${flag}」被 ${sites.join('、')} 写入，但未在 EVENT_FLAG_DURATIONS 注册（写入后无人消费）`,
      ).toBeGreaterThan(0);
    }
  });
});

/* ─────────────────────────────────────────────────────────────
 * EventStateView 投影键齐全
 * toEventView 是手抄字段表；类型新增字段时若不同步投影，事件引擎拿到的就是 undefined。
 * 用 Record<keyof EventStateView, true> 在编译期卡住键表，再在运行时比对投影键。
 * ───────────────────────────────────────────────────────────── */

describe('数据契约：EventStateView 投影键齐全', () => {
  const EVENT_VIEW_KEYS: Record<keyof EventStateView, true> = {
    year: true,
    month: true,
    sectLevel: true,
    reputation: true,
    karma: true,
    spiritStones: true,
    herbInventory: true,
    ironInventory: true,
    paperInventory: true,
    specialMaterials: true,
    disciples: true,
    buildings: true,
    otherSects: true,
    treaties: true,
    pillInventory: true,
    artifactInventory: true,
    talismanInventory: true,
    beastInventory: true,
    unlockedPillRecipes: true,
    unlockedArtifactRecipes: true,
    unlockedTalismanRecipes: true,
    refinedItems: true,
    libraryBooks: true,
    pendingEvents: true,
    eventHistory: true,
    eventCooldowns: true,
  };

  it('toEventView 实际返回的键与 EventStateView 类型键完全一致，且取自权威源', () => {
    useGameStore.getState().newGame('投影契约宗');
    const state = useGameStore.getState();
    const view = toEventView(state);
    expect(Object.keys(view).sort()).toEqual(Object.keys(EVENT_VIEW_KEYS).sort());
    // 抽查：投影是现取权威字段，不是另存一份副本
    expect(view.disciples).toBe(state.disciples);
    expect(view.buildings).toBe(state.buildings);
    expect(view.pillInventory).toBe(state.pillInventory);
    expect(view.refinedItems).toBe(state.refinedItems);
    expect(view.otherSects).toBe(state.worldState?.sects ?? []);
    expect(view.treaties).toBe(state.worldState?.treaties ?? []);
  });

  type StateSnapshot = ReturnType<typeof useGameStore.getState>;

  /**
   * 构造 26 个字段全部非空且互不相同的「哨兵状态」。
   * 避免默认态下两个字段恰好同值/同为 undefined 导致接错源字段也能假通过。
   */
  function makeSentinelState(): StateSnapshot {
    useGameStore.getState().newGame('哨兵投影宗');
    const base = useGameStore.getState();
    const sentinelBuildings = [
      { ...base.buildings.find(b => b.status === 'active')!, id: 'sentinel-b-1' },
    ];
    const overrides = {
      year: 73,
      month: 8,
      sectLevel: 'famous',
      reputation: 4321,
      karma: 123,
      spiritStones: 987654,
      herbInventory: 111,
      ironInventory: 222,
      paperInventory: 333,
      specialMaterials: { spirit_crystal: 7, void_stone: 3 },
      disciples: [base.disciples[0]],
      buildings: sentinelBuildings,
      pillInventory: [{ type: 'recovery_pill', quantity: 7 }],
      artifactInventory: [{ type: 'sentinel-artifact', quantity: 4 }],
      talismanInventory: [{ type: 'sentinel-talisman', quantity: 5 }],
      beastInventory: [{ type: 'sentinel-beast', quantity: 6 }],
      unlockedPillRecipes: ['recovery_pill'],
      unlockedArtifactRecipes: ['sentinel-artifact-recipe'],
      unlockedTalismanRecipes: ['sentinel-talisman-recipe'],
      refinedItems: { 'pill:recovery_pill': 9 },
      libraryBooks: [{ id: 'sentinel-book', name: '哨兵功法' }],
      pendingEvents: [{ eventId: 'sentinel-pending-other', triggeredAt: { year: 73, month: 7 }, expiresAt: 999 }],
      eventHistory: [{ eventId: 'sentinel-history-other', year: 72, month: 12 }],
      eventCooldowns: { 'sentinel-cooldown-other': 870 },
      worldState: {
        ...base.worldState,
        sects: [{ id: 'sentinel-sect', alignment: 'demonic', relation: 'hostile' }],
        treaties: [{ id: 'sentinel-treaty', breachState: 'valid', terms: [{ kind: 'protection' }] }],
      },
    } as unknown as Partial<StateSnapshot>;
    return { ...base, ...overrides };
  }

  it('全量 26 字段逐一抽查：值取自各自权威源字段（引用/数值精确对应，无串字段）', () => {
    const state = makeSentinelState();
    const view = toEventView(state);

    // 标量：值各不相同，错接相邻字段必红
    expect(view.year).toBe(73);
    expect(view.month).toBe(8);
    expect(view.sectLevel).toBe('famous');
    expect(view.reputation).toBe(4321);
    expect(view.karma).toBe(123);
    expect(view.spiritStones).toBe(987654);
    expect(view.herbInventory).toBe(111);
    expect(view.ironInventory).toBe(222);
    expect(view.paperInventory).toBe(333);

    // 引用型：与对应权威源引用严格一致（非深拷贝副本、非其他库存/列表顶替）
    expect(view.specialMaterials).toBe(state.specialMaterials);
    expect(view.disciples).toBe(state.disciples);
    expect(view.buildings).toBe(state.buildings);
    expect(view.otherSects).toBe(state.worldState.sects);
    expect(view.treaties).toBe(state.worldState.treaties);
    expect(view.pillInventory).toBe(state.pillInventory);
    expect(view.artifactInventory).toBe(state.artifactInventory);
    expect(view.talismanInventory).toBe(state.talismanInventory);
    expect(view.beastInventory).toBe(state.beastInventory);
    expect(view.unlockedPillRecipes).toBe(state.unlockedPillRecipes);
    expect(view.unlockedArtifactRecipes).toBe(state.unlockedArtifactRecipes);
    expect(view.unlockedTalismanRecipes).toBe(state.unlockedTalismanRecipes);
    expect(view.refinedItems).toBe(state.refinedItems);
    expect(view.libraryBooks).toBe(state.libraryBooks);
    expect(view.pendingEvents).toBe(state.pendingEvents);
    expect(view.eventHistory).toBe(state.eventHistory);
    expect(view.eventCooldowns).toBe(state.eventCooldowns);
    expect(Object.keys(view).sort()).toEqual(Object.keys(EVENT_VIEW_KEYS).sort());
  });

  it('空集合/缺省兜底：worldState 契约与外门列表为空时投影安全不抛错', () => {
    const base = makeSentinelState();
    const emptyWorld = {
      ...base,
      worldState: { ...base.worldState, sects: [], treaties: [] },
    };
    const viewEmpty = toEventView(emptyWorld);
    expect(viewEmpty.otherSects).toEqual([]);
    expect(viewEmpty.treaties).toEqual([]);

    const missingWorld = {
      ...base,
      worldState: { ...base.worldState, sects: undefined, treaties: undefined },
    } as unknown as StateSnapshot;
    const viewMissing = toEventView(missingWorld);
    expect(viewMissing.otherSects).toEqual([]);
    expect(viewMissing.treaties).toEqual([]);
  });

  it('端到端抽查：哨兵视图喂给 canTriggerEvent，各条件读取的就是投影出来的源值', () => {
    const state = makeSentinelState();
    const view = toEventView(state);
    const event = {
      ...GAME_EVENTS[0],
      id: 'sentinel-event-guard',
      conditions: {
        minYear: 70,              // view.year = 73
        minSectLevel: 'known' as const, // 'famous' 高于 'known'
        minReputation: 4000,      // view.reputation = 4321
        minDisciples: 1,
        minSpiritStones: 900000,  // view.spiritStones = 987654
        maxSpiritStones: 999999,
        needsBuilding: view.buildings[0].type,
        minPills: 5,              // view.pillInventory = 7 枚
        requiresAlly: true,       // view.treaties 含 protection 条款
        requiresDemonicHostile: true, // view.otherSects 含 demonic + hostile
        oncePerGame: true,
        cooldownMonths: 12,
      },
    };
    expect(canTriggerEvent(event, view)).toBe(true);

    // 逐一破坏单一源字段，确认触发判定确实受该投影字段驱动
    expect(canTriggerEvent(event, toEventView({ ...state, year: 69 }))).toBe(false);
    expect(canTriggerEvent(event, toEventView({ ...state, sectLevel: 'founding' }))).toBe(false);
    expect(canTriggerEvent(event, toEventView({ ...state, spiritStones: 10 }))).toBe(false);
    expect(canTriggerEvent(event, toEventView({ ...state, pillInventory: [{ type: 'recovery_pill', quantity: 2 }] }))).toBe(false);
    expect(canTriggerEvent(event, toEventView({ ...state, buildings: [{ ...state.buildings[0], status: 'closed' }] }))).toBe(false);
    expect(canTriggerEvent(event, toEventView({ ...state, worldState: { ...state.worldState, treaties: [] } }))).toBe(false);
    expect(canTriggerEvent(event, toEventView({ ...state, worldState: { ...state.worldState, sects: [] } }))).toBe(false);

    const absNow = 73 * 12 + 8;
    expect(canTriggerEvent(event, toEventView({ ...state, eventCooldowns: { [event.id]: absNow - 1 } }))).toBe(false);
    expect(canTriggerEvent(event, toEventView({ ...state, eventHistory: [{ eventId: event.id, year: 70, month: 1 } as StateSnapshot['eventHistory'][number]] }))).toBe(false);
    expect(canTriggerEvent(event, toEventView({ ...state, pendingEvents: [{ eventId: event.id, triggeredAt: { year: 73, month: 8 }, expiresAt: absNow + 2 } as StateSnapshot['pendingEvents'][number]] }))).toBe(false);
  });
});
