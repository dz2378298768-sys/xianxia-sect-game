import type { GameDate } from '@/domain/reform/types';
import type { LedgerDraft } from '@/domain/ledger';
import type { SectEvent, WorldState } from '@/types/region';
import type { DiplomacyPolicyId, GovernancePolicyId } from '@/types/politics';
export type { DiplomacyPolicyId } from '@/types/politics';
import { createEmptyWorld, normalizeWorld, defaultPowers, defaultRegions } from '@/types/region';
import type { Treaty } from '@/types/treaty';
import { normalizeTreaties, treatyActive } from '@/types/treaty';
import {
  resolveAction, applyRelationDelta, explainAction, shouldAct, actionTendency,
} from '@/domain/externalForces';
import { advanceWorldSects, normalizeSectPairRelations, normalizeWorldSects, sectRelationNumeric } from '@/domain/worldSects';
import { connected, setControl } from '@/domain/regionGraph';
import { fulfillTreaty } from '@/domain/treatySystem';
import { resourceLabel } from '@/domain/monthlySettlement';
import { recordIntel } from '@/domain/intelligence';
import { evaluatePowerGoals, type PowerGoalEvent } from '@/domain/powerGoals';
import { routeVolumeMultiplier } from '@/domain/regionDevelopment';

/**
 * 区域与外部势力桥接（批次 D）：把领域层结果转成可持久化状态与账本草稿。
 * 外部行动/契约为解释+影响层：资源与安全的影响写入 diplomacy 账本条目，
 * 真实资源余额由月结统一结算，这里只产出可解释条目与关系变化。
 */

export function createEmptyWorldState(): WorldState {
  // 九州八区域 + 六势力 + 八家天下宗门（WorldSect，方案二并入世界外交唯一事实源）
  return {
    ...createEmptyWorld(),
    regions: defaultRegions(),
    powers: defaultPowers(),
    tradeRoutes: [],
    sects: normalizeWorldSects(undefined, undefined),
    sectRelations: [],
  };
}

/** 读档：优先用世界内的 sects；旧档顶层 otherSects 迁移进 worldState；缺失则按新局生成八家。 */
export function normalizeWorldState(value: unknown, legacySects?: unknown): WorldState {
  const world = normalizeWorld(value);
  const sects = normalizeWorldSects(world.sects, legacySects);
  return { ...world, sects, sectRelations: normalizeSectPairRelations(world.sectRelations, sects) };
}

/** 由存档中的契约字段规整出安全数组（契约单独持久化在 world.treaties 兼容字段）。 */
export function normalizeWorldTreaties(value: unknown): Treaty[] {
  return normalizeTreaties(value);
}

export interface WorldMonthlyInput {
  date: GameDate;
  diplomacyPolicy?: DiplomacyPolicyId;
  defensePolicy?: GovernancePolicyId;
  world: WorldState;
  /** 固定种子（0-1），保证行动可复现。 */
  roll: number;
  sectWealth: number;
  sectStrength: number;
}

export interface WorldMonthlyResult {
  world: WorldState;
  drafts: LedgerDraft[];
  warnings: string[];
  /**
   * 契约履约带来的净资源变化。调用方必须把它写回库存，
   * 否则会出现「账本记了收支、库存没变」的口径分裂。
   */
  resourceDelta: Record<'spiritStones' | 'herbs' | 'iron' | 'paper', number>;
  /** 本月势力长期目标的阶段推进 / 达成 / 破裂事件（供通知、宗门历史使用）。 */
  goalEvents: PowerGoalEvent[];
  /** 本月天下宗门自主演化与两两互动（交兵/结盟/停战/年报），供通知与宗门历史使用。 */
  sectEvents: SectEvent[];
}

/** 稳定伪随机：由年月+势力序号派生 0-1，避免依赖 Math.random。 */
export function seedRoll(date: GameDate, salt: number): number {
  const n = Math.sin(date.year * 131 + date.month * 17 + salt * 31) * 43758.5453;
  return n - Math.floor(n);
}

/** 契约条款里的资源名映射到月结库存字段。 */
function resourceKey(resourceId: string): 'spiritStones' | 'herbs' | 'iron' | 'paper' | null {
  switch (resourceId) {
    case 'spiritStones': return 'spiritStones';
    case 'herbs':
    case 'herbInventory': return 'herbs';
    case 'iron':
    case 'ironInventory': return 'iron';
    case 'paper':
    case 'paperInventory': return 'paper';
    default: return null;
  }
}

