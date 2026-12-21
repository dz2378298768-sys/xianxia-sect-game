import type { GameDate } from '@/domain/reform/types';
import type { OtherSect, SectRelation } from '@/types/game';
import type { Treaty } from '@/types/treaty';

/** 区域节点：资源流、人口流、事件流和压力的来源，而不是背景图。 */
export interface RegionNode {
  id: string;
  name: string;
  tags: string[];
  resourceProfile: Record<string, number>;
  /** 危险度 0-100，影响探索风险与外部压力。 */
  danger: number;
  connectedRegionIds: string[];
  controlledBy?: string;
}

/** 情报层级：玩家不直接看到所有真实数值。 */
export type IntelligenceLevel = 'unknown' | 'rumor' | 'observed' | 'verified';

/** 一条关于区域或势力的情报。真实数值不一定披露。 */
export interface IntelRecord {
  id: string;
  subjectId: string;
  level: IntelligenceLevel;
  /** 向玩家展示的线索文案。 */
  clue: string;
  /** 已确认才披露的真实值；未确认时为 undefined。 */
  confirmedValue?: number;
  updatedAt: GameDate;
}

/** 外部势力的能力标签，决定它能采取哪些行动。 */
export type PowerCapability = 'trade' | 'force' | 'espionage' | 'refuge' | 'tribute' | 'recruit';

/** 外部势力：有明确利益、能力、边界和可交换筹码。 */
export interface ExternalPower {
  id: string;
  name: string;
  /** 势力类型，决定行为模式（商贾/武修/情报）。 */
  archetype: 'merchant' | 'martial' | 'arcane';
  regionIds: string[];
  /** 战力/影响力规模，0-100。 */
  strength: number;
  /** 利益标签，与区域标签匹配时产生行动倾向。 */
  interests: string[];
  /** 关系 -100..100，正为友好。 */
  relation: number;
  capabilities: PowerCapability[];
  /** 已签订但尚未完结的契约 ID。 */
  treatyIds: string[];
  /** 最近一次行动的依据，便于玩家从情报中提前获得线索。 */
  lastActionBasis?: string;
}

export type ExternalActionKind = 'trade' | 'recruit' | 'pressure' | 'conflict' | 'aid' | 'withdraw';

/** 外部势力的一次月度行动。 */
export interface ExternalAction {
  id: string;
  powerId: string;
  date: GameDate;
  kind: ExternalActionKind;
  regionId: string;
  /** 行动依据（利益/关系/能力），可解释。 */
  basis: string;
  /** 对真实系统的影响，写入账本。 */
  effects: { resourceId?: string; amount?: number; population?: number; security?: number; exploration?: number };
  /** 情报线索，玩家据此提前获得部分信息。 */
  clue: string;
}

/** 势力长期目标的进度状态：进行中 / 已达成 / 已破裂。 */
export type PowerGoalStatus = 'active' | 'completed' | 'failed';

/** 一家势力长期目标的存档进度（阶段锁存，达成或破裂后不再回退）。 */
export interface PowerGoalProgress {
  id: string;
  /** 已达成的阶段数 0..3。 */
  stage: number;
  status: PowerGoalStatus;
  updatedAt?: GameDate;
}

/** 他宗人口金字塔摘要（大纲 §12.5：他宗同样按人口口径衡量，而不是只用少数弟子战力代表全宗）。 */
export interface WorldSectPopulation {
  child: number;
  youth: number;
  adult: number;
  elder: number;
}

/** 天下宗门之间一次互动的性质；与玩家发起的遣使/契约分开记账。 */
export type SectInteractionKind = 'trade' | 'conflict' | 'alliance' | 'truce' | 'drift' | 'mediation' | 'annual';

/** 两宗关系档位：永远由 pair.favor 与停战年份派生，不单独存字段。 */
export type SectPairStatus = 'alliance' | 'friendly' | 'neutral' | 'rivalry' | 'war';

/** 天下宗门两两关系（唯一事实源的一对条目；a/b 按字典序排列，避免双向账）。 */
export interface SectPairRelation {
  a: string;
  b: string;
  /** -100..100，正为交好，负为交恶。 */
  favor: number;
  /** 战事至哪一年（含）结束；到期自动停战。 */
  warUntilYear?: number;
  /** 每对宗门每年最多自行互动一次。 */
  lastEventYear?: number;
  /** 玩家出面调停的年份（与宗门自行互动分开冷却，避免刚交兵就锁住调停入口）。 */
  lastMediatedYear?: number;
  lastEvent?: { date: GameDate; kind: SectInteractionKind; text: string };
}

