import type { GameDate } from '@/domain/reform/types';
import type { PowerGoalProgress, PowerGoalStatus, WorldState } from '@/types/region';
import { applyRelationDelta } from '@/domain/externalForces';
import { regionDevLevel } from '@/domain/regionDevelopment';

export { regionDevLevel };

/**
 * 势力长期目标线（第二优先·第 1 步）：六家势力各有一条三阶段目标。
 * 进度全部从「已有的世界事实」派生——商路、契约履约月数、情报层级、区域兴修、关系值——
 * 不新增计数器；只在存档里锁存已达成阶段与最终状态（完成 / 破裂）。
 * 玩家的推进手段就是现有动作：签契约、续签、开商路、核实情报、兴修区域。
 */

export type PowerGoalResource = 'spiritStones' | 'herbs' | 'iron' | 'paper';

export interface PowerGoalStage {
  /** 阶段要求的中文描述（也用于进度条旁的短句）。 */
  label: string;
  /** 目标值（进度条分母）。 */
  need: number;
  /** 当前进度（进度条分子），由世界事实派生。 */
  measure: (world: WorldState) => number;
}

export interface PowerGoalDef {
  id: string;
  powerId: string;
  title: string;
  /** 目标缘起，一句话说清这家势力想要什么。 */
  premise: string;
  /** 当前诉求（地图档案里的一句话）。 */
  demand: string;
  stages: PowerGoalStage[];
  reward: {
    relation: number;
    resource?: Partial<Record<PowerGoalResource, number>>;
    text: string;
  };
  failure: {
    relation: number;
    text: string;
    when: (world: WorldState) => boolean;
  };
}

export interface PowerGoalEvent {
  goalId: string;
  powerId: string;
  powerName: string;
  goalTitle: string;
  kind: 'stage' | 'completed' | 'failed';
  stage: number;
  text: string;
  /** 达成时的一次性资源馈赠（供月报单独成行，不混进契约履约）。 */
  resource?: Partial<Record<PowerGoalResource, number>>;
}

export interface PowerGoalResult {
  world: WorldState;
  events: PowerGoalEvent[];
  resourceDelta: Record<PowerGoalResource, number>;
}

export interface PowerGoalView {
  def: PowerGoalDef;
  status: PowerGoalStatus;
  /** 已达成阶段数。 */
  stage: number;
  /** 当前阶段（active 时为下一项待完成要求；completed/failed 为 null）。 */
  currentStage: PowerGoalStage | null;
  current: number;
  need: number;
  percent: number;
}

// ————— 世界事实读取助手（面板与目标共用，保证口径一致） —————

export function treatiesWithPower(world: WorldState, powerId: string) {
  return (world.treaties ?? []).filter(treaty => treaty.parties?.[1] === powerId);
}

/** 与该势力签过的契约数（含已到期、已破裂的历史契约）。 */
export function signedTreatiesWith(world: WorldState, powerId: string): number {
  return treatiesWithPower(world, powerId).length;
}

/** 与该势力契约的累计履约月数。 */
export function fulfilledMonthsWith(world: WorldState, powerId: string): number {
  return treatiesWithPower(world, powerId).reduce((sum, treaty) => sum + Math.max(0, treaty.fulfilledMonths ?? 0), 0);
}

/** 与该势力合作的商路（含曾开通、被中断的路线；撤销后不再计入）。 */
export function routesWithPower(world: WorldState, powerId: string) {
  return (world.tradeRoutes ?? []).filter(route => route.partnerPowerId === powerId);
}

export function activeRoutesWithPower(world: WorldState, powerId: string): number {
  return routesWithPower(world, powerId).filter(route => route.status === 'active').length;
}

/** 起止点经过该区域的商路（含中断）。 */
export function routesTouchingRegion(world: WorldState, regionId: string) {
  return (world.tradeRoutes ?? []).filter(route => route.fromRegionId === regionId || route.toRegionId === regionId);
}

export function intelWithPower(world: WorldState, powerId: string) {
  return (world.intel ?? []).find(record => record.subjectId === powerId || record.id === `intel:${powerId}`);
}

// ————— 六条目标 —————

