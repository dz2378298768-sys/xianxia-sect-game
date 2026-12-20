import { describe, expect, it } from 'vitest';
import {
  ENVOY_FAVOR,
  SECT_EXCHANGE_MIN_FAVOR,
  SECT_PACT_MIN_FAVOR,
  applyEnvoy,
  applyTournamentDiplomacy,
  generateWorldSects,
  improveSectRelation,
  normalizeWorldSects,
  relationFromFavorability,
  sectPopulationPyramid,
  sectProposalCatalog,
  sectProposalMinFavor,
  sectStrengthScore,
  sectYearlyMigrants,
  toWorldSect,
  validateSectProposal,
} from '@/domain/worldSects';
import type { WorldSect, WorldState } from '@/types/region';
import { createEmptyWorld, defaultPowers, defaultRegions } from '@/types/region';
import { generateOtherSects } from '@/utils/worldGenerator';

function sect(over: Partial<WorldSect> = {}): WorldSect {
  const base = toWorldSect({
    id: 's1', name: '青云宗', level: 'known', alignment: 'righteous', relation: 'neutral',
    combatPower: 500, discipleCount: 40, distance: 300, specialty: '剑修', description: '', favorability: 50,
  });
  const merged = { ...base, ...over };
  return {
    ...merged,
    population: over.population ?? sectPopulationPyramid(merged.discipleCount),
    relation: relationFromFavorability(merged.favorability),
  };
}

function worldWith(sects: WorldSect[]): WorldState {
  return {
    ...createEmptyWorld(),
    regions: defaultRegions(),
    powers: defaultPowers(),
    tradeRoutes: [],
    sects,
  };
}

describe('天下宗门 · 好感唯一驱动关系', () => {
  it('好感阈值映射到关系档位', () => {
    expect(relationFromFavorability(100)).toBe('ally');
    expect(relationFromFavorability(80)).toBe('ally');
    expect(relationFromFavorability(79)).toBe('friendly');
    expect(relationFromFavorability(60)).toBe('friendly');
    expect(relationFromFavorability(59)).toBe('neutral');
    expect(relationFromFavorability(35)).toBe('neutral');
    expect(relationFromFavorability(34)).toBe('wary');
    expect(relationFromFavorability(18)).toBe('wary');
    expect(relationFromFavorability(17)).toBe('hostile');
    expect(relationFromFavorability(0)).toBe('hostile');
  });

  it('toWorldSect 只保留现行字段并强制由好感派生关系', () => {
    const raw = {
      id: 'a', name: '血月教', level: 'famous' as const, alignment: 'demonic' as const, relation: 'ally' as const,
      combatPower: 8000, discipleCount: 120, distance: 900, specialty: '阵法传承', description: '魔道',
      favorability: 20, diplomaticStatus: 'vassal' as const, tradeActive: true, tradeInvestment: 999,
      baseFavorability: 10, karmaFavorApplied: -20, truceUntilYear: 5,
    };
    const converted = toWorldSect(raw);
    expect(converted.favorability).toBe(20);
    expect(converted.relation).toBe('wary');
    expect((converted as unknown as Record<string, unknown>).diplomaticStatus).toBeUndefined();
    expect((converted as unknown as Record<string, unknown>).tradeInvestment).toBeUndefined();
    expect(converted.treatyIds).toEqual([]);
    expect(converted.encounters).toEqual({ tournaments: 0, lossesToSect: 0 });
    expect(converted.lastEnvoysYear).toBeNull();
  });

  it('人口金字塔与实力摘要自洽', () => {
    const pyramid = sectPopulationPyramid(100);
    expect(pyramid).toEqual({ child: 12, youth: 30, adult: 43, elder: 15 });
    expect(pyramid.child + pyramid.youth + pyramid.adult + pyramid.elder).toBe(100);
    expect(sectStrengthScore({ combatPower: 500, discipleCount: 40, level: 'known' })).toBeGreaterThanOrEqual(5);
    expect(sectStrengthScore({ combatPower: 500, discipleCount: 40, level: 'known' })).toBeLessThanOrEqual(100);
    expect(sectStrengthScore({ combatPower: 999999, discipleCount: 99999, level: 'eternal' })).toBe(100);
  });

  it('新局生成八家宗门，字段完整且皆为中立', () => {
    const sects = generateWorldSects(8, 'founding');
    expect(sects).toHaveLength(8);
    for (const item of sects) {
      expect(item.relation).toBe(relationFromFavorability(item.favorability));
      expect(item.population.child + item.population.youth + item.population.adult + item.population.elder).toBe(item.discipleCount);
      expect(item.treatyIds).toEqual([]);
      expect(item.lastEnvoysYear).toBeNull();
      expect(item.combatPower).toBeGreaterThan(0);
    }
  });

  it('读档规整：优先 worldState.sects，其次迁移旧 otherSects，都无则生成八家', () => {
    const existing = [sect({ id: 'keep', name: '旧识宗', favorability: 90 })];
    expect(normalizeWorldSects(existing, undefined).map(s => s.id)).toEqual(['keep']);
    expect(normalizeWorldSects(existing, undefined)[0].relation).toBe('ally');
    const legacy = generateOtherSects(2, 'founding');
    const migrated = normalizeWorldSects(undefined, legacy);
    expect(migrated.map(s => s.name)).toEqual(legacy.map(s => s.name));
    expect(normalizeWorldSects(undefined, undefined)).toHaveLength(8);
    // 世界状态里存了坏数据时不会崩
    expect(normalizeWorldSects([{ id: 1 }, null, { id: 'ok', name: '法宗' }] as unknown, undefined)).toHaveLength(1);
  });

  it('关系变动会同步档位、写关系日志，并钳制在 0-100', () => {
    const world = worldWith([sect({ id: 'a', name: '甲宗', favorability: 50 })]);
    const up = improveSectRelation(world, 'a', 35, '测试赠礼', { year: 1, month: 2 })!;
    expect(up.sect.favorability).toBe(85);
    expect(up.sect.relation).toBe('ally');
    expect(up.world.relationLog).toHaveLength(1);
    expect(up.world.relationLog[0]).toMatchObject({ powerId: 'a', delta: 35, reason: '测试赠礼', date: { year: 1, month: 2 } });
    const capped = improveSectRelation(world, 'a', 999, '超额', { year: 1, month: 3 })!;
    expect(capped.sect.favorability).toBe(100);
    const floored = improveSectRelation(world, 'a', -999, '触底', { year: 1, month: 3 })!;
    expect(floored.sect.favorability).toBe(0);
    expect(floored.sect.relation).toBe('hostile');
    expect(improveSectRelation(world, 'missing', 10, '无此宗', { year: 1, month: 1 })).toBeNull();
  });
});

