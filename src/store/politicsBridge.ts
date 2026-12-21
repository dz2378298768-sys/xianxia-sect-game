import type { GameDate, ReformOrganizationState } from '@/domain/reform/types';
import type { Faction, FactionState, PoliticalIncident } from '@/types/faction';
import type { PoliticalState } from '@/types/politics';
import type { EnqueueEventInput } from '@/domain/monthlyEvents';
import {
  buildFactionStanding, computeFactionRelations, generateFactionDemands,
  computeFactionInfluence,
} from '@/domain/factionPolitics';
import { generatePoliticalIncidents, incidentToLedgerEvent } from '@/domain/politicalIncidents';
import { dampenPoliticalIncidents } from '@/domain/specialBuildings';
import { evaluateSuccessionSupport } from '@/domain/succession';
import {
  createEmptyPoliticalState, normalizePoliticalState, expireAuthorizations,
} from '@/domain/legislation';

/**
 * 派系政治桥接（批次 C）：从 reform 事实层派生派系与议事席位，
 * 月结产出政治事件（进入事件账本），继任评估与换届法延续。
 * 纯派生 + 规整，不读写 store；具名角色不足时无派系，系统照常运行。
 */

const STANCES: Faction['stance'][] = ['traditional', 'reform', 'martial', 'scholarly', 'mercantile'];
const STANCE_NAME: Record<Faction['stance'], string> = {
  traditional: '守成派', reform: '革新派', martial: '武修派', scholarly: '丹学派', mercantile: '营商派',
};

/** 稳定哈希：同一角色 id 总是归入同一派系，避免成员增减导致全体漂移。 */
function stableIndex(id: string, mod: number): number {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return h % mod;
}

const COUNCIL_POSITIONS = ['sect_master', 'acting_sect_master', 'elder', 'hall_master'];

/**
 * 单个角色的立场判定：属性硬倾向 > 性格/志向/背景软倾向 > 稳定哈希兜底。
 *
 * - 属性阈值沿用原口径（武修重体魄、丹学重悟性、营商重工巧、守成重忠诚），
 *   保证老档角色（无 politicalBias）行为不变。
 * - 有多个属性同时越线时，取 bias 更高者；无属性越线但有 bias 时，取 bias 最高者。
 * - 都没有才用稳定哈希，避免成员增减导致全体漂移。
 */
const HARD_PRIORITY: Faction['stance'][] = ['martial', 'scholarly', 'mercantile', 'traditional'];
const tieBreak = (a: Faction['stance'], b: Faction['stance']) =>
  HARD_PRIORITY.indexOf(a) - HARD_PRIORITY.indexOf(b);

export function resolveStance(c: ReformOrganizationState['characters'][string]): Faction['stance'] {
  const hard = HARD_PRIORITY.filter(stance => {
    if (stance === 'martial') return c.attributes.physique >= 70;
    if (stance === 'scholarly') return c.attributes.comprehension >= 70;
    if (stance === 'mercantile') return c.attributes.craft >= 70;
    return c.attributes.loyalty >= 75;
  });
  const bias = c.politicalBias ?? {};
  const score = (stance: Faction['stance']) => bias[stance] ?? 0;
  if (hard.length > 0) {
    // 同分时用原优先级打破，保证无 bias 老档与改动前完全一致。
    return [...hard].sort((a, b) => score(b) - score(a) || tieBreak(a, b))[0];
  }
  const soft = STANCES.filter(stance => (bias[stance] ?? 0) > 0);
  if (soft.length > 0) {
    return [...soft].sort((a, b) => score(b) - score(a) || tieBreak(a, b))[0];
  }
  return STANCES[stableIndex(c.id, STANCES.length)];
}

/** 从组织角色派生派系：按角色特质分流，至少 2 名成员才成派。 */
export function deriveFactions(state: ReformOrganizationState, date: GameDate): Faction[] {
  const active = Object.values(state.characters).filter(c => c.status === 'active');
  if (active.length < 2) return [];
  const buckets = new Map<Faction['stance'], string[]>();
  for (const c of active) {
    const stance = resolveStance(c);
    const list = buckets.get(stance) ?? [];
    list.push(c.id);
    buckets.set(stance, list);
  }
  const factions: Faction[] = [];
  for (const [stance, members] of buckets) {
    if (members.length < 2) continue;
    const faction: Faction = {
      id: `faction:${stance}`, name: STANCE_NAME[stance], doctrineTags: [stance],
      memberIds: [...members].sort(), influence: 0, satisfaction: 55,
      demands: [], stance,
    };
    faction.demands = generateFactionDemands({ faction, state, date });
    factions.push(faction);
  }
  return factions.sort((a, b) => a.id.localeCompare(b.id));
}

export function createEmptyFactionState(): FactionState {
  return { factions: [], incidents: [], appointmentLog: [] };
}

export function validFactionState(value: unknown): value is FactionState {
  if (!value || typeof value !== 'object') return false;
  const f = value as FactionState;
  return Array.isArray(f.factions) && Array.isArray(f.incidents) && Array.isArray(f.appointmentLog);
}

