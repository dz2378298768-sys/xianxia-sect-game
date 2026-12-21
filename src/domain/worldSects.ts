import type { GameDate } from '@/domain/reform/types';
import type { OtherSect, SectLevel, SectRelation } from '@/types/game';
import type { TournamentResult } from '@/types/tournament';
import type { TreatyProposal } from '@/types/treaty';
import type {
  SectEvent, SectPairRelation, SectPairStatus, WorldSect, WorldSectAnnualRecord, WorldSectPopulation, WorldState,
} from '@/types/region';
import { generateOtherSects } from '@/utils/worldGenerator';

/** 遣使修好：每年一次，耗 20 灵石，好感 +8。 */
export const ENVOY_COST = 20;
export const ENVOY_FAVOR = 8;
/** 宗门契约的好感门槛。 */
export const SECT_PACT_MIN_FAVOR = 45;
export const SECT_EXCHANGE_MIN_FAVOR = 65;
/** 玩家出面调停两宗交兵/对峙：耗 60 灵石，双方对彼此好感 +35。 */
export const SECT_MEDIATION_COST = 60;
export const SECT_MEDIATION_FAVOR = 35;
/** 两宗关系档位的中文名（档案、往来列表与调停提示共用）。 */
export const SECT_PAIR_STATUS_NAMES: Record<SectPairStatus, string> = {
  alliance: '同盟', friendly: '交好', neutral: '寻常', rivalry: '对峙', war: '交兵',
};
/** 天下宗门自行演化：每月最多两对宗门发生可感知互动，避免天下天天开战。 */
const SECT_PAIR_ACTION_THRESHOLD = 0.94;
const SECT_PAIR_MAX_ACTIONS = 2;
const SECT_MAX_DISCIPLES = 5000;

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
    supply: 50,
    previousPopulation: raw.discipleCount,
    previousStrength: sectStrengthScore(raw),
    chronicle: [],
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

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/** 与 worldBridge.seedRoll 同式的稳定伪随机：年月日 + 盐，不依赖 Math.random。 */
function sectRoll(date: GameDate, salt: number): number {
  const n = Math.sin(date.year * 131 + date.month * 17 + salt * 31) * 43758.5453;
  return n - Math.floor(n);
}

