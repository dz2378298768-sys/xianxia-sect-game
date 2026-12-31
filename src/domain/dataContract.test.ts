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
import { BUILDING_CONFIGS, BOOK_TIER_COSTS } from '@/data/buildings';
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
  it('每个建筑都有维护表条目，首项 = baseMaintenanceCost，Lv1 月维护 = base/3 取整', () => {
    for (const type of BUILDING_TYPES) {
      const cfg = BUILDING_CONFIGS[type];
      const table = MAINTENANCE_COST_TABLE[type];
      expect(table?.length, `${type} 缺少 MAINTENANCE_COST_TABLE 条目`).toBeGreaterThan(0);
      expect(table[0], `${type} 维护表首项应等于 baseMaintenanceCost`).toBe(cfg.baseMaintenanceCost);
      expect(computeMaintenance(type, 1), `${type} Lv1 月维护应等于 baseMaintenanceCost × 月度折算`).toBe(
        Math.round(cfg.baseMaintenanceCost * MAINTENANCE_MONTHLY_SCALE),
      );
    }
  });

  it('文案「维护约 N 灵石起」= 实际 Lv1 月维护；收维护费的建筑必须写明', () => {
    for (const type of BUILDING_TYPES) {
      const cfg = BUILDING_CONFIGS[type];
      const match = cfg.description.match(/维护约\s*(\d+)\s*灵石起/);
      if (cfg.baseMaintenanceCost > 0) {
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