export function normalizeFactionState(value: unknown): FactionState {
  if (!validFactionState(value)) return createEmptyFactionState();
  return {
    factions: value.factions.filter(f => !!f && typeof f.id === 'string' && Array.isArray(f.memberIds)),
    incidents: value.incidents.filter(i => !!i && typeof i.id === 'string' && typeof i.cause === 'string'),
    appointmentLog: value.appointmentLog,
  };
}

/** 议事席位：章程规定的在任职位，一席一票。空缺不在名单中，缺席不算赞成。 */
export function deriveCouncilSeats(state: ReformOrganizationState, factions: Faction[]): PoliticalState['councilSeats'] {
  const factionByCharacter = new Map<string, string>();
  factions.forEach(f => f.memberIds.forEach(id => factionByCharacter.set(id, f.id)));
  return Object.values(state.positions)
    .filter(pos => !pos.endedAt && COUNCIL_POSITIONS.includes(pos.positionType))
    .map(pos => ({
      characterId: pos.characterId,
      positionType: pos.positionType,
      factionId: factionByCharacter.get(pos.characterId),
    }));
}

export interface PoliticalMonthInput {
  date: GameDate;
  organization: ReformOrganizationState;
  diplomacyPolicy?: 'isolation' | 'allies' | 'trade_first';
  world?: { tradeRoutes: Array<{ status: string }>; powers: Array<{ capabilities: string[]; relation: number }> };
  leaderAffinity?: Partial<Record<Faction['stance'], number>>;
  factionState: FactionState;
  political: PoliticalState;
  /** 成员贡献，键为 characterId。 */
  contributionByCharacter?: Record<string, number>;
  /** 招贤馆压制派系冲突的概率乘区（0~1；未建时缺省为 1，不影响既有行为）。 */
  conflictDampen?: number;
}

export interface PoliticalMonthResult {
  factionState: FactionState;
  political: PoliticalState;
  incidents: PoliticalIncident[];
  ledgerEvents: EnqueueEventInput[];
}