describe('遣使修好', () => {
  it('每年一次：好感 +8 并记年，同年再来被拒，跨年可再遣使', () => {
    const world = worldWith([sect({ id: 'a', name: '甲宗', favorability: 40 })]);
    const first = applyEnvoy(world, 'a', { year: 2, month: 3 });
    expect(first.ok).toBe(true);
    const updated = first.world.sects![0];
    expect(updated.favorability).toBe(40 + ENVOY_FAVOR);
    expect(updated.lastEnvoysYear).toBe(2);
    const again = applyEnvoy(first.world, 'a', { year: 2, month: 9 });
    expect(again.ok).toBe(false);
    expect(again.reason).toContain('今年已遣使');
    const nextYear = applyEnvoy(first.world, 'a', { year: 3, month: 1 });
    expect(nextYear.ok).toBe(true);
    expect(nextYear.world.sects![0].favorability).toBe(40 + ENVOY_FAVOR * 2);
  });

  it('满好感或宗门不存在时遣使无效', () => {
    const maxed = worldWith([sect({ id: 'a', favorability: 100 })]);
    expect(applyEnvoy(maxed, 'a', { year: 1, month: 1 }).ok).toBe(false);
    expect(applyEnvoy(maxed, 'none', { year: 1, month: 1 }).ok).toBe(false);
  });
});