function pairKey(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

/** 两宗关系档位：由好感与停战年份派生，绝不单独存一个可漂移的状态字段。 */
export function sectPairStatus(pair: SectPairRelation | undefined, date: GameDate): SectPairStatus {
  if (!pair) return 'neutral';
  if (typeof pair.warUntilYear === 'number' && pair.warUntilYear >= date.year) return 'war';
  if (pair.favor >= 60) return 'alliance';
  if (pair.favor >= 25) return 'friendly';
  if (pair.favor <= -60) return 'war';
  if (pair.favor <= -25) return 'rivalry';
  return 'neutral';
}

/** 取一对宗门关系（无记录时按中立新建，但不写回世界状态）。 */
export function findSectPair(world: WorldState, aId: string, bId: string): SectPairRelation {
  const key = pairKey(aId, bId);
  const found = (world.sectRelations ?? []).find(pair => pairKey(pair.a, pair.b) === key);
  if (found) return found;
  return aId < bId ? { a: aId, b: bId, favor: 0 } : { a: bId, b: aId, favor: 0 };
}

function upsertSectPair(relations: SectPairRelation[], pair: SectPairRelation): SectPairRelation[] {
  const key = pairKey(pair.a, pair.b);
  const index = relations.findIndex(item => pairKey(item.a, item.b) === key);
  if (index < 0) return [...relations, pair];
  const next = [...relations];
  next[index] = pair;
  return next;
}

/** 读档规整两两关系：丢弃无效宗门、同宗对与重复条目，排序 a/b 并钳制好感。 */
export function normalizeSectPairRelations(value: unknown, sects: WorldSect[]): SectPairRelation[] {
  if (!Array.isArray(value)) return [];
  const ids = new Set(sects.map(sect => sect.id));
  const byKey = new Map<string, SectPairRelation>();
  for (const raw of value) {
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as Partial<SectPairRelation>;
    if (typeof item.a !== 'string' || typeof item.b !== 'string' || item.a === item.b) continue;
    if (!ids.has(item.a) || !ids.has(item.b)) continue;
    const a = item.a < item.b ? item.a : item.b;
    const b = item.a < item.b ? item.b : item.a;
    const key = `${a}|${b}`;
    if (byKey.has(key)) continue;
    const pair: SectPairRelation = { a, b, favor: clamp(Number(item.favor) || 0, -100, 100) };
    if (typeof item.warUntilYear === 'number' && Number.isFinite(item.warUntilYear)) pair.warUntilYear = Math.floor(item.warUntilYear);
    if (typeof item.lastEventYear === 'number' && Number.isFinite(item.lastEventYear)) pair.lastEventYear = Math.floor(item.lastEventYear);
    if (typeof item.lastMediatedYear === 'number' && Number.isFinite(item.lastMediatedYear)) pair.lastMediatedYear = Math.floor(item.lastMediatedYear);
    if (item.lastEvent && typeof item.lastEvent.text === 'string' && typeof item.lastEvent.kind === 'string') {
      pair.lastEvent = {
        date: item.lastEvent.date ?? { year: 0, month: 0 },
        kind: item.lastEvent.kind as SectEvent['kind'],
        text: item.lastEvent.text,
      };
    }
    byKey.set(key, pair);
  }
  return [...byKey.values()];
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
          supply: typeof existing.supply === 'number' && Number.isFinite(existing.supply) ? clamp(Math.round(existing.supply), 5, 100) : 50,
          previousPopulation: typeof existing.previousPopulation === 'number' ? existing.previousPopulation : (item.discipleCount ?? 0),
          previousStrength: typeof existing.previousStrength === 'number' ? existing.previousStrength : sectStrengthScore(item),
          chronicle: Array.isArray(existing.chronicle) ? existing.chronicle.slice(-10) : [],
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

/**
 * 天下宗门月度自主演化：每家按供需微调门人与实力；两两关系按稳定种子推演贸易、结盟、对峙或交兵。
 * 每月最多两对宗门发生可感知互动，同一对每年最多一次；12 月为每家写年度纪要并产出天下年报。
 * 不依赖 Math.random，也不改动玩家与本宗的好感——那是遣使/契约/大比的专属因果链。
 */
export function advanceWorldSects(world: WorldState, date: GameDate): { world: WorldState; events: SectEvent[] } {
  const sects = world.sects ?? [];
  if (sects.length === 0) return { world, events: [] };

  const events: SectEvent[] = [];
  const notes = new Map<string, string[]>();
  let updated = sects.map((sect, index) => {
    const supply = clamp(
      Math.round((sect.supply ?? 50)
        + (sectRoll(date, index * 11 + 1) - 0.5) * 6
        - Math.max(0, (sect.discipleCount - 1200) / 400)),
      5, 100,
    );
    // 供需 50 时约 0.5%/月：小宗一年也能长出一两人，而非永远停在原地。
    const growthRate = (supply - 25) / 100 * 0.02;
    const rawDelta = sect.discipleCount * growthRate;
    const whole = Math.trunc(rawDelta);
    const fraction = Math.abs(rawDelta - whole);
    const delta = whole + (sectRoll(date, index * 11 + 2) < fraction ? (rawDelta >= 0 ? 1 : -1) : 0);
    const discipleCount = clamp(Math.max(1, sect.discipleCount + delta), 1, SECT_MAX_DISCIPLES);
    const target = sectStrengthScore({ ...sect, discipleCount });
    const strength = clamp(
      Math.round(sect.strength + (target - sect.strength) * 0.08 + (sectRoll(date, index * 11 + 3) - 0.5) * 1.5),
      5, 100,
    );
    const combatPower = Math.max(10, Math.round(sect.combatPower * (1 + growthRate * 0.4)));
    return {
      ...sect,
      supply,
      discipleCount,
      population: sectPopulationPyramid(discipleCount),
      strength,
      combatPower,
      previousPopulation: sect.discipleCount,
      previousStrength: sect.strength,
    };
  });

  let relations = normalizeSectPairRelations(world.sectRelations, updated);
  const pairs: { a: WorldSect; b: WorldSect; index: number }[] = [];
  for (let i = 0; i < updated.length; i++) {
    for (let j = i + 1; j < updated.length; j++) pairs.push({ a: updated[i], b: updated[j], index: pairs.length });
  }
  const candidates = pairs
    .map(pair => ({ pair, score: sectRoll(date, 1000 + pair.index * 13) }))
    .filter(candidate => candidate.score >= SECT_PAIR_ACTION_THRESHOLD)
    .sort((x, y) => y.score - x.score)
    .slice(0, SECT_PAIR_MAX_ACTIONS);

  for (const { pair } of candidates) {
    const { a, b } = pair;
    let rel = findSectPair({ ...world, sectRelations: relations }, a.id, b.id);
    if (rel.lastEventYear === date.year) continue;

    // 停战年份已过：自动罢兵并回升一点关系，其余互动留到明年，避免刚停战又开打。
    if (typeof rel.warUntilYear === 'number' && rel.warUntilYear < date.year) {
      const text = `${a.name}与${b.name}罢兵息戈，边境暂安`;
      rel = {
        ...rel,
        favor: clamp(rel.favor + 15, -100, 100),
        warUntilYear: undefined,
        lastEventYear: date.year,
        lastEvent: { date, kind: 'truce', text },
      };
      relations = upsertSectPair(relations, rel);
      events.push({ id: `sect-pair:${pairKey(a.id, b.id)}:${date.year}-${date.month}`, date, kind: 'truce', text, sectIds: [a.id, b.id] });
      notes.set(a.id, [...(notes.get(a.id) ?? []), text]);
      notes.set(b.id, [...(notes.get(b.id) ?? []), text]);
      continue;
    }

    const status = sectPairStatus(rel, date);
    let kind: SectEvent['kind'];
    let text: string;
    let favorDelta: number;
    let supplyDelta = 0;
    let strengthDeltaA = 0;
    let strengthDeltaB = 0;
    let warUntilYear: number | undefined;
    if (status === 'war') {
      const aWins = a.strength + (sectRoll(date, 2000 + pair.index) - 0.5) * 8 > b.strength;
      const loser = aWins ? b : a;
      kind = 'conflict';
      text = `${a.name}与${b.name}交兵，${loser.name}受挫，两宗结怨更深`;
      favorDelta = -8;
      warUntilYear = date.year + 1;
      strengthDeltaA = aWins ? -2 : -4;
      strengthDeltaB = aWins ? -4 : -2;
    } else if (status === 'rivalry') {
      kind = 'drift';
      text = `${a.name}与${b.name}隔山对峙，互有戒心`;
      favorDelta = -2;
    } else if (status === 'alliance') {
      kind = 'alliance';
      text = `${a.name}与${b.name}结盟同修，互市互通`;
      favorDelta = 3;
      supplyDelta = 3;
    } else if (status === 'friendly') {
      kind = 'trade';
      text = `${a.name}与${b.name}互通有无，商旅往还`;
      favorDelta = 2;
      supplyDelta = 4;
    } else {
      favorDelta = a.alignment === b.alignment ? 1 : -1;
      kind = 'drift';
      text = favorDelta > 0 ? `${a.name}与${b.name}道途相近，往来渐密` : `${a.name}与${b.name}道不同，渐生龃龉`;
    }

    const favor = clamp(rel.favor + favorDelta, -100, 100);
    rel = {
      ...rel,
      favor,
      ...(warUntilYear !== undefined ? { warUntilYear } : {}),
      lastEventYear: date.year,
      lastEvent: { date, kind, text },
    };
    relations = upsertSectPair(relations, rel);
    events.push({ id: `sect-pair:${pairKey(a.id, b.id)}:${date.year}-${date.month}`, date, kind, text, sectIds: [a.id, b.id] });
    if (kind !== 'drift' && kind !== 'trade') {
      notes.set(a.id, [...(notes.get(a.id) ?? []), text]);
      notes.set(b.id, [...(notes.get(b.id) ?? []), text]);
    }
    if (supplyDelta !== 0 || strengthDeltaA !== 0 || strengthDeltaB !== 0) {
      updated = updated.map(item => {
        if (item.id === a.id) return { ...item, supply: clamp(item.supply + supplyDelta, 5, 100), strength: clamp(item.strength + strengthDeltaA, 5, 100) };
        if (item.id === b.id) return { ...item, supply: clamp(item.supply + supplyDelta, 5, 100), strength: clamp(item.strength + strengthDeltaB, 5, 100) };
        return item;
      });
    }
  }

  if (date.month === 12) {
    const notable = events.filter(event => event.kind === 'conflict' || event.kind === 'alliance' || event.kind === 'truce');
    const annualText = notable.length
      ? `今年天下：${notable.slice(0, 3).map(event => event.text).join('；')}。`
      : '今年天下无事，八宗各自修行。';
    events.push({ id: `sect-annual:${date.year}`, date, kind: 'annual', text: annualText, sectIds: updated.map(sect => sect.id) });
    updated = updated.map(sect => {
      const last = sect.chronicle?.[sect.chronicle.length - 1];
      const record: WorldSectAnnualRecord = {
        year: date.year,
        population: sect.discipleCount,
        populationDelta: sect.discipleCount - (last?.population ?? sect.previousPopulation ?? sect.discipleCount),
        strength: sect.strength,
        strengthDelta: sect.strength - (last?.strength ?? sect.previousStrength ?? sect.strength),
        supply: sect.supply,
        note: notes.get(sect.id)?.[0] ?? '太平',
      };
      return { ...sect, chronicle: [...(sect.chronicle ?? []), record].slice(-10) };
    });
  }

  return { world: { ...world, sects: updated, sectRelations: relations }, events };
}

/**
 * 玩家出面调停两宗交兵或对峙：耗 60 灵石（由 store 扣除），双方对彼此好感 +35，战事即日止息。
 * 只改宗门之间的关系，不碰玩家与任一宗门的好感——调停不是送礼。
 */
export function mediateSectConflict(
  world: WorldState,
  aId: string,
  bId: string,
  date: GameDate,
): { ok: boolean; reason: string; world: WorldState; pair?: SectPairRelation } {
  const sects = world.sects ?? [];
  const a = sects.find(sect => sect.id === aId);
  const b = sects.find(sect => sect.id === bId);
  if (!a || !b) return { ok: false, reason: '宗门不在名册中', world };
  if (a.id === b.id) return { ok: false, reason: '不可调停宗门自身', world };

  const relations = normalizeSectPairRelations(world.sectRelations, sects);
  const current = findSectPair({ ...world, sectRelations: relations }, aId, bId);
  if (current.lastMediatedYear === date.year) return { ok: false, reason: '今年已出面调停过这两宗', world };
  const wasAtWar = sectPairStatus(current, date) === 'war';
  if (!wasAtWar && sectPairStatus(current, date) !== 'rivalry' && current.favor >= 0) {
    return { ok: false, reason: `${a.name}与${b.name}并无嫌隙，无需调停`, world };
  }

  const favor = clamp(current.favor + SECT_MEDIATION_FAVOR, -100, 100);
  const text = wasAtWar
    ? `本宗出面调停，${a.name}与${b.name}罢兵；两宗互视由 ${Math.round(current.favor)} 升至 ${Math.round(favor)}`
    : `本宗出面调停，${a.name}与${b.name}对峙稍缓；两宗互视由 ${Math.round(current.favor)} 升至 ${Math.round(favor)}`;
  const pair: SectPairRelation = {
    ...current,
    favor,
    warUntilYear: undefined,
    lastEventYear: date.year,
    lastMediatedYear: date.year,
    lastEvent: { date, kind: 'mediation', text },
  };
  const logReason = `受本宗调停，与${wasAtWar ? '对方罢兵' : '对方缓和'}`;
  const logs = [a.id, b.id].map(id => ({
    id: `sect-rel:${id}:${date.year}-${date.month}:mediation:${world.relationLog.length}`,
    date, powerId: id, delta: 0, reason: logReason,
  }));
  return {
    ok: true,
    reason: text,
    world: {
      ...world,
      sectRelations: upsertSectPair(relations, pair),
      relationLog: [...world.relationLog, ...logs],
    },
    pair,
  };
}