/** 一家他宗的年度纪要（12 月写入，留最近 10 年）。 */
export interface WorldSectAnnualRecord {
  year: number;
  population: number;
  populationDelta: number;
  strength: number;
  strengthDelta: number;
  supply: number;
  note: string;
}

/** 世界月结产出的天下宗门事件，供通知、宗门历史与年报使用。 */
export interface SectEvent {
  id: string;
  date: GameDate;
  kind: SectInteractionKind;
  text: string;
  sectIds: string[];
}

/**
 * 天下宗门（方案二）：并入 worldState 的 8 家他宗，与 6 家外部势力共同构成唯一外交事实源。
 * 好感度 `favorability`（0-100）驱动关系档位、契约门槛、年度迁入与大比切磋后果。
 */
export interface WorldSect extends OtherSect {
  relation: SectRelation;
  favorability: number;
  population: WorldSectPopulation;
  /** 综合实力 0-100：由门人规模、战力与等级折算（展示与结算说明用）。 */
  strength: number;
  /** 供需 0-100：>50 有结余，<50 吃紧；按月微调并影响门人增减与实力走向。 */
  supply: number;
  /** 上月人口与实力，用于档案展示走势（旧档缺省按当前值）。 */
  previousPopulation?: number;
  previousStrength?: number;
  /** 最近 10 年年度纪要（人口/实力/供需变化与当年大事）。 */
  chronicle?: WorldSectAnnualRecord[];
  /** 最近一次遣使修好的年份（每年至多一次；null/缺省表示未遣使过）。 */
  lastEnvoysYear?: number | null;
  /** 大比交手记录：参赛次数、败给本宗次数、最近交手年份。 */
  encounters?: { tournaments: number; lossesToSect: number; lastYear?: number };
  /** 与本宗已签订的契约 ID。 */
  treatyIds?: string[];
}

/** 区域与外部势力的存档状态。 */
export interface WorldState {
  /** 当前宗门在世界地图上的根基是否失守；失守时需由玩家决定续局或道统断绝。 */
  sectExiled?: boolean;
  sectRegionId?: string;
  regions: RegionNode[];
  powers: ExternalPower[];
  /** 天下宗门名册（大比、契约、遣使、迁入共用这一份事实源）。 */
  sects?: WorldSect[];
  /** 天下宗门两两关系（结盟/交好/对峙/交兵，档案与调停共用这一份事实源）。 */
  sectRelations?: SectPairRelation[];
  /** 已签署的契约（有效/到期/破裂均保留历史）。 */
  treaties: Treaty[];
  intel: IntelRecord[];
  actions: ExternalAction[];
  /** 已完成或违约的历史契约记录，用于关系变化解释。 */
  relationLog: { id: string; date: GameDate; powerId: string; delta: number; reason: string }[];
  /** 玩家经营的跨区域商路；路线收益在月结中体现。 */
  tradeRoutes: TradeRoute[];
  /** 六家势力的长期目标进度（月度评估、阶段锁存）；旧档缺省时按未开始处理。 */
  powerGoals?: PowerGoalProgress[];
  /** 区域兴修等级（regionId → 0~3）；旧档缺省时按 0 处理。 */
  regionDevelopments?: Record<string, number>;
}

export interface TradeRoute {
  id: string;
  fromRegionId: string;
  toRegionId: string;
  resourceId: 'spiritStones' | 'herbs' | 'iron' | 'paper';
  monthlyAmount: number;
  /** 商路由哪一方维护：sect 表示宗门自营，其他值为势力 ID。 */
  partnerPowerId?: string;
  status: 'active' | 'disrupted';
  createdAt: GameDate;
  disruptedReason?: string;
}

export function createEmptyWorld(): WorldState {
  return { regions: [], powers: [], treaties: [], intel: [], actions: [], relationLog: [], tradeRoutes: [], powerGoals: [], regionDevelopments: {}, sectRelations: [] };
}