describe('宗门大比的外交后果', () => {
  const matches = (opponentSectName: string, ourWin: boolean) => ({
    ourName: '我', opponentName: '敌', opponentSectName, ourPower: 100, opponentPower: 90, ourWin, round: 1,
  });

  it('夺魁：参赛宗门好感 +5，记录交手与败绩', () => {
    const world = worldWith([
      sect({ id: 'a', name: '甲宗', favorability: 50 }),
      sect({ id: 'b', name: '乙宗', favorability: 90 }),
      sect({ id: 'c', name: '丙宗', favorability: 50 }),
    ]);
    const next = applyTournamentDiplomacy(world, {
      ourRank: 1,
      topThree: [{ name: '我', sectName: '本宗', isOurs: true }, { name: '甲弟子', sectName: '甲宗', isOurs: false }],
      matches: [matches('甲宗', true), matches('乙宗', false)],
    }, { year: 3, month: 1 });
    const [a, b, c] = next.sects!;
    // 甲宗进三甲且败给本宗，乙宗败给本宗，好感封顶 100
    expect(a.favorability).toBe(55);
    expect(a.encounters).toEqual({ tournaments: 1, lossesToSect: 1, lastYear: 3 });
    expect(b.favorability).toBe(95);
    expect(b.encounters).toEqual({ tournaments: 1, lossesToSect: 0, lastYear: 3 });
    // 丙宗未参赛：既不涨好感也不记交手
    expect(c.favorability).toBe(50);
    expect(c.encounters).toEqual({ tournaments: 0, lossesToSect: 0 });
    expect(next.relationLog.filter(log => log.delta === 5)).toHaveLength(2);
  });

  it('亚军/季军 +3；未入三甲不涨不扣但记交手', () => {
    const world = worldWith([sect({ id: 'a', name: '甲宗', favorability: 50 })]);
    const runnerUp = applyTournamentDiplomacy(world, {
      ourRank: 2,
      topThree: [],
      matches: [matches('甲宗', true)],
    }, { year: 1, month: 7 });
    expect(runnerUp.sects![0].favorability).toBe(53);
    const outOfPodium = applyTournamentDiplomacy(world, {
      ourRank: 4,
      topThree: [],
      matches: [matches('甲宗', false)],
    }, { year: 1, month: 7 });
    expect(outOfPodium.sects![0].favorability).toBe(50);
    expect(outOfPodium.sects![0].encounters).toEqual({ tournaments: 1, lossesToSect: 0, lastYear: 1 });
    // 无人参赛（只有本宗）时原样返回
    const solo = applyTournamentDiplomacy(world, { ourRank: 1, topThree: [], matches: [] }, { year: 1, month: 1 });
    expect(solo.sects).toBe(world.sects);
  });
});

describe('宗门契约：好感门槛', () => {
  it('提案目录：互不侵犯与互通门人，好感门槛不同', () => {
    const proposals = sectProposalCatalog(sect({ id: 'a', name: '甲宗' }));
    expect(proposals.map(p => p.powerId)).toEqual(['a', 'a']);
    expect(proposals[0].id).toBe('proposal:sect-pact:a');
    expect(proposals[1].id).toBe('proposal:sect-exchange:a');
    expect(sectProposalMinFavor(proposals[0].id)).toBe(SECT_PACT_MIN_FAVOR);
    expect(sectProposalMinFavor(proposals[1].id)).toBe(SECT_EXCHANGE_MIN_FAVOR);
    // 契约条款是真实资源效果：签约费与年度资源流
    expect(proposals[0].upfrontCost[0]).toMatchObject({ resourceId: 'spiritStones', amount: 20 });
    expect(proposals[1].upfrontCost[0]).toMatchObject({ resourceId: 'spiritStones', amount: 30 });
    expect(proposals[1].terms[0].resourceEffect).toEqual({ resourceId: 'spiritStones', amount: 6 });
  });

  it('敌对拒谈，好感不足不能谈对应档位，达标后可签', () => {
    const hostile = sect({ favorability: 10, relation: 'hostile' });
    const proposals = sectProposalCatalog(hostile);
    expect(validateSectProposal(hostile, proposals[0]).ok).toBe(false);
    const low = sect({ favorability: 44 });
    expect(validateSectProposal(low, proposals[0]).ok).toBe(false);
    const mid = sect({ favorability: 50 });
    expect(validateSectProposal(mid, proposals[0]).ok).toBe(true);
    expect(validateSectProposal(mid, proposals[1]).ok).toBe(false);
    const high = sect({ favorability: 70 });
    expect(validateSectProposal(high, proposals[0]).ok).toBe(true);
    expect(validateSectProposal(high, proposals[1]).ok).toBe(true);
  });
});

describe('年度迁入：交好宗门慕名来投', () => {
  it('只有盟友/友好宗门迁入，数量按门人规模折算', () => {
    const world = worldWith([
      sect({ id: 'a', name: '甲宗', favorability: 85, discipleCount: 100 }),
      sect({ id: 'b', name: '乙宗', favorability: 62, discipleCount: 50 }),
      sect({ id: 'c', name: '丙宗', favorability: 35, discipleCount: 500 }),
      sect({ id: 'd', name: '丁宗', favorability: 10, discipleCount: 500 }),
    ]);
    const migrants = sectYearlyMigrants(world);
    expect(migrants).toEqual([
      { sectId: 'a', name: '甲宗', count: 1 + Math.floor(100 * 0.02) },
      { sectId: 'b', name: '乙宗', count: 1 + Math.floor(50 * 0.02) },
    ]);
  });
});
