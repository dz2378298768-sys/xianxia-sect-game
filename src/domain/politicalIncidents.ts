import type { GameDate, ReformOrganizationState } from '@/domain/reform/types';
import { factionTargetText } from '@/types/faction';
import type { Faction, PoliticalIncident } from '@/types/faction';

/**
 * 政治冲突候选与结果（批次 C）。
 * 冲突来源：派系满意度过低、关键岗位诉求落空、派系间竞争。
 * 每个事件有确定原因、涉及对象与结果，可进入事件账本；无派系或角色不足时不生成事件。
 */

export interface IncidentContext {
  state: ReformOrganizationState;
  factions: Faction[];
  /** 各派系当前满意度/影响力，键为 factionId。 */
  standings: Record<string, { satisfaction: number; influence: number; heldPositions: string[] }>;
  date: GameDate;
  /** 已存在的冲突原因，用于避免同月重复生成同一冲突。 */
  seenCauses?: string[];
}

const SEVERITY_THRESHOLD = { minor: 55, major: 40, critical: 25 } as const;

/** 生成当月政治冲突候选，返回最多 limit 个。 */
export function generatePoliticalIncidents(input: IncidentContext, limit = 2): PoliticalIncident[] {
  const { factions, standings, date, state } = input;
  if (factions.length < 2) return []; // 无派系或单派系不生成冲突
  const seen = new Set(input.seenCauses ?? []);
  const candidates: PoliticalIncident[] = [];

  for (const faction of factions) {
    const standing = standings[faction.id];
    if (!standing) continue;
    // 满意度低于阈值才可能产生冲突；影响力越高，冲突越显著。
    if (standing.satisfaction >= SEVERITY_THRESHOLD.minor) continue;
    const unmet = faction.demands.find(d =>
      d.kind === 'position' && !standing.heldPositions.includes(d.targetId ?? ''));
    const cause = unmet
      ? `${faction.name} 不满岗位诉求「${factionTargetText(unmet.targetId)}」未获满足`
      : `${faction.name} 因满意度偏低（${standing.satisfaction}）提出抗议`;
    if (seen.has(cause)) continue;
    seen.add(cause);
    const members = faction.memberIds.filter(id => !!state.characters[id] && state.characters[id].status === 'active');
    if (members.length === 0) continue;
    const severity = standing.satisfaction < SEVERITY_THRESHOLD.critical ? 'critical'
      : standing.satisfaction < SEVERITY_THRESHOLD.major ? 'major' : 'minor';
    candidates.push({
      id: `incident:${date.year}-${date.month}:${faction.id}`,
      date: { ...date },
      factionIds: [faction.id],
      characterIds: members.slice(0, 3),
      cause,
      outcome: severity === 'critical'
        ? `${faction.name} 威胁联合在野派系，要求掌门本月答复`
        : severity === 'major'
          ? `${faction.name} 减少对本月议题的支持，等待让步`
          : `${faction.name} 在议事中提出异议，暂未升级`,
      effects: [{ kind: 'satisfaction', targetId: faction.id, amount: -Math.round((SEVERITY_THRESHOLD.minor - standing.satisfaction) / 4), note: '满意度下滑' }],
      severity,
    });
    if (candidates.length >= limit) break;
  }
  return candidates;
}

/** 政治冲突写入事件账本的输入转换。 */
export function incidentToLedgerEvent(incident: PoliticalIncident): {
  id: string;
  templateId: string;
  date: GameDate;
  targetIds: string[];
  resolution: string;
} {
  return {
    id: incident.id,
    templateId: `political:${incident.severity}`,
    date: incident.date,
    targetIds: [...incident.factionIds, ...incident.characterIds],
    resolution: `${incident.cause}；结果：${incident.outcome}`,
  };
}

export function validIncident(value: unknown): value is PoliticalIncident {
  if (!value || typeof value !== 'object') return false;
  const i = value as PoliticalIncident;
  return typeof i.id === 'string' && typeof i.cause === 'string' && typeof i.outcome === 'string'
    && Array.isArray(i.factionIds) && Array.isArray(i.characterIds);
}