/** 规整区域兴修等级表：只保留合法区域、等级取整并限制在 0~3。 */
export function normalizeRegionDevelopments(value: unknown, regions: RegionNode[]): Record<string, number> {
  if (!value || typeof value !== 'object') return {};
  const valid = new Set(regions.map(region => region.id));
  const out: Record<string, number> = {};
  for (const [regionId, raw] of Object.entries(value as Record<string, unknown>)) {
    if (!valid.has(regionId)) continue;
    const level = Math.max(0, Math.min(3, Math.floor(Number(raw) || 0)));
    if (level > 0) out[regionId] = level;
  }
  return out;
}

/** 读档兜底：字段缺失或损坏时返回结构完整的世界状态。 */
export function normalizeWorld(value: unknown): WorldState {
  const w = (value && typeof value === 'object' ? value : {}) as Partial<WorldState>;
  const regions = Array.isArray(w.regions) ? w.regions.filter(isRegionLike) : [];
  const powers = Array.isArray(w.powers) ? w.powers.filter(isPowerLike) : [];
  const powerGoals = Array.isArray(w.powerGoals)
    ? w.powerGoals.filter(isGoalProgressLike).map(p => ({
        ...p,
        stage: Math.max(0, Math.min(3, Math.floor(Number(p.stage) || 0))),
        status: (p.status === 'completed' || p.status === 'failed' ? p.status : 'active') as PowerGoalStatus,
      }))
    : [];
  return {
    sectExiled: w.sectExiled === true,
    sectRegionId: regions.some(region => region.id === w.sectRegionId) ? w.sectRegionId : undefined,
    regions: regions.length ? regions : defaultRegions(),
    powers: powers.length ? powers : defaultPowers(),
    // 天下宗门由 worldBridge 负责补齐/迁移旧档；这里只保留结构合法的条目。
    sects: Array.isArray(w.sects) ? w.sects.filter(isWorldSectLike) : [],
    sectRelations: Array.isArray(w.sectRelations) ? w.sectRelations.filter(isSectPairLike) : [],
    treaties: Array.isArray(w.treaties) ? w.treaties : [],
    intel: Array.isArray(w.intel) ? w.intel : [],
    actions: Array.isArray(w.actions) ? w.actions : [],
    relationLog: Array.isArray(w.relationLog) ? w.relationLog : [],
    tradeRoutes: Array.isArray(w.tradeRoutes) ? w.tradeRoutes.filter(isTradeRouteLike) : [],
    powerGoals,
    regionDevelopments: normalizeRegionDevelopments(w.regionDevelopments, regions.length ? regions : defaultRegions()),
  };
}

function isGoalProgressLike(p: unknown): p is PowerGoalProgress {
  if (!p || typeof p !== 'object') return false;
  const x = p as Partial<PowerGoalProgress>;
  return typeof x.id === 'string' && typeof x.stage === 'number' && typeof x.status === 'string';
}

function isRegionLike(r: unknown): r is RegionNode {
  if (!r || typeof r !== 'object') return false;
  const x = r as Partial<RegionNode>;
  return typeof x.id === 'string' && typeof x.name === 'string' && typeof x.danger === 'number' && Array.isArray(x.connectedRegionIds);
}

function isTradeRouteLike(route: unknown): route is TradeRoute {
  if (!route || typeof route !== 'object') return false;
  const x = route as Partial<TradeRoute>;
  return typeof x.id === 'string' && typeof x.fromRegionId === 'string' && typeof x.toRegionId === 'string'
    && typeof x.monthlyAmount === 'number' && (x.status === 'active' || x.status === 'disrupted')
    && typeof x.resourceId === 'string' && !!x.createdAt;
}

function isPowerLike(p: unknown): p is ExternalPower {
  if (!p || typeof p !== 'object') return false;
  const x = p as Partial<ExternalPower>;
  return typeof x.id === 'string' && typeof x.name === 'string' && typeof x.relation === 'number' && Array.isArray(x.capabilities);
}

function isWorldSectLike(p: unknown): p is WorldSect {
  if (!p || typeof p !== 'object') return false;
  const x = p as Partial<WorldSect>;
  return typeof x.id === 'string' && typeof x.name === 'string' && typeof x.alignment === 'string'
    && typeof x.relation === 'string' && typeof x.favorability === 'number';
}

function isSectPairLike(p: unknown): p is SectPairRelation {
  if (!p || typeof p !== 'object') return false;
  const x = p as Partial<SectPairRelation>;
  return typeof x.a === 'string' && typeof x.b === 'string' && typeof x.favor === 'number' && Number.isFinite(x.favor);
}