const RELATION_FLOOR = (floor: number) => (world: WorldState, powerId: string) => {
  const power = world.powers.find(p => p.id === powerId);
  return !!power && power.relation <= floor;
};

export const POWER_GOALS: PowerGoalDef[] = [
  {
    id: 'goal:merchant',
    powerId: 'merchant',
    title: '商路臻境',
    premise: '万宝灵商会想把九州物流动起来：你出货、他出船，商路通了，银子自然来。',
    demand: '开通商会商路并让契约稳稳履约',
    stages: [
      { label: '与万宝灵商会合作开通 1 条商路', need: 1, measure: world => routesWithPower(world, 'merchant').length },
      { label: '商会契约累计履约 6 个月', need: 6, measure: world => fulfilledMonthsWith(world, 'merchant') },
      {
        label: '商会契约累计履约 12 个月，且至少 1 条商会商路仍在运行',
        need: 1,
        measure: world => (fulfilledMonthsWith(world, 'merchant') >= 12 && activeRoutesWithPower(world, 'merchant') >= 1 ? 1 : 0),
      },
    ],
    reward: { relation: 12, resource: { spiritStones: 300 }, text: '商路分红 300 灵石，关系 +12' },
    failure: { relation: -10, text: '毁约断商，商路情分荡然无存', when: world => RELATION_FLOOR(-25)(world, 'merchant') },
  },
  {
    id: 'goal:martial',
    powerId: 'martial',
    title: '以武会友',
    premise: '赤阳剑盟敬重能打的对手：签下盟约、按规矩履约，他们才把你当同道。',
    demand: '与剑盟立约、履约，以实力换尊重',
    stages: [
      { label: '与赤阳剑盟签下 1 份契约', need: 1, measure: world => signedTreatiesWith(world, 'martial') },
      { label: '剑盟契约累计履约 6 个月', need: 6, measure: world => fulfilledMonthsWith(world, 'martial') },
      {
        label: '与剑盟关系达到 40，且契约累计履约 12 个月',
        need: 1,
        measure: world => {
          const power = world.powers.find(p => p.id === 'martial');
          return (power?.relation ?? 0) >= 40 && fulfilledMonthsWith(world, 'martial') >= 12 ? 1 : 0;
        },
      },
    ],
    reward: { relation: 10, resource: { iron: 25 }, text: '赠玄铁 25，关系 +10' },
    failure: { relation: -12, text: '积怨成仇，剑盟不再与你论交', when: world => RELATION_FLOOR(-40)(world, 'martial') },
  },
  {
    id: 'goal:arcane',
    powerId: 'arcane',
    title: '观星问天',
    premise: '天机阁只与「看得懂星象的人」做长线买卖：先有情报，再谈核实，最后才谈契约。',
    demand: '取得并核实天机阁的情报，再与其立约',
    stages: [
      { label: '取得 1 条天机阁情报', need: 1, measure: world => (intelWithPower(world, 'arcane') ? 1 : 0) },
      { label: '核实 1 条天机阁情报（投入 20 灵石）', need: 1, measure: world => (intelWithPower(world, 'arcane')?.level === 'verified' ? 1 : 0) },
      { label: '与天机阁签约并累计履约 6 个月', need: 6, measure: world => fulfilledMonthsWith(world, 'arcane') },
    ],
    reward: { relation: 10, resource: { paper: 20, spiritStones: 150 }, text: '赠灵纸 20、灵石 150，关系 +10' },
    failure: { relation: -10, text: '天机阁收回目光，不再为你观星', when: world => RELATION_FLOOR(-30)(world, 'arcane') },
  },
  {
    id: 'goal:herb-guild',
    powerId: 'herb-guild',
    title: '灵草之约',
    premise: '百草丹盟要的是稳定的药源：先把黑水泽与妖林的地力养起来，再谈长供。',
    demand: '立约、兴修泽林药地、稳定履约',
    stages: [
      { label: '与百草丹盟签下 1 份契约', need: 1, measure: world => signedTreatiesWith(world, 'herb-guild') },
      {
        label: '在黑水泽或万木妖林兴修 1 处',
        need: 1,
        measure: world => Math.max(regionDevLevel(world, 'marsh'), regionDevLevel(world, 'forest')),
      },
      { label: '丹盟契约累计履约 10 个月', need: 10, measure: world => fulfilledMonthsWith(world, 'herb-guild') },
    ],
    reward: { relation: 12, resource: { herbs: 30 }, text: '回赠灵草 30，关系 +12' },
    failure: { relation: -10, text: '断供毁约，丹盟另寻药源', when: world => RELATION_FLOOR(-25)(world, 'herb-guild') },
  },
  {
    id: 'goal:frost-blade',
    powerId: 'frost-blade',
    title: '雪岭试刀',
    premise: '北岭寒刀门守雪线而居，最看重实打实的供奉与建设：玄铁与雪原兴修，比空口盟誓管用。',
    demand: '立约、兴修雪原或矿谷、稳定履约',
    stages: [
      { label: '与北岭寒刀门签下 1 份契约', need: 1, measure: world => signedTreatiesWith(world, 'frost-blade') },
      {
        label: '在北岭雪原或赤砂矿谷兴修 1 处',
        need: 1,
        measure: world => Math.max(regionDevLevel(world, 'snow'), regionDevLevel(world, 'canyon')),
      },
      {
        label: '寒刀门契约累计履约 10 个月，且关系达到 25',
        need: 1,
        measure: world => {
          const power = world.powers.find(p => p.id === 'frost-blade');
          return fulfilledMonthsWith(world, 'frost-blade') >= 10 && (power?.relation ?? 0) >= 25 ? 1 : 0;
        },
      },
    ],
    reward: { relation: 10, resource: { iron: 25 }, text: '赠玄铁 25，关系 +10' },
    failure: { relation: -12, text: '试刀成仇，寒刀门封了雪山古道', when: world => RELATION_FLOOR(-35)(world, 'frost-blade') },
  },
  {
    id: 'goal:tide-pavilion',
    powerId: 'tide-pavilion',
    title: '渡口风云',
    premise: '听潮阁靠水吃水：沧浪渡的商路与泊位先热起来，情报与泊资才会向你敞开。',
    demand: '在沧浪渡开商路、立约并兴修渡口',
    stages: [
      { label: '在沧浪渡开通 1 条商路', need: 1, measure: world => routesTouchingRegion(world, 'port').length },
      { label: '与听潮阁签下 1 份契约', need: 1, measure: world => signedTreatiesWith(world, 'tide-pavilion') },
      {
        label: '听潮阁契约累计履约 8 个月，且沧浪渡兴修 1 处',
        need: 1,
        measure: world => (fulfilledMonthsWith(world, 'tide-pavilion') >= 8 && regionDevLevel(world, 'port') >= 1 ? 1 : 0),
      },
    ],
    reward: { relation: 10, resource: { spiritStones: 240 }, text: '渡口泊资 240 灵石，关系 +10' },
    failure: { relation: -10, text: '泊位失约，听潮阁不再为你引舟', when: world => RELATION_FLOOR(-25)(world, 'tide-pavilion') },
  },
];