/** 月结推进外部势力：行动、关系、情报、契约履约、控制权，并产出账本草稿。 */
export function advanceWorldMonth(input: WorldMonthlyInput): WorldMonthlyResult {
  const drafts: LedgerDraft[] = [];
  const warnings: string[] = [];
  // 天下宗门先自己过日子：供需/门人/实力按月演化，两两关系推演贸易、结盟、对峙或交兵。
  const sectEvolution = advanceWorldSects(input.world, input.date);
  let world = sectEvolution.world;

  // 汇总当前所有有效契约的安全感：它是真实防御力，压制敌对势力的冲突/施压行动。
  const sectSecurity = world.treaties.reduce((sum, treaty) => {
    if (!treatyActive(treaty, input.date)) return sum;
    return sum + treaty.terms.reduce((s, term) => s + (term.securityEffect ?? 0), 0);
  }, 0);

  world.powers.forEach((power, index) => {
    // 全局 roll 表达本月"世界活跃度"（0-1），直接调节行动阈值；
    // seedRoll 仍负责势力间的差异，避免同月所有势力同步行动。
    const ctx = { date: input.date, sectWealth: input.sectWealth, sectStrength: input.sectStrength, sectSecurity, roll: input.roll };
    const tendency = actionTendency(power, world, ctx);
    const defensePolicyMultiplier = input.defensePolicy === 'defense_readiness'
      ? (tendency.kind === 'pressure' || tendency.kind === 'conflict' ? 0.72 : 1)
      : input.defensePolicy === 'defense_diplomacy'
        ? (tendency.kind === 'pressure' || tendency.kind === 'conflict' ? 0.9 : 1)
        : 1;
    const policyMultiplier = input.diplomacyPolicy === 'isolation'
      ? (power.relation < -30 ? 1.08 : 0.68)
      : input.diplomacyPolicy === 'allies'
        ? (power.relation >= 0 ? 1.24 : 0.9)
        : power.capabilities.includes('trade') ? 1.3 : 0.88;
    const activity = Math.max(0, Math.min(1, input.roll));
    const effectiveScore = Math.min(0.95, Math.max(0.05, tendency.score * policyMultiplier * defensePolicyMultiplier * (0.5 + activity)));
    if (shouldAct({ score: effectiveScore }, seedRoll(input.date, index))) {
      const action = resolveAction(power, world, ctx);
      const sectRegionId = world.sectRegionId ?? 'home';
      const priorHome = world.regions.find(region => region.id === sectRegionId);
      const losesHome = action.kind === 'conflict' && action.regionId === sectRegionId && priorHome && priorHome.controlledBy !== power.id;
      world = { ...world, actions: [...world.actions, action].slice(-120) };
      world = recordIntel(world, action);
      // 情报给玩家线索，但真实数值由行动 basis 解释，不提前暴露。
      drafts.push({ category: 'diplomacy', subjectId: power.id, amount: 0, reason: explainAction(action, power), source: 'rule' });
      // 关系依行动变化，进入可解释的 relationLog。
      const delta = action.kind === 'conflict' ? -12 : action.kind === 'aid' ? 8 : action.kind === 'trade' ? 4 : action.kind === 'pressure' ? -5 : 0;
      if (delta !== 0) world = applyRelationDelta(world, power.id, delta, action.basis, input.date);
      // 冲突可能改变区域控制权；若失去山门节点，标记宗门流亡，进入传承续局判断。
      if (action.kind === 'conflict') {
        world = setControl(world, action.regionId, power.id);
        if (losesHome) world = { ...world, sectExiled: true };
      }
    }
  });

  // 商路月运量：先按区域兴修与连通性结算，再并入契约履约的资源变动。
  const routeDeltas: WorldMonthlyResult['resourceDelta'] = { spiritStones: 0, herbs: 0, iron: 0, paper: 0 };
  const tradeRoutes = world.tradeRoutes.map(route => {
    if (route.status !== 'active') return route;
    const from = world.regions.find(region => region.id === route.fromRegionId);
    const to = world.regions.find(region => region.id === route.toRegionId);
    const partner = route.partnerPowerId ? world.powers.find(power => power.id === route.partnerPowerId) : undefined;
    const valid = !!from && !!to && connected(world, from.id, to.id)
      && (!route.partnerPowerId || (!!partner && partner.relation >= -25 && partner.capabilities.includes('trade')))
      && !from.controlledBy && !to.controlledBy;
    if (!valid) {
      const reason = !from || !to ? '路线区域已不存在' : !connected(world, from.id, to.id)
        ? '区域通路中断' : (from.controlledBy || to.controlledBy) ? '路线被外部势力控制' : '贸易伙伴关系恶化';
      warnings.push(`商路中断：${from?.name ?? route.fromRegionId}—${to?.name ?? route.toRegionId}（${reason}）`);
      return { ...route, status: 'disrupted' as const, disruptedReason: reason };
    }
    // 区域兴修：起止任一方兴修每级 +10% 月运量，让地图上的投入真实落到商路收益里。
    const amount = Math.max(1, Math.floor(route.monthlyAmount * routeVolumeMultiplier(world, route.fromRegionId, route.toRegionId)));
    routeDeltas[route.resourceId] += amount;
    drafts.push({ category: 'diplomacy', subjectId: route.partnerPowerId ?? 'sect', resourceId: route.resourceId, amount, reason: `商路运抵：${from.name} → ${to.name}`, source: 'trade' });
    return route;
  });
  if (tradeRoutes.some((route, index) => route !== world.tradeRoutes[index])) world = { ...world, tradeRoutes };

  // 契约履约：读取世界状态中已签署契约。
  const treaties = world.treaties;
  const resourceDelta: WorldMonthlyResult['resourceDelta'] = { spiritStones: 0, herbs: 0, iron: 0, paper: 0 };
  for (const key of Object.keys(resourceDelta) as (keyof typeof resourceDelta)[]) resourceDelta[key] += routeDeltas[key];
  const nextTreaties: typeof treaties = [];
  for (const treaty of treaties) {
    const powerId = treaty.parties[1];
    const power = world.powers.find(p => p.id === powerId);
    // 天下宗门也可作为契约方（方案二）：唯一事实源仍是 worldState，只是从 sects 取关系。
    const sect = power ? undefined : (world.sects ?? []).find(s => s.id === powerId);
    const relation = power?.relation ?? (sect ? sectRelationNumeric(sect) : 0);
    const actorName = power?.name ?? sect?.name ?? '某势力';
    // 契约在账本里用水墨可读名（势力/宗门名），不再暴露内部 treaty.id
    const treatyName = `${actorName}契约`;
    const fulfillment = fulfillTreaty(treaty, input.date, relation);
    for (const effect of fulfillment.effects) {
      if (effect.resourceId) {
        const key = resourceKey(effect.resourceId);
        if (key && typeof effect.amount === 'number') resourceDelta[key] += effect.amount;
        // amount 记为 0：真实资源变化已写入库存并由「前后事实差额」条目体现，
        // 这里只解释来源，否则账本会把同一笔钱算两次。金额写进 reason 供玩家核对。
        const amountText = `${effect.amount > 0 ? '+' : ''}${effect.amount}`;
        drafts.push({ category: 'diplomacy', subjectId: powerId, resourceId: effect.resourceId, amount: 0, reason: `「${treatyName}」${resourceLabel(effect.resourceId)} ${amountText}：${fulfillment.note}`, source: 'contract' });
      }
      if (effect.security !== undefined) {
        drafts.push({ category: 'diplomacy', subjectId: powerId, amount: 0, reason: `「${treatyName}」安全感 ${effect.security > 0 ? '+' : ''}${effect.security}：${fulfillment.note}`, source: 'contract' });
      }
      if (effect.exploration !== undefined) {
        drafts.push({ category: 'diplomacy', subjectId: powerId, amount: 0, reason: `「${treatyName}」探索效率 ${effect.exploration > 0 ? '+' : ''}${effect.exploration}：${fulfillment.note}`, source: 'contract' });
      }
    }
    if (fulfillment.effects.length === 0) {
      drafts.push({ category: 'diplomacy', subjectId: powerId, amount: 0, reason: `「${treatyName}」${fulfillment.note}`, source: 'contract' });
    }
    if (fulfillment.state === 'strained') warnings.push(`「${treatyName}」因关系恶化减半履行`);
    // 把履约状态写回契约本身：到期 → expired，破裂 → breached，正常履约累计月数。
    // 否则过期的同盟会一直算「有效」，任务与成就被永久满足，UI 也一直显示有效。
    const fulfilledMonths = fulfillment.state === 'valid' || fulfillment.state === 'strained'
      ? treaty.fulfilledMonths + 1
      : treaty.fulfilledMonths;
    nextTreaties.push(
      fulfillment.state === treaty.breachState && fulfilledMonths === treaty.fulfilledMonths
        ? treaty
        : { ...treaty, breachState: fulfillment.state, fulfilledMonths },
    );
  }
  if (nextTreaties.some((t, i) => t !== treaties[i])) {
    world = { ...world, treaties: nextTreaties };
  }

  // 势力长期目标：按更新后的世界事实评估阶段推进 / 达成 / 破裂。
  // 奖励资源并入 resourceDelta（由调用方写回库存并进入月报收入），关系变化直接落在 world。
  const goalResult = evaluatePowerGoals(world, input.date);
  world = goalResult.world;
  for (const key of Object.keys(resourceDelta) as (keyof typeof resourceDelta)[]) {
    resourceDelta[key] += goalResult.resourceDelta[key];
  }
  for (const event of goalResult.events) {
    drafts.push({
      category: 'diplomacy', subjectId: event.powerId, amount: 0,
      reason: `势力目标·${event.goalTitle}：${event.text}`, source: 'event',
    });
  }

  return { world, drafts, warnings, resourceDelta, goalEvents: goalResult.events, sectEvents: sectEvolution.events };
}

/** 用规整后的契约覆盖世界状态。 */
export function withTreaties(world: WorldState, treaties: Treaty[]): WorldState {
  return { ...world, treaties };
}

/** 签约/续签成功后，把契约 id 登记到对应势力（或天下宗门）。 */
export function attachTreatyToPower(world: WorldState, powerId: string, treatyId: string): WorldState {
  const merge = (ids: string[]) => [...new Set([...ids, treatyId])];
  return {
    ...world,
    powers: world.powers.map(p => p.id === powerId ? { ...p, treatyIds: merge(p.treatyIds) } : p),
    sects: (world.sects ?? []).map(s => s.id === powerId ? { ...s, treatyIds: merge(s.treatyIds ?? []) } : s),
  };
}
