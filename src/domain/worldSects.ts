import type { GameDate } from '@/domain/reform/types';
import type { OtherSect, SectLevel, SectRelation } from '@/types/game';
import type { TournamentResult } from '@/types/tournament';
import type { TreatyProposal } from '@/types/treaty';
import type { WorldSect, WorldSectPopulation, WorldState } from '@/types/region';
import { generateOtherSects } from '@/utils/worldGenerator';

/** 遣使修好：每年一次，耗 20 灵石，好感 +8。 */
export const ENVOY_COST = 20;
export const ENVOY_FAVOR = 8;
/** 宗门契约的好感门槛。 */
export const SECT_PACT_MIN_FAVOR = 45;
export const SECT_EXCHANGE_MIN_FAVOR = 65;

/** 好感（0-100）→ 关系档位：与旧外交档位同名，但唯一驱动量是好感。 */
export function relationFromFavorability(favor: number): SectRelation {
  if (favor >= 80) return 'ally';
  if (favor >= 60) return 'friendly';
  if (favor >= 35) return 'neutral';
  if (favor >= 18) return 'wary';
  return 'hostile';
}

/** 把宗门关系档位折算成契约履约用的数值态度（与外部势力 -100..100 同量纲）。 */
export function sectRelationNumeric(sect: WorldSect): number {
  if (sect.relation === 'hostile') return -40;
  if (sect.relation === 'wary') return -15;
  if (sect.relation === 'ally') return 40;
  if (sect.relation === 'friendly') return 20;
  return 0;
}

/** 他宗门人按年龄带拆成人口金字塔摘要（幼/青/壮/晚），与宗门总人口同口径。 */
export function sectPopulationPyramid(total: number): WorldSectPopulation {
  const count = Math.max(0, Math.floor(total));
  const child = Math.floor(count * 0.12);
  const youth = Math.floor(count * 0.3);
  const elder = Math.floor(count * 0.15);
  return { child, youth, adult: Math.max(0, count - child - youth - elder), elder };
}

/** 由门人规模、战力与宗门等级综合折算实力（0-100），供档案展示与大比说明。 */
export function sectStrengthScore(base: Pick<OtherSect, 'combatPower' | 'discipleCount' | 'level'>): number {
  const levelBonus: Record<SectLevel, number> = { founding: 0, known: 8, famous: 16, dominant: 24, eternal: 32 };
  const power = Math.log10(Math.max(10, base.combatPower)) * 16;
  const scale = Math.min(30, base.discipleCount / 25);
  return Math.max(5, Math.min(100, Math.round(power + scale + (levelBonus[base.level] ?? 0))));
}

/** 把旧版天下宗门（或任意来源）规整成 worldState 的 WorldSect：只保留现行字段，旧外交死字段一律不入册。 */
export function toWorldSect(raw: OtherSect, overrides: Partial<WorldSect> = {}): WorldSect {
  const favor = clampFavor(raw.favorability);
  const base: WorldSect = {
    id: raw.id,
    name: raw.name,
    level: raw.level,
    alignment: raw.alignment,
    relation: relationFromFavorability(favor),
    combatPower: raw.combatPower,
    discipleCount: raw.discipleCount,
    distance: raw.distance,
    specialty: raw.specialty,
    description: raw.description,
    favorability: favor,
    ...(raw.image ? { image: raw.image } : {}),
    population: sectPopulationPyramid(raw.discipleCount),
    strength: sectStrengthScore(raw),
    lastEnvoysYear: null,
    encounters: { tournaments: 0, lossesToSect: 0 },
    treatyIds: [],
    ...overrides,
  };
  // 关系档位永远由好感派生，禁止外部覆写造成「好感 50 却敌对」的口径分裂。
  return { ...base, relation: relationFromFavorability(base.favorability) };
}

function clampFavor(value: unknown): number {
  return Math.max(0, Math.min(100, typeof value === 'number' && Number.isFinite(value) ? value : 50));
}

/** 生成天下宗门名册（新局 8 家）：沿用旧生成器，但补齐人口金字塔、实力与往来字段。 */
export function generateWorldSects(count = 8, playerLevel: SectLevel = 'founding'): WorldSect[] {
  return generateOtherSects(count, playerLevel).map(sect => toWorldSect(sect));
}

