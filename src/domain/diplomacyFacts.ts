import type { Treaty } from '@/types/treaty';

/**
 * 外交事实的单一派生来源。
 *
 * 旧 `otherSects.diplomaticStatus / relation` 已随旧外交月结一起停用，
 * 同盟、附庸这类概念现在只能由 worldState 里的契约（Treaty）承载；
 * 八家天下宗门已并入 `worldState.sects`，好感/关系由 `worldSects.ts` 派生。
 * 任务、事件、面板都从这里取数，避免同一概念出现两套结果。
 */

/** 契约是否仍在履约：valid 正常，strained 勉强履行。 */
export function isTreatyLive(treaty: Treaty): boolean {
  return treaty.breachState === 'valid' || treaty.breachState === 'strained';
}

/** 玩家与他方仍在生效的契约列表。 */
export function liveTreaties(treaties: readonly Treaty[] | undefined): Treaty[] {
  if (!Array.isArray(treaties)) return [];
  return treaties.filter(isTreatyLive);
}

/** 生效契约数，按契约条数计。 */
export function liveTreatyCount(treaties: readonly Treaty[] | undefined): number {
  return liveTreaties(treaties).length;
}

/** 同盟关系：含 protection（护持）条款的生效契约数。 */
export function allianceTreatyCount(treaties: readonly Treaty[] | undefined): number {
  return liveTreaties(treaties).filter(t =>
    t.terms.some(term => term.kind === 'protection'),
  ).length;
}

/**
 * 附庸关系：含 tribute（纳贡）条款、且贡物流向我方的生效契约数。
 * resourceEffect.amount > 0 表示资源流入本宗，即「对方纳贡」。
 */
export function vassalTreatyCount(treaties: readonly Treaty[] | undefined): number {
  return liveTreaties(treaties).filter(t =>
    t.terms.some(term => term.kind === 'tribute' && (term.resourceEffect?.amount ?? 0) > 0),
  ).length;
}

/** 是否存在任一护持同盟（事件条件用）。 */
export function hasAlliance(treaties: readonly Treaty[] | undefined): boolean {
  return allianceTreatyCount(treaties) > 0;
}

/** 是否存在任一纳贡附庸（事件条件用）。 */
export function hasVassal(treaties: readonly Treaty[] | undefined): boolean {
  return vassalTreatyCount(treaties) > 0;
}
