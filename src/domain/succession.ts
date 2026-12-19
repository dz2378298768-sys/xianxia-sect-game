import type { GameDate, ReformOrganizationState } from '@/domain/reform/types';
import type { Faction, SuccessionSupport } from '@/types/faction';
import { factionTargetText } from '@/types/faction';

/**
 * 继任的派系支持（批次 C）：继任结果与角色、岗位、派系状态一致。
 * 掌门死亡或退位后，候选人的支持度由各派系按成员关系、岗位与诉求判断。
 */

export interface SuccessionInput {
  state: ReformOrganizationState;
  factions: Faction[];
  candidateIds: string[];
  date: GameDate;
  /** 候选人的治理评分，键为 characterId（来自 governance.scoreSuccessionCandidates）。 */
  scores?: Record<string, number>;
}

/** 单个派系对某候选人的支持度与理由。 */
export function factionSupportForCandidate(
  faction: Faction,
  candidateId: string,
  state: ReformOrganizationState,
  score: number,
): SuccessionSupport {
  const candidate = state.characters[candidateId];
  let support = score * 0.5;
  let reason = `治理评分 ${score.toFixed(0)}`;
  // 候选人属于该派系：强支持。
  if (faction.memberIds.includes(candidateId)) {
    support += 30;
    reason += '，为本派成员';
  }
  // 派系成员在候选人掌门任期可能获得关键岗位诉求。
  const positionDemand = faction.demands.find(d => d.kind === 'position' && d.weight >= 8);
  if (positionDemand) {
    support += positionDemand.weight;
    reason += `，期待兑现「${factionTargetText(positionDemand.targetId)}」诉求`;
  }
  // 候选人资历/忠诚不足，改革派可能反对。
  if (candidate && candidate.attributes.loyalty < 40 && faction.stance === 'traditional') {
    support -= 20;
    reason += '，守成派质疑其忠诚';
  }
  return { characterId: candidateId, factionId: faction.id, support: Math.max(0, Math.min(100, Math.round(support))), reason };
}

/** 汇总所有派系对继任候选人的支持，返回按加权支持排序的结果。 */
export function evaluateSuccessionSupport(input: SuccessionInput): Array<{
  characterId: string;
  totalSupport: number;
  byFaction: SuccessionSupport[];
  winner: boolean;
}> {
  const scores = input.scores ?? {};
  const results = input.candidateIds.map(candidateId => {
    const byFaction = input.factions.map(f =>
      factionSupportForCandidate(f, candidateId, input.state, scores[candidateId] ?? 50));
    // 派系加权：影响力高的派系支持权重更大（影响力取 faction.demands 之外的外部计算由调用方传入；这里用成员数近似）。
    let weighted = 0;
    let weightSum = 0;
    for (const support of byFaction) {
      const faction = input.factions.find(f => f.id === support.factionId)!;
      const weight = Math.max(1, faction.memberIds.length);
      weighted += support.support * weight;
      weightSum += weight;
    }
    const totalSupport = weightSum ? Math.round(weighted / weightSum) : Math.round(scores[candidateId] ?? 50);
    return { characterId: candidateId, totalSupport, byFaction, winner: false };
  }).sort((a, b) => b.totalSupport - a.totalSupport);
  if (results.length) results[0].winner = true;
  return results;
}

/** 选出继任者：无候选人时返回 undefined，系统不生成无对象事件。 */
export function chooseSuccessor(input: SuccessionInput): string | undefined {
  const ranked = evaluateSuccessionSupport(input);
  return ranked.length ? ranked[0].characterId : undefined;
}