export function powerGoalDef(goalId: string): PowerGoalDef | undefined {
  return POWER_GOALS.find(goal => goal.id === goalId);
}

export function powerGoalDefByPower(powerId: string): PowerGoalDef | undefined {
  return POWER_GOALS.find(goal => goal.powerId === powerId);
}

/** 规整目标进度：六条目标各一条记录；缺省为未开始，非法阶段/状态回退到安全值。 */
export function normalizePowerGoals(world: WorldState): PowerGoalProgress[] {
  const existing = Array.isArray(world.powerGoals) ? world.powerGoals : [];
  return POWER_GOALS.map(def => {
    const hit = existing.find(item => item && item.id === def.id);
    if (!hit) return { id: def.id, stage: 0, status: 'active' as const };
    const stage = Math.max(0, Math.min(def.stages.length, Math.floor(Number(hit.stage) || 0)));
    const status: PowerGoalStatus = hit.status === 'completed' || hit.status === 'failed' ? hit.status : 'active';
    return { ...hit, id: def.id, stage, status };
  });
}

const ZERO_DELTA = (): Record<PowerGoalResource, number> => ({ spiritStones: 0, herbs: 0, iron: 0, paper: 0 });

/**
 * 月度评估：按世界事实推进目标阶段，达成时发放一次性奖励（关系 + 资源），
 * 关系跌破底线则目标破裂并追加关系惩罚。阶段锁存：一旦达成不会因商路中断回退。
 * 纯函数式返回新 world，不读 store。
 */