/** 月结政治推进：更新派系影响力/满意度、生成冲突事件、收敛授权、延长任命记录。 */
export function advancePoliticalMonth(input: PoliticalMonthInput): PoliticalMonthResult {
  const { date, organization } = input;
  // 1) 派生派系（权威来自组织事实层），再叠加外交政策产生的真实利益基础。
  const factions = deriveFactions(organization, date).map(faction => {
    const routeCount = input.world?.tradeRoutes.filter(route => route.status === 'active').length ?? 0;
    const friendlyTradePowers = input.world?.powers.filter(power => power.capabilities.includes('trade') && power.relation >= 20).length ?? 0;
    const policyAffinity = faction.stance === 'mercantile'
      ? (input.diplomacyPolicy === 'trade_first' ? 10 + Math.min(8, routeCount * 2) : input.diplomacyPolicy === 'allies' ? 3 + Math.min(4, friendlyTradePowers) : -2)
      : faction.stance === 'traditional'
        ? (input.diplomacyPolicy === 'isolation' ? 7 : input.diplomacyPolicy === 'trade_first' ? -3 : 0)
        : 0;
    return { ...faction, influence: policyAffinity };
  });
  // 议席是基于全派系名单的派生数据，只需算一次（每派系一次会造成 O(n²) 重复）。
  const seats = deriveCouncilSeats(organization, factions);
  const standings: Record<string, { satisfaction: number; influence: number; heldPositions: string[] }> = {};

  const updatedFactions = factions.map(faction => {
    const leaderAffinity = faction.stance === 'mercantile' ? (input.leaderAffinity?.mercantile ?? 0)
      : faction.stance === 'traditional' ? (input.leaderAffinity?.traditional ?? 0)
        : input.leaderAffinity?.[faction.stance] ?? 0;
    const influence = computeFactionInfluence({
      state: organization, faction, contributionByCharacter: input.contributionByCharacter,
      policyAffinity: faction.influence + leaderAffinity,
    });
    // 满意度：由诉求满足度与影响力认可组成；无议席且诉求落空会偏低。
    const hasSeat = seats.some(s => faction.memberIds.includes(s.characterId));
    const satisfied = hasSeat ? faction.demands.slice(0, 1).map(d => d.id) : [];
    const standing = buildFactionStanding({
      state: organization, faction, date, contributionByCharacter: input.contributionByCharacter,
      satisfiedDemandIds: satisfied,
    });
    // 未满足的岗位诉求在满意度上再体现，驱动冲突但不直接惩罚数值经济。
    if (!hasSeat) standing.satisfaction = Math.max(0, standing.satisfaction - 20);
    standings[faction.id] = { satisfaction: standing.satisfaction, influence: standing.influence, heldPositions: standing.heldPositions };
    return { ...faction, influence, satisfaction: standing.satisfaction };
  });

  // 2) 生成政治冲突（有原因/对象/结果），指纹去重避免读档重复。
  const seenCauses = input.factionState.incidents.map(i => i.cause);
  const hasMaster = !!(organization.leadership?.currentMasterCharacterId
    && organization.characters[organization.leadership.currentMasterCharacterId]);
  const rawIncidents = generatePoliticalIncidents({
    state: organization, factions: updatedFactions, standings, date, seenCauses, hasMaster,
  });
  // 招贤馆广开言路、及早化解：按确定性乘区筛掉一部分冲突，未建时乘区为 1 原样保留。
  const incidents = dampenPoliticalIncidents(rawIncidents, input.conflictDampen ?? 1);
  const mergedIncidents = [...input.factionState.incidents, ...incidents].slice(-50);
  const ledgerEvents: EnqueueEventInput[] = incidents.map(i => {
    const ev = incidentToLedgerEvent(i);
    return {
      id: ev.id, templateId: ev.templateId, date: ev.date,
      targetIds: ev.targetIds,
      // 事件账本用选项承载结果说明；处理记录由 incident 本身持久化。
      choices: [{ id: 'ack', label: '知悉', hint: ev.resolution }],
      fingerprint: `political:${i.cause}:${date.year}-${date.month}`,
    };
  });

  // 3) 授权按游戏日收敛；换届法由 activeDecree 保证延续（不主动废止）。
  const politicalBeforeTick: PoliticalState = {
    ...input.political,
    councilSeats: deriveCouncilSeats(organization, updatedFactions),
  };
  const activeProposal = politicalBeforeTick.diplomacyProposal;
  const politicalWithCurrentSupport: PoliticalState = activeProposal?.status === 'debating'
    ? {
      ...politicalBeforeTick,
      diplomacyProposal: {
        ...activeProposal,
        supportScore: Math.max(0, Math.min(100, updatedFactions
          .filter(f => f.stance === (activeProposal.target === 'isolation' ? 'traditional' : 'mercantile'))
          .reduce((sum, faction) => sum + faction.influence, 0) + activeProposal.leaderAffinity)),
        blockerScore: Math.max(0, Math.min(100, updatedFactions
          .filter(f => f.stance === (activeProposal.target === 'isolation' ? 'mercantile' : 'traditional'))
          .reduce((sum, faction) => sum + faction.influence, 0))),
      },
    }
    : politicalBeforeTick;
  const governanceProposal = politicalWithCurrentSupport.governanceProposal;
  const politicalWithGovernanceSupport = governanceProposal?.status === 'debating'
    ? {
      ...politicalWithCurrentSupport,
      governanceProposal: {
        ...governanceProposal,
        supportScore: Math.max(0, Math.min(100, updatedFactions
          .filter(f => f.stance === (governanceProposal.supporterStance ?? (governanceProposal.target.endsWith('_efficiency') || governanceProposal.target.endsWith('_reserve') || governanceProposal.target.endsWith('_conservation') || governanceProposal.target.endsWith('_austerity') ? 'traditional' : governanceProposal.target.startsWith('cultivation_') || governanceProposal.target.startsWith('welfare_') ? 'scholarly' : governanceProposal.target.startsWith('defense_') ? 'martial' : 'mercantile')))
          .reduce((sum, faction) => sum + faction.influence, 0) + governanceProposal.leaderAffinity)),
        blockerScore: Math.max(0, Math.min(100, updatedFactions
          .filter(f => f.stance !== (governanceProposal.supporterStance ?? (governanceProposal.target.startsWith('cultivation_') || governanceProposal.target.startsWith('welfare_') ? 'scholarly' : governanceProposal.target.startsWith('defense_') ? 'martial' : governanceProposal.target.startsWith('construction_') ? 'reform' : 'mercantile')))
          .reduce((sum, faction) => sum + faction.influence, 0))),
      },
    }
    : politicalWithCurrentSupport;
  const political = expireAuthorizations(politicalWithGovernanceSupport, date);
  if (political.diplomacyProposal?.status === 'passed') {
    political.diplomacyProposal = undefined;
  }
  if (political.governanceProposal?.status === 'passed') {
    political.governanceProposal = undefined;
  }

  return {
    factionState: { factions: updatedFactions, incidents: mergedIncidents, appointmentLog: input.factionState.appointmentLog },
    political,
    incidents,
    ledgerEvents,
  };
}

/** 继任预览：结合派系支持给出各候选人的加权支持。 */
export function previewSuccession(input: {
  organization: ReformOrganizationState;
  factions: Faction[];
  candidateIds: string[];
  date: GameDate;
}) {
  return evaluateSuccessionSupport({
    state: input.organization, factions: input.factions,
    candidateIds: input.candidateIds, date: input.date,
  });
}

export function createDefaultPolitical(date: GameDate): PoliticalState {
  return createEmptyPoliticalState(date);
}

export function normalizePolitical(value: unknown, date: GameDate): PoliticalState {
  return normalizePoliticalState(value, date);
}

export { computeFactionRelations };