/** 读档规整：优先读 worldState.sects；旧档从顶层 otherSects 迁移；都没有则按新局生成。 */
export function normalizeWorldSects(rawSects: unknown, legacySects?: unknown): WorldSect[] {
  if (Array.isArray(rawSects) && rawSects.length > 0) {
    return rawSects
      .filter((item): item is OtherSect => !!item && typeof item === 'object' && typeof (item as OtherSect).id === 'string' && typeof (item as OtherSect).name === 'string')
      .map(item => {
        const existing = item as Partial<WorldSect>;
        return toWorldSect(item, {
          favorability: clampFavor(existing.favorability ?? item.favorability),
          population: existing.population ?? sectPopulationPyramid(item.discipleCount ?? 0),
          strength: typeof existing.strength === 'number' ? existing.strength : sectStrengthScore(item),
          lastEnvoysYear: existing.lastEnvoysYear ?? null,
          encounters: existing.encounters ?? { tournaments: 0, lossesToSect: 0 },
          treatyIds: Array.isArray(existing.treatyIds) ? existing.treatyIds : [],
        });
      });
  }
  if (Array.isArray(legacySects) && legacySects.length > 0) {
    return legacySects
      .filter((item): item is OtherSect => !!item && typeof item === 'object' && typeof (item as OtherSect).id === 'string' && typeof (item as OtherSect).name === 'string')
      .map(item => toWorldSect(item));
  }
  return generateWorldSects(8, 'founding');
}

/** 好感变动并同步关系档位与关系日志；找不到宗门返回 null。 */
export function improveSectRelation(
  world: WorldState,
  sectId: string,
  delta: number,
  reason: string,
  date: GameDate,
): { world: WorldState; sect: WorldSect } | null {
  const sects = world.sects ?? [];
  const target = sects.find(sect => sect.id === sectId);
  if (!target) return null;
  const favor = Math.max(0, Math.min(100, target.favorability + delta));
  const updated: WorldSect = { ...target, favorability: favor, relation: relationFromFavorability(favor) };
  const log = {
    id: `sect-rel:${sectId}:${date.year}-${date.month}:${world.relationLog.length}`,
    date, powerId: sectId, delta, reason,
  };
  return {
    world: {
      ...world,
      sects: sects.map(sect => (sect.id === sectId ? updated : sect)),
      relationLog: [...world.relationLog, log],
    },
    sect: updated,
  };
}

/** 遣使修好纯规则：校验存在与年度冷却，好感 +8 并记年。 */
export function applyEnvoy(world: WorldState, sectId: string, date: GameDate): { ok: boolean; reason: string; world: WorldState } {
  const sect = (world.sects ?? []).find(item => item.id === sectId);
  if (!sect) return { ok: false, reason: '宗门不存在', world };
  if (sect.lastEnvoysYear === date.year) return { ok: false, reason: '今年已遣使修好，明年再往', world };
  if (sect.favorability >= 100) return { ok: false, reason: `${sect.name}与本宗交好已至顶点`, world };
  const result = improveSectRelation(world, sectId, ENVOY_FAVOR, `遣使修好：携礼往访${sect.name}`, date);
  if (!result) return { ok: false, reason: '宗门不存在', world };
  const nextSects = (result.world.sects ?? []).map(item => (item.id === sectId ? { ...item, lastEnvoysYear: date.year } : item));
  return {
    ok: true,
    reason: `遣使往${sect.name}修好：好感 +${ENVOY_FAVOR}（今 ${Math.round(result.sect.favorability)}）`,
    world: { ...result.world, sects: nextSects },
  };
}

/**
 * 宗门大比的外交后果：本宗登台/夺魁提升参赛宗门好感；同时记下交手次数与败给本宗的场次。
 * 未入三甲时不给好感，也不扣好感——大比仍是荣誉场，而不是惩罚。
 */