export function evaluatePowerGoals(worldIn: WorldState, date: GameDate): PowerGoalResult {
  let world: WorldState = { ...worldIn, powerGoals: normalizePowerGoals(worldIn) };
  const events: PowerGoalEvent[] = [];
  const resourceDelta = ZERO_DELTA();
  for (const def of POWER_GOALS) {
    const progress = world.powerGoals!.find(item => item.id === def.id)!;
    if (progress.status !== 'active') continue;
    const power = world.powers.find(p => p.id === def.powerId);
    if (!power) continue;
    if (def.failure.when(world)) {
      world = applyRelationDelta(world, def.powerId, def.failure.relation, `「${def.title}」破裂：${def.failure.text}`, date);
      progress.status = 'failed';
      progress.updatedAt = date;
      events.push({
        goalId: def.id, powerId: def.powerId, powerName: power.name, goalTitle: def.title,
        kind: 'failed', stage: progress.stage,
        text: `「${def.title}」破裂：${def.failure.text}（${power.name} 关系 ${def.failure.relation}）`,
      });
      continue;
    }
    let reached = progress.stage;
    while (reached < def.stages.length && def.stages[reached].measure(world) >= def.stages[reached].need) {
      reached += 1;
    }
    if (reached <= progress.stage) continue;
    progress.stage = reached;
    progress.updatedAt = date;
    if (reached >= def.stages.length) {
      progress.status = 'completed';
      world = applyRelationDelta(world, def.powerId, def.reward.relation, `「${def.title}」达成：${def.reward.text}`, date);
      if (def.reward.resource) {
        for (const key of Object.keys(def.reward.resource) as PowerGoalResource[]) {
          resourceDelta[key] += def.reward.resource[key] ?? 0;
        }
      }
      events.push({
        goalId: def.id, powerId: def.powerId, powerName: power.name, goalTitle: def.title,
        kind: 'completed', stage: reached,
        text: `「${def.title}」功成：${power.name}${def.reward.text}。这家势力从此记你一份情。`,
        resource: def.reward.resource ? { ...def.reward.resource } : undefined,
      });
    } else {
      events.push({
        goalId: def.id, powerId: def.powerId, powerName: power.name, goalTitle: def.title,
        kind: 'stage', stage: reached,
        text: `「${def.title}」推进至第 ${reached} 阶段「${def.stages[reached - 1].label}」（${power.name}）。`,
      });
    }
  }
  return { world, events, resourceDelta };
}

/** 面板用视图：某家势力目标的当前状态与下一阶段进度。 */
export function powerGoalView(world: WorldState, powerId: string): PowerGoalView | null {
  const def = powerGoalDefByPower(powerId);
  if (!def) return null;
  const progress = normalizePowerGoals(world).find(item => item.id === def.id)!;
  const stage = progress.stage;
  const currentStage = progress.status === 'active' ? def.stages[Math.min(stage, def.stages.length - 1)] ?? null : null;
  const raw = currentStage ? Math.max(0, Math.floor(currentStage.measure(world))) : 0;
  const need = currentStage ? currentStage.need : 0;
  const current = currentStage ? Math.min(raw, need) : 0;
  return {
    def,
    status: progress.status,
    stage,
    currentStage,
    current,
    need,
    percent: need > 0 ? Math.round((current / need) * 100) : 100,
  };
}

/** 某区域里有哪些势力的目标正在推进（地图「愿」标记与档案诉求行使用）。 */
export function activeGoalsInRegion(world: WorldState, regionId: string): PowerGoalDef[] {
  return POWER_GOALS.filter(def => {
    const power = world.powers.find(p => p.id === def.powerId);
    if (!power || !power.regionIds.includes(regionId)) return false;
    const progress = normalizePowerGoals(world).find(item => item.id === def.id);
    return progress?.status === 'active';
  });
}