/** 区域默认图：中土四境 + 外围四地，共八处。带资源标签、危险度与连线。 */
export function defaultRegions(): RegionNode[] {
  return [
    { id: 'home', name: '宗门山门', tags: ['safe', 'spirit_vein'], resourceProfile: { spiritStones: 2 }, danger: 5, connectedRegionIds: ['vein', 'forest', 'marsh', 'port'] },
    { id: 'vein', name: '青冥灵脉谷', tags: ['spirit_vein', 'herb'], resourceProfile: { spiritStones: 8, herbs: 5 }, danger: 25, connectedRegionIds: ['home', 'forest', 'ruins', 'marsh', 'snow'] },
    { id: 'forest', name: '妖兽森林', tags: ['herb', 'beast', 'danger'], resourceProfile: { herbs: 10, iron: 3 }, danger: 55, connectedRegionIds: ['home', 'vein', 'ruins', 'marsh', 'port'] },
    { id: 'ruins', name: '上古战场遗迹', tags: ['relic', 'danger', 'spirit_vein'], resourceProfile: { iron: 8, spiritStones: 6 }, danger: 80, connectedRegionIds: ['vein', 'forest', 'snow', 'canyon'] },
    // —— 外地四境：黑水泽（草泽水网）、北岭雪原（北岭高处）、赤砂矿谷（古原南麓）、沧浪渡（大河南渡口）——
    { id: 'marsh', name: '黑水泽', tags: ['herb', 'trade', 'danger'], resourceProfile: { herbs: 7, paper: 4 }, danger: 38, connectedRegionIds: ['home', 'vein', 'forest', 'port'] },
    { id: 'snow', name: '北岭雪原', tags: ['spirit_vein', 'danger'], resourceProfile: { spiritStones: 9, iron: 4 }, danger: 48, connectedRegionIds: ['vein', 'ruins', 'canyon'] },
    { id: 'canyon', name: '赤砂矿谷', tags: ['relic', 'danger', 'trade'], resourceProfile: { iron: 10, spiritStones: 3 }, danger: 62, connectedRegionIds: ['ruins', 'snow'] },
    { id: 'port', name: '沧浪渡', tags: ['trade', 'safe', 'herb'], resourceProfile: { spiritStones: 5, paper: 5 }, danger: 18, connectedRegionIds: ['home', 'marsh', 'forest'] },
  ];
}

/**
 * 六个功能差异明显的势力：三类势力各有两家，利益、能力与地盘不同，而不是换名字的数值对象。
 * 每家在所属区域与两种特产上都有可打交道的筹码。
 */
export function defaultPowers(): ExternalPower[] {
  return [
    {
      id: 'merchant', name: '万宝灵商会', archetype: 'merchant',
      regionIds: ['home', 'vein'], strength: 45,
      interests: ['spirit_vein', 'trade'], relation: 10,
      capabilities: ['trade', 'tribute'], treatyIds: [],
    },
    {
      id: 'martial', name: '赤阳剑盟', archetype: 'martial',
      regionIds: ['forest', 'ruins', 'canyon'], strength: 75,
      interests: ['beast', 'danger'], relation: -10,
      capabilities: ['force', 'recruit'], treatyIds: [],
    },
    {
      id: 'arcane', name: '天机阁', archetype: 'arcane',
      regionIds: ['vein', 'ruins'], strength: 60,
      interests: ['relic', 'spirit_vein'], relation: 0,
      capabilities: ['espionage', 'refuge'], treatyIds: [],
    },
    {
      id: 'herb-guild', name: '百草丹盟', archetype: 'merchant',
      regionIds: ['marsh', 'forest'], strength: 52,
      interests: ['herb', 'trade'], relation: 15,
      capabilities: ['trade', 'tribute'], treatyIds: [],
    },
    {
      id: 'frost-blade', name: '北岭寒刀门', archetype: 'martial',
      regionIds: ['snow', 'vein', 'canyon'], strength: 68,
      interests: ['spirit_vein', 'danger'], relation: -5,
      capabilities: ['force', 'recruit'], treatyIds: [],
    },
    {
      id: 'tide-pavilion', name: '听潮阁', archetype: 'arcane',
      regionIds: ['port', 'marsh'], strength: 55,
      interests: ['trade', 'herb'], relation: 5,
      capabilities: ['espionage', 'refuge'], treatyIds: [],
    },
  ];
}