export function applyTournamentDiplomacy(world: WorldState, result: Pick<TournamentResult, 'ourRank' | 'topThree' | 'matches'>, date: GameDate): WorldState {
  const sects = world.sects ?? [];
  if (!sects.length) return world;
  const participants = new Set<string>();
  for (const podium of result.topThree) {
    if (!podium.isOurs && podium.sectName && podium.sectName !== '本宗') participants.add(podium.sectName);
  }
  for (const match of result.matches) {
    if (match.opponentSectName) participants.add(match.opponentSectName);
  }
  const beaten = new Set(result.matches.filter(match => match.ourWin).map(match => match.opponentSectName));
  if (!sects.some(sect => participants.has(sect.name))) return world;
  const favorDelta = result.ourRank === 1 ? 5 : result.ourRank >= 2 && result.ourRank <= 3 ? 3 : 0;
  const reason = result.ourRank === 1
    ? `宗门大比夺魁：以武会友，${date.year}年`
    : result.ourRank > 0
      ? `宗门大比登台（第${result.ourRank}名）：切磋留名，${date.year}年`
      : `宗门大比切磋（本宗未入三甲）：${date.year}年`;
  let next: WorldState = world;
  const updatedSects = sects.map(sect => {
    if (!participants.has(sect.name)) return sect;
    const encounters = {
      tournaments: (sect.encounters?.tournaments ?? 0) + 1,
      lossesToSect: (sect.encounters?.lossesToSect ?? 0) + (beaten.has(sect.name) ? 1 : 0),
      lastYear: date.year,
    };
    if (favorDelta === 0) return { ...sect, encounters };
    const favor = Math.max(0, Math.min(100, sect.favorability + favorDelta));
    return { ...sect, encounters, favorability: favor, relation: relationFromFavorability(favor) };
  });
  next = { ...next, sects: updatedSects };
  if (favorDelta !== 0) {
    const logs = updatedSects
      .filter(sect => participants.has(sect.name))
      .map((sect, index) => ({
        id: `sect-rel:${sect.id}:${date.year}-${date.month}:tournament:${world.relationLog.length + index}`,
        date, powerId: sect.id, delta: favorDelta, reason,
      }));
    next = { ...next, relationLog: [...next.relationLog, ...logs] };
  }
  return next;
}

/** 与一家天下宗门可谈的契约提案（好感门槛在签约时校验）。 */
export function sectProposalCatalog(sect: WorldSect): TreatyProposal[] {
  const regionId = `sect:${sect.id}`;
  return [
    {
      id: `proposal:sect-pact:${sect.id}`, powerId: sect.id, regionId,
      terms: [{
        id: 'sect_non_aggression', kind: 'non_aggression',
        obligation: '每年薄礼往来，约束门下不起边衅',
        benefit: '边境互不侵犯，安全感提升',
        resourceEffect: { resourceId: 'spiritStones', amount: -4 },
        securityEffect: 8,
      }],
      upfrontCost: [{ resourceId: 'spiritStones', amount: 20 }],
      durationMonths: 24,
      rationale: `与${sect.name}互不侵犯：每年薄礼往来，换边境安宁`,
    },
    {
      id: `proposal:sect-exchange:${sect.id}`, powerId: sect.id, regionId,
      terms: [{
        id: 'sect_exchange', kind: 'supply',
        obligation: '每年选送弟子往对方山门切磋请益',
        benefit: `${sect.specialty}见闻共享，弟子慕名来投`,
        resourceEffect: { resourceId: 'spiritStones', amount: 6 },
        securityEffect: 5,
      }],
      upfrontCost: [{ resourceId: 'spiritStones', amount: 30 }],
      durationMonths: 24,
      rationale: `与${sect.name}互通门人：切磋请益，对方回赠束脩并常有弟子来投`,
    },
  ];
}

/** 宗门契约的最低好感门槛。 */
export function sectProposalMinFavor(proposalId: string): number {
  return proposalId.startsWith('proposal:sect-exchange:') ? SECT_EXCHANGE_MIN_FAVOR : SECT_PACT_MIN_FAVOR;
}

/** 签约前校验：敌对宗门拒谈，好感不足不能谈对应契约。 */
export function validateSectProposal(sect: WorldSect, proposal: TreatyProposal): { ok: boolean; reason?: string } {
  if (sect.relation === 'hostile') return { ok: false, reason: `${sect.name}视本宗为敌，暂拒契约` };
  const minFavor = sectProposalMinFavor(proposal.id);
  if (sect.favorability < minFavor) {
    return { ok: false, reason: `${sect.name}好感不足（需 ${minFavor}，现 ${Math.round(sect.favorability)}）` };
  }
  return { ok: true };
}

/**
 * 年度迁入：同盟/友好宗门每年开春会有人慕名投奔（按门人规模折算）。
 * 与年度人口更替共用同一批普通人口组，走挂机自动排班。
 */
export function sectYearlyMigrants(world: WorldState): { sectId: string; name: string; count: number }[] {
  return (world.sects ?? [])
    .filter(sect => sect.relation === 'ally' || sect.relation === 'friendly')
    .map(sect => ({ sectId: sect.id, name: sect.name, count: 1 + Math.floor(sect.discipleCount * 0.02) }));
}
