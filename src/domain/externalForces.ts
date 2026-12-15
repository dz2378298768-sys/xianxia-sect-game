import type { GameDate } from '@/domain/reform/types';
import { regionTagsText } from '@/domain/regionTags';
import type { ExternalAction, ExternalPower, WorldState } from '@/types/region';

/** 一次行动决策的输入上下文。 */
export interface ForceActionContext {
  date: GameDate;
  /** 本宗当前灵石，影响商贾是否愿意交易、武修是否施压。 */
  sectWealth: number;
  /** 本宗战力，影响武修是否挑衅。 */
  sectStrength: number;
  /** 有效契约提供的累计安全感：越高越能压制敌对势力的冲突/施压。 */
  sectSecurity?: number;
  /** 固定种子，决定行动是否触发（可复现）。 */
  roll: number;
}

/** 势力行动倾向：由 archetype + 关系 + 利益匹配度决定，不是纯随机。 */
export function actionTendency(power: ExternalPower, world: WorldState, ctx: ForceActionContext): { kind: ExternalAction['kind']; score: number; regionId: string; basis: string } {
  const interestRegion = power.regionIds
    .map(id => world.regions.find(r => r.id === id))
    .filter((r): r is NonNullable<typeof r> => !!r)
    .sort((a, b) => interestOverlap(power, b) - interestOverlap(power, a))[0];
  const regionId = interestRegion?.id ?? power.regionIds[0] ?? 'home';
  const security = Math.max(0, ctx.sectSecurity ?? 0);
  const basis = `${power.name}关注${interestRegion ? regionTagsText(interestRegion.tags) : '本宗周边'}，当前关系${power.relation}`;

  if (power.archetype === 'merchant') {
    // 商贾：关系友好且本宗有钱则交易，缺钱则可能撤资。
    const score = 0.3 + power.relation / 200 + (ctx.sectWealth > 200 ? 0.2 : 0);
    return { kind: ctx.sectWealth > 120 ? 'trade' : 'withdraw', score, regionId, basis };
  }
  if (power.archetype === 'martial') {
    // 武修：本宗弱且关系差则施压/冲突；本宗强或关系好则收敛。
    // 有效契约的安全感直接压制敌对行动的概率（安全感越高越不敢动手），但不影响招募等非敌对行动。
    const baseScore = 0.25 - power.relation / 200 + (ctx.sectStrength < power.strength ? 0.3 : -0.1);
    const kind: ExternalAction['kind'] = power.relation < -30 && ctx.sectStrength < power.strength ? 'conflict' : ctx.sectStrength < power.strength ? 'pressure' : 'recruit';
    const hostile = kind === 'conflict' || kind === 'pressure';
    const securityDamp = hostile ? Math.min(0.55, security / 18) : 0;
    const score = Math.max(0.02, baseScore - securityDamp);
    const dampNote = securityDamp > 0 ? `，受契约庇护（安全感 ${security}）压制` : '';
    return { kind, score, regionId, basis: `${basis}${dampNote}` };
  }
  // 情报势力：关系好提供情报/庇护，关系差则收回情报。
  const score = 0.35 + power.relation / 200;
  return { kind: power.relation > 10 ? 'aid' : 'withdraw', score, regionId, basis };
}

/** 利益匹配度：势力利益标签与区域标签的交集数。 */
function interestOverlap(power: ExternalPower, region: { tags: string[] }): number {
  return power.interests.filter(i => region.tags.includes(i)).length;
}

/** 决定某势力本月是否行动。roll 由外部固定种子提供。 */
export function shouldAct(tendency: { score: number }, roll: number): boolean {
  return roll < Math.max(0.15, Math.min(0.85, tendency.score));
}

/** 执行一次势力行动，返回行动记录（含真实效果与情报线索）。 */
export function resolveAction(power: ExternalPower, world: WorldState, ctx: ForceActionContext): ExternalAction {
  const tendency = actionTendency(power, world, ctx);
  const effects: ExternalAction['effects'] = {};
  let clue = '';
  switch (tendency.kind) {
    case 'trade':
      effects.resourceId = 'spiritStones'; effects.amount = 15;
      clue = `${power.name}的商队正往灵脉谷去，似有交易意愿`;
      break;
    case 'withdraw':
      effects.amount = -8;
      clue = `${power.name}近期减少了对本宗周边的往来`;
      break;
    case 'pressure':
      effects.security = -6;
      clue = `${power.name}在${world.regions.find(r => r.id === tendency.regionId)?.name ?? '边境'}增加巡逻`;
      break;
    case 'conflict':
      effects.resourceId = 'spiritStones'; effects.amount = -20; effects.security = -12;
      clue = `${power.name}与本宗摩擦升级，边境弟子回报紧张`;
      break;
    case 'aid':
      effects.exploration = 1; effects.security = 4;
      clue = `${power.name}似愿分享一份关于秘境的情报`;
      break;
    case 'recruit':
      effects.population = -1;
      clue = `${power.name}在吸纳散修，本宗留意到有弟子动心`;
      break;
  }
  return {
    id: `action:${power.id}:${ctx.date.year}-${ctx.date.month}`,
    powerId: power.id,
    date: ctx.date,
    kind: tendency.kind,
    regionId: tendency.regionId,
    basis: tendency.basis,
    effects,
    clue,
  };
}

/** 关系变化：行动与契约履约共同作用，结果进入 relationLog 供月报解释。 */
export function applyRelationDelta(world: WorldState, powerId: string, delta: number, reason: string, date: GameDate): WorldState {
  return {
    ...world,
    powers: world.powers.map(p => p.id === powerId ? { ...p, relation: clampRelation(p.relation + delta) } : p),
    relationLog: [...world.relationLog, { id: `rel:${powerId}:${date.year}-${date.month}:${world.relationLog.length}`, date, powerId, delta, reason }],
  };
}

function clampRelation(n: number): number {
  return Math.max(-100, Math.min(100, n));
}

/** 按势力类型给出本月行动的可解释说明（供月报）。 */
export function explainAction(action: ExternalAction, power: ExternalPower | undefined): string {
  const name = power?.name ?? action.powerId;
  const kindZh: Record<ExternalAction['kind'], string> = {
    trade: '通商', withdraw: '撤回往来', pressure: '施压', conflict: '摩擦', aid: '援助', recruit: '招募',
  };
  return `${name}（${kindZh[action.kind]}）：${action.basis}`;
}
