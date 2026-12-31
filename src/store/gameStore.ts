import { getTraditionRequirement, restoreAscension } from '@/domain/sectContinuity';
import { normalizeDiscipleIdentities, syncIdentitiesWithStatus, appointGuest, appointMaster, revokeSpecialIdentity, resolveIdentity } from '@/domain/identityAuthority';
import { create } from 'zustand';
import { captureWorldYear } from '@/domain/worldYearReview';
import { createJSONStorage, persist } from 'zustand/middleware';
import { planDiscipleDepartures, planReformDepartures, isMasterProtectedDisciple, MASTER_DIRECT_KICK_REASON, pickDepartureInventories } from '@/domain/departure';
import type { DepartureInventoryBag } from '@/domain/departure';
import { canDispatchTrial, canExplore, canExploreAssistant } from '@/domain/dispatchEligibility';
import { getItemContributionUnitPrice, getMaterialContributionUnitPrice, isValidExchangeQuantity, legacyExchangeParamError } from '@/domain/contributionPricing';
import { useUIStore } from '@/store/uiStore';
import { useReformStore, candidateAge, validReformSnapshot } from '@/store/reformStore';
import { WORLD_TICKS_PER_MONTH, useClockStore } from '@/store/clockStore';
import type { Disciple, PromotionRules, Realm, DiscipleBackpackKind, EquipmentBackpackKind } from '@/types/disciple';
import { DiscipleStatusNames, RealmNames, RealmOrder, RealmStageOrder, getRealmDisplay } from '@/types/disciple';
import { STARTING_DISCIPLE_PROFILES, deriveRecruitTraits } from '@/data/startingDisciples';
import type { Building, BuildingType, ProductionTarget } from '@/types/building';
import { BuildingTypeNames } from '@/types/building';
import { RESIDENCE_TYPES, RESIDENCE_TYPES_WITH_CAVE } from '@/types/building';
import { BUILDING_CONFIGS } from '@/data/buildings';
import { BookTierNames } from '@/data/books';
import type { BookConfig, BookTier, BookType } from '@/data/books';
import { generateInitialLibraryBooks, generateRandomBook, getBookPrice } from '@/utils/bookGenerator';
import type { DiscipleStatus } from '@/types/disciple';
import { PillTypeNames } from '@/types/pill';
import type { PillInventory, PillType } from '@/types/pill';
import { ArtifactTypeNames } from '@/types/artifact';
import type { ArtifactInventory, ArtifactType } from '@/types/artifact';
import { TalismanTypeNames } from '@/types/talisman';
import type { TalismanInventory, TalismanType } from '@/types/talisman';
import { BeastTypeNames } from '@/types/beast';
import type { BeastInventory } from '@/types/beast';
import type { BeastType } from '@/types/beast';
import type { SectLevel, MonthlyReport, Notification } from '@/types/game';
import type { PeriodicReport, ReportKind } from '@/types/game';
import type { PendingEvent, EventHistoryEntry, EventStateView } from '@/types/event';
import { GAME_EVENTS, GAME_EVENT_MAP } from '@/data/events';
import { applyEventEffects, canAffordChoice, createPendingEvent, selectEvent } from '@/domain/eventEngine';
import { isEventFlagActive, ASCENSION_BUFF_WIN_RATE_BONUS } from '@/domain/eventFlags';
import { getAbsMonth } from '@/types/event';
import { TASK_MAP, MONTHLY_TASK_POOL } from '@/data/tasks';
import type { TaskStateView } from '@/types/task';
import { canClaimTask, incCounter, selectMonthlyTaskIds } from '@/domain/taskEngine';
import { SectLevelNames, SectLevelOrder, SectRelationNames } from '@/types/game';
import type { Trial, TrialReward, ContributionLog, ContributionLogType, SectHistoryEntry, AutoTradeRule, ChoiceEvent, ExplorationEncounter, ExplorationEncounterChoice, TrialType, PendingChainEvent, SectSchool, CalamityEvent, SectActiveEffect } from '@/types/game';
import {
  createInitialDisciple, createInitialBuildings, getDefaultPromotionRules, autoAssignBuilding,
  autoAssignResidence, getResidenceUpgradeCost, getCaveMansionUpgradeCost,
  migrateLegacyStarterResidence,
  getResidenceCultivationBonus,
  calculateRecruitCost, getRecruitRefreshCost, getSectDebtLimit,
  monthlyReassign,
  autoAssignManagers, autoAssignMasters, autoLearnTechniqueOnBreakthrough, pickUpgradeBook,
  calculateLectureBonus, SKYSCRAPER_TOWER_COMBAT_POWER, SKYSCRAPER_ASCENSION_STONES,
  TRAINING_GROUND_LEVEL_TABLE,
  processDiscipleDepartures, mergeDepartureInventories,
  processMonthlyLineage, ADULT_AGE, getAmbitionEffects,
  requiredResidenceTypeOf, RESIDENCE_TIER_ORDER,
  checkSectCollapse, generateBuildingEvents, generateDiscipleRelationships, generateChoiceEvent,
} from '@/utils/gameLogic';
import {
  calculateBuildingMaintenance,
  calculateBuildingOutput,
  calculateSectCombatPower,
  calculateDiscipleCombatPower,
  processMonthlyCultivation,
  processMonthlyLearning,
  canAttemptBreakthrough,
  attemptBreakthrough,
  getStageBreakthroughRequired,
  generateMonthlyReport,
  createNotification,
  createDeducingBook,
  finalizeDeducingBook,
  calculateMonthlyDeductionProgress,
  getMaxDeduceTier,
  calculateMonthlyReputationGrowth,
  getCultivationEffectBonus,
  EFFECT_CULTIVATION_BONUS_ALL,
  EFFECT_CULTIVATION_BONUS_INNER,
} from '@/utils/gameLogic';
import { randomInt, newId } from '@/utils/random';
import { recomputeCultivationSpeed, applySatisfactionPenalty, recomputeLifespan, computeMonthlyContribution, computeDiscipleStipend, computeGovernanceIncome, openingSubsidyAmount, OPENING_SUBSIDY_TOTAL } from '@/domain/balance';

import { computeDebtPressure } from '@/domain/debtPressure';
import { applyBackground, assistantRiskMultiplier } from '@/utils/gameLogic';
import { generateTrials } from '@/utils/worldGenerator';import {
  ENVOY_COST,
  applyEnvoy,
  applyTournamentDiplomacy,
  mediateSectConflict,
  sectYearlyMigrants,
  SECT_MEDIATION_COST,
  validateSectProposal,
} from '@/domain/worldSects';
import type { TournamentConfig, TournamentResult, TournamentFrequency, FrequencyTournamentConfig, TournamentHistoryEntry } from '@/types/tournament';
import { TournamentRewardTypeNames } from '@/types/tournament';
import {
  runTournament, shouldTournamentTrigger, getDefaultTournamentConfig, generateInterSectRewards,
  canManuallyHoldTournament, getDivisionName, discipleMatchesDivision,
} from '@/utils/tournament';
import {
  saveToSlot as saveToSlotUtil, loadFromSlot as loadFromSlotUtil, CURRENT_SAVE_FORMAT_VERSION,
} from '@/utils/saveSlots';
import { SHOP_ITEMS } from '@/data/shop';
import { calcRecipeMaterialContribution } from '@/data/specialMaterials';
import type { MaterialAmount, ResourceId, SpecialResourceId } from '@/types/resource';
import { getMaterialName, isResourceId } from '@/types/resource';
import { getMaterialCount, withMaterial } from '@/domain/resources';
import { boundedResourceChange } from '@/domain/resourceGuards';
import { getLearnBookAvailability } from '@/domain/learnBookEligibility';
import { normalizeBackpackItems, normalizeMaterialRewardList, normalizeSavedSpecialMaterials } from '@/domain/resourceMigration';
import { normalizeSavedDiscipleRelations } from '@/domain/discipleMigration';
import { stripLegacyBuildingCopies, getBuildingCapacityAtLevel } from '@/domain/buildingLookup';
import {
  getArtifactEncounterEffect,
  getBeastEncounterEffect,
  getEffectiveTalismanTactic,
  getTalismanUseAvailability,
  mergeEncounterEffects,
} from '@/domain/craftingEffects';
import { computeBeastGardenYield, describeBeastGardenYield } from '@/domain/beastEconomy';
import { PILL_CONFIGS } from '@/data/pills';
import { ARTIFACT_CONFIGS } from '@/data/artifacts';
import { syncLeaderboardScores } from '@/services/tapLeaderboard';
import { TALISMAN_CONFIGS } from '@/data/talismans';
import { BEAST_CONFIGS, BEAST_HABITATS, beastCaptureChance } from '@/data/beasts';
import { EXPLORATION_REGIONS, getEncountersByRegion, getRegionById } from '@/data/exploration';
import { processMonthlyWishes, getEffectiveWishStoneCost } from '@/utils/wishes';
import type { Wish } from '@/types/wish';
import type { FallenDisciple } from '@/types/enshrinement';
import { getEnshrinementBonus, canEnshrine } from '@/domain/enshrinement';
import type { SettlementGuardState } from '@/types/settlement';
import type { ContributionDayLedger, SectFactsSnapshot, SectLedgerState } from '@/types/ledger';
import { beginMonthlySettlement, createEmptySettlementGuard, validSettlementGuard } from '@/domain/settlementIdentity';
import { captureFacts } from '@/domain/realtimeSimulation';
import {
  createEmptySectLedger,
  normalizeSectLedger,
  buildSettledLedger,
  syncEventLedger,
  summarizeContributionMonth,
} from './settlementBridge';
import { createEventLedger } from '@/domain/monthlyEvents';
import { calculateIntegratedModifiers, buildingOutputMultiplier } from '@/domain/integratedModifiers';
import type { EnqueueEventInput } from '@/domain/monthlyEvents';
import type { DecorationType, SectSpaceState } from '@/types/space';
import type { ProductionOrder } from '@/types/productionOrder';
import { createOrderOffers, normalizeOrders, materialsAvailable, consumeMaterials, orderProgressPerMonth, monthIndex } from '@/domain/productionOrders';
import {
  createEmptySectSpace,
  normalizeSectSpace,
  repairLoadedSettlement,
  seedInitialSettlement,
  spaceToLedgerDrafts,
  tryPlaceFacility,
  tryRemoveFacility,
} from './spaceBridge';
import { facilityTransportMultiplier, isFacilityRoadConnected, placeRoad, recommendPlots, removeRoad, syncSpaceWithBuildings, UNIQUE_FACILITY_TYPES, validateRoad, ensurePlotGrid } from '@/domain/spacePlanning';
import { decorationById, decorationsOf, placeDecoration, removeDecoration, validateDecoration } from '@/domain/decorations';
import { sectHousingCapacity } from '@/domain/capacity';
import { settleLevyFromStock, applyLevyProgress } from '@/domain/tribute';
import { resourceLabel } from '@/domain/monthlySettlement';
import { buildRequirementReason } from '@/domain/buildRequirements';
import type { Faction, FactionState } from '@/types/faction';
import type { PoliticalState, DecreeClause, DecreeKind, TributeResourceId } from '@/types/politics';
import {
  createEmptyFactionState,
  normalizeFactionState,
  advancePoliticalMonth,
  deriveFactions,
  createDefaultPolitical,
  normalizePolitical,
} from './politicsBridge';
import {
  castVote as castPoliticalVote,
  resolveProposal as resolvePoliticalProposal,
  setAgenda,
  grantAuthorization,
  activeDecree,
} from '@/domain/legislation';
import { generateChainEvents, processPendingChainEvents, generatePriceFluctuations, calculateExpansionCost, calculateDiscipleWelfareCost, checkCalamityTrigger, generateCalamity, getSchoolTalentBonuses } from '@/utils/gameLogic';
import { CEREMONY_COOLDOWN_MONTHS, ceremonyTier, checkCeremony, rollCeremonyGift } from '@/domain/grandCeremony';
import { AUCTION_BID_TIERS, auctionQuarterKey, createAuctionOffer, resolveAuctionBid } from '@/domain/auction';
import { investRegionDevelopment as investRegionPure, nextRegionDevCost, regionProject } from '@/domain/regionDevelopment';
import {
  advanceObservatoryIntel,
  applyHerbCottageToBreakthrough,
  consumeHerbCottageHerbs,
  enhanceFundedCandidate,
  observatoryLevel,
  observatoryRiskMultiplier,
  observatoryWarningMonths,
  recruitHallCandidateCap,
  recruitHallConflictMultiplier,
  recruitHallFundCost,
  recruitHallLevel,
} from '@/domain/specialBuildings';
import {
  MATCHMAKE_COST,
  MATCHMAKE_COOLDOWN_MONTHS,
  MEDIATION_COST,
  ENTRUST_DURATION_MONTHS,
  activeEntrustments,
  advanceEntrustments,
  applyMatchmake,
  applyMediation,
  createEntrustment,
  entrustEligibility,
  entrustmentCultivationBonus,
  matchmakeEligibility,
  matchmakePairKey,
  mediateEligibility,
  type Entrustment,
} from '@/domain/discipleRelations';
import {
  applyDiscipleAssignment,
  batchAssignDisciples as batchAssignPure,
  countVacantWorkPosts,
  fillVacantPosts as fillVacantPostsPure,
  removeDiscipleFromResidence as removeDiscipleFromResidencePure,
} from '@/domain/discipleAllocation';
import { getDefaultProductionTargets } from '@/domain/productionDefaults';
import { populationTotal } from '@/domain/reform/population';
import type { AgeBand, RealmBand } from '@/domain/reform/types';

import type { WorldState } from '@/types/region';
import type { TreatyProposal } from '@/types/treaty';
import {
  createEmptyWorldState,
  normalizeWorldState,
  advanceWorldMonth,
  withTreaties,
  attachTreatyToPower,
} from './worldBridge';
import { signTreaty as signWorldTreaty, renewTreaty as renewWorldTreaty, validProposal } from '@/domain/treatySystem';
import { connected, availableRefugeRegions } from '@/domain/regionGraph';
import { verifyIntel as verifyWorldIntel } from '@/domain/intelligence';
import type { HistoryState } from '@/types/history';
import type { EventChainStateStore } from '@/types/eventChain';
import {
  createEmptyHistoryState,
  normalizeHistoryState,
  advanceHistoryMonth,
  closePeriod,
  emptyChains,
} from './historyBridge';
import { safeChains as normalizeChains } from '@/domain/eventChains';
import {
  laborCapacityOf,
  availableLaborFromPopulation, totalAssignedLabor,
} from '@/domain/laborPool';
import { PERSONALITY_SATISFACTION_MOD } from '@/data/discipleGrowth';
import { SectLevelDiscipleCap, SectLevelReputationCap, SectLevelRequirementsMap } from '@/data/sectLevels';
import { SCHOOL_TALENT_TREES } from '@/data/talents';

import { buildingCapacity, buildingConfig, buildingName, lookupBuildingName } from '@/domain/buildingLookup';

// ===== 世界事件节拍：所有随机事件都按 5 日一次的节拍掷骰，散布在整月任意时刻 =====

/** 单次节拍的异闻概率：6 次/月折算后 ≈ 24%/月，保留旧版月度手感 */
const EVENT_TRIGGER_CHANCE = 0.045;
/** 连续这么多次节拍未出异闻则保底（约 1.7 个游戏月） */
const EVENT_PITY_MISSES = 10;
/** 以下概率由月度期望（8% / 3% / 35%）按每月节拍数折算而来 */
const BUILDING_EVENT_CHANCE_PER_TICK = 0.08 / WORLD_TICKS_PER_MONTH;
const RELATION_CHANCE_PER_TICK = 0.03 / WORLD_TICKS_PER_MONTH;
const CHOICE_EVENT_CHANCE_PER_TICK = 0.35 / WORLD_TICKS_PER_MONTH;

export interface GameState {
  year: number;
  month: number;
  sectName: string;
  sectLevel: SectLevel;
  reputation: number;
  karma: number;  // 正邪度：-100（极恶）~ 100（极善），0=中立
  spiritStones: number;
  disciples: Disciple[];
  buildings: Building[];
  pillInventory: PillInventory[];
  artifactInventory: ArtifactInventory[];
  talismanInventory: TalismanInventory[];
  beastInventory: BeastInventory[];
  unlockedPillRecipes: PillType[];        // 已解锁丹方（丹堂可生产）
  unlockedArtifactRecipes: ArtifactType[]; // 已解锁图谱（炼器堂可生产）
  unlockedTalismanRecipes: TalismanType[]; // 已解锁符谱（符堂可生产）
  promotionRules: PromotionRules;
  notifications: Notification[];
  monthlyReport: MonthlyReport | null;
  showReport: boolean;
  // ===== 报告系统（月/季/年三级） =====
  reportView: ReportKind | null;
  unreadReports: Record<ReportKind, boolean>;
  /** true = 到点强制弹出；false = 仅在右下角显示未读入口 */
  reportSettings: Record<ReportKind, boolean>;
  reportHistory: MonthlyReport[];
  quarterlyReport: PeriodicReport | null;
  annualReport: PeriodicReport | null;
  // ===== 随机事件系统 =====
  pendingEvents: PendingEvent[];
  eventHistory: EventHistoryEntry[];
  eventCooldowns: Record<string, number>;
  eventFlags: Record<string, number>;
  eventCheckMisses: number;
  activeEventId: string | null;
  // ===== 第二阶段：限时生产订单 =====
  productionOrders: ProductionOrder[];
  acceptProductionOrder: (orderId: string, buildingId: string) => { ok: boolean; reason?: string };
  cancelProductionOrder: (orderId: string) => { ok: boolean; reason?: string };
  // ===== 任务系统 =====
  taskCounters: Record<string, number>;
  monthlyTaskCounters: Record<string, number>;
  monthlyTaskIds: string[];
  claimedTasks: Record<string, { year: number; month: number }>;
  // 是否曾有弟子飞升（保留旧档字段名）
  gameWon: boolean;
  victoryInfo: { discipleName: string; year: number; month: number } | null;
  herbInventory: number;
  /** 宗门口粮库存，第二阶段与灵草库存彻底分离。 */
  foodInventory: number;
  // 兑换码：一局使用一次
  redeemCodeUsed: boolean;
  ironInventory: number;    // 玄铁（炼器堂原料，兼容旧别名灵铁/矿石）
  paperInventory: number;   // 灵纸（符堂原料，兼容旧别名符纸）
  specialMaterials: Partial<Record<SpecialResourceId, number>>; // 特殊材料库存（ResourceId→数量），如 { longevity_flower: 3, spirit_crystal: 2 }
  /** 开光加工后的上品库存，键为 'pill:xxx' / 'talisman:xxx'，效果比普通品高 20% */
  refinedItems: Record<string, number>;
  contributionLogs: ContributionLog[]; // 贡献值流水（所有弟子，新记录在前）
  sectHistory: SectHistoryEntry[]; // 宗门历史事件（建筑升级/宗门晋升/宗门战争，新记录在前）
  gameStarted: boolean;
  showMainMenu: boolean;
  returnToMenuConfirm: boolean;  // 返回主菜单确认弹窗
  libraryBooks: BookConfig[]; // 藏经阁拥有的书籍
  libraryCosts: Record<BookTier, number>; // 每层藏经阁学习消耗贡献点
  trials: Trial[]; // 试炼任务列表（每年刷新）
  autoTrialEnabled: boolean; // 是否每月自动派遣空闲弟子执行可完成的试炼
  encourageDaoPartners: boolean; // 是否鼓励道侣生育（血脉系统开关）
  followedDiscipleIds: string[]; // 关注的弟子ID列表
  // 弟子心愿系统（独立于随机事件，不阻塞时钟）
  wishes: Wish[];
  // 英灵祠：寿终弟子记录（供玩家供奉）
  fallenDisciples: FallenDisciple[];
  // 大比系统
  sectTournamentConfig: TournamentConfig;        // 山门大比配置（三频率独立）
  interSectTournamentConfig: TournamentConfig;  // 宗门大比配置（三频率独立）
  lastSectTournamentResults: Record<TournamentFrequency, TournamentResult | null>;
  lastInterSectTournamentResults: Record<TournamentFrequency, TournamentResult | null>;
  lastSectTournamentYears: Record<TournamentFrequency, number>;
  lastInterSectTournamentYears: Record<TournamentFrequency, number>;
  /** 历届大比记录（最新在前，最多 50 条） */
  tournamentHistory: TournamentHistoryEntry[];
  spiritStoneHistory: { year: number; month: number; spiritStones: number; netIncome: number }[]; // 近24月灵石收支历史
  autoAppointElder: boolean; // 是否每月自动任命符合条件核心弟子为长老
  // 涌现事件系统（均由世界事件节拍随时触发，不再绑定月结算）
  choiceEvent: ChoiceEvent | null;       // 当前待处理的分支选择事件
  pendingChainEvents: PendingChainEvent[]; // 待触发的连锁事件队列
  pendingEncounters: ExplorationEncounter[]; // 探索遭遇事件队列（支持多个探索同时触发）
  unlockedExplorationRegions: string[];  // 已解锁的探索区域ID列表
  explorationMapFragments: number;        // 地图碎片（妖兽森林掉落，集齐3块解锁古战场遗迹）
  hasCompleteMap: boolean;                // 完整地图（古战场遗迹掉落，解锁天外秘境）
  autoExploreRegions: Record<string, boolean>; // 各区域自动探索开关
  monthsConsecutiveNegative: number;     // 连续灵石赤字月数
  sectCollapsed: boolean;                // 本局是否进入终结/流亡决策
  sectCollapseReason: string;            // 灭亡或失地原因
  rebuildSect: (heirId: string, refugeRegionId?: string) => { ok: boolean; reason: string };
  /** 上次举办山门大典的年月（12 个月冷却）。 */
  lastCeremony?: { year: number; month: number } | null;
  /** 拍卖会落槌记录：季度键（如 3-Q2）→ 本季结果。 */
  auctionRecords?: Record<string, { quarterKey: string; lotName: string; tierId: string; win: boolean; paid: number; rewardText: string }>;
  /** 非月结动作（大典、拍卖、兴修）的账本说明，下月月结写入账本后清空。 */
  pendingLedgerNotes?: string[];
  /** 山门大典：花灵石换声望、全体满意度与概率回礼；12 个月一次。 */
  holdCeremony: (tierId: string) => { ok: boolean; reason: string };
  /** 万宝拍卖会：按本季拍品出价（保守 / 跟价 / 志在必得），每季一次。 */
  placeAuctionBid: (tierId: string) => { ok: boolean; win?: boolean; paid?: number; reason: string };
  /** 区域兴修：拨款开发某一处重地（0→3 级），降低危险度并提升经此区商路月运量。 */
  investRegionDevelopment: (regionId: string) => { ok: boolean; reason: string; level?: number };
  /** 招贤馆「悬赏招贤」：每年一次，花灵石保底一名高天赋候选（候选直接进入本月招募名册）。 */
  lastFundedRecruitYear?: number | null;
  fundRecruitment: () => { ok: boolean; reason: string };
  /** 进行中的「托付·照拂」；旧档缺省视为空。 */
  entrustments?: Entrustment[];
  /** 撮合未成冷却：pair key → 上次撮合年月。 */
  relationCooldowns?: Record<string, { year: number; month: number }>;
  /** 人情往来 · 撮合良缘：成年未婚同门，成功率取决于性情 / 交情 / 境界差；谢媒礼 80 灵石。 */
  matchmakeDisciples: (aId: string, bId: string) => { ok: boolean; success?: boolean; chance?: number; reason: string };
  /** 人情往来 · 调解宿怨：掌门出面做和，双向解开两名弟子的宿怨；和头酒席 60 灵石。 */
  mediateRivals: (aId: string, bId: string) => { ok: boolean; reason: string };
  /** 人情往来 · 托付照拂：把一名弟子托付给资深同门照拂 6 个月（最多同时 2 桩）。 */
  entrustDisciple: (holderId: string, targetId: string) => { ok: boolean; reason: string };
  /** 批量分配：把多名弟子一次分到同一建筑（传 null 则批量撤回岗位）。 */
  batchAssignDisciples: (discipleIds: string[], buildingId: string | null) => { ok: boolean; assigned: number; skipped: number; reason: string };
  /** 一键补位：按天赋匹配把闲置弟子填进空缺堂口。 */
  fillVacantPosts: () => { ok: boolean; assigned: number; reason: string };
  // 经济系统
  priceMultipliers: Record<string, number>; // 商店物品价格倍率（0.8 ~ 1.2）
  // 宗门传承系统
  sectSchool: SectSchool | null;          // 当前宗门流派（首次晋升时选择）
  unlockedTalents: string[];              // 已解锁的天赋节点ID列表
  // 宗门气运系统
  sectFortune: number;                    // 宗门气运值（-100 ~ 100）
  activeCalamity: CalamityEvent | null;   // 当前活跃的天灾事件
  calamityWarnings: CalamityEvent[];      // 待触发的天灾预警
  activeEffects: SectActiveEffect[];      // 建筑变故/天灾的临时产出与修炼效果（按月递减）
  // 大额支出
  expansionCount: number;                 // 宗门扩张次数
  lastCalamityYear: number;               // 上次天灾触发年份
  welfareLastUsed: number; // 福利最后使用年份（三档共用冷却）
  resolveChoiceEvent: (choiceIndex: number) => void; // 处理分支选择
  initiateExploration: (regionId: string, discipleId: string, gatherHerbs?: boolean, assistantId?: string) => { ok: boolean; reason?: string }; // 发起探索
  /** 处理探索遭遇。第二参数兼容旧版 true（使用遭遇预置符），也可直接指定背包中的符箓类型 */
  resolveExplorationEncounter: (choiceIndex: number, talismanType?: TalismanType | boolean) => void;
  recruitCandidates: Disciple[];           // 招收弟子候选列表（一次招 3~5 人让玩家挑）
  clearRecruitCandidates: () => void;      // 清空候选
  // 仓库快捷交易 & 自动交易：按 ShopItem.id 存规则（键对应 SHOP_ITEMS[i].id）
  autoTrade: Record<string, AutoTradeRule>;
  setAutoTradeRule: (shopItemId: string, rule: Partial<AutoTradeRule>) => void;  // 设置/覆盖某物品的自动交易规则
  toggleAutoTrade: (shopItemId: string, enabled: boolean) => void;               // 某物品启用/停用自动交易
  nextMonth: () => void;
  dismissReport: () => void;
  openReport: (kind: ReportKind) => void;
  setReportSetting: (kind: ReportKind, enabled: boolean) => void;
  // 随机事件
  checkEventTrigger: () => PendingEvent | null;
  /** 世界事件节拍：每 5 个游戏日一次，让各类事件在月中任意时刻发生 */
  tickWorldEvents: () => void;
  openEvent: (eventId: string) => void;
  closeEvent: () => void;
  resolveEvent: (eventId: string, choiceId: string, auto?: boolean) => { ok: boolean; reason?: string; resultText?: string };
  expireEvents: () => void;
  // 任务
  claimTaskReward: (taskId: string) => { ok: boolean; reason?: string; rewardsText?: string };
  startGame: () => void;
  // 兑换码：输入"xiuxian"获得1000灵石，一局一次
  useRedeemCode: (code: string) => { ok: boolean; reason?: string; reward?: number };
  resetGame: () => void;
  newGame: (sectName?: string) => void;
  returnToMenu: () => void;
  setReturnToMenuConfirm: (value: boolean) => void;
  markNotificationRead: (id: string) => void;
  assignDiscipleToBuilding: (discipleId: string, buildingId: string | null) => void;
  /** 把弟子从指定居所移出（只动居所床位，不影响其工作岗位）。 */
  removeDiscipleFromResidence: (discipleId: string, buildingId: string) => void;
  /** 派驻/撤回无名劳力：delta 正为派入、负为撤回。受限劳力池总量与建筑岗位上限。 */
  assignLabor: (buildingId: string, delta: number) => { ok: boolean; reason?: string };
  /** 可派劳力与在岗统计（供 UI 展示 100 人的在岗/待业分工）。 */
  getLaborOverview: () => { available: number; assigned: number; idle: number; capacity: number };
  setBuildingManager: (buildingId: string, discipleId: string | null) => void;
  convertMortalToDisciple: (groupId: string, name: string) => { ok: boolean; reason?: string };
  upgradeBuilding: (buildingId: string) => boolean;
  downgradeBuilding: (buildingId: string) => { success: boolean; refundSpiritStones: number; refundReputation: number; reason?: string };
  toggleBuilding: (buildingId: string) => void;
  dismissReformCandidate: (id: string) => void;
  nameReformCandidate: (id: string, name: string) => { ok: boolean; reason?: string; cost?: number };
  demoteReformCharacter: (characterId: string) => { ok: boolean; reason?: string };  // 具名角色降层回候选名册：移除主线弟子与岗位，尊严回归（非驱逐）
  recruitDisciple: (opts?: { refresh?: boolean }) => { candidates: Disciple[] };  // 返回候选列表；生成/刷新按宗门等级收费
  recruitConfirmDisciple: (candidate: Disciple, name?: string) => { ok: boolean; reason?: string };  // 确认招收一名候选弟子（按天赋收费）
  kickDisciple: (discipleId: string) => { ok: boolean; reason?: string };  // 驱逐弟子出门
  getDiscipleById: (id: string) => Disciple | undefined;
  getBuildingById: (id: string) => Building | undefined;
  buildBuilding: (type: string) => boolean;
  enshrineDisciple: (fallenId: string) => boolean;
  unenshrineDisciple: (fallenId: string) => boolean;
  updatePromotionRules: (rules: Partial<PromotionRules>) => void;
  learnBook: (discipleId: string, bookId: string) => boolean;
  forgetBook: (discipleId: string, bookType: 'technique' | 'battle', bookId: string) => boolean;
  buyRandomBook: (tier: BookTier) => BookConfig | null; // 购买随机书
  setLibraryCost: (tier: BookTier, cost: number) => void; // 设置藏经阁学习消耗
  // 藏经阁推演功法：手动安排/取消推演任务
  startDeducingBook: (discipleId: string, type: BookType, tierOverride?: BookTier) => { success: boolean; reason?: string };
  cancelDeducingBook: (discipleId: string) => boolean;
  buyCaveMansion: (elderId: string) => boolean; // 长老购买洞府
  canPromoteSect: () => { canPromote: boolean; nextLevel: SectLevel | null; reasons: string[] }; // 检查是否可以晋升
  promoteSect: () => boolean; // 晋升宗门
  toggleFollowDisciple: (discipleId: string) => void; // 关注/取消关注弟子
  appointElder: (discipleId: string) => { success: boolean; reason?: string }; // 任命核心弟子为长老
  resignElder: (discipleId: string) => { success: boolean; reason?: string }; // 卸任长老，降为核心弟子
  setAutoAppointElder: (enabled: boolean) => void; // 设置自动任命长老开关
  setBreakthroughHold: (id: string, hold: boolean) => void;
  setDiscipleAutoDeduce: (discipleId: string, disable: boolean) => void; // 设置弟子自动推演开关
  updateSectTournamentFreqConfig: (frequency: TournamentFrequency, config: Partial<FrequencyTournamentConfig>) => void;   // 更新山门大比指定频率配置
  updateInterSectTournamentFreqConfig: (frequency: TournamentFrequency, config: Partial<FrequencyTournamentConfig>) => void; // 更新宗门大比指定频率配置
  triggerSectTournament: (frequency: TournamentFrequency) => TournamentResult | null;       // 手动触发山门大比（指定频率），返回结果或 null（CD中）
  triggerInterSectTournament: (frequency: TournamentFrequency) => TournamentResult | null;  // 手动触发宗门大比（指定频率），返回结果或 null（CD中）
  // 存档槽系统
  saveToSlot: (slotIndex: number) => { ok: boolean; reason?: string };    // 保存当前游戏到指定槽位（写盘失败返回 ok:false 不抛异常）
  loadFromSlot: (slotIndex: number) => boolean;                         // 从槽位读取游戏（成功返回 true）
  continueAutoSave: () => boolean;                                      // 从主菜单继续当前已恢复的自动档进度
  acknowledgeUnsupportedSave: () => void;
  saveFormatVersion: number;
  /** 日/月批次幂等游标；只保存稳定 ID，保证读档续跑不会重复结算。 */
  settlementGuard: SettlementGuardState;
  /** 批次 A：可解释账本、事件队列、实时摘要与年度统计。 */
  sectLedger: SectLedgerState;
  /** 批次 B：宗门空间地块、设施放置与建设队列。 */
  sectSpace: SectSpaceState;
  /** 批次 B：在指定地块建造设施；冲突时返回原因，不改动状态。 */
  placeSectFacility: (input: { facilityId: string; blueprintId: string; plotIds: string[]; level?: number }) => { ok: boolean; reason: string };
  /** 开垦新区域：校验宗门等级/声望/灵石后解锁，并生成该区域地块。 */
  unlockSectRegion: (regionId: string) => { ok: boolean; reason: string };
  /** 批次 B：拆除设施并释放地块。 */
  removeSectFacility: (facilityId: string) => void;
  /** 批次 B：启停设施。 */
  toggleSectFacility: (facilityId: string) => void;
  /** 第二阶段 2D 灰盒道路：铺设、拆除与连通性查询。 */
  placeSectRoad: (roadId: string, plotIds: string[]) => { ok: boolean; reason: string };
  removeSectRoad: (roadId: string) => { ok: boolean; reason: string };
  isFacilityRoadConnected: (facilityId: string) => boolean;
  /** 小格装饰：在 3×3 细分小格上摆放 / 拆除点缀物（灵松、石碑、石灯…），只花灵石、不产出。 */
  placeSectDecoration: (input: { type: DecorationType; cellId: string }) => { ok: boolean; reason: string };
  removeSectDecoration: (decorationId: string) => { ok: boolean; reason: string };
  /** 批次 C：派系态势、政治事件与任命记录。 */
  factionState: FactionState;
  /** 批次 C：两部法令、提案、授权与议事席位。 */
  politicalState: PoliticalState;
  /** 批次 C：将提案列入议程（掌门议程权）。 */
  setProposalAgenda: (proposalId: string) => void;
  /** 撤回或搁置外交政策议案。 */
  cancelDiplomacyPolicyProposal: () => void;
  /** 撤回或搁置治理政策议案。 */
  cancelGovernancePolicyProposal: () => void;
  /** 提交持续外交政策修改议案；通过后永久替换现行方针。 */
  proposeDiplomacyPolicy: (target: 'isolation' | 'allies' | 'trade_first') => { ok: boolean; reason: string };
  /** 提交跨领域持续施政议案；通过后长期改变对应领域的真实月结结果。 */
  proposeGovernancePolicy: (target: import('@/types/politics').GovernancePolicyId) => { ok: boolean; reason: string };
  /** 批次 C：一席一票表决并颁布/否决法案。 */
  voteOnProposal: (proposalId: string, positions: Record<string, 'for' | 'against' | 'absent'>) => { ok: boolean; reason: string; passed?: boolean };
  /** 批次 C：发起修法提案。 */
  proposeDecree: (input: { title: string; kind: DecreeKind; clause: DecreeClause; rationale: string; concession?: string }) => void;
  /** 批次 C：紧急授权（须来自现行法）。 */
  grantEmergencyAuthorization: (input: { situation: string; resourceIds: TributeResourceId[]; expiresAt: { year: number; month: number }; quota: number }) => { ok: boolean; reason: string };
  /** 批次 D：区域节点、外部势力、契约与情报。 */
  worldState: WorldState;
  /** 批次 D：跨区域商路与真实资源流。 */
  establishTradeRoute: (input: { fromRegionId: string; toRegionId: string; resourceId: 'spiritStones' | 'herbs' | 'iron' | 'paper'; monthlyAmount: number; partnerPowerId?: string }) => { ok: boolean; reason: string };
  cancelTradeRoute: (routeId: string) => { ok: boolean; reason: string };
  /** 批次 D：签订契约（交纳一次性代价）。 */
  signTreaty: (proposal: TreatyProposal) => { ok: boolean; reason: string };
  /** 批次 D：续签契约。 */
  renewTreaty: (treatyId: string) => { ok: boolean; reason: string };
  /** 天下宗门：遣使修好（每年一次，耗 20 灵石，好感 +8）。 */
  sendEnvoy: (sectId: string) => { ok: boolean; reason: string };
  /** 出面调停两宗交兵或对峙：耗 60 灵石，改宗门之间的关系，不影响玩家好感。 */
  mediateSectRelation: (aId: string, bId: string) => { ok: boolean; reason: string };
  /** 批次 D：投入灵石核实情报，披露真实数值。 */
  verifyIntel: (intelId: string, value: number) => { ok: boolean; reason: string };
  /** 批次 E：可追溯历史节点、事件链、年度/十年摘要与多结局。 */
  historyState: HistoryState;
  eventChains: EventChainStateStore;
  unsupportedSaveNotice: boolean;
  buyShopItem: (itemId: string) => { success: boolean; reason?: string };
  /** 仓库整理：批量买入同一商品，一次结算灵石与库存；配方类不支持批量（一次性解锁）。 */
  buyShopItemBatch: (itemId: string, quantity: number) => { success: boolean; bought: number; cost: number; reason?: string };
  /** 第二阶段：按市场价采购口粮，立即写入主线粮仓。 */
  buyFood: (quantity: number) => { success: boolean; reason?: string; cost?: number };
  sellShopItem: (itemId: string) => { success: boolean; reason?: string; gain?: number };
  /** 仓库整理：批量出售同一物品，一次结算灵石与库存；配方类不支持回收。 */
  sellShopItemBatch: (itemId: string, quantity: number) => { success: boolean; sold: number; gain: number; reason?: string };
  setProductionTarget: (buildingId: string, slotIndex: number, target: NonNullable<Building['productionTargets']>[number]) => void;
  clearProductionTarget: (buildingId: string, slotIndex: number) => void;
  /** 手动开炉：按当前在岗弟子与原料，立即炼制一次（复用月结同源算法），产出入库并给出反馈。 */
  craftNow: (buildingId: string) => { ok: boolean; reason?: string; produced?: { name: string; quantity: number }[] };
  // 建筑贡献度设置（玩家手动调整每建筑获取/扣除的贡献）
  setBuildingContributionSettings: (
    buildingId: string,
    settings: NonNullable<Building['contributionSettings']>,
  ) => void;
  // 弟子花贡献兑换仓库中的物品（固定标准单价由 store 计算；legacyCostParam 仅兼容旧调用并拦截脏参数）
  exchangeItemByDisciple: (
    discipleId: string,
    kind: 'pill' | 'artifact' | 'talisman' | 'beast',
    itemType: string,
    legacyCostParam?: number,
  ) => { ok: boolean; reason?: string };
  // 玩家直接赠送物品给弟子（加满意度，默认按物品等级计算，可手动覆盖）
  giftItemToDisciple: (
    discipleId: string,
    kind: 'pill' | 'artifact' | 'talisman' | 'beast',
    itemType: string,
    satisfactionBonus?: number,
  ) => { ok: boolean; reason?: string };
  equipItem: (discipleId: string, slot: 'artifact' | 'talisman' | 'beast', type: string) => boolean;
  unequipItem: (discipleId: string, slot: 'artifact' | 'talisman' | 'beast') => void;
  // 弟子背包：从宗门仓库转移物品到弟子背包（仅四类装备品；原材料走兑换/奖励）
  giveItemToDisciple: (discipleId: string, kind: EquipmentBackpackKind, itemType: string, quantity?: number) => { ok: boolean; reason?: string };
  // 弟子背包：从弟子背包取回物品到宗门仓库（含 kind='material' 原材料归还库存）
  takeItemFromDisciple: (discipleId: string, kind: DiscipleBackpackKind, itemType: string, quantity?: number) => { ok: boolean; reason?: string };
  // 弟子用贡献兑换原材料（基础或特殊），从宗门仓库转移到弟子背包
  exchangeMaterialByDisciple: (discipleId: string, resourceId: ResourceId, quantity: number, legacyCostParam?: number) => { ok: boolean; reason?: string };
  // 试炼系统
  refreshTrials: () => void;  // 刷新试炼列表（按本宗战力生成）
  dispatchDiscipleToTrial: (trialId: string, discipleId: string) => { ok: boolean; reason?: string };  // 派遣弟子执行试炼
  cancelTrial: (trialId: string) => void;  // 取消试炼（弟子返回，无奖励）
  toggleAutoTrial: () => void;  // 切换自动试炼开关
  toggleEncourageDaoPartners: () => void; // 切换「鼓励道侣生育」政策
  // 弟子心愿：应允 / 回绝
  acceptWish: (wishId: string) => { ok: boolean; reason?: string };
  rejectWish: (wishId: string) => { ok: boolean; reason?: string };
  toggleAutoExplore: (regionId: string) => void; // 切换指定区域自动探索开关
  // 灵兽系统
  buyBeast: (type: BeastType) => { ok: boolean; reason?: string };  // 按品种购买灵兽
  captureBeast: (discipleId: string, type: BeastType) => { ok: boolean; reason?: string };  // 派遣弟子前往对应栖地捕捉灵兽
  trainBeastBond: (discipleId: string) => { ok: boolean; reason?: string; level?: number };
  refineEquippedArtifact: (discipleId: string) => { ok: boolean; reason?: string; level?: number };
  studyEquippedTalisman: (discipleId: string) => { ok: boolean; reason?: string; level?: number };
  /** 战后保养：清除对应装备槽的磨损，恢复装备战力加成 */
  maintainEquipment: (discipleId: string, slot: 'artifact' | 'talisman' | 'beast') => { ok: boolean; reason?: string; cost?: number };
  /** 开光加工：把一件普通丹药或符箓炼成上品，效果提升 20% */
  polishItem: (kind: 'pill' | 'talisman', type: string) => { ok: boolean; reason?: string };
  // 手动提升弟子身份：每次晋升一级（servant→outer→inner→core→elder），检查身份/境界/贡献阈值，达标后扣贡献并写流水；破格提升（贡献不足但符合其他硬条件且玩家确认）不扣费（本实现不做破格，必须全达标）
  promoteDisciple: (discipleId: string) => { ok: boolean; reason?: string; newStatus?: DiscipleStatus; cost?: number };
  // 身份权威层玩法入口：任命客卿/掌门，或撤销特殊身份。只写 identity/tenures，不改待遇与境界，数值零风险。
  appointDiscipleIdentity: (discipleId: string, identity: 'guest' | 'master' | null) => { ok: boolean; reason?: string };
  // 查询弟子是否可以晋升下一级（返回能否晋升、下一级身份、所需条件、缺失条件说明）
  canPromoteDisciple: (discipleId: string) => {
    canPromote: boolean; nextStatus: DiscipleStatus | null; reason: string;
    minContribution?: number; minRealm?: string; minRootBone?: number;
  };
  // 洞府挑战：挑战方（必须是长老，且未住在洞府）可以挑战洞府内任一居住长老，胜者保留洞府居住权
  challengeCaveMansion: (challengerId: string, defenderId: string) => {
    success: boolean; reason?: string; winnerId?: string; loserId?: string;
  };
  // 通天塔挑战：弟子战力达到 20 万方可挑战，胜利则飞升留下宗门遗泽，失败则境界跌落一级
  challengeSkyscraperTower: (discipleId: string) => {
    success: boolean; reason?: string; ascended?: boolean;
  };
  // 宗门传承系统
  selectSchool: (school: SectSchool) => void;
  unlockTalent: (talentId: string) => { ok: boolean; reason: string };
  // 大额支出
  expandSect: () => { ok: boolean; cost?: number; newCapacity?: number; reason?: string };
  distributeWelfare: (generosityLevel: number) => { ok: boolean; cost?: number; satisfactionGain?: number; reason?: string };
}

// 物品内部 id → 玩家可读中文名（兑换/赠礼流水与通知用，杜绝英文 id 外露）
function displayItemName(kind: 'pill' | 'artifact' | 'talisman' | 'beast', type: string): string {
  const name = kind === 'pill' ? (PillTypeNames as Record<string, string>)[type]
    : kind === 'artifact' ? (ArtifactTypeNames as Record<string, string>)[type]
    : kind === 'talisman' ? (TalismanTypeNames as Record<string, string>)[type]
    : (BeastTypeNames as Record<string, string>)[type];
  return name ?? '物品';
}

/**
 * 清空某弟子的堂主身份：managerId 置空时必须同步解除 managerLocked。
 * 只置空 managerId 会留下「无堂主但已锁定」的建筑，autoAssignManagers 会永久跳过它，
 * 堂口从此再也选不出堂主（玩家手动指派也会发现此前无人管理）。
 */
function clearManager(b: Building, discipleId: string): Building {
  if (b.managerId !== discipleId) return b;
  return { ...b, managerId: null, managerLocked: false };
}
/** 跨档临时 UI 复位：新开局/读档不把上一局的商店、面板、通知浮层、围攻战报等带进新档（契约 4/6） */
function resetTransientUiForCrossGame(openingGuide: boolean): void {
  useUIStore.setState({
    activePanel: null,
    selectedDiscipleId: null,
    selectedBuildingId: null,
    showNotifications: false,
    mobileSidePanel: null,
    showShop: false,
    showOpeningGuide: openingGuide,
    eventHistoryOpen: false,
    siegeReport: null,
    requestedView: null,
    mapFocus: null,
  });
}


/**
 * 把仓库中的一件装备装到弟子槽位（赠礼 / 贡献兑换 / 直接装备共用同一套结算）：
 *  - 旧装备归还对应仓库，绝不凭空消失；
 *  - 新装备从仓库扣 1 件（数量归零自动清条目）；
 *  - 灵兽类同步增减寿元上限（与 equipItem / unequipItem 同口径）。
 */
function equipFromWarehouse(
  state: GameState,
  disciple: Disciple,
  slot: 'artifact' | 'talisman' | 'beast',
  type: string,
): { inventory: Partial<GameState>; equipped: Partial<Disciple> } {
  const oldEquipped = slot === 'artifact'
    ? disciple.equippedArtifact
    : slot === 'talisman'
      ? disciple.equippedTalisman
      : disciple.equippedBeast;
  const equipped: Partial<Disciple> = {};

  if (slot === 'artifact') {
    const list = state.artifactInventory.map(a => ({ ...a }));
    if (oldEquipped) {
      const ex = list.find(a => a.type === oldEquipped);
      if (ex) ex.quantity += 1; else list.push({ type: oldEquipped as ArtifactType, quantity: 1 });
    }
    const target = list.find(a => a.type === type);
    if (target) target.quantity -= 1;
    equipped.equippedArtifact = type as ArtifactType;
    return { inventory: { artifactInventory: list.filter(a => a.quantity > 0) }, equipped };
  }

  if (slot === 'talisman') {
    const list = state.talismanInventory.map(t => ({ ...t }));
    if (oldEquipped) {
      const ex = list.find(t => t.type === oldEquipped);
      if (ex) ex.quantity += 1; else list.push({ type: oldEquipped as TalismanType, quantity: 1 });
    }
    const target = list.find(t => t.type === type);
    if (target) target.quantity -= 1;
    equipped.equippedTalisman = type as TalismanType;
    return { inventory: { talismanInventory: list.filter(t => t.quantity > 0) }, equipped };
  }

  const list = state.beastInventory.map(b => ({ ...b }));
  let lifespanDelta = 0;
  if (oldEquipped) {
    const ex = list.find(b => b.type === oldEquipped);
    if (ex) ex.quantity += 1; else list.push({ type: oldEquipped as BeastType, quantity: 1 });
    lifespanDelta -= BEAST_CONFIGS[oldEquipped as BeastType]?.lifespanBonus ?? 0;
  }
  const target = list.find(b => b.type === type);
  if (target) target.quantity -= 1;
  lifespanDelta += BEAST_CONFIGS[type as BeastType]?.lifespanBonus ?? 0;
  equipped.equippedBeast = type as BeastType;
  if (lifespanDelta !== 0) equipped.maxAge = disciple.maxAge + lifespanDelta;
  return { inventory: { beastInventory: list.filter(b => b.quantity > 0) }, equipped };
}

// 库存累加辅助：找到同类型则 +1，否则新增条目
function addItem<T extends string>(inv: { type: T; quantity: number }[], type: T): { type: T; quantity: number }[] {
  const existing = inv.find(i => i.type === type);
  if (existing) {
    return inv.map(i => i.type === type ? { ...i, quantity: i.quantity + 1 } : i);
  }
  return [...inv, { type, quantity: 1 }];
}

// 库存扣减 1 件：数量归零则移除条目（与 addItem 对称，供出售使用）
function removeItem<T extends string>(inv: { type: T; quantity: number }[], type: T): { type: T; quantity: number }[] {
  const existing = inv.find(i => i.type === type);
  if (!existing) return inv;
  if (existing.quantity <= 1) {
    return inv.filter(i => i.type !== type);
  }
  return inv.map(i => i.type === type ? { ...i, quantity: i.quantity - 1 } : i);
}

type InventoryKey = 'pillInventory' | 'artifactInventory' | 'talismanInventory' | 'beastInventory';

// 按类型增减库存数量：delta < 0 扣减（不低于 0）；delta > 0 累加（缺条目则新增）
function adjustInv<T extends string>(inv: { type: T; quantity: number }[], type: string, delta: number): { type: T; quantity: number }[] {
  const existing = inv.find(i => i.type === type);
  if (delta < 0) {
    return inv.map(i => (i.type === type ? { ...i, quantity: Math.max(0, i.quantity + delta) } : i));
  }
  if (existing) {
    return inv.map(i => (i.type === type ? { ...i, quantity: i.quantity + delta } : i));
  }
  return [...inv, { type: type as T, quantity: delta }];
}

// 批量调整：复用 adjustInv 后剔除归零条目，供仓库整理批量买卖使用
function adjustInvBatch<T extends string>(inv: { type: T; quantity: number }[], type: string, delta: number): { type: T; quantity: number }[] {
  return adjustInv(inv, type, delta).filter(i => i.quantity > 0);
}

// 根据库存键生成 Partial<GameState> 补丁（避免计算属性名退化成 any）
function adjustInventoryInState(
  state: Pick<GameState, InventoryKey>,
  key: InventoryKey,
  type: string,
  delta: number,
): Partial<Pick<GameState, InventoryKey>> {
  switch (key) {
    case 'pillInventory':
      return { pillInventory: adjustInv(state.pillInventory, type, delta) };
    case 'artifactInventory':
      return { artifactInventory: adjustInv(state.artifactInventory, type, delta) };
    case 'talismanInventory':
      return { talismanInventory: adjustInv(state.talismanInventory, type, delta) };
    case 'beastInventory':
      return { beastInventory: adjustInv(state.beastInventory, type, delta) };
  }
}

// 工作建筑按配方生产成品：返回每个槽位的产出明细数组
// - building: 当前建筑（含 productionTargets 与 assignedDisciples）
// - state: 用于校验配方是否已解锁（unlockedPillRecipes/...）
// - mats: 当前材料累加余额（来自 nextMonth 闭包，多建筑共享同一份）
//
// 多槽位：遍历 building.productionTargets 中所有非空目标，按槽位依次生产，
// 每个槽位独立消耗材料、独立产出成品；workerCount 按槽位平均分摊。
// 修正：检查并扣除配方中【所有】材料（基础材料 灵草/玄铁/灵纸 + 特殊材料），
// 任一材料不足则该配方本月无法生产。
interface ProductionResult {
  pillType?: PillType; artifactType?: ArtifactType; talismanType?: TalismanType;
  quantity: number; herbsConsumed: number; ironConsumed: number; paperConsumed: number;
  specialConsumed: Partial<Record<SpecialResourceId, number>>; // 消耗的特殊材料 { longevity_flower: 5, ... }
  contributionCost: number;   // 本次生产消耗的原材料贡献总值
  discipleIds: string[];      // 分摊贡献的弟子 ID 列表
  skippedReason?: string;     // 跳过原因（贡献不足等）
}
function produceWorkBuilding(
  building: Building,
  state: GameState,
  mats: { herbs: number; iron: number; paper: number },
  specialMats: Partial<Record<SpecialResourceId, number>>, // 当前特殊材料库存（会被就地扣减）
  assignedDisciples: Disciple[],      // 该建筑在岗弟子（用于贡献扣减）
): ProductionResult[] {
  const targets = building.productionTargets?.filter(t => t && (t.pillType || t.artifactType || t.talismanType)) || [];
  if (targets.length === 0) return [];
  // 没有在岗弟子时静默跳过（玩家自己没派人，不必每月刷警告）
  if (assignedDisciples.length === 0) return [];

  const results: ProductionResult[] = [];
  const skipped = (
    target: ProductionTarget,
    discipleIds: string[],
    reason: string,
  ): ProductionResult => ({
    pillType: target.pillType, artifactType: target.artifactType, talismanType: target.talismanType,
    quantity: 0, herbsConsumed: 0, ironConsumed: 0, paperConsumed: 0,
    specialConsumed: {}, contributionCost: 0, discipleIds,
    skippedReason: reason,
  });
  // 工人按槽位数均分（至少1人/槽）
  const perSlotWorkers = Math.max(1, Math.floor(assignedDisciples.length / targets.length));
  // 按槽位分配弟子（顺序取 perSlotWorkers 个）
  let discipleOffset = 0;

  for (const target of targets) {
    // 按槽位分配弟子（顺序取 perSlotWorkers 个）
    const slotDisciples = assignedDisciples.slice(discipleOffset, discipleOffset + perSlotWorkers);
    discipleOffset += perSlotWorkers;
    const slotDiscipleIds = slotDisciples.map(d => d.id);

    // 多槽位但工人不够分：明确说是没人，而不是误报“贡献不足”
    if (slotDisciples.length === 0) {
      results.push(skipped(target, [], '人手不足（该槽位没有在岗弟子）'));
      continue;
    }

    // 选取配方
    let recipe: { materials: readonly MaterialAmount[] } | null = null;
    let productionCap = 0; // 该建筑单次产出上限（受工人限制）

    if (building.type === 'pill_hall' && target.pillType) {
      if (!state.unlockedPillRecipes.includes(target.pillType)) {
        results.push(skipped(target, slotDiscipleIds, `配方「${PILL_CONFIGS[target.pillType]?.name ?? target.pillType}」尚未解锁`));
        continue;
      }
      recipe = PILL_CONFIGS[target.pillType] ?? null;
      productionCap = Math.max(1, Math.floor(perSlotWorkers / 2)); // 丹药每2工人产1件
    } else if (building.type === 'forge_hall' && target.artifactType) {
      if (!state.unlockedArtifactRecipes.includes(target.artifactType)) {
        results.push(skipped(target, slotDiscipleIds, `图谱「${ARTIFACT_CONFIGS[target.artifactType]?.name ?? target.artifactType}」尚未解锁`));
        continue;
      }
      recipe = ARTIFACT_CONFIGS[target.artifactType] ?? null;
      productionCap = Math.max(1, Math.floor(perSlotWorkers / 3)); // 法器耗时，每3工人产1件
    } else if (building.type === 'talisman_hall' && target.talismanType) {
      if (!state.unlockedTalismanRecipes.includes(target.talismanType)) {
        results.push(skipped(target, slotDiscipleIds, `符谱「${TALISMAN_CONFIGS[target.talismanType]?.name ?? target.talismanType}」尚未解锁`));
        continue;
      }
      recipe = TALISMAN_CONFIGS[target.talismanType] ?? null;
      productionCap = Math.max(1, Math.floor(perSlotWorkers / 2)); // 符箓每2工人产1件
    }

    if (!recipe || recipe.materials.length === 0) {
      results.push(skipped(target, slotDiscipleIds, '配方不存在'));
      continue;
    }

    // 计算每种材料可支撑的最大产量，取最小值（库存口径统一走 getMaterialCount）
    const stockView = { herbInventory: mats.herbs, ironInventory: mats.iron, paperInventory: mats.paper, specialMaterials: specialMats };
    let maxUnits = productionCap;
    let limitingMaterial: string | null = null;
    for (const m of recipe.materials) {
      const availableUnits = Math.floor(getMaterialCount(stockView, m.resourceId) / m.amount);
      if (availableUnits < maxUnits) {
        maxUnits = availableUnits;
        limitingMaterial = getMaterialName(m.resourceId);
      }
    }
    if (maxUnits <= 0) {
      results.push(skipped(target, slotDiscipleIds, `原料不足（缺${limitingMaterial ?? '配方材料'}）`));
      continue;
    }

    // ===== 弟子自动兑换原材料：计算贡献值并检查 =====
    // 每件成品所需原材料的贡献总值
    const perUnitContrib = calcRecipeMaterialContribution(recipe.materials);
    const totalContrib = perUnitContrib * maxUnits;

    // 检查每个弟子是否有足够贡献分摊
    const perDiscipleCost = Math.ceil(totalContrib / slotDisciples.length);
    const canAfford = slotDisciples.every(d => (d.contributionPoints || 0) >= perDiscipleCost);

    if (!canAfford && perDiscipleCost > 0) {
      // 贡献不足：跳过此目标，不消耗材料
      results.push(skipped(target, slotDiscipleIds, `贡献不足（需 ${perDiscipleCost}/人）`));
      continue;
    }

    // 扣减材料并记录消耗
    let herbsConsumed = 0, ironConsumed = 0, paperConsumed = 0;
    const specialConsumed: Partial<Record<SpecialResourceId, number>> = {};
    for (const m of recipe.materials) {
      const total = m.amount * maxUnits;
      const id = m.resourceId;
      if (id === 'herb') { herbsConsumed += total; mats.herbs -= total; }
      else if (id === 'iron') { ironConsumed += total; mats.iron -= total; }
      else if (id === 'paper') { paperConsumed += total; mats.paper -= total; }
      else { specialConsumed[id] = total; specialMats[id] = (specialMats[id] ?? 0) - total; }
    }

    results.push({
      pillType: target.pillType,
      artifactType: target.artifactType,
      talismanType: target.talismanType,
      quantity: maxUnits,
      herbsConsumed, ironConsumed, paperConsumed,
      specialConsumed,
      contributionCost: totalContrib,
      discipleIds: slotDiscipleIds,
    });
  }

  return results;
}

export const createInitialState = () => {
  let buildings = createInitialBuildings();
  const disciples: Disciple[] = [];

  // 标准新局固定 10 名修炼苗子；其余 90 名普通成员保留在人口名册中。
  // 不为维持账目虚增具名弟子，也不占用普通成员的主要岗位。
  // 2026-12-21：10 名苗子改用专属人物档案生成——姓名、境界梯队、天赋倾向、
  // 性格、来历、志向、年龄、满意度各不相同，终结「全员炼气前期·杂役·100%」的
  // 克隆军团观感。档案按境界从高到低排列，师承关系因此自然成立。
  const INITIAL_DISCIPLE_COUNT = STARTING_DISCIPLE_PROFILES.length;
  for (let i = 0; i < INITIAL_DISCIPLE_COUNT; i++) {
    const profile = STARTING_DISCIPLE_PROFILES[i];
    const disciple = createInitialDisciple('servant', profile.realm, 'founding', undefined, profile);
    disciples.push(disciple);
  }

  // 为初始弟子生成师承和好友关系。
  // 档案按境界梯队从高到低排列（掌事沈砚舟筑基，其后炼气后期/中期/前期），
  // 但同一境界内仍有前/中/后之别，师傅判定要把境界阶段也算进去。
  const realmRank = (d: Disciple) =>
    RealmOrder.indexOf(d.realm) * 3 + RealmStageOrder.indexOf(d.realmStage);
  // 前两位弟子互为好友（掌事与炼气后期的首席，亦师亦友）。
  if (disciples.length >= 2) {
    disciples[0].friendIds.push(disciples[1].id);
    disciples[1].friendIds.push(disciples[0].id);
  }
  // 每位弟子从前面选一位境界严格更高者拜师（含境界阶段比较），
  // 找不到才留空——开局梯队保证除掌事外人人有师承。
  // 从 i=1 开始：次高境界也要拜掌事为师，不能因为他们互为好友就漏掉。
  for (let i = 1; i < disciples.length; i++) {
    const candidate = disciples.slice(0, i).find(
      m => realmRank(m) > realmRank(disciples[i]),
    );
    if (candidate) {
      disciples[i].masterId = candidate.id;
      if (!candidate.friendIds.includes(disciples[i].id)) {
        candidate.friendIds.push(disciples[i].id);
      }
    } else {
      disciples[i].masterId = null;
    }
    // 前两位已互为好友，其余随机选一位同辈结交。
    if (i >= 2) {
      const friendIdx = randomInt(0, i - 1);
      if (friendIdx !== i && !disciples[i].friendIds.includes(disciples[friendIdx].id)) {
        disciples[i].friendIds.push(disciples[friendIdx].id);
        if (!disciples[friendIdx].friendIds.includes(disciples[i].id)) {
          disciples[friendIdx].friendIds.push(disciples[i].id);
        }
      }
    }
  }
  
  // 开局弟子分散到各生产堂口，让"完整新手村"的每座建筑都真正运转。
  // 历史教训：曾把 10 人全塞杂役堂，导致药园/灵材作坊虽在却 0 人驻守、白扣维护费。
  // 平衡要点：杂役堂是开局唯一灵石来源，必须留足人手维持现金流；
  // 药园/灵材作坊各驻 2 人即可"活起来"（有产出、分工可见），不追求满编。
  // 具名苗子开局只修炼，不在普通生产班次占位。

  // 开局让一部分凡俗人口在杂役堂上工——"100 人不是 14 人在干活，其余闲着"。
  // 起始派 18 名无名劳力（受岗位上限封顶），后续玩家可在建筑面板自由增减。
  // 普通成员岗位只保存在人口组；不向每座建筑复制人数快照。

  // 为初始弟子分配居所
  disciples.forEach(disciple => {
    const result = autoAssignResidence(disciple, buildings);
    buildings = result.newBuildings;
  });
  
  const libraryBooks = generateInitialLibraryBooks();
  
  return {
    saveFormatVersion: CURRENT_SAVE_FORMAT_VERSION,
    settlementGuard: createEmptySettlementGuard(),
    sectLedger: createEmptySectLedger(),
    // 新档同样用建筑事实校正一遍：设施容量/启停必须等于建筑，而不是蓝图初值。
    // 开局即铺好神道、两巷与北岭驿道，并沿神道摆上石灯与赤枫（见 seedInitialSettlement）。
    sectSpace: seedInitialSettlement(syncSpaceWithBuildings(createEmptySectSpace(), buildings)),
    factionState: createEmptyFactionState(),
    politicalState: createDefaultPolitical({ year: 1, month: 1 }),
    worldState: createEmptyWorldState(),
    historyState: createEmptyHistoryState(),
    eventChains: emptyChains(),
    unsupportedSaveNotice: false,
    year: 1,
    month: 1,
    sectName: '修仙宗门',
    sectLevel: 'founding' as SectLevel,
    reputation: 10,
    karma: 0,
    spiritStones: 1000,
    disciples,
    buildings,
    // 仓库物品初始为0，需要解锁建筑后才能制作
    pillInventory: [],
    artifactInventory: [],
    talismanInventory: [],
    beastInventory: [],
    unlockedPillRecipes: ['recovery_pill'] as PillType[],
    // 飞剑图谱在配方配置里声明为入门即解锁（ARTIFACT_CONFIGS.flying_sword.unlocked=true），
    // 初始状态与之对齐，炼器堂开局才有默认可产目标。
    unlockedArtifactRecipes: ['flying_sword'] as ArtifactType[],
    unlockedTalismanRecipes: ['fire_talisman'] as TalismanType[],
    promotionRules: getDefaultPromotionRules(),
    notifications: [],
    monthlyReport: null,
    productionOrders: createOrderOffers({ year: 1, month: 1 }),
    showReport: false,
    reportView: null,
    unreadReports: { monthly: false, quarterly: false, annual: false },
    // 报告一律不自动弹窗：季/年报的全屏遮罩会盖住机要房与沙盘，打断推进时间。
    // 月结只标 unreadReports 红点，玩家在机要房「报告」或账本里主动点开。
    // 想在弹窗里手动开启自动弹出，可在报告弹窗底部的铃铛开关设置。
    reportSettings: { monthly: false, quarterly: false, annual: false },
    reportHistory: [],
    quarterlyReport: null,
    annualReport: null,
    pendingEvents: [],
    eventHistory: [],
    eventCooldowns: {},
    eventFlags: {},
    eventCheckMisses: 0,
    activeEventId: null,
    taskCounters: {},
    monthlyTaskCounters: { monthlyAdvance: 1 },
    monthlyTaskIds: selectMonthlyTaskIds(MONTHLY_TASK_POOL),
    claimedTasks: {},
    gameWon: false,
    victoryInfo: null,
    herbInventory: 20,
    foodInventory: 600,
    redeemCodeUsed: false,
    ironInventory: 10,
    paperInventory: 10,
    specialMaterials: {},
    refinedItems: {},
    contributionLogs: [],
    sectHistory: [],
    gameStarted: false,
    showMainMenu: true,
    returnToMenuConfirm: false,
    libraryBooks,
    libraryCosts: {
      qi: 100,
      foundation: 300,
      golden: 800,
      nascent: 2000,
    },
    trials: [],
    // 自动化是理解系统后的高级便利功能，新档默认由玩家主动派遣
    autoTrialEnabled: false,
    encourageDaoPartners: true,
    followedDiscipleIds: [],
    wishes: [],
    fallenDisciples: [],
    sectTournamentConfig: getDefaultTournamentConfig('sect'),
    interSectTournamentConfig: getDefaultTournamentConfig('inter-sect'),
    lastSectTournamentResults: { yearly: null, every5years: null, every10years: null },
    lastInterSectTournamentResults: { yearly: null, every5years: null, every10years: null },
    lastSectTournamentYears: { yearly: 0, every5years: 0, every10years: 0 },
    lastInterSectTournamentYears: { yearly: 0, every5years: 0, every10years: 0 },
    tournamentHistory: [],
    spiritStoneHistory: [],
    autoAppointElder: true,
    choiceEvent: null,
    pendingChainEvents: [],
    monthsConsecutiveNegative: 0,
    pendingEncounters: [],
    unlockedExplorationRegions: ['outer'],
    explorationMapFragments: 0,
    hasCompleteMap: false,
    // 自动探索由玩家明确开启，避免系统在新档中替玩家派遣弟子
    autoExploreRegions: { outer: false, forest: false, ruins: false, secret: false },
    sectCollapsed: false,
    sectCollapseReason: '',
    priceMultipliers: {},
    // 宗门传承系统
    sectSchool: null,
    unlockedTalents: [],
    // 宗门气运系统
    sectFortune: 0,
    activeCalamity: null,
    calamityWarnings: [],
    activeEffects: [],
    // 大额支出
    expansionCount: 0,
    lastCalamityYear: 0,
    welfareLastUsed: 0,
    recruitCandidates: [],
    autoTrade: {},
    // 第二优先·第 2 步：中期灵石出口（大典 / 拍卖 / 区域兴修）
    lastCeremony: null,
    auctionRecords: {},
    pendingLedgerNotes: [],
    entrustments: [],
    relationCooldowns: {},
    // 第二优先·第 3 步：招贤馆年度悬赏
    lastFundedRecruitYear: null,
  };
};

// 应用大比奖励：奖励发放给本宗冠军弟子（贡献/丹药）和宗门（灵石/声望）
function applyTournamentRewards(
  state: GameState,
  result: TournamentResult,
  freqConfig: FrequencyTournamentConfig,
) {
  let newSpiritStones = state.spiritStones;
  let newReputation = state.reputation;
  const newPillInventory = [...state.pillInventory];
  const newTalismanInventory = [...state.talismanInventory];
  const newArtifactInventory = [...state.artifactInventory];
  let newDisciples = state.disciples.map(d => ({ ...d }));
  // 贡献变化明细：调用方据此写 contributionLogs（避免此函数依赖闭包）
  const contributionChanges: { discipleId: string; amount: number; balance: number; description: string }[] = [];
  const isSect = result.scope === 'sect';
  // 实际发放的奖赏（山门大比从库存扣，库存不足时按实际扣减记录）
  const payout = { spiritStones: 0, pills: 0, talismans: 0, artifacts: 0 };
  // 冠军与领奖者一律按结果对象携带的弟子 ID 认人（阶段 3：不再按姓名反查，重名不串）
  const championDisciple = result.ourChampionId
    ? newDisciples.find(d => d.id === result.ourChampionId)
    : undefined;
  // 奖赏发给本宗名次最高的弟子（冠/亚/季军都可能）；结果缺 podiumId 时退回冠军
  const prizeDisciple = result.ourPodiumId
    ? newDisciples.find(d => d.id === result.ourPodiumId)
    : championDisciple;

  // 实物奖赏打进获奖弟子的行囊：山门大比扣的是宗门库存，必须真的给到人
  const giveToPrize = (kind: EquipmentBackpackKind, itemType: string, qty: number) => {
    if (!prizeDisciple || qty <= 0) return;
    // 与读档同源的校验入口构造背包条目，杜绝手拼非法 itemType
    const entry = normalizeBackpackItems([{ kind, itemType, quantity: qty }])[0];
    if (!entry) return;
    const backpack = prizeDisciple.backpack ? [...prizeDisciple.backpack] : [];
    const existing = backpack.find(i => i.kind === entry.kind && i.itemType === entry.itemType);
    if (existing) existing.quantity += qty;
    else backpack.push(entry);
    prizeDisciple.backpack = backpack;
  };

  if (result.ourRank > 0) {
    const earnedRewards = freqConfig.rewards.filter(r => r.rank === result.ourRank as 1 | 2 | 3);

    // 构建奖励描述文本
    const rewardDescs: string[] = [];
    earnedRewards.forEach(reward => {
      const desc = reward.type === 'pill'
        ? `${reward.pillType ?? '丹药'} ×${reward.amount}`
        : `${TournamentRewardTypeNames[reward.type]} +${reward.amount}`;
      rewardDescs.push(desc);
    });

    // 给获奖弟子记录大比历史
    if (prizeDisciple) {
      const freqName = result.frequency === 'yearly' ? '年度' : result.frequency === 'every5years' ? '五年' : '十年';
      prizeDisciple.tournamentHistory = [
        ...(prizeDisciple.tournamentHistory || []),
        {
          year: result.date.year,
          scope: result.scope,
          frequency: freqName,
          rank: result.ourRank,
          rewards: rewardDescs,
        },
      ];
    }

    earnedRewards.forEach(reward => {
      switch (reward.type) {
        case 'spiritStones':
          if (isSect) {
            // 宗门内大比：灵石从宗门库存扣除，发给弟子（不足时只发得起的部分）
            const actual = Math.max(0, Math.min(reward.amount, Math.floor(newSpiritStones)));
            newSpiritStones -= actual;
            payout.spiritStones += actual;
          } else {
            // 宗门间大比：灵石从外部获得
            newSpiritStones += reward.amount;
          }
          break;
        case 'reputation':
          newReputation += reward.amount;
          break;
        case 'contribution':
          // 贡献点发放给本宗获奖弟子，并记录变化
          if (prizeDisciple) {
            prizeDisciple.contributionPoints += reward.amount;
            const freqName = result.frequency === 'yearly' ? '年度' : result.frequency === 'every5years' ? '五年' : '十年';
            const scopeName = result.scope === 'sect' ? '山门' : '宗门';
            contributionChanges.push({
              discipleId: prizeDisciple.id,
              amount: reward.amount,
              balance: prizeDisciple.contributionPoints,
              description: `${scopeName}${freqName}大比第${result.ourRank}名奖励 +${reward.amount} 贡献`,
            });
          }
          break;
        case 'pill':
          if (reward.pillType) {
            if (isSect) {
              // 宗门内大比：丹药从库存扣除并交给获奖弟子，库存不足则只发实际有的
              const existing = newPillInventory.find(p => p.type === reward.pillType);
              const actual = Math.min(reward.amount, existing?.quantity ?? 0);
              if (existing && actual > 0) {
                existing.quantity -= actual;
                payout.pills += actual;
                giveToPrize('pill', reward.pillType, actual);
              }
            } else {
              // 宗门间大比：丹药从外部获得
              const existing = newPillInventory.find(p => p.type === reward.pillType);
              if (existing) {
                existing.quantity += reward.amount;
              } else {
                newPillInventory.push({ type: reward.pillType, quantity: reward.amount });
              }
            }
          }
          break;
        case 'talisman':
          if (reward.talismanType) {
            const talType = reward.talismanType as import('@/types/talisman').TalismanType;
            const existing = newTalismanInventory.find(t => t.type === talType);
            if (isSect) {
              // 宗门内大比：符箓从库存扣除并交给获奖弟子
              const actual = Math.min(reward.amount, existing?.quantity ?? 0);
              if (existing && actual > 0) {
                existing.quantity -= actual;
                payout.talismans += actual;
                giveToPrize('talisman', talType, actual);
              }
            } else {
              // 宗门间大比：从外部获得
              if (existing) {
                existing.quantity += reward.amount;
              } else {
                newTalismanInventory.push({ type: talType, quantity: reward.amount });
              }
            }
          }
          break;
        case 'artifact':
          if (reward.artifactType) {
            const artType = reward.artifactType as import('@/types/artifact').ArtifactType;
            const existing = newArtifactInventory.find(a => a.type === artType);
            if (isSect) {
              // 宗门内大比：法器从库存扣除并交给获奖弟子
              const actual = Math.min(reward.amount, existing?.quantity ?? 0);
              if (existing && actual > 0) {
                existing.quantity -= actual;
                payout.artifacts += actual;
                giveToPrize('artifact', artType, actual);
              }
            } else {
              // 宗门间大比：从外部获得
              if (existing) {
                existing.quantity += reward.amount;
              } else {
                newArtifactInventory.push({ type: artType, quantity: reward.amount });
              }
            }
          }
          break;
      }
    });
  }

  // 参赛者普遍收益：所有参赛弟子涨满意度与少量修为/战力经验，冠军额外加成
  const participantIds = new Set(result.ourParticipantIds ?? []);
  if (participantIds.size > 0) {
    const champExp = result.ourRank === 1 ? 10 : result.ourRank === 2 ? 5 : 3;
    newDisciples = newDisciples.map(d => {
      if (!participantIds.has(d.id)) return d;
      const isChampion = d.id === championDisciple?.id;
      const need = getStageBreakthroughRequired(d.realm, d.realmStage);
      const progressGain = Math.max(1, Math.round(need * (isChampion ? 0.03 : 0.01)));
      return {
        ...d,
        satisfaction: Math.min(100, d.satisfaction + (isChampion ? 8 : 3)),
        realmProgress: Math.min(need, d.realmProgress + progressGain),
        combatExperience: Math.min(100, (d.combatExperience || 0) + (isChampion ? champExp : 2)),
      };
    });
  }

  return { newSpiritStones, newReputation, newPillInventory, newTalismanInventory, newArtifactInventory, newDisciples, contributionChanges, payout };
}

// 由最近 N 期月报聚合出季报 / 年报
function buildPeriodicReport(kind: 'quarterly' | 'annual', history: MonthlyReport[]): PeriodicReport | null {
  const count = kind === 'quarterly' ? 3 : 12;
  const months = history.slice(-count);
  if (months.length === 0) return null;
  const last = months[months.length - 1];
  const totalIncome = months.reduce((n, m) => n + m.spiritStoneIncome.reduce((s, i) => s + i.amount, 0), 0);
  const totalExpense = months.reduce((n, m) => n + m.spiritStoneExpense.reduce((s, i) => s + i.amount, 0), 0);
  return {
    kind,
    year: last.date.year,
    quarter: kind === 'quarterly' ? Math.ceil(last.date.month / 3) : undefined,
    startMonth: months[0].date.month,
    endMonth: last.date.month,
    months,
    totalIncome,
    totalExpense,
    reputationChange: months.reduce((n, m) => n + m.reputationChange, 0),
    breakthroughCount: months.reduce((n, m) => n + m.breakthroughs.filter(b => b.success).length, 0),
    promotionCount: months.reduce((n, m) => n + m.promotions.length, 0),
    newDiscipleCount: months.reduce((n, m) => n + m.newDisciples.length, 0),
    eventCount: months.reduce((n, m) => n + m.events.length, 0),
  };
}

export function toEventView(state: GameState): EventStateView {
  return {
    year: state.year,
    month: state.month,
    sectLevel: state.sectLevel,
    reputation: state.reputation,
    karma: state.karma,
    spiritStones: state.spiritStones,
    herbInventory: state.herbInventory,
    ironInventory: state.ironInventory,
    paperInventory: state.paperInventory,
    specialMaterials: state.specialMaterials,
    disciples: state.disciples,
    buildings: state.buildings,
    otherSects: state.worldState?.sects ?? [],
    treaties: state.worldState?.treaties ?? [],
    pillInventory: state.pillInventory,
    artifactInventory: state.artifactInventory,
    talismanInventory: state.talismanInventory,
    beastInventory: state.beastInventory,
    unlockedPillRecipes: state.unlockedPillRecipes,
    unlockedArtifactRecipes: state.unlockedArtifactRecipes,
    unlockedTalismanRecipes: state.unlockedTalismanRecipes,
    refinedItems: state.refinedItems,
    libraryBooks: state.libraryBooks,
    pendingEvents: state.pendingEvents,
    eventHistory: state.eventHistory,
    eventCooldowns: state.eventCooldowns,
  };
}

function toTaskView(state: GameState): TaskStateView {
  return {
    sectLevel: state.sectLevel,
    reputation: state.reputation,
    spiritStones: state.spiritStones,
    disciples: state.disciples,
    buildings: state.buildings,
    otherSects: state.worldState?.sects ?? [],
    treaties: state.worldState?.treaties ?? [],
    beastInventory: state.beastInventory,
    gameWon: state.gameWon,
    taskCounters: state.taskCounters,
    monthlyTaskCounters: state.monthlyTaskCounters,
    claimedTasks: state.claimedTasks,
    monthlyTaskIds: state.monthlyTaskIds,
  };
}

function addToInventory<T extends string>(
  inv: { type: T; quantity: number }[],
  type: string,
  qty: number,
): { type: T; quantity: number }[] {
  if (qty <= 0) return inv;
  const existing = inv.find(i => i.type === type);
  if (existing) return inv.map(i => (i.type === type ? { ...i, quantity: i.quantity + qty } : i));
  return [...inv, { type: type as T, quantity: qty }];
}

/** 数值字段安全取值：非有限数一律回落到默认值，避免 NaN 顺着 toFixed/toLocaleString 炸穿首屏 */
function safeNumber(value: unknown, fallbackValue: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallbackValue;
}

/** 数组字段安全取值：非数组一律退化为空数组，避免 .map/.filter 在首屏崩 */
function safeArray<T>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : [];
}

/**
 * 服用丹药的唯一算法：把一枚丹药的效果折算成弟子的属性 patch。
 * 「赠送弟子」「弟子兑换」两条入口共用此函数，杜绝两套规则打架。
 *
 * 幂等语义：标记了 firstUseOnly 的丹药，其延寿效果对每个弟子只生效一次，
 * 靠 disciple.consumedPills 记录已服类型来防重复刷寿命；突破加成每次都算
 * （突破成功后由突破流程清零），回灵丹每次恢复修为。
 *
 * @returns 合并到弟子上的局部字段；未知丹药返回空对象。
 */
function computePillConsumptionPatch(
  disciple: Disciple,
  pillType: PillType,
  refined = false,
): Partial<Disciple> {
  const cfg = PILL_CONFIGS[pillType];
  if (!cfg) return {};
  const patch: Partial<Disciple> = {};
  const mult = refined ? 1.2 : 1;

  if (cfg.breakthroughBonus > 0) {
    patch.breakthroughBonus = (disciple.breakthroughBonus || 0) + cfg.breakthroughBonus * mult;
  }

  if (cfg.lifespanBonus && cfg.lifespanBonus > 0) {
    const consumed = disciple.consumedPills ?? [];
    if (!cfg.firstUseOnly || !consumed.includes(pillType)) {
      patch.maxAge = (disciple.maxAge || 0) + Math.floor(cfg.lifespanBonus * mult);
      if (cfg.firstUseOnly) {
        patch.consumedPills = [...consumed, pillType];
      }
    }
  }

  if (pillType === 'recovery_pill') {
    const req = getStageBreakthroughRequired(disciple.realm, disciple.realmStage);
    patch.realmProgress = Math.min(req, (disciple.realmProgress || 0) + Math.floor(50 * mult));
  }

  return patch;
}

/**
 * 弟子档案自愈。
 *
 * 旧档/被外部改坏的档常出现：age 写成 NaN（界面显示「NaN 岁」）、satisfaction 缺失
 * （满意度进度条宽度算成 NaN）、status/realm 是已废弃的枚举值（取色表取不到、排序拿到 -1）。
 * 这些都不会直接抛异常，但会把错误扩散到后续所有结算，所以在这里一次性修平。
 */
/** 阶段 4b：旧档里落盘的 talentDisplay 直接丢弃（展示层按 hiddenTalents 现算）。 */
function stripLegacyTalentDisplay(d: Disciple): Disciple {
  if (!('talentDisplay' in (d as unknown as Record<string, unknown>))) return d;
  const copy = { ...d } as Disciple & { talentDisplay?: unknown };
  delete copy.talentDisplay;
  return copy;
}

function sanitizeDisciples(disciples: Disciple[]): Disciple[] {
  const statuses: DiscipleStatus[] = ['mortal', 'servant', 'outer', 'inner', 'core', 'elder'];
  const realms: Realm[] = ['mortal', 'qi', 'foundation', 'golden', 'nascent', 'spirit'];
  const stages: Array<'early' | 'mid' | 'late'> = ['early', 'mid', 'late'];

  return disciples
    .filter(d => d && typeof d === 'object' && typeof d.id === 'string' && d.id.length > 0)
    .map(d => {
      const age = Math.max(0, safeNumber(d.age, 18));
      const satisfaction = Math.min(100, Math.max(0, safeNumber(d.satisfaction, 70)));
      return {
        ...stripLegacyTalentDisplay(d),
        name: typeof d.name === 'string' && d.name ? d.name : '无名',
        age,
        maxAge: Math.max(age, safeNumber(d.maxAge, 80)),
        satisfaction,
        maxSatisfactionLossWork: Math.min(20, Math.max(0, safeNumber(d.maxSatisfactionLossWork, 20))),
        maxSatisfactionLossResidence: Math.min(40, Math.max(0, safeNumber(d.maxSatisfactionLossResidence, 40))),
        realmProgress: Math.min(100, Math.max(0, safeNumber(d.realmProgress, 0))),
        cultivationSpeed: Math.max(0, safeNumber(d.cultivationSpeed, 1)),
        contributionPoints: Math.max(0, safeNumber(d.contributionPoints, 0)),
        breakthroughAttempts: Math.max(0, safeNumber(d.breakthroughAttempts, 0)),
        breakthroughBonus: safeNumber(d.breakthroughBonus, 0),
        rootScar: Math.min(100, Math.max(0, safeNumber(d.rootScar, 0))),
        attack: Math.max(0, safeNumber(d.attack, 0)),
        defense: Math.max(0, safeNumber(d.defense, 0)),
        dodge: Math.max(0, safeNumber(d.dodge, 0)),
        crit: Math.max(0, safeNumber(d.crit, 0)),
        maxHp: Math.max(1, safeNumber(d.maxHp, 100)),
        avatarSeed: Math.abs(Math.floor(safeNumber(d.avatarSeed, 1))),
        status: statuses.includes(d.status) ? d.status : 'servant',
        realm: realms.includes(d.realm) ? d.realm : 'qi',
        realmStage: stages.includes(d.realmStage) ? d.realmStage : 'early',
        learnedSecrets: safeArray(d.learnedSecrets),
        learnedBattles: safeArray(d.learnedBattles),
        buffs: safeArray(d.buffs),
        masterId: typeof d.masterId === 'string' && d.masterId ? d.masterId : null,
        friendIds: safeArray(d.friendIds).filter((id): id is string => typeof id === 'string' && !!id),
        daoPartnerId: typeof d.daoPartnerId === 'string' && d.daoPartnerId ? d.daoPartnerId : null,
        rivalId: typeof d.rivalId === 'string' && d.rivalId ? d.rivalId : null,
        ...(Array.isArray(d.parentIds) ? { parentIds: d.parentIds.filter((id): id is string => typeof id === 'string' && !!id) } : {}),
        apprenticeIds: safeArray(d.apprenticeIds),
        backpack: safeArray(d.backpack),
        milestones: safeArray(d.milestones),
        consumedPills: safeArray(d.consumedPills),
        beastBonds: Object.fromEntries(
          Object.entries(d.beastBonds ?? {}).map(([type, level]) => [
            type,
            Math.min(5, Math.max(0, Math.floor(safeNumber(level, 0)))),
          ]),
        ),
        artifactRefinements: Object.fromEntries(
          Object.entries(d.artifactRefinements ?? {}).map(([type, level]) => [type, Math.min(5, Math.max(0, Math.floor(safeNumber(level, 0))))]),
        ),
        talismanInsights: Object.fromEntries(
          Object.entries(d.talismanInsights ?? {}).map(([type, level]) => [type, Math.min(5, Math.max(0, Math.floor(safeNumber(level, 0))))]),
        ),
        equipmentWear: {
          artifact: Math.min(3, Math.max(0, Math.floor(safeNumber(d.equipmentWear?.artifact, 0)))),
          talisman: Math.min(3, Math.max(0, Math.floor(safeNumber(d.equipmentWear?.talisman, 0)))),
          beast: Math.min(3, Math.max(0, Math.floor(safeNumber(d.equipmentWear?.beast, 0)))),
        },
        tournamentHistory: safeArray(d.tournamentHistory),
      } as Disciple;
    });
}

/**
 * 建筑规整：旧档没有 laborSlots/assignedLabor 字段（无名劳力池是后加的），
 * 这里按建筑类型派生岗位数、已派驻人数归零，保证旧档平滑升级、不白屏。
 * 6b 真瘦身：旧档携带的配置副本（名称/产出/升级费/容量/描述…）一律剥离，
 * 只保留 type + level 与实例状态；读取时走 buildingLookup / BUILDING_CONFIGS，改平衡后旧档立即生效。
 */
function sanitizeBuildings(buildings: Building[]): Building[] {
  return buildings
    .filter((b): b is Building => !!b && typeof b === 'object' && typeof b.id === 'string' && b.id.length > 0)
    .map(b => {
      const refreshed = stripLegacyBuildingCopies(b);
      return {
        ...refreshed,
        laborSlots: typeof refreshed.laborSlots === 'number' && Number.isFinite(refreshed.laborSlots) && refreshed.laborSlots >= 0
          ? refreshed.laborSlots
          : laborCapacityOf(refreshed.type),
        assignedLabor: typeof refreshed.assignedLabor === 'number' && Number.isFinite(refreshed.assignedLabor) && refreshed.assignedLabor >= 0
          ? Math.floor(refreshed.assignedLabor)
          : 0,
      };
    });
}

/**
 * 自动档恢复（persist merge）的唯一入口。
 *
 * 单独抽成函数有两个理由：
 * 1) 便于回归测试 —— Node 环境下没有 localStorage，zustand persist 会提前返回、
 *    根本不挂载 api.persist，测试拿不到 merge，只能直接测这个函数；
 * 2) 这里是最危险的白屏现场 —— 旧档缺字段、类型错乱、NaN 都会在首屏渲染时炸穿整棵树。
 *    所以整段必须容错：能规整的就规整，规整不了的判为「不支持存档」，绝不允许抛出去。
 */
/** 无广告/无变现专项：旧档落盘的 adRewardTotal 读档剥离（不升版本、不拒档）。 */
function stripLegacyAdReward<T>(obj: T): T {
  const copy = { ...(obj as Record<string, unknown>) };
  delete copy.adRewardTotal;
  return copy as T;
}

export function mergeSavedGame(saved: unknown, current: GameState): GameState {
  if (saved === undefined || saved === null) return current;
  const snapshot = saved as Partial<GameState> & { clockSnapshot?: unknown };
  const reject = (): GameState => ({
    ...current,
    ...createInitialState(),
    unsupportedSaveNotice: true,
  });

  if (snapshot.saveFormatVersion !== CURRENT_SAVE_FORMAT_VERSION) return reject();
  if (!validSettlementGuard((snapshot as Record<string, unknown>).settlementGuard)) return reject();
  // 门人与殿宇是存档骨架：缺失时恢复出来只是个空壳，不如老实提示「存档不支持」
  if (!Array.isArray(snapshot.disciples) || !Array.isArray(snapshot.buildings)) return reject();

  try {
    // 自动档恢复时钟：损坏或旧档无快照时，restoreSnapshot 退回月初相位并暂停
    useClockStore.getState().restoreSnapshot(snapshot.clockSnapshot);
    // 旧档起始外门居所补床（Lv1/10 床 → Lv10/100 床），并把空间设施容量同步到建筑事实。
    const restoredBuildings = migrateLegacyStarterResidence(sanitizeBuildings(snapshot.buildings));
    const restoredSpace = repairLoadedSettlement(
      syncSpaceWithBuildings(
        normalizeSectSpace((snapshot as { sectSpace?: unknown }).sectSpace),
        restoredBuildings,
      ),
      (snapshot as { sectSpace?: unknown }).sectSpace,
    );
    // 阶段 2 读档规整：旧档材料中文键/别名 → ResourceId；背包 material: 条目、试炼奖励材料列表同步归一
    const savedMaterials = normalizeSavedSpecialMaterials((snapshot as { specialMaterials?: unknown }).specialMaterials);
    // 阶段 3 读档规整：人物关系旧档按姓名存 → 按 ID 存（重名归首个，找不到的丢弃；旧键剥离）
    const savedRelations = normalizeSavedDiscipleRelations(snapshot.disciples);
    // 读档规整（阶段 5d）：弟子背包统一成按 kind 判别的联合类型——
    // 旧档伪装成 artifact + `material:` 前缀的原材料升级为 kind='material' + ResourceId。
    const restoredDisciples = sanitizeDisciples(normalizeDiscipleIdentities(savedRelations.disciples)).map(d =>
      Array.isArray(d.backpack)
        ? { ...d, backpack: normalizeBackpackItems(d.backpack) }
        : d,
    );
    const restoredTrials = safeArray<Trial>(snapshot.trials).map(trial => {
      const rewards = trial?.rewards;
      if (!rewards || !rewards.specialMaterials?.length) return trial;
      return { ...trial, rewards: { ...rewards, specialMaterials: normalizeMaterialRewardList(rewards.specialMaterials) as TrialReward['specialMaterials'] } };
    });
    const merged = stripLegacyAdReward({
      ...current,
      ...snapshot,
      // 旧档顶层 otherSects 已在上面迁入 worldState.sects，这里清掉顶层副本，避免出现第二个事实源。
      ...({ otherSects: undefined } as Record<string, undefined>),
      // 数值：旧档缺字段或写坏时逐个兜底（白屏 bug 的根源就在这里）
      spiritStones: safeNumber(snapshot.spiritStones, current.spiritStones),
      reputation: safeNumber(snapshot.reputation, current.reputation),
      karma: safeNumber(snapshot.karma, current.karma),
      year: safeNumber(snapshot.year, current.year),
      month: safeNumber(snapshot.month, current.month),
      herbInventory: Math.max(0, safeNumber(snapshot.herbInventory, 0)) + (savedMaterials.basicExtras.herb ?? 0),
      foodInventory: Math.max(0, safeNumber(snapshot.foodInventory, 600)),
      ironInventory: Math.max(0, safeNumber(snapshot.ironInventory, 0)) + (savedMaterials.basicExtras.iron ?? 0),
      paperInventory: Math.max(0, safeNumber(snapshot.paperInventory, 0)) + (savedMaterials.basicExtras.paper ?? 0),
      specialMaterials: savedMaterials.specialMaterials,
      monthsConsecutiveNegative: Math.max(0, safeNumber(snapshot.monthsConsecutiveNegative, 0)),
      // 数组：非数组一律退化，避免下游 .map/.filter 崩
      disciples: restoredDisciples,
      buildings: restoredBuildings,
      recruitCandidates: safeArray(snapshot.recruitCandidates),
      fallenDisciples: safeArray(snapshot.fallenDisciples),
      pillInventory: safeArray(snapshot.pillInventory),
      artifactInventory: safeArray(snapshot.artifactInventory),
      talismanInventory: safeArray(snapshot.talismanInventory),
      beastInventory: safeArray(snapshot.beastInventory),
      unlockedPillRecipes: safeArray(snapshot.unlockedPillRecipes),
      unlockedArtifactRecipes: safeArray(snapshot.unlockedArtifactRecipes),
      unlockedTalismanRecipes: safeArray(snapshot.unlockedTalismanRecipes),
      notifications: safeArray(snapshot.notifications),
      reportHistory: safeArray(snapshot.reportHistory),
      productionOrders: normalizeOrders(snapshot.productionOrders, { year: safeNumber(snapshot.year, current.year), month: safeNumber(snapshot.month, current.month) }),
      pendingEvents: safeArray(snapshot.pendingEvents),
      eventHistory: safeArray(snapshot.eventHistory),
      monthlyTaskIds: safeArray(snapshot.monthlyTaskIds),
      contributionLogs: safeArray(snapshot.contributionLogs),
      sectHistory: safeArray(snapshot.sectHistory),
      libraryBooks: safeArray(snapshot.libraryBooks),
      trials: restoredTrials,
      followedDiscipleIds: safeArray(snapshot.followedDiscipleIds),
      wishes: safeArray(snapshot.wishes),
      tournamentHistory: safeArray(snapshot.tournamentHistory),
      pendingChainEvents: safeArray(snapshot.pendingChainEvents),
      pendingEncounters: safeArray<ExplorationEncounter>(snapshot.pendingEncounters).map(encounter => ({
        ...encounter,
        choices: Array.isArray(encounter.choices) ? encounter.choices.map(choice => ({
          ...choice,
          effects: {
            ...choice.effects,
            failure: {
              ...(choice.effects?.failure ?? { notificationText: '' }),
              injuryReduction: choice.effects?.failure?.injuryReduction ?? 0,
            },
          },
        })) : [],
      })),
      unlockedExplorationRegions: safeArray(snapshot.unlockedExplorationRegions),
      unlockedTalents: safeArray(snapshot.unlockedTalents),
      calamityWarnings: safeArray(snapshot.calamityWarnings),
      activeEffects: safeArray(snapshot.activeEffects),
      // 灭亡标记只认显式 true，防止字符串 'false' 之类把玩家锁在灭亡界面
      sectCollapsed: snapshot.sectCollapsed === true,
      // 主菜单属于会话导航态：恢复「已开始的存档」时直接进入游戏，绝不把 showMainMenu:true 持久恢复成主菜单死胡同
      showMainMenu: snapshot.gameStarted === false ? snapshot.showMainMenu !== false : false,
      rebuildSect: current.rebuildSect,
      // 分系统状态：交给各自的规整函数
      sectLedger: normalizeSectLedger((snapshot as { sectLedger?: unknown }).sectLedger),
      sectSpace: restoredSpace,
      factionState: normalizeFactionState((snapshot as { factionState?: unknown }).factionState),
      politicalState: normalizePolitical((snapshot as { politicalState?: unknown }).politicalState, {
        year: safeNumber(snapshot.year, current.year),
        month: safeNumber(snapshot.month, current.month),
      }),
      worldState: normalizeWorldState((snapshot as { worldState?: unknown }).worldState, (snapshot as { otherSects?: unknown }).otherSects),
      historyState: normalizeHistoryState((snapshot as { historyState?: unknown }).historyState),
      eventChains: normalizeChains((snapshot as { eventChains?: unknown }).eventChains),
    } as GameState);

    // 全量字段类型契约兜底：手抄 safeArray / safeNumber 名单总会漏项（曾漏 24 个容器字段及 sectSchool 等顶层数值、
    // sectName 等字符串、choiceEvent 等可空字段，NaN ?? 默认值 无法拦截 NaN）。
    // 从 createInitialState() 自动派生各字段初始类型逐项兜底，并对容器内部非有限数值深度归零消毒；
    // 骨架三件套（disciples/buildings/settlementGuard）有上方明确拒档与专项清洗语义，不在通用兜底之列。
    const initialTemplate = createInitialState() as unknown as Record<string, unknown>;
    const mergedRec = merged as unknown as Record<string, unknown>;
    const currentRec = current as unknown as Record<string, unknown>;
    const skeletonKeys = new Set(['disciples', 'buildings', 'settlementGuard']);
    const replaceNonFiniteDeep = (val: unknown, depth = 0): unknown => {
      if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
      if (!val || typeof val !== 'object' || depth >= 5) return val;
      if (Array.isArray(val)) return val.map(item => replaceNonFiniteDeep(item, depth + 1));
      const out: Record<string, unknown> = { ...(val as Record<string, unknown>) };
      for (const k of Object.keys(out)) out[k] = replaceNonFiniteDeep(out[k], depth + 1);
      return out;
    };
    for (const [key, initVal] of Object.entries(initialTemplate)) {
      if (skeletonKeys.has(key)) continue;
      const v = mergedRec[key];
      if (Array.isArray(initVal)) {
        if (!Array.isArray(v)) {
          const cur = currentRec[key];
          mergedRec[key] = Array.isArray(cur) ? [...cur] : [...initVal];
        } else {
          mergedRec[key] = replaceNonFiniteDeep(v);
        }
      } else if (initVal !== null && typeof initVal === 'object') {
        if (v === null || typeof v !== 'object' || Array.isArray(v)) {
          const cur = currentRec[key];
          mergedRec[key] = cur !== null && typeof cur === 'object' && !Array.isArray(cur)
            ? { ...(cur as Record<string, unknown>) }
            : { ...(initVal as Record<string, unknown>) };
        }
        mergedRec[key] = replaceNonFiniteDeep(mergedRec[key]);
      } else if (typeof initVal === 'number') {
        if (typeof v !== 'number' || !Number.isFinite(v)) {
          const cur = currentRec[key];
          mergedRec[key] = typeof cur === 'number' && Number.isFinite(cur) ? cur : initVal;
        }
      } else if (typeof initVal === 'string') {
        if (typeof v !== 'string') {
          const cur = currentRec[key];
          mergedRec[key] = typeof cur === 'string' ? cur : initVal;
        }
      } else if (typeof initVal === 'boolean') {
        if (typeof v !== 'boolean') {
          const cur = currentRec[key];
          mergedRec[key] = typeof cur === 'boolean' ? cur : initVal;
        }
      } else if (initVal === null) {
        // 初始为 null 的可空联合字段（string|object|number|null）：允许正常非空值，只拦截 undefined 与非有限数值
        if (v === undefined || (typeof v === 'number' && !Number.isFinite(v))) {
          const cur = currentRec[key];
          mergedRec[key] = cur !== undefined && !(typeof cur === 'number' && !Number.isFinite(cur)) ? cur : null;
        }
      }
    }
    // 跨 store 快照随手动槽载荷携带：mergeSavedGame 返回的主状态不消费它，若被污染为非对象（如 NaN）直接剥离，
    // 避免坏值随自动档持久化再次落盘（手动槽恢复走 loadFromSlot 的 validReformSnapshot 门槛）。
    if ('reformSnapshot' in mergedRec && (mergedRec.reformSnapshot === null || typeof mergedRec.reformSnapshot !== 'object' || Array.isArray(mergedRec.reformSnapshot))) {
      delete mergedRec.reformSnapshot;
    }
    return merged;
  } catch {
    return reject();
  }
}

/**
 * 手动灵石收支自动记账纪元（契约 8.2 / 成因 R4 清单手抄）。
 * 新开局、读档、重置时递增，避免把整局切换误记成「月内其他收支」。
 */
let autoLedgerEpoch = 0;
function bumpAutoLedgerEpoch(): void { autoLedgerEpoch += 1; }
/** 上一次经过包装器的 set 所见的纪元；bump（新开局/读档/重置）发生在 set 之前，
 *  因此「纪元 ≠ 上次所见」即代表本笔 set 属于整局切换，必须跳过自动记账，
 *  否则同月新开局/读档的余额差会被误记成「月内其他收支」假备注。 */
let autoLedgerLastSeenEpoch = 0;

export const useGameStore = create<GameState>()(
  persist(
    (rawSet, get) => {
      // 所有 action 的 set 均经此包装：同月内余额变化且 action 未自行写 pendingLedgerNotes 时，
      // 自动按前后差额补一条可解释备注。新增手动收支 action 不再依赖手抄备注清单。
      const set: typeof rawSet = (partial, replace) => {
        const before = get();
        const beforeNotes = before.pendingLedgerNotes?.length ?? 0;
        const entryEpoch = autoLedgerEpoch;
        const beforeMonth = before.year * 12 + before.month;
        rawSet(partial, replace);
        const after = get();
        // 整局切换识别：bump 在两次 set 之间递增过 → 本笔 set 是新开局/读档/重置本身或其伴随调用
        if (entryEpoch !== autoLedgerLastSeenEpoch) {
          autoLedgerLastSeenEpoch = entryEpoch;
          return;
        }
        autoLedgerLastSeenEpoch = entryEpoch;
        if (!after.gameStarted || after.showMainMenu) return;
        if (after.year * 12 + after.month !== beforeMonth) return;
        const delta = after.spiritStones - before.spiritStones;
        if (!Number.isFinite(delta)) return;
        const rounded = Math.round(delta);
        if (rounded === 0) return;
        const notes = after.pendingLedgerNotes ?? [];
        if (notes.length > beforeNotes) return;
        rawSet({
          pendingLedgerNotes: [
            ...notes,
            `月内其他收支：${rounded > 0 ? '+' : ''}${rounded} 灵石（兑换/任务/坊市等手工往来）`,
          ].slice(-40),
        });
      };

      return {
      ...createInitialState(),
      
      startGame: () => {
        set({ gameStarted: true, showMainMenu: false });
      },
      
      resetGame: () => {
        bumpAutoLedgerEpoch();
        const initial = createInitialState();
        set(initial);
        // 具名弟子是人口的一部分：从杂役组扣出，保证「人口组 + 具名」= 开局总人口
        useReformStore.getState().resetForNewGame(initial.disciples.length);
        useReformStore.getState().hydrateFromGame(get());
        useClockStore.getState().reset();
        resetTransientUiForCrossGame(false);
      },
      
      newGame: (sectName?: string) => {
        bumpAutoLedgerEpoch();
        const trimmedName = sectName && sectName.trim() ? sectName.trim() : '修仙宗门';
        const newState = createInitialState();
        useReformStore.getState().resetForNewGame(newState.disciples.length);
        useClockStore.getState().reset();
        set({
          ...newState,
          sectName: trimmedName,
          showMainMenu: false,
          gameStarted: true,
          // 彩蛋：宗门名设定为 6666 时，初始灵石 10000、声望 1000
          ...(trimmedName === '6666' ? { spiritStones: 10000, reputation: 1000 } : {}),
        });
        // 契约 6：新开局立即水合治理层（不靠政务面板 useEffect），状态驱动派系/掌门同步
        useReformStore.getState().hydrateFromGame(get());
        useReformStore.getState().syncFromDisciples(get().disciples, get().year);
        // 跨档 UI 复位后，只开启本局的开局引导弹窗
        resetTransientUiForCrossGame(true);
      },
      
      returnToMenu: () => {
        set({ showMainMenu: true });
      },

      continueAutoSave: () => {
        const s = get();
        if (!s.gameStarted || !Array.isArray(s.disciples) || s.disciples.length === 0) return false;
        set({ showMainMenu: false, gameStarted: true });
        return true;
      },

      setReturnToMenuConfirm: (value: boolean) => {
        set({ returnToMenuConfirm: value });
      },

      rebuildSect: (heirId: string, refugeRegionId?: string) => {
        const state = get();
        const heir = state.disciples.find(d => d.id === heirId && d.status !== 'mortal' && d.identity !== 'deceased' && d.identity !== 'departed');
        if (!state.sectCollapsed || state.worldState.sectExiled !== true) return { ok: false, reason: '当前没有可重建的流亡宗门' };
        if (!heir) return { ok: false, reason: '传人必须是仍在册的修行弟子' };
        const date = { year: state.year, month: state.month };
        const refuges = availableRefugeRegions(state.worldState);
        const refuge = refuges.find(region => region.id === refugeRegionId) ?? (refugeRegionId ? undefined : refuges[0]);
        if (!refuge) return { ok: false, reason: '周边已无可落脚的安全区域，道统无法在此重建' };
        const newWorld = {
          ...state.worldState,
          sectExiled: false,
          sectRegionId: refuge.id,
          regions: state.worldState.regions.map(r => r.id === refuge.id ? { ...r, controlledBy: undefined } : r),
          tradeRoutes: [],
        };
        const history = { id: `rebuild-${state.year}-${state.month}-${heir.id}`, type: 'sect_promote' as const, date, title: '流亡传人重立山门', description: `${heir.name}携道统迁至「${refuge.name}」重立山门。仅保留少量可携资源，旧地与旧商路未能带走。` };
        useReformStore.getState().rebuildFromHeir(heir, state.disciples, date);
        const newDisciple = { ...heir, status: 'elder' as const, identity: 'master' as const, assignedBuilding: null, onTrialId: undefined, isBreakingThrough: false };
        set({ sectCollapsed: false, sectCollapseReason: '', sectName: `${state.sectName}·流亡`, sectLevel: 'founding', sectSchool: null, spiritStones: Math.max(0, Math.floor(state.spiritStones * 0.1)), herbInventory: Math.floor(state.herbInventory * 0.1), ironInventory: Math.floor(state.ironInventory * 0.1), paperInventory: Math.floor(state.paperInventory * 0.1), buildings: [], sectSpace: createEmptySectSpace(), disciples: [newDisciple], worldState: newWorld, productionOrders: [], trials: [], pendingEncounters: [], pendingEvents: [], choiceEvent: null, pendingChainEvents: [], activeEventId: null, reportView: null, showReport: false, entrustments: [], wishes: (state.wishes || []).filter(w => w.discipleId === heir.id), followedDiscipleIds: (state.followedDiscipleIds || []).filter(id => id === heir.id), monthsConsecutiveNegative: 0, notifications: [createNotification('success', '道统重立', `${heir.name}在「${refuge.name}」成为流亡宗门的首任掌门；保留的普通人口转入暂避安置，旧产业与商路尽失。`, date), ...state.notifications].slice(0, 50), sectHistory: [history, ...state.sectHistory].slice(0, 200) });
        useClockStore.getState().restoreSnapshot(null);
        return { ok: true, reason: `由${heir.name}携道统重立山门，保留十分之一资源。` };
      },
      resolveChoiceEvent: (choiceIndex: number) => {
        const state = get();
        if (!state.choiceEvent) return;
        const choice = state.choiceEvent.choices[choiceIndex];
        if (!choice) return;
        const { spiritStoneChange, reputationChange, karmaChange, satisfactionChange, notificationText } = choice.effects;
        const currentDate = { year: state.year, month: state.month };
        const newNotifications: Notification[] = [
          createNotification('info', state.choiceEvent.title, notificationText, currentDate),
          ...state.notifications,
        ].slice(0, 50);
        // 满意度变化影响所有弟子
        const satChange = satisfactionChange ?? 0;
        const updatedDisciples = satChange !== 0
          ? state.disciples.map(d => ({ ...d, satisfaction: Math.max(0, Math.min(100, d.satisfaction + satChange)) }))
          : state.disciples;
        // 生成连锁事件
        const currentMonthTotal = state.year * 12 + state.month;
        const newChainEvents = generateChainEvents(
          state.choiceEvent.id,
          choice.label,
          currentMonthTotal,
        );
        const updatedChainEvents = [...state.pendingChainEvents, ...newChainEvents];
        set({
          spiritStones: boundedResourceChange(state.spiritStones, spiritStoneChange ?? 0),
          reputation: boundedResourceChange(state.reputation, reputationChange ?? 0),
          karma: Math.max(-100, Math.min(100, state.karma + (karmaChange ?? 0))),
          disciples: updatedDisciples,
          choiceEvent: null,
          pendingChainEvents: updatedChainEvents,
          notifications: newNotifications,
        });
      },

      // 发起探索（创建探索试炼）
      initiateExploration: (regionId: string, discipleId: string, gatherHerbs?: boolean, assistantId?: string) => {
        const state = get();
        if (!state.unlockedExplorationRegions.includes(regionId)) {
          return { ok: false, reason: '该区域尚未解锁' };
        }
        const region = getRegionById(regionId);
        if (!region) return { ok: false, reason: '区域不存在' };
        const disciple = state.disciples.find(d => d.id === discipleId);
        if (!disciple) return { ok: false, reason: '弟子不存在' };
        const leaderCheck = canExplore(disciple);
        if (!leaderCheck.ok) return { ok: false, reason: leaderCheck.reason || '该弟子当前无法外出探索' };

        if (state.trials.some(t => t.type === region.trialType && t.status === 'in_progress')) return { ok: false, reason: '该区域已有探索队' };
        const assistant = state.disciples.find(d => d.id === assistantId);
        if (assistantId) {
          if (!assistant || assistant.id === discipleId) return { ok: false, reason: '随行弟子当前无法出发' };
          const assistantCheck = canExploreAssistant(assistant);
          if (!assistantCheck.ok) return { ok: false, reason: `随行弟子不可同行：${assistantCheck.reason || '状态不符'}` };
        }
        if (gatherHerbs && regionId !== 'outer') return { ok: false, reason: '仅山门外围可定向采药' };
        const cost = (gatherHerbs ? 8 : 0) + (assistant ? 5 : 0);
        if (cost > 0 && state.spiritStones < cost) return { ok: false, reason: '出行盘缠不足' };

        // 按区域设置基础保底奖励
        const baseRewards: TrialReward = (() => {
          switch (region.id) {
            case 'outer':
              return { spiritStones: 10, reputation: 3, herbs: 5, combatExperience: 3, description: '探索收获（灵石+10，声望+3，灵草+5，战力经验+3）' };
            case 'forest':
              return { spiritStones: 30, reputation: 8, herbs: 10, iron: 3, combatExperience: 5, description: '探索收获（灵石+30，声望+8，灵草+10，玄铁+3，战力经验+5）' };
            case 'ruins':
              return { spiritStones: 80, reputation: 15, iron: 8, paper: 5, specialMaterials: [{ resourceId: 'spirit_jade', amount: 1 }], combatExperience: 8, description: '探索收获（灵石+80，声望+15，玄铁+8，灵纸+5，灵玉×1，战力经验+8）' };
            case 'secret':
              return { spiritStones: 200, reputation: 30, herbs: 20, iron: 15, paper: 10, specialMaterials: [{ resourceId: 'void_stone', amount: 1 }, { resourceId: 'seven_treasure_sand', amount: 1 }], combatExperience: 12, description: '探索收获（灵石+200，声望+30，灵草+20，玄铁+15，灵纸+10，空冥石×1，七宝砂×1，战力经验+12）' };
            default:
              return { spiritStones: 10, reputation: 3, description: '探索收获' };
          }
        })();

        // 创建探索试炼
        const newTrial: Trial = {
          id: newId('trial'),
          type: region.trialType as TrialType,
          name: `${gatherHerbs ? '采药' : '探索'}·${region.name}`,
          description: `派遣弟子 ${disciple.name} 前往「${region.name}」探索游历，预计耗时 ${region.baseDurationMonths} 个月。`,
          difficulty: 'normal',
          requiredPower: region.minPower,
          durationMonths: region.baseDurationMonths,
          rewards: gatherHerbs ? { herbs: 24, combatExperience: 1, description: '灵草 +24，可供丹房炼丹' } : baseRewards,
          riskRate: region.riskRate * assistantRiskMultiplier(assistant, gatherHerbs) * observatoryRiskMultiplier(state.buildings),
          injuryRate: region.riskRate * 0.5,
          status: 'in_progress',
          assignedDiscipleId: discipleId,
          startYear: state.year,
          startMonth: state.month,
          progress: 0,
          generatedYear: state.year,
        };

        const updatedDisciples = state.disciples.map(d =>
          d.id === discipleId || d.id === assistantId ? { ...d, onTrialId: newTrial.id } : d,
        );

        set({
          spiritStones: state.spiritStones - cost,
          trials: [...state.trials, newTrial],
          disciples: updatedDisciples,
          // 盘缠是月内手动支出：写具名备注，避免落入「月内其他收支」的错文案自动备注
          ...(cost > 0 ? { pendingLedgerNotes: [...(state.pendingLedgerNotes ?? []), `探索「${region.name}」盘缠：耗 ${cost} 灵石`].slice(-40) } : {}),
          notifications: [
            createNotification('info', '探索出发', `弟子 ${disciple.name} 启程前往「${region.name}」探索，预计 ${region.baseDurationMonths} 个月后返回。`, { year: state.year, month: state.month }),
            ...state.notifications,
          ].slice(0, 50),
        });
        return { ok: true };
      },

      // 处理探索遭遇选择（处理队列中的第一个遭遇）
      resolveExplorationEncounter: (choiceIndex, talismanArg = false) => {
        const state = get();
        if (state.pendingEncounters.length === 0) return;
        const encounter = state.pendingEncounters[0];
        const choice = encounter.choices[choiceIndex];
        if (!choice) return;
        const currentDate = { year: state.year, month: state.month };

        // 兼容旧调用：true 表示使用遭遇预置符；新调用直接指定背包中的符箓类型
        const talismanType: TalismanType | undefined =
          typeof talismanArg === 'string'
            ? talismanArg
            : talismanArg === true
              ? encounter.supportTalisman
              : undefined;
        const refinedKey = talismanType ? `talisman:${talismanType}` : '';
        const useRefined = !!refinedKey && (state.refinedItems[refinedKey] ?? 0) > 0;
        const tactic = talismanType ? getEffectiveTalismanTactic(talismanType, useRefined) : undefined;
        const talismanInventoryIndex = talismanType && !useRefined
          ? state.talismanInventory.findIndex(item => item.type === talismanType && item.quantity > 0)
          : -1;
        if (talismanType && !useRefined && talismanInventoryIndex < 0) return;
        if (talismanType && !getTalismanUseAvailability(tactic, choice.successChance).canUse) return; // 无任何正向收益时不浪费符（UI 同步禁用并提示原因）
        const talismanInventory = talismanInventoryIndex >= 0
          ? state.talismanInventory.map((item, index) => index === talismanInventoryIndex ? { ...item, quantity: item.quantity - 1 } : item)
          : state.talismanInventory;
        const effectiveSuccessChance = tactic
          ? Math.min(0.95, choice.successChance + (tactic.successChance ?? 0))
          : choice.successChance;
        const roll = Math.random();
        const isSuccess = roll < effectiveSuccessChance;
        const eff: Partial<ExplorationEncounterChoice['effects']['success'] & ExplorationEncounterChoice['effects']['failure']> =
          isSuccess ? choice.effects.success : choice.effects.failure;
        const bonusHerb = tactic?.herbBonus ?? 0;
        const bonusSpirit = tactic?.spiritStoneBonus ?? 0;

        // 更新状态（移除已处理的第一个遭遇）
        const updates: Partial<GameState> = {
          pendingEncounters: state.pendingEncounters.slice(1),
          talismanInventory,
          refinedItems: useRefined
            ? { ...state.refinedItems, [refinedKey]: (state.refinedItems[refinedKey] ?? 0) - 1 }
            : state.refinedItems,
          notifications: [
            createNotification(
              isSuccess ? 'success' : 'warning',
              encounter.name,
              eff.notificationText,
              currentDate,
            ),
            ...state.notifications,
          ].slice(0, 50),
        };

        // 应用效果
        if (isSuccess) {
          if (eff.spiritStones || bonusSpirit) {
            updates.spiritStones = (state.spiritStones + (eff.spiritStones ?? 0)) + bonusSpirit;
          }
          if (eff.reputation) updates.reputation = state.reputation + (eff.reputation ?? 0);
          if (eff.herb || bonusHerb) {
            updates.herbInventory = (state.herbInventory + (eff.herb ?? 0)) + bonusHerb;
          }
          if (eff.iron) updates.ironInventory = state.ironInventory + (eff.iron ?? 0);
          if (eff.paper) updates.paperInventory = state.paperInventory + (eff.paper ?? 0);
          if (eff.specialMaterials) {
            const newSpec = { ...state.specialMaterials };
            for (const mat of eff.specialMaterials) {
              newSpec[mat.resourceId] = (newSpec[mat.resourceId] ?? 0) + mat.amount;
            }
            updates.specialMaterials = newSpec;
          }
        } else {
          if (eff.spiritStones) updates.spiritStones = state.spiritStones + (eff.spiritStones ?? 0);
          const injuryReduction = Math.max(0, Math.min(0.9, (eff.injuryReduction ?? 0) + (tactic?.injuryReduction ?? 0)));
          const injuryPrevented = !!eff.discipleInjury && injuryReduction > 0 && Math.random() < injuryReduction;
          if (eff.discipleInjury && encounter.trialId && !injuryPrevented) {
            const restore = tactic?.satisfactionRestore ?? 0;
            const updatedDisciples = state.disciples.map(d =>
              d.onTrialId === encounter.trialId
                ? { ...d, satisfaction: Math.max(0, Math.min(100, d.satisfaction - 15 + restore)) }
                : d,
            );
            updates.disciples = updatedDisciples;
          }
          if (injuryPrevented) {
            updates.notifications = [
              createNotification('success', '护行生效', '随行法器、灵兽与符箓挡下了这次伤势，弟子安然无恙。', currentDate),
              ...updates.notifications!,
            ].slice(0, 50);
          }
        }

        if (talismanType) {
          updates.notifications = [
            createNotification('info', '战术符箓', `消耗 ${TalismanTypeNames[talismanType]}×1：${tactic?.label ?? ''}`, currentDate),
            ...(updates.notifications ?? []),
          ].slice(0, 50);
        }

        // 战后磨损：随行弟子本次遭遇中使用的装备各累积 1 点磨损（上限 3）
        if (encounter.trialId) {
          const worn = (updates.disciples ?? state.disciples).map(d =>
            d.onTrialId === encounter.trialId
              ? {
                  ...d,
                  equipmentWear: {
                    artifact: Math.min(3, (d.equipmentWear?.artifact ?? 0) + (d.equippedArtifact ? 1 : 0)),
                    talisman: Math.min(3, (d.equipmentWear?.talisman ?? 0) + (d.equippedTalisman ? 1 : 0)),
                    beast: Math.min(3, (d.equipmentWear?.beast ?? 0) + (d.equippedBeast ? 1 : 0)),
                  },
                }
              : d,
          );
          updates.disciples = worn;
        }

        set(updates);
      },

      useRedeemCode: (code: string) => {
        const state = get();
        if (!state.gameStarted) return { ok: false, reason: '游戏未开始' };
        if (state.redeemCodeUsed) return { ok: false, reason: '兑换码已使用过' };
        if (code.trim().toLowerCase() !== 'xiuxian') return { ok: false, reason: '兑换码无效' };
        const reward = 1000;
        const currentDate = { year: state.year, month: state.month };
        set({
          spiritStones: state.spiritStones + reward,
          redeemCodeUsed: true,
          pendingLedgerNotes: [...(state.pendingLedgerNotes ?? []), `兑换码「xiuxian」：获 ${reward} 灵石`].slice(-40),
          notifications: [
            createNotification('success', '兑换成功', `输入兑换码获得 ${reward} 灵石`, currentDate),
            ...state.notifications,
          ].slice(0, 50),
        });
        return { ok: true, reward };
      },

      acceptProductionOrder: (orderId, buildingId) => {
        const state = get();
        const order = state.productionOrders.find(o => o.id === orderId);
        const building = state.buildings.find(b => b.id === buildingId);
        if (!order || order.status !== 'offered') return { ok: false, reason: '订单已不可接取' };
        if (!building || building.type !== order.buildingType || building.status !== 'active') return { ok: false, reason: '必须选择同类型的运转中建筑' };
        if (state.productionOrders.some(o => o.status === 'active' && o.buildingId === buildingId)) return { ok: false, reason: '这座建筑已有进行中的订单' };
        if (!materialsAvailable({ herbs: state.herbInventory, iron: state.ironInventory, paper: state.paperInventory }, order.materials)) return { ok: false, reason: '仓库材料不足' };
        const remaining = consumeMaterials({ herbs: state.herbInventory, iron: state.ironInventory, paper: state.paperInventory }, order.materials);
        const date = { year: state.year, month: state.month };
        set({
          herbInventory: remaining.herbs ?? state.herbInventory,
          ironInventory: remaining.iron ?? state.ironInventory,
          paperInventory: remaining.paper ?? state.paperInventory,
          productionOrders: state.productionOrders.map(o => o.id === orderId
            ? { ...o, status: 'active' as const, buildingId, acceptedAt: date }
            : o),
          notifications: [createNotification('info', '接下订单', `「${order.title}」已交给${buildingName(building)}，材料入库核销。`, date), ...state.notifications].slice(0, 50),
        });
        return { ok: true };
      },

      cancelProductionOrder: (orderId) => {
        const state = get();
        const order = state.productionOrders.find(o => o.id === orderId);
        if (!order || order.status !== 'active') return { ok: false, reason: '订单不在执行中' };
        set({ productionOrders: state.productionOrders.map(o => o.id === orderId ? { ...o, status: 'cancelled' as const, resolvedAt: { year: state.year, month: state.month }, failureReason: '宗门主动取消' } : o) });
        return { ok: true };
      },

      nextMonth: () => {
        // 宗门灭亡后不再推演月份。
        // 灭亡界面会全屏接管输入，但时钟补算、自动冲刺脚本、快捷键等旁路仍可能调到这里；
        // 若不拦住，财库会继续按旧收支漂移（曾出现过负债一路掉到 -11456 灵石），
        // 灭亡结局面板上的数字也会随之乱变。此处是最后一道闸，先于结算守卫执行，
        // 以免白白消耗 settlementGuard 的「同一月只能结算一次」额度。
        if (get().sectCollapsed) return;
        const tierZh = (t: BookTier) => BookTierNames[t] + (BookTierNames[t].endsWith('阶') ? '' : '阶');
        const qualityZh = (q: number) =>
          q >= 90 ? '仙品' : q >= 80 ? '极品' : q >= 60 ? '上品' : q >= 40 ? '中品' : '下品';
        const preGuardState = get();
        const guardResult = beginMonthlySettlement(
          validSettlementGuard(preGuardState.settlementGuard) ? preGuardState.settlementGuard : createEmptySettlementGuard(),
          {
            saveFormatVersion: CURRENT_SAVE_FORMAT_VERSION,
            date: { year: preGuardState.year, month: preGuardState.month },
            seed: useReformStore.getState().randomSeed,
          },
        );
        // 同一结算上下文重复触发直接返回，连过期事件的默认结算也不重跑。
        if (!guardResult.allowed) return;
        // 过期事件先自行发展（使用默认选项结算）
        get().expireEvents();
        const state = get();
        // 批次 A：结算前事实快照，用于 diff 出账本条目。
        const settlementDate = { year: state.year, month: state.month };
        const beforeFacts: SectFactsSnapshot = captureFacts(
          { ...state, foodInventory: Math.max(0, state.foodInventory) },
          30,
          Object.keys(useReformStore.getState().organization.characters ?? {}),
        );
        // 任务计数增量（本函数内统一累加，最后合并写回）
        const counterDelta: Record<string, number> = {};
        let { year, month, spiritStones, reputation } = state;
        const { disciples, buildings, promotionRules, libraryBooks, libraryCosts } = state;
        // 本月生效的临时效果（建筑变故 / 天灾）；月末统一递减，新生成的留到次月
        const activeEffectsAtStart = state.activeEffects ?? [];
        
        let spiritStoneIncome: { source: string; amount: number }[] = [];
        const spiritStoneExpense: { source: string; amount: number }[] = [];
        const breakthroughEvents: { discipleId: string; discipleName: string; from: string; to: string; success: boolean; costText?: string }[] = [];
        const promotionEvents: { discipleId: string; discipleName: string; from: string; to: string }[] = [];
        const newDisciples: { id: string; name: string; status: string }[] = [];
        const newNotifications: Notification[] = [];
        // 藏经阁推演本月新增的秘籍（在循环外汇总，避免每次 set 全量复制）
        let libraryBooksAfter = libraryBooks;

        const currentDate = { year, month };
        
        let totalSpiritStoneIncome = 0;

        // 工作建筑生产累加器：以当前库存为基底，按配方消耗材料、产出成品
        let accHerbs = state.herbInventory;
        let accIron = state.ironInventory;
        let accPaper = state.paperInventory;
        // 特殊材料累加器：以当前库存为基底，按配方就地扣减
        let accSpecialMaterials: Partial<Record<SpecialResourceId, number>> = { ...state.specialMaterials };
        let accPillInventory: PillInventory[] = state.pillInventory.map(p => ({ ...p }));
        let accArtifactInventory: ArtifactInventory[] = state.artifactInventory.map(a => ({ ...a }));
        let accTalismanInventory: TalismanInventory[] = state.talismanInventory.map(t => ({ ...t }));
        let orderReputationDelta = 0;
        let accProductionOrders = normalizeOrders(state.productionOrders, currentDate);

        // 灵兽库存：保存交易、兑换与遗产等月结变动
        let newBeastInventory: BeastInventory[] = state.beastInventory.map(b => ({ ...b }));

        // 贡献值流水：先记录本月新增，月底再整体写回（最多保留 5000 条）
        const pendingContributionLogs: ContributionLog[] = [];
        const pushContributionLog = (
          discipleId: string, type: ContributionLogType, amount: number, balance: number, description: string,
        ) => {
          pendingContributionLogs.push({
            id: newId('contribution'),
            discipleId, date: currentDate,
            type, amount, balance, description,
          });
        };

        // ===== 生产原材料贡献扣减（暂存区） =====
        // 说明：nextMonth 前期（buildings.forEach 阶段）不能直接修改 state.disciples 的对象，
        // 原因有二：① 时序上本月工作贡献尚未发放，直接按月初余额判定不公平；
        //        ② 脏写 state 原对象若中途异常会污染存档。
        // 因此在 buildings.forEach 内仅计算扣减信息并暂存，待 updatedDisciples.map
        // 发完本月工作贡献后，在同一链路统一扣减 + 记录流水。
        // Map<discipleId, { amount: number; description: string }[]> 每个弟子本月待扣的原材料贡献条目（多条可累加）
        type _PendDeduct = { amount: number; description: string };
        const pendingMatContributionDeductions = new Map<string, _PendDeduct[]>();
        const pushPendingMatDeduct = (discipleId: string, amount: number, description: string) => {
          if (amount <= 0) return;
          const arr = pendingMatContributionDeductions.get(discipleId) || [];
          arr.push({ amount, description });
          pendingMatContributionDeductions.set(discipleId, arr);
        };

        // 预计算每个弟子本月可获得的工作贡献（用于贡献检查时"预估可支配"，避免月初0贡献直接跳过生产）
        const projectWorkContribution = new Map<string, number>();
        for (const d of disciples) {
          const b = buildings.find(b0 => b0.assignedDisciples.includes(d.id)) || null;
          projectWorkContribution.set(d.id, computeMonthlyContribution(d, b));
        }

        // 提前声明后续会用到的变量（避免块级变量先用后声明）
        let currentBuildings = [...buildings];
        let finalDisciples: Disciple[] = [];
        let nextEntrustments: Entrustment[] = state.entrustments ?? [];
        let entrustLedgerDrafts: import('@/domain/ledger').LedgerDraft[] = [];
        let welfareSatisfactionDelta = 0;
        // 天下宗门（WorldSect）已并入 worldState.sects 作为外交唯一事实源：
        // 大比参赛、遣使修好、契约与年度迁入都读写同一份名册，不再维护顶层 otherSects 副本。
        // 新组织/空间/政治只提供统一修正值，真实产出仍由旧建筑月结一次性写回。
        const integratedModifiers = calculateIntegratedModifiers({
          space: state.sectSpace ?? createEmptySectSpace(),
          buildings: currentBuildings,
          factionState: state.factionState,
          policies: state.politicalState?.governancePolicies,
          population: disciples.filter(d => d.status !== 'mortal').length,
          availableLabor: disciples.filter(d => d.status !== 'mortal').length,
        });
        welfareSatisfactionDelta = integratedModifiers.welfareSatisfactionDelta;
        // 宗门流派/天赋树加成计算
        const schoolBonuses = getSchoolTalentBonuses(state.sectSchool, state.unlockedTalents);
        
        // 声望自动增长（基于人数和战力），公式与概览面板共用
        const sectCombatPower = calculateSectCombatPower(disciples, buildings, schoolBonuses);
        const reputationChange = calculateMonthlyReputationGrowth(disciples, sectCombatPower.totalPower);

        // 建筑产出的声望累加器（讲经堂/藏经阁等）
        let buildingReputation = 0;

        buildings.forEach(building => {
          if (building.status !== 'active') return;

          const assignedDisciples = disciples.filter(d => building.assignedDisciples.includes(d.id));
          const output = calculateBuildingOutput(building, assignedDisciples);
          // 变故 / 天灾、治理法案、设施等级、运输与落位区域效率统一由同一修正链相乘（与各面板展示同源），
          // 最终只由该主路径写入库存。
          const effectMul = buildingOutputMultiplier(building, {
            activeEffects: activeEffectsAtStart,
            space: state.sectSpace ?? createEmptySectSpace(),
            integratedModifiers,
          });

          // 宗门流派/天赋树产出加成（各类型独立计算）
          const ssMul = 1 + (schoolBonuses.spiritStoneOutputBonus || 0) / 100;
          const pillMul = 1 + (schoolBonuses.pillOutputBonus || 0) / 100;
          const artifactMul = 1 + (schoolBonuses.artifactOutputBonus || 0) / 100;
          const talismanMul = 1 + (schoolBonuses.talismanOutputBonus || 0) / 100;

          if (output.spiritStones > 0) {
            const mulAmount = Math.floor(output.spiritStones * ssMul * effectMul);
            totalSpiritStoneIncome += mulAmount;
            spiritStoneIncome.push({ source: buildingName(building), amount: mulAmount });
          }
          if (output.herbs > 0) {
            const amount = Math.floor(output.herbs * effectMul);
            accHerbs += amount;
          }
          // 材料产出累加（杂役堂）
          if (output.iron > 0) accIron += Math.floor(output.iron * effectMul);
          if (output.paper > 0) accPaper += Math.floor(output.paper * effectMul);
          // 声望产出累加（讲经堂/藏经阁等）
          if (output.reputation > 0) buildingReputation += Math.floor(output.reputation * effectMul);
          // 通天塔：无工人也能产出声望（每级+1），作为结局建筑的进度反馈
          if (building.type === 'skyscraper_tower') buildingReputation += building.level;

          const maintenance = Math.ceil(calculateBuildingMaintenance(building) * integratedModifiers.maintenanceMultiplier);
          spiritStoneExpense.push({ source: `${buildingName(building)}维护`, amount: maintenance });

          // 工作建筑按配方生产成品：消耗材料、产出丹药/法器/符箓
          // 弟子自动兑换原材料：贡献值不足时跳过生产
          const buildingDisciples = (building.assignedDisciples || [])
            .map(id => disciples.find(d => d.id === id))
            .filter(d => d) as Disciple[];
          // 生产前：为在岗弟子注入"本月预估工作贡献"，使贡献检查能基于「月初余额 + 本月预计赚到的贡献」
          // 注意：此处不直接修改 disciple 对象，仅把预估值传给 produceWorkBuilding 做判定
          const projectedDisciples = buildingDisciples.map(d => ({
            ...d,
            contributionPoints: (d.contributionPoints || 0) + (projectWorkContribution.get(d.id) || 0),
          }));
          const prods = produceWorkBuilding(building, state, { herbs: accHerbs, iron: accIron, paper: accPaper }, accSpecialMaterials, projectedDisciples);
          for (const prod of prods) {
            // 变故/天灾的产出倍率折算成品：整数部分直接给，小数部分按概率进位，
            // 既不会凭空多产，也不会因一次减产把 1 件产出直接抹成 0（长期期望等于倍率）
            const scaleByEffect = (qty: number) => {
              const raw = qty * effectMul;
              return Math.floor(raw) + (Math.random() < raw - Math.floor(raw) ? 1 : 0);
            };
            // 贡献不足跳过
            if (prod.skippedReason) {
              const itemName = prod.pillType ? PILL_CONFIGS[prod.pillType]?.name
                : prod.artifactType ? ARTIFACT_CONFIGS[prod.artifactType]?.name
                : prod.talismanType ? TALISMAN_CONFIGS[prod.talismanType]?.name : '未知';
              newNotifications.push(createNotification(
                'warning', '生产跳过',
                `${buildingName(building)}·「${itemName}」本月未生产：${prod.skippedReason}`,
                { year, month },
              ));
              continue;
            }
            if (prod.quantity <= 0) continue;

            // 暂存原材料贡献扣减：待本月工作贡献发放后，统一在 updatedDisciples.map 扣减
            // （避免脏写 state.disciples 原对象，且时序更合理：先领工资再扣材料钱）
            if (prod.contributionCost > 0 && prod.discipleIds.length > 0) {
              const perDisciple = Math.ceil(prod.contributionCost / prod.discipleIds.length);
              for (const did of prod.discipleIds) {
                pushPendingMatDeduct(did, perDisciple, `自动兑换原材料（${buildingName(building)}生产）`);
              }
            }

            if (prod.pillType) {
              const actualQty = scaleByEffect(Math.max(1, Math.floor(prod.quantity * pillMul)));
              if (actualQty > 0) {
                const existing = accPillInventory.find(p => p.type === prod.pillType);
                if (existing) existing.quantity += actualQty;
                else accPillInventory.push({ type: prod.pillType, quantity: actualQty });
              }
              accHerbs -= prod.herbsConsumed;
            } else if (prod.artifactType) {
              const actualQty = scaleByEffect(Math.max(1, Math.floor(prod.quantity * artifactMul)));
              if (actualQty > 0) {
                const existing = accArtifactInventory.find(a => a.type === prod.artifactType);
                if (existing) existing.quantity += actualQty;
                else accArtifactInventory.push({ type: prod.artifactType, quantity: actualQty });
              }
              accIron -= prod.ironConsumed;
            } else if (prod.talismanType) {
              const actualQty = scaleByEffect(Math.max(1, Math.floor(prod.quantity * talismanMul)));
              if (actualQty > 0) {
                const existing = accTalismanInventory.find(t => t.type === prod.talismanType);
                if (existing) existing.quantity += actualQty;
                else accTalismanInventory.push({ type: prod.talismanType, quantity: actualQty });
              }
              accPaper -= prod.paperConsumed;
            }
            counterDelta.monthlyCraft = (counterDelta.monthlyCraft || 0) + prod.quantity;
            if (prod.pillType) counterDelta.pillCraftCount = (counterDelta.pillCraftCount || 0) + prod.quantity;
            if (prod.artifactType) counterDelta.artifactCraftCount = (counterDelta.artifactCraftCount || 0) + prod.quantity;
            if (prod.talismanType) counterDelta.talismanCraftCount = (counterDelta.talismanCraftCount || 0) + prod.quantity;
          }
        });

        // ===== 第二阶段：限时生产订单推进 =====
        // 订单绑定具体建筑；道路不通时运输效率减半，逾期则失败且不占用后续月份。
        const orderNotifs: Notification[] = [];
        for (const order of accProductionOrders) {
          if (order.status !== 'active' || !order.buildingId) continue;
          const building = currentBuildings.find(b => b.id === order.buildingId);
          if (!building || building.status !== 'active') {
            order.status = 'expired';
            order.failureReason = '绑定建筑已停运或不存在';
            order.resolvedAt = currentDate;
            continue;
          }
          const transport = facilityTransportMultiplier(state.sectSpace ?? createEmptySectSpace(), building.id);
          order.progress = Math.min(order.requiredUnits, order.progress + orderProgressPerMonth(building, transport));
          if (order.progress >= order.requiredUnits) {
            order.status = 'completed';
            order.resolvedAt = currentDate;
            // 契约 2：订单灵石只入收入明细，由月末统一按明细净额入账，禁止此处直加造成双入账
            orderReputationDelta += order.rewardReputation;
            counterDelta.productionOrderComplete = (counterDelta.productionOrderComplete || 0) + 1;
            spiritStoneIncome.push({ source: `订单：${order.title}`, amount: order.rewardSpiritStones });
            orderNotifs.push(createNotification('success', '订单交付', `「${order.title}」按期完成，获得 ${order.rewardSpiritStones} 灵石与 ${order.rewardReputation} 声望。`, currentDate));
          } else if (monthIndex(currentDate) >= monthIndex(order.deadline)) {
            order.status = 'expired';
            order.failureReason = '超过交付期限';
            order.resolvedAt = currentDate;
            orderNotifs.push(createNotification('warning', '订单逾期', `「${order.title}」未能按期交付，委托作废。`, currentDate));
          }
        }
        // 每月补充新委托，保留历史记录，玩家不会被迫接单。
        if (!accProductionOrders.some(o => o.status === 'offered')) {
          accProductionOrders = [...accProductionOrders, ...createOrderOffers(currentDate)];
        }

        // 灵兽原灵草消耗：每只灵兽每月消耗2灵草
        const beastGarden = currentBuildings.find(b => b.type === 'spirit_beast_garden' && b.status === 'active');
        if (beastGarden) {
          const totalBeasts = newBeastInventory.reduce((sum, b) => sum + b.quantity, 0);
          const herbCost = totalBeasts * 2;
          if (herbCost > 0 && accHerbs >= herbCost) {
            accHerbs -= herbCost;
            spiritStoneExpense.push({ source: '灵兽消耗灵草', amount: 0 });
          } else if (herbCost > 0) {
            // 灵草不足，灵兽可能流失
            const shortage = herbCost - accHerbs;
            accHerbs = 0;
            const lostBeasts = Math.floor(shortage / 2);
            if (lostBeasts > 0 && newBeastInventory.length > 0) {
              let remaining = lostBeasts;
              newBeastInventory = newBeastInventory.map(b => {
                if (remaining <= 0) return b;
                const lost = Math.min(b.quantity, remaining);
                remaining -= lost;
                return { ...b, quantity: b.quantity - lost };
              }).filter(b => b.quantity > 0);
              newNotifications.push(createNotification(
                'warning', '灵兽流失',
                `灵草不足，${lostBeasts} 只灵兽因饥饿逃离。`,
                { year, month },
              ));
            }
          }

          // 灵兽经营：已装备灵兽按品种与灵契阶数为灵兽原带来月产出
          const beastYield = computeBeastGardenYield(finalDisciples);
          if (beastYield.herb > 0) accHerbs += beastYield.herb;
          if (beastYield.spiritStones > 0) {
            totalSpiritStoneIncome += beastYield.spiritStones;
            spiritStoneIncome.push({ source: '灵兽经营', amount: beastYield.spiritStones });
          }
          if (beastYield.herb > 0 || beastYield.spiritStones > 0) {
            newNotifications.push(createNotification(
              'success',
              '灵兽经营',
              `灵兽原本月产出：${describeBeastGardenYield(beastYield)}。`,
              { year, month },
            ));
          }
        }

        const pendingSectHistory: SectHistoryEntry[] = [];

        const servantCount = disciples.filter(d => d.status === 'servant').length;
        void servantCount;
        // 注：杂役零花钱已并入"弟子维护费"（按身份等级统一扣除），此处不再单独计费
        
        // 英灵祠：本月供奉英灵提供的声望与修炼庇佑（关闭建筑时增益为 0）
        const enshrinementHall = buildings.find(b => b.type === 'enshrinement_hall');
        const enshrinementBonus = getEnshrinementBonus(
          state.fallenDisciples || [],
          enshrinementHall?.level ?? 0,
          enshrinementHall?.status === 'active',
        );

        // 负债的真实代价：以月初余额为准，本月偿还后下月自动恢复。
        // 满意度损失叠加到弟子满意度公式，修炼效率乘数作用于本月修炼速度。
        const debtPressure = computeDebtPressure(state.spiritStones, state.monthsConsecutiveNegative);

        const updatedDisciples = disciples.map(disciple => {
          // 计算居所和洞府的修炼加成
          const bonusBuffs = [...disciple.buffs];
          
          // 居所加成（含洞府；建筑关闭时不生效）
          const residence = buildings.find(b =>
            (b.type === 'outer_residence' ||
             b.type === 'inner_residence' || b.type === 'core_residence' ||
             b.type === 'cave_mansion') &&
            b.status === 'active' &&
            b.assignedDisciples.includes(disciple.id)
          );
          if (residence) {
            const bonus = getResidenceCultivationBonus(residence.type, residence.level);
            if (bonus > 0) {
              bonusBuffs.push({
                id: `residence_${residence.id}`,
                name: '居所加成',
                description: `居所修炼加成 +${bonus}%`,
                type: 'cultivation',
                value: bonus,
                duration: 1,
                remainingMonths: 1,
              });
            }
          }
          
          // 讲经堂加成（建筑关闭时不生效）
          const lectureHall = buildings.find(b =>
            b.type === 'lecture_hall' && b.status === 'active' && b.assignedDisciples.includes(disciple.id)
          );
          if (lectureHall) {
            // 获取讲师
            const lecturer = disciples.find(d => d.id === lectureHall.managerId);
            const lectureBonus = calculateLectureBonus(lecturer || null, lectureHall.level);
            if (lectureBonus > 0) {
              bonusBuffs.push({
                id: `lecture_${lectureHall.id}`,
                name: '讲经堂加成',
                description: `听讲修炼加成 +${lectureBonus}%`,
                type: 'cultivation',
                value: lectureBonus,
                duration: 1,
                remainingMonths: 1,
              });
            }
          }

          // 英灵祠庇佑：全宗修炼速度加成
          if (enshrinementBonus.cultivationPercent > 0) {
            bonusBuffs.push({
              id: 'enshrinement_blessing',
              name: '英灵庇佑',
              description: `英灵祠庇佑，修炼加成 +${enshrinementBonus.cultivationPercent}%`,
              type: 'cultivation',
              value: enshrinementBonus.cultivationPercent,
              duration: 1,
              remainingMonths: 1,
            });
          }

          // 建筑变故 / 天灾带来的临时修炼加成（'all' 全宗 / 'inner' 内门及以上）
          const effectCultBonus = getCultivationEffectBonus(activeEffectsAtStart, disciple.status);
          if (effectCultBonus > 0) {
            bonusBuffs.push({
              id: 'sect_effect_cultivation',
              name: '宗门异象',
              description: `宗门异象加持，修炼加成 +${effectCultBonus}%`,
              type: 'cultivation',
              value: effectCultBonus,
              duration: 1,
              remainingMonths: 1,
            });
          }

          const reformCharacter = useReformStore.getState().organization.characters[disciple.id];
          const attentionMultiplier = reformCharacter?.attention === 'core' ? 1.2 : reformCharacter?.attention === 'focused' ? 1.1 : 1;
          const mentorId = reformCharacter?.mentorId;
          const hasLivingMentor = !!mentorId && disciples.some(item => item.id === mentorId && item.realm !== 'mortal');
          if (attentionMultiplier > 1 || hasLivingMentor) {
            bonusBuffs.push({ id: 'reform_cultivation', name: '识人培养', description: `培养关注${attentionMultiplier > 1 ? ` +${Math.round((attentionMultiplier - 1) * 100)}%` : ''}${hasLivingMentor ? ' · 师承指引' : ''}`, type: 'cultivation', value: Math.round((attentionMultiplier - 1) * 100) + (hasLivingMentor ? 5 : 0), duration: 1, remainingMonths: 1 });
          }
          // 人情往来 · 托付·照拂：被照拂者本月修炼加成（与居所/讲经堂 buff 同口径）
          const entrustBonus = entrustmentCultivationBonus(disciple.id, state.entrustments ?? []);
          if (entrustBonus > 0) {
            bonusBuffs.push({
              id: `entrust_care_${disciple.id}`,
              name: '托付·照拂',
              description: `受同门照拂，修炼加成 +${entrustBonus}%`,
              type: 'cultivation',
              value: entrustBonus,
              duration: 1,
              remainingMonths: 1,
            });
          }
          const discipleWithBonus = { ...disciple, buffs: bonusBuffs };

          // 满意度影响修炼速度：每降低1%效率降低2%，但下限 20%（绝不出现负值/归零）。
          // 负债中的弟子额外感到不满（满意度损失）且修炼再打折，两项代价同月生效。
          const satForCultivation = Math.max(0, disciple.satisfaction - debtPressure.satisfactionLoss);
          discipleWithBonus.cultivationSpeed = applySatisfactionPenalty(disciple.cultivationSpeed, satForCultivation)
            * integratedModifiers.cultivationMultiplier * debtPressure.cultivationMultiplier;
          
          let d2 = processMonthlyCultivation(discipleWithBonus);
          d2 = { ...d2, buffs: disciple.buffs, cultivationSpeed: disciple.cultivationSpeed }; // 恢复原始buffs和基础修炼速度
          
          // 处理每月学习进度
          const learning = d2.learningBook;
          d2 = processMonthlyLearning(d2);
          if (learning && !d2.learningBook) {
            counterDelta.booksCompleted = (counterDelta.booksCompleted ?? 0) + 1;
            const teacher = disciples.find(t => t.id === d2.masterId && t.designatedHeirId === d2.id && (t.learnedTechnique?.bookId === learning.bookId || t.learnedBattles?.some(b => b.bookId === learning.bookId)));
            if (teacher) {
              counterDelta.livingHeritage = (counterDelta.livingHeritage ?? 0) + 1;
              d2.milestones = [{ id: `transmit-${year}-${month}-${d2.id}`, date: currentDate, type: 'event' as const, title: '亲传出师', description: `学成师父${teacher.name}掌握的秘籍，完成生前传艺。` }, ...(d2.milestones ?? [])].slice(0, 30);
            }
          }

          // AI 行为：未在学习中 + 有足够贡献 + 境界非 mortal/spirit，
          // 就挑更好的功法/战技学习（会自动淘汰低级旧书）
          if (!d2.learningBook) {
            // 用 pickUpgradeBook 选当前境界能学的最优（功法优先，再战技）
            const pick = pickUpgradeBook(d2, libraryBooks);
            if (pick) {
              const cost = libraryCosts[pick.pickBook.tier] || 0;
              if (d2.contributionPoints >= cost) {
                const d2a = {
                  ...d2,
                  contributionPoints: d2.contributionPoints - cost,
                  learningBook: pick.learningBook,
                  isLearningSecret: true,
                };
                if (pick.forgetTechnique) d2a.learnedTechnique = null;
                if (pick.forgetBattleBookId) {
                  d2a.learnedBattles = d2.learnedBattles.filter(b => b.bookId !== pick.forgetBattleBookId);
                }
                d2 = d2a;
                if (cost > 0) {
                  pushContributionLog(
                    d2.id, 'learn_secret', -cost, d2.contributionPoints,
                    pick.pickType === 'technique'
                      ? `学习功法「${pick.pickBook.name}」（自动升级），扣除 ${cost} 贡献`
                      : `学习战技「${pick.pickBook.name}」（自动升级），扣除 ${cost} 贡献`,
                  );
                }
              }
            }
          }

          // AI 行为：弟子用贡献自动兑换装备/丹药。
          // 策略：装备槽空 + 贡献够（contributionCost * 1.5，留盈余）→ 兑换对应装备；
          //       境界进度 ≥ 70% 即将突破 + 贡献够 → 兑换对应境界突破丹。
          // 每月最多兑换 1 件（与学习互斥，本月学过就不兑换）。
          if (!disciple.learningBook) {  // 本月没在学习（学习已在上面完成扣贡献）
            const realmTierPill: Record<string, string> = {
              qi: 'foundation_pill',
              foundation: 'golden_pill',
              golden: 'nascent_pill',
              nascent: 'spirit_pill',
            };
            const targetPillType = realmTierPill[d2.realm];
            // realmProgress 是 0-100 百分比，阈值直接用 70
            const needBreakthrough = targetPillType && d2.realmProgress >= 70;
            let exchange: null | {
              kind: 'pill' | 'artifact' | 'talisman' | 'beast';
              itemType: string;
              cost: number;
              itemName: string;
            } = null;

            const artifactList = Object.values(ARTIFACT_CONFIGS);
            const talismanList = Object.values(TALISMAN_CONFIGS);
            const beastList = Object.values(BEAST_CONFIGS);

            // 1) 法器：优先装备槽为空且有可兑换（便宜的先）
            if (!exchange && !d2.equippedArtifact) {
              artifactList.sort((a, b) => a.contributionCost - b.contributionCost);
              for (const cfg of artifactList) {
                if (d2.contributionPoints >= cfg.contributionCost * 1.5) {
                  const invEntry = accArtifactInventory.find(i => i.type === cfg.type);
                  if (invEntry && invEntry.quantity > 0) {
                    exchange = { kind: 'artifact', itemType: cfg.type, cost: cfg.contributionCost, itemName: cfg.name };
                    break;
                  }
                }
              }
            }
            // 2) 符箓（没装符箓时）
            if (!exchange && !d2.equippedTalisman) {
              talismanList.sort((a, b) => a.contributionCost - b.contributionCost);
              for (const cfg of talismanList) {
                if (d2.contributionPoints >= cfg.contributionCost * 1.5) {
                  const invEntry = accTalismanInventory.find(i => i.type === cfg.type);
                  if (invEntry && invEntry.quantity > 0) {
                    exchange = { kind: 'talisman', itemType: cfg.type, cost: cfg.contributionCost, itemName: cfg.name };
                    break;
                  }
                }
              }
            }
            // 3) 灵兽（没装灵兽时）
            if (!exchange && !d2.equippedBeast) {
              const beastArr = beastList.map(b => ({
                cfg: b,
                contribCost: getItemContributionUnitPrice('beast', b.type),
              }));
              beastArr.sort((a, b) => a.contribCost - b.contribCost);
              for (const { cfg, contribCost } of beastArr) {
                if (d2.contributionPoints >= contribCost * 1.5) {
                  const invEntry = newBeastInventory.find(i => i.type === cfg.type);
                  if (invEntry && invEntry.quantity > 0) {
                    exchange = { kind: 'beast', itemType: cfg.type, cost: contribCost, itemName: cfg.name };
                    break;
                  }
                }
              }
            }
            // 4) 突破丹（即将突破）
            if (!exchange && needBreakthrough && targetPillType) {
              const cfg = PILL_CONFIGS[targetPillType as PillType];
              if (cfg) {
                const invEntry = accPillInventory.find(i => i.type === targetPillType);
                if (invEntry && invEntry.quantity > 0 && d2.contributionPoints >= cfg.contributionCost * 1.5) {
                  exchange = { kind: 'pill', itemType: targetPillType, cost: cfg.contributionCost, itemName: cfg.name };
                }
              }
            }

            if (exchange) {
              // 扣贡献
              const newBal = Math.max(0, d2.contributionPoints - exchange.cost);
              // 扣库存
              if (exchange.kind === 'pill') {
                const idx = accPillInventory.findIndex(i => i.type === exchange.itemType);
                if (idx >= 0) accPillInventory[idx] = { ...accPillInventory[idx], quantity: accPillInventory[idx].quantity - 1 };
              } else if (exchange.kind === 'artifact') {
                const idx = accArtifactInventory.findIndex(i => i.type === exchange.itemType);
                if (idx >= 0) accArtifactInventory[idx] = { ...accArtifactInventory[idx], quantity: accArtifactInventory[idx].quantity - 1 };
              } else if (exchange.kind === 'talisman') {
                const idx = accTalismanInventory.findIndex(i => i.type === exchange.itemType);
                if (idx >= 0) accTalismanInventory[idx] = { ...accTalismanInventory[idx], quantity: accTalismanInventory[idx].quantity - 1 };
              } else if (exchange.kind === 'beast') {
                const idx = newBeastInventory.findIndex(i => i.type === exchange.itemType);
                if (idx >= 0) newBeastInventory[idx] = { ...newBeastInventory[idx], quantity: newBeastInventory[idx].quantity - 1 };
              }
              // 给弟子装备/加 buff
              const patch: Partial<Disciple> = { contributionPoints: newBal, satisfaction: Math.min(100, d2.satisfaction + 2) };
              if (exchange.kind === 'artifact') patch.equippedArtifact = exchange.itemType as ArtifactType;
              else if (exchange.kind === 'talisman') patch.equippedTalisman = exchange.itemType as TalismanType;
              else if (exchange.kind === 'beast') patch.equippedBeast = exchange.itemType as BeastType;
              else if (exchange.kind === 'pill') patch.breakthroughBonus = (d2.breakthroughBonus || 0) + 2;
              d2 = { ...d2, ...patch };
              pushContributionLog(
                d2.id, 'deduct', -exchange.cost, newBal,
                `自动兑换「${exchange.itemName}」，扣除 ${exchange.cost} 贡献`,
              );
            }
          }

          const building = buildings.find(b => b.assignedDisciples.includes(d2.id));
          // 贡献点：先按默认公式计算，再叠加玩家为建筑设置的手动奖励/扣费
          const baseWorkContribution = computeMonthlyContribution(d2, building || null);
          // 手动调整：仅启用状态的建筑生效
          const settings = building?.status === 'active' ? building.contributionSettings : undefined;
          let workContribution = baseWorkContribution;
          if (settings) {
            if (typeof settings.monthlyGainPerDisciple === 'number') {
              workContribution += settings.monthlyGainPerDisciple;
            }
            if (typeof settings.monthlyCostPerDisciple === 'number') {
              workContribution -= settings.monthlyCostPerDisciple;
            }
          }
            d2 = { ...d2, lifetimeWorkMerit: (d2.lifetimeWorkMerit ?? 0) + Math.max(0, baseWorkContribution), contributionPoints: Math.max(0, d2.contributionPoints + workContribution) };
          if (workContribution !== 0) {
            const buildingName = lookupBuildingName(building?.type, '无工作');
            pushContributionLog(
              d2.id, workContribution >= 0 ? 'work' : 'deduct', workContribution, d2.contributionPoints,
              `${buildingName}：${workContribution >= 0 ? '+' : ''}${workContribution} 贡献（基础${baseWorkContribution}${settings ? '含手动调整' : ''}）`,
            );
          }

          // 发完本月工作贡献后，统一扣暂存的「自动兑换原材料」贡献
          // （此处与生产阶段分属不同流程，避免脏写 state 原对象 + 保证时序合理）
          const pendings = pendingMatContributionDeductions.get(d2.id);
          if (pendings && pendings.length > 0) {
            let bal = d2.contributionPoints;
            for (const p of pendings) {
              bal = Math.max(0, bal - p.amount);
              pushContributionLog(d2.id, 'deduct', -p.amount, bal, p.description);
            }
            d2 = { ...d2, contributionPoints: bal };
          }

          // 藏经阁推演功法：金丹期以上弟子在藏经阁工作，每月获得贡献
          if (building && building.type === 'secret_library' && building.status === 'active') {
            const realmOrder = ['mortal', 'qi', 'foundation', 'golden', 'nascent', 'spirit'];
            const realmIdx = realmOrder.indexOf(d2.realm);
            if (realmIdx >= 3) {
              // 金丹期以上，推演贡献 = 基础值 + 道缘加成
              const deductionBase = 10 + Math.floor((d2.hiddenTalents.daoFate || 0) / 20);
              // 藏经阁等级影响推演效率
              const levelBonus = Math.floor(deductionBase * (building.level - 1) * 0.2);
              const totalDeduction = deductionBase + levelBonus;
              d2 = { ...d2, contributionPoints: d2.contributionPoints + totalDeduction };
              pushContributionLog(
                d2.id, 'library', totalDeduction, d2.contributionPoints,
                `藏经阁推演功法 +${totalDeduction} 贡献（基础${deductionBase}${levelBonus ? `+等级${levelBonus}` : ''}）`,
              );
            }

            // ===== 推演任务进度推进 =====
            if (d2.deducingBook) {
              const step = calculateMonthlyDeductionProgress(d2, d2.deducingBook.totalMonths, building.level);
              const newProgress = d2.deducingBook.progress + step;
              if (newProgress >= 100) {
                // 推演完成，正式入库藏经阁
                const finishedBook = finalizeDeducingBook(d2.deducingBook, d2.name);
                libraryBooksAfter = [...libraryBooksAfter, finishedBook];
                // 额外贡献奖励：推演成功的激励
                const bonus = d2.deducingBook.tier === 'nascent' ? 80 : d2.deducingBook.tier === 'golden' ? 50 : d2.deducingBook.tier === 'foundation' ? 30 : 15;
                d2 = {
                  ...d2,
                  deducingBook: null,
                  contributionPoints: d2.contributionPoints + bonus,
                };
                pushContributionLog(
                  d2.id, 'library', bonus, d2.contributionPoints,
                  `推演《${finishedBook.name}》完成入库 +${bonus} 贡献奖励`,
                );
                newNotifications.push(createNotification(
                  'success', '推演大成',
                  `「${d2.name}」在藏经阁推演出${tierZh(finishedBook.tier)}《${finishedBook.name}》（${qualityZh(finishedBook.quality)}），已收入藏经阁！`,
                  { year, month },
                ));
              } else {
                d2 = {
                  ...d2,
                  deducingBook: { ...d2.deducingBook, progress: newProgress },
                };
              }
            } else if (!d2.learningBook && !d2.disableAutoDeduce && realmIdx >= 2) {
              // ===== 自动推演：筑基以上（含筑基）、当前没在学习/推演、且未关闭自动推演时，每月按概率自动开启
              // 按道缘和藏经阁等级权重：基础 8% + 道缘/100 × 15% + 每级藏经阁 3%，上限 35%
              const daoFate = d2.hiddenTalents.daoFate || 50;
              const autoProb = Math.min(0.35, 0.08 + (daoFate / 100) * 0.15 + (building.level - 1) * 0.03);
              if (realmIdx >= 2 && Math.random() < autoProb) {
                const tier = getMaxDeduceTier(d2.realm, building.level);
                // 自动倾向：已学过功法的偏战技，否则 50/50
                const type: BookType =
                  d2.learnedTechnique && d2.learnedBattles.length < 2 && Math.random() < 0.7
                    ? 'battle'
                    : d2.learnedBattles.length >= 2
                      ? 'technique'
                      : Math.random() < 0.5 ? 'technique' : 'battle';
                const deducing = createDeducingBook(d2, type, tier, building.level);
                d2 = { ...d2, deducingBook: deducing };
                pushContributionLog(
                  d2.id, 'library', 0, d2.contributionPoints,
                  `开始自动推演 ${tierZh(tier)}${type === 'technique' ? '功法' : '战技'}《${deducing.name}》（${qualityZh(deducing.quality)}）`,
                );
              }
            }
          }

          // 灵兽原灵草消耗：灵兽每月消耗灵草
          // 在建筑产出循环中统一扣减
          
          // 满意度系统计算
          // 检查是否有工作（未成年稚子只修炼不劳作，不算“无业”）
          const hasWork = (building !== undefined && building.status === 'active') || d2.status === 'elder' || d2.age < ADULT_AGE;
          const currentResidence = buildings.find(b =>
            (b.type === 'outer_residence' || b.type === 'inner_residence' ||
             b.type === 'core_residence' ||
             b.type === 'cave_mansion') && b.assignedDisciples.includes(d2.id)
          );

          // 各身份对应的居所类型：唯一来源见 gameLogic.requiredResidenceTypeOf（闭集全键，
          // 漏一种身份会编译报错）；杂役/凡人同样要住外门居所通铺，无床位即视为居所不匹配
          const requiredType = requiredResidenceTypeOf(d2.status);
          const requiredIndex = RESIDENCE_TIER_ORDER.indexOf(requiredType);
          const actualType = currentResidence ? currentResidence.type : null;
          const actualIndex = actualType ? RESIDENCE_TIER_ORDER.indexOf(actualType) : -1;
          
          // 无工作满意度损失：每月-1%，上限20%
          if (!hasWork) {
            d2.maxSatisfactionLossWork = Math.min(20, d2.maxSatisfactionLossWork + 1);
          } else {
            // 有工作时恢复
            d2.maxSatisfactionLossWork = Math.max(0, d2.maxSatisfactionLossWork - 1);
          }
          
          // 居所不匹配满意度损失
          if (actualIndex < requiredIndex) {
            const levelDiff = requiredIndex - actualIndex;
            // 差距越多，损失上限越高，最多40%
            const residenceLossMax = Math.min(40, levelDiff * 10);
            d2.maxSatisfactionLossResidence = Math.min(residenceLossMax, d2.maxSatisfactionLossResidence + 1);
          } else {
            // 居所匹配时恢复
            d2.maxSatisfactionLossResidence = Math.max(0, d2.maxSatisfactionLossResidence - 1);
          }
          
          // 更新满意度：志向影响对不满的敏感度（护宗/寻亲更耐受，复仇更易生怨）
          const prevSatisfaction = d2.satisfaction;
          const satLossMult = getAmbitionEffects(d2.ambition)?.satisfactionLossMult ?? 1;
          const rawSatLoss = (d2.maxSatisfactionLossWork + d2.maxSatisfactionLossResidence) * (d2.personality ? PERSONALITY_SATISFACTION_MOD[d2.personality] : 1);
          // 负债代价：叠加固定的满意度损失，不受性格/志向倍率放大（避免极端性格叠加离宗）。
          d2.satisfaction = Math.max(0, Math.min(100, 100 - Math.round(rawSatLoss * satLossMult) - debtPressure.satisfactionLoss));

          // 满意度开始下降时通知（从 100% 首次下降）
          if (prevSatisfaction >= 100 && d2.satisfaction < 100) {
            const reasons: string[] = [];
            if (!hasWork) reasons.push('无工作');
            if (actualIndex < requiredIndex) reasons.push('居所不匹配');
            if (reasons.length > 0) {
              newNotifications.push(
                createNotification(
                  'warning',
                  '弟子不满',
                  `${d2.name}满意度开始下降（${reasons.join('、')}）`,
                  currentDate
                )
              );
            }
          }

          // 满意度低导致的离宗流失统一由 processDiscipleDepartures 处理（连续 3 月低满意 → 按身份概率叛逃），
          // 旧版「status=mortal 临时标记」从未被过滤，会留下凡人状态的不死弟子，已删除。
          if (!d2.holdBreakthrough && canAttemptBreakthrough(d2)) {
            // 丹药仅在跨境界突破（late 阶段）时生效
            const isRealmAdvance = d2.realmStage === 'late';
            const pillForBreak: PillType | null = (() => {
              if (!isRealmAdvance) return null;
              const nextRealmIndex = RealmOrder.indexOf(d2.realm) + 1;
              const nextRealm = RealmOrder[nextRealmIndex];
              const pillMap: Record<string, PillType> = {
                foundation: 'foundation_pill',
                golden: 'golden_pill',
                nascent: 'nascent_pill',
                spirit: 'spirit_pill',
              };
              const pillType = pillMap[nextRealm];
              if (pillType) {
                const pill = accPillInventory.find(p => p.type === pillType);
                if (pill && pill.quantity > 0) return pillType;
              }
              return null;
            })();
            const hasPill = pillForBreak !== null;
            // 从丹药配置读取实际突破加成值
            const pillCfg = pillForBreak ? PILL_CONFIGS[pillForBreak] : null;
            const pillBreakBonus = pillCfg?.breakthroughBonus ?? 0;
            const pillLifespan = pillCfg?.lifespanBonus ?? 0;

            // 百草庐：足额供草时减轻突破失败代价（根基伤/寿元/气血），缺草半效
            const result = applyHerbCottageToBreakthrough(
              attemptBreakthrough(d2, hasPill, pillBreakBonus),
              currentBuildings,
              state.herbInventory,
            );

            breakthroughEvents.push({
              discipleId: d2.id,
              discipleName: d2.name,
              from: getRealmDisplay(d2),
              to: getRealmDisplay({ realm: result.newRealm, realmStage: result.newStage }),
              success: result.success,
              costText: result.success
                ? (result.healedScar > 0 ? `旧伤稍愈（根基伤 -${result.healedScar}）` : undefined)
                : [
                    `根基伤 +${result.scarDelta}`,
                    result.lifespanCost > 0 ? `寿元 -${result.lifespanCost} 年` : '',
                    result.hpCostPercent > 0 ? `气血 -${result.hpCostPercent}%` : '',
                  ].filter(Boolean).join('、'),
            });

            if (result.success) {
              counterDelta.breakthroughCount = (counterDelta.breakthroughCount || 0) + 1;
              counterDelta[`breakthrough_${result.newRealm}`] = (counterDelta[`breakthrough_${result.newRealm}`] || 0) + 1;
              // 突破后境界/阶段提升，按新境界重算修炼速度（跨境界时寿命上限也重算）
              const realmChanged = result.newRealm !== d2.realm;
              const breakthroughed = { ...d2, realm: result.newRealm, realmStage: result.newStage };
              d2 = {
                ...d2,
                realm: result.newRealm,
                realmStage: result.newStage,
                realmProgress: result.newProgress,
                milestones: [{ id: `breakthrough-${d2.id}-${year}-${month}-${result.newRealm}-${result.newStage}`, date: currentDate, type: 'breakthrough' as const, title: `突破至${getRealmDisplay({ realm: result.newRealm, realmStage: result.newStage })}`, description: `${d2.name} 修为精进，成功突破。` }, ...(d2.milestones ?? [])].slice(0, 30),
                // 成功突破洗去部分根基伤（在重算修炼速度之前应用）
                rootScar: Math.max(0, (d2.rootScar ?? 0) - result.healedScar),
                cultivationSpeed: recomputeCultivationSpeed({ ...breakthroughed, rootScar: Math.max(0, (d2.rootScar ?? 0) - result.healedScar) }),
                maxAge: realmChanged ? recomputeLifespan(breakthroughed) : d2.maxAge,
                // 丹药延寿效果：首次服用有效（与手动服用共用 consumedPills，防止双份延寿）
                ...(hasPill && pillForBreak && pillLifespan > 0 && pillCfg?.firstUseOnly && !(d2.consumedPills ?? []).includes(pillForBreak)
                  ? {
                      maxAge: (realmChanged ? recomputeLifespan(breakthroughed) : d2.maxAge) + pillLifespan,
                      consumedPills: [...(d2.consumedPills ?? []), pillForBreak],
                    }
                  : {}),
                breakthroughAttempts: 0,
                breakthroughBonus: 0,
                isBreakingThrough: false,
              };
              // 仅跨境界突破后自动学习更高阶功法
              if (realmChanged) {
                d2 = autoLearnTechniqueOnBreakthrough(d2, libraryBooks);
              }

              if (hasPill && pillForBreak) {
                const idx = accPillInventory.findIndex(p => p.type === pillForBreak);
                if (idx >= 0) {
                  accPillInventory[idx] = { ...accPillInventory[idx], quantity: accPillInventory[idx].quantity - 1 };
                }
              }
            } else {
              // 突破失败代价（specs/05 §3）：根基伤 + 寿元 + 战斗生命上限。
              // 三者都设了下限，避免反复失败把角色直接玩死（伤势封顶 100、寿元不低于当前年龄+1、HP 不低于 50%）。
              const nextScar = Math.min(100, (d2.rootScar ?? 0) + result.scarDelta);
              const nextMaxAge = Math.max(d2.age + 1, d2.maxAge - result.lifespanCost);
              const hpFloor = Math.floor(d2.maxHp * 0.5);
              const nextMaxHp = Math.max(hpFloor, Math.round(d2.maxHp * (1 - result.hpCostPercent / 100)));
              const failed = { ...d2, rootScar: nextScar };
              d2 = {
                ...d2,
                realmProgress: result.newProgress,
                breakthroughAttempts: d2.breakthroughAttempts + 1,
                breakthroughBonus: d2.breakthroughBonus + 5,
                rootScar: nextScar,
                cultivationSpeed: recomputeCultivationSpeed(failed),
                maxAge: nextMaxAge,
                maxHp: nextMaxHp,
                isBreakingThrough: false,
              };
            }
          }
          
          d2.buffs = d2.buffs
            .map(buff => ({ ...buff, remainingMonths: buff.remainingMonths - 1 }))
            .filter(buff => buff.remainingMonths > 0);

          // 年龄以"年"存储，每过 1 个游戏月 +1/12 年（与日历 12 月/年一致）
          d2 = { ...d2, age: d2.age + 1 / 12 };

          return d2;
        });

        // ===== 演武场修炼：弟子消耗贡献获取战力经验 =====
        const trainingGround = currentBuildings.find(b => b.type === 'training_ground' && b.status === 'active');
        if (trainingGround) {
          // 等级效益：Lv1=耗20贡+5经验, Lv2=耗18贡+7经验, Lv3=耗15贡+10经验
          const lv = Math.min(trainingGround.level, 3);
          const { cost, gain } = TRAINING_GROUND_LEVEL_TABLE[lv] || TRAINING_GROUND_LEVEL_TABLE[1];
          const trainingDisciples = updatedDisciples.map(d => {
            if (trainingGround.assignedDisciples.includes(d.id)) {
              if (d.contributionPoints >= cost) {
                const currentExp = d.combatExperience || 0;
                const newExp = Math.min(100, currentExp + gain);
                const dNew = { ...d, contributionPoints: d.contributionPoints - cost, combatExperience: newExp };
                // 首次达到满经验
                if (currentExp < 100 && newExp >= 100) {
                  newNotifications.push(createNotification(
                    'success', '战力大成',
                    `${d.name} 在演武场苦修终有所成，战力经验圆满！战力+5%。`,
                    { year, month },
                  ));
                }
                return dNew;
              }
            }
            return d;
          });
          // 替代 updatedDisciples
          updatedDisciples.length = 0;
          updatedDisciples.push(...trainingDisciples);
        }

        // ===== 自然流失：寿命死亡 + 叛逃（替代旧版 "status=mortal 粗暴离开"） =====
        // processDiscipleDepartures 内部会：
        //   · age >= maxAge 判定寿终；连续低满意度判定叛逃
        //   · 死亡遗产：师傅→道侣→同门好友 → 其余归仓库（会 mutate 传人弟子的装备字段，返回浅拷贝对象）
        //   · 叛逃带走 1–3 倍身份月收入灵石
        //   · 生成 Notification 和 SectHistoryEntry
        const depResult = processDiscipleDepartures(updatedDisciples, currentDate, createNotification);

        // 合并遗产/装备回流到本月库存累加器（与生产扣减顺序不冲突，因为是纯加项）
        mergeDepartureInventories(depResult.inventoryReport, {
          pillInventory: accPillInventory,
          artifactInventory: accArtifactInventory,
          talismanInventory: accTalismanInventory,
          beastInventory: newBeastInventory,
          specialMaterials: accSpecialMaterials,
          herbInventory: accHerbs,
          ironInventory: accIron,
          paperInventory: accPaper,
        });
        if (depResult.stoneLossFromDefection > 0) {
          spiritStoneExpense.push({ source: '叛逃弟子带走灵石', amount: depResult.stoneLossFromDefection });
        }
        newNotifications.push(...depResult.notifications);
        pendingSectHistory.push(...depResult.sectHistories);

        // 英灵祠：登记本月寿终弟子，供日后供奉
        const newFallenDisciples: FallenDisciple[] = depResult.fallenDisciples.map(f => ({
          id: f.id,
          name: f.name,
          status: f.status,
          identity: f.identity ?? 'deceased',
          realm: f.realm,
          contribution: f.contributionPoints,
          lifetimeWorkMerit: updatedDisciples.find(d => d.id === f.id)?.lifetimeWorkMerit,
          heirName: f.heirName,
          milestones: f.milestones,
          age: f.age,
          avatarSeed: f.avatarSeed,
          deathYear: year,
          deathMonth: month,
          enshrined: false,
        }));

        // 兼容旧代码：用新的幸存者替换 activeDisciples（旧的 status=mortal 粗暴标记不再使用）
        const activeDisciples = depResult.survivors;
        const survivorIdsAtDep = new Set(activeDisciples.map(d => d.id));
        const naturalDepartedIds = updatedDisciples.filter(d => !survivorIdsAtDep.has(d.id)).map(d => d.id);

        currentBuildings = [...buildings];

        // 清理已离宗（寿终/叛逃）弟子在建筑中的残留分配，避免虚占床位与岗位；兼任堂主的同步解除锁定
        const activeIdSet = new Set(activeDisciples.map(d => d.id));
        currentBuildings = currentBuildings.map(b => {
          const kept = b.assignedDisciples.filter(id => activeIdSet.has(id));
          const cleared = b.managerId && !activeIdSet.has(b.managerId) ? clearManager(b, b.managerId) : b;
          if (kept.length === cleared.assignedDisciples.length) return cleared;
          return { ...cleared, assignedDisciples: kept };
        });

        finalDisciples = activeDisciples.map(disciple => {
          let d = disciple;
          let alreadyPromoted = false; // 每月每弟子最多晋升一级，强制积累贡献

          // 杂役 → 外门
          if (d.status === 'servant' && !alreadyPromoted) {
            const realmIndex = RealmOrder.indexOf(d.realm);
            const minRealmIndex = RealmOrder.indexOf('qi' as Realm);
            const canPromote =
              (d.lifetimeWorkMerit ?? d.contributionPoints) >= promotionRules.servantToOuter.minContribution &&
              d.contributionPoints >= promotionRules.servantToOuter.minContribution &&
              (d.hiddenTalents.rootBone >= promotionRules.servantToOuter.minRootBone ||
               realmIndex >= minRealmIndex); // 境界达到炼气期也可晋升（根骨不足时）
            const isExceptional = 
              promotionRules.servantToOuter.enableExceptional &&
              (d.hiddenTalents.rootBone >= promotionRules.servantToOuter.exceptionalThreshold);
            
            if (canPromote || isExceptional) {
              promotionEvents.push({
                discipleId: d.id,
                discipleName: d.name,
                from: DiscipleStatusNames[d.status],
                to: DiscipleStatusNames.outer,
              });
              // 只有贡献达标时才扣除贡献（破格提升不扣贡献）
              const cost = canPromote ? promotionRules.servantToOuter.minContribution : 0;
              if (cost > 0) {
                d = { ...d, contributionPoints: d.contributionPoints - cost };
                pushContributionLog(
                  d.id, 'promotion', -cost, d.contributionPoints,
                  `晋升外门弟子，扣除 ${cost} 贡献（杂役堂规则）`,
                );
              }
              // 从工作建筑中移除（居所由 autoAssignResidence 处理）
              currentBuildings = currentBuildings.map(b => ({
                ...b,
                assignedDisciples: (b.type === 'outer_residence' ||
                   b.type === 'inner_residence' || b.type === 'core_residence' || b.type === 'cave_mansion')
                  ? b.assignedDisciples
                  : b.assignedDisciples.filter(id => id !== d.id)
              }));
              // 自动分配岗位
              const { buildingId, newBuildings } = autoAssignBuilding(d, currentBuildings);
              currentBuildings = newBuildings;
              // 晋升后重新分配居所
              const residenceResult = autoAssignResidence(d, currentBuildings);
              currentBuildings = residenceResult.newBuildings;
              d = { ...d, status: 'outer', assignedBuilding: buildingId };
              alreadyPromoted = true;
              // 添加通知
              if (buildingId) {
                const assignedBuilding = currentBuildings.find(b => b.id === buildingId);
                newNotifications.push(
                  createNotification(
                    'info',
                    '弟子分配',
                    `${d.name}晋升为外门弟子，已自动分配至${lookupBuildingName(assignedBuilding?.type, '某岗位')}${cost > 0 ? `（消耗${cost}贡献）` : '（破格提升）'}`,
                    currentDate
                  )
                );
              }
            }
          }
          
          // 外门 → 内门
          if (d.status === 'outer' && !alreadyPromoted) {
            const realmIndex = RealmOrder.indexOf(d.realm);
            const minRealmIndex = RealmOrder.indexOf(promotionRules.outerToInner.minRealm);
            const canPromote = 
              realmIndex >= minRealmIndex &&
              (d.lifetimeWorkMerit ?? d.contributionPoints) >= promotionRules.outerToInner.minContribution &&
              d.contributionPoints >= promotionRules.outerToInner.minContribution;
            
            if (canPromote) {
              const cost = promotionRules.outerToInner.minContribution;
              promotionEvents.push({
                discipleId: d.id,
                discipleName: d.name,
                from: DiscipleStatusNames[d.status],
                to: DiscipleStatusNames.inner,
              });
              // 晋升扣除贡献
              d = { ...d, contributionPoints: d.contributionPoints - cost };
              pushContributionLog(
                d.id, 'promotion', -cost, d.contributionPoints,
                `晋升内门弟子，扣除 ${cost} 贡献`,
              );
              // 从旧工作建筑中移除（居所由 autoAssignResidence 处理）
              currentBuildings = currentBuildings.map(b => ({
                ...b,
                assignedDisciples: (b.type === 'outer_residence' ||
                   b.type === 'inner_residence' || b.type === 'core_residence' || b.type === 'cave_mansion')
                  ? b.assignedDisciples
                  : b.assignedDisciples.filter(id => id !== d.id)
              }));
              // 重新分配工作建筑
              const innerWorkResult = autoAssignBuilding({ ...d, status: 'inner' }, currentBuildings);
              currentBuildings = innerWorkResult.newBuildings;
              // 晋升后重新分配居所
              const residenceResult = autoAssignResidence({ ...d, status: 'inner' }, currentBuildings);
              currentBuildings = residenceResult.newBuildings;
              d = { ...d, status: 'inner', assignedBuilding: innerWorkResult.buildingId };
              alreadyPromoted = true;
            }
          }
          
          // 内门 → 核心
          if (d.status === 'inner' && !alreadyPromoted) {
            const realmIndex = RealmOrder.indexOf(d.realm);
            const minRealmIndex = RealmOrder.indexOf(promotionRules.innerToCore.minRealm);
            const canPromote = 
              realmIndex >= minRealmIndex &&
              (d.lifetimeWorkMerit ?? d.contributionPoints) >= promotionRules.innerToCore.minContribution &&
              d.contributionPoints >= promotionRules.innerToCore.minContribution;
            
            if (canPromote) {
              const cost = promotionRules.innerToCore.minContribution;
              promotionEvents.push({
                discipleId: d.id,
                discipleName: d.name,
                from: DiscipleStatusNames[d.status],
                to: DiscipleStatusNames.core,
              });
              // 晋升扣除贡献
              d = { ...d, contributionPoints: d.contributionPoints - cost };
              pushContributionLog(
                d.id, 'promotion', -cost, d.contributionPoints,
                `晋升核心弟子，扣除 ${cost} 贡献`,
              );
              // 从旧工作建筑中移除
              currentBuildings = currentBuildings.map(b => ({
                ...b,
                assignedDisciples: (b.type === 'outer_residence' ||
                   b.type === 'inner_residence' || b.type === 'core_residence' || b.type === 'cave_mansion')
                  ? b.assignedDisciples
                  : b.assignedDisciples.filter(id => id !== d.id)
              }));
              // 重新分配工作建筑
              const coreWorkResult = autoAssignBuilding({ ...d, status: 'core' }, currentBuildings);
              currentBuildings = coreWorkResult.newBuildings;
              // 晋升后重新分配居所
              const residenceResult = autoAssignResidence({ ...d, status: 'core' }, currentBuildings);
              currentBuildings = residenceResult.newBuildings;
              d = { ...d, status: 'core', assignedBuilding: coreWorkResult.buildingId };
              alreadyPromoted = true;
            }
          }
          
          return d;
        });

        // 自动任命长老：若玩家开启 autoAppointElder，则将符合 coreToElder 条件的核心弟子自动转为长老
        // 长老晋升同样扣除贡献，写日志；长老每月最多晋升 3 人，避免集体一次性跳槽
        if (state.autoAppointElder) {
          const elderRule = promotionRules.coreToElder;
          const minElderRealmIdx = RealmOrder.indexOf(elderRule.minRealm);
          const coreCandidates = finalDisciples.filter(d =>
            d.status === 'core' &&
            RealmOrder.indexOf(d.realm) >= minElderRealmIdx &&
            (d.lifetimeWorkMerit ?? d.contributionPoints) >= elderRule.minContribution
          ).sort((a, c) => c.contributionPoints - a.contributionPoints).slice(0, 3);
          const promotedElderIds = new Set(coreCandidates.map(d => d.id));
          finalDisciples = finalDisciples.map(d => {
            if (!promotedElderIds.has(d.id)) return d;
            const cost = elderRule.minContribution;
            const newBal = d.contributionPoints - cost;
            pushContributionLog(
              d.id, 'promotion', -cost, newBal,
              `晋升长老，扣除 ${cost} 贡献`,
            );
            promotionEvents.push({
              discipleId: d.id,
              discipleName: d.name,
              from: DiscipleStatusNames[d.status],
              to: DiscipleStatusNames.elder,
            });
            // 从工作建筑移除（长老不再参与生产/管理）：解除堂主锁定并清掉残留岗位
            currentBuildings = currentBuildings.map(b => ({
              ...clearManager(b, d.id),
              assignedDisciples: b.assignedDisciples.filter(id => id !== d.id),
            }));
            // 重分居所（长老→核心居所）
            const resRes = autoAssignResidence({ ...d, status: 'elder' }, currentBuildings);
            currentBuildings = resRes.newBuildings;
            return {
              ...d,
              contributionPoints: newBal,
              status: 'elder' as DiscipleStatus,
              assignedBuilding: null,
              managingBuilding: null,
            };
          });
        }

        // ⚠️ 需求1：取消"每月自动招收弟子"。弟子仅由玩家在「弟子管理」面板手动招募，
        // 不再由系统随机拜师进入宗门。

        // 弟子每月维护费：按身份等级消耗灵石（凡人0、杂役2、外门5、内门12、核心25、长老50）
        // 身份越高，月俸越高；杂役产出基础材料，外门及以上负责生产与修炼
        // 统一由 balance 的 computeDiscipleStipend 计算，避免与面板展示两套口径
        const discipleMaintenance = computeDiscipleStipend(finalDisciples);
        if (discipleMaintenance > 0) {
          spiritStoneExpense.push({ source: '弟子维护费', amount: discipleMaintenance });
        }
        // 高阶弟子不是只会领俸禄：核心弟子承担生产管理，长老承担传承、治理与对外议事，
        // 月度治理收益回到宗门现金流。这样晋升带来的维护费必须由真实职责与收益共同支撑，
        // 避免长局中“弟子越成长、宗门越亏”的单向经济断层。
        const governanceIncome = computeGovernanceIncome(finalDisciples);
        if (governanceIncome > 0) {
          spiritStoneIncome.push({ source: '传承与治理收益', amount: governanceIncome });
        }
        // 无名劳力月俸：凡俗上工人口领低薪，人多产出多的同时支出也同步上涨（防爆炸阀之二）。
        // 普通人口的岗位与人手以人口组排班为唯一事实源，不再另记人口劳务灵石收支。

        // 每月重新分配：确保无工作弟子被分配到有空缺的建筑，居所不匹配的弟子重新匹配
        const reassignResult = monthlyReassign(finalDisciples, currentBuildings);
        finalDisciples = reassignResult.disciples;
        currentBuildings = reassignResult.buildings;

        // 每月自动任命堂主：为每座工作堂口选出堂内身份最高的弟子担任堂主（玩家无需手动分配）
        const managerResult = autoAssignManagers(finalDisciples, currentBuildings);
        finalDisciples = managerResult.disciples;
        currentBuildings = managerResult.buildings;

        // 每月自动收徒：为尚无师承的外门/内门弟子指派师傅（师傅死亡后由继承逻辑处理衣钵）
        finalDisciples = autoAssignMasters(finalDisciples);

        // 血脉结算：道侣有概率诞下子嗣（受政策、弟子上限、外门床位三重约束）
        const lineageResult = processMonthlyLineage(finalDisciples, currentBuildings, {
          enabled: state.encourageDaoPartners,
          discipleCap: SectLevelDiscipleCap[state.sectLevel],
          sectLevel: state.sectLevel,
          gameDate: { year, month },
          createNotification,
        });
        if (lineageResult.newborns.length > 0) {
          finalDisciples = [...finalDisciples, ...lineageResult.newborns];
          currentBuildings = lineageResult.buildings;
        }
        newNotifications.push(...lineageResult.notifications);

        // 身份权威层：晋升/任命/新生完成后，同步普通弟子的社会身份。
        // 客卿/掌门/离宗/已故及被手动改过身份的弟子不受影响；数值判定全程只读 status。
        finalDisciples = syncIdentitiesWithStatus(finalDisciples, { year, month });
        if (welfareSatisfactionDelta !== 0) {
          finalDisciples = finalDisciples.map(d => ({ ...d, satisfaction: Math.max(0, Math.min(100, d.satisfaction + welfareSatisfactionDelta)) }));
        }

        // 人情往来 · 托付·照拂月结：每月双方满意度 +1，期满结为好友并记功；任一方离宗则托付落空。
        const entrustAdvance = advanceEntrustments(state.entrustments ?? [], finalDisciples, currentDate);
        nextEntrustments = entrustAdvance.entrustments;
        if (entrustAdvance.changed) {
          finalDisciples = entrustAdvance.disciples;
          entrustLedgerDrafts = entrustAdvance.notes.map(reason => ({ category: 'event' as const, amount: 0, reason, source: 'rule' as const }));
          for (const done of entrustAdvance.completed) {
            pendingSectHistory.unshift({
              id: `entrust-done-${done.id}-${currentDate.year}-${currentDate.month}`,
              date: currentDate,
              type: 'relation_action',
              title: `托付·照拂期满：${done.holderName}与${done.targetName}情同手足`,
              description: `${done.holderName}照拂${done.targetName} ${ENTRUST_DURATION_MONTHS} 个月，期满二人结为好友，${done.holderName}记功 20 贡献。`,
            });
            newNotifications.push(createNotification(
              'success', '托付·照拂期满',
              `${done.holderName}照拂${done.targetName} ${ENTRUST_DURATION_MONTHS} 个月期满，二人结为好友。`,
              currentDate,
            ));
          }
          for (const lost of entrustAdvance.broken) {
            newNotifications.push(createNotification(
              'warning', '托付落空',
              `${lost.holderName}与${lost.targetName}的托付因一方离宗而中辍。`,
              currentDate,
            ));
          }
        }

        const monthGovernancePolicies = state.politicalState?.governancePolicies ?? { production: 'production_efficiency', cultivation: 'cultivation_talent', construction: 'construction_conservation', defense: 'defense_diplomacy', welfare: 'welfare_protection' };
        // 外部势力月推进与契约履约：放在灵石汇总之前结算，
        // 让「月报明细 / 账本条目 / 实际库存」三处用的是同一份数字。
        const worldResult = advanceWorldMonth({
          date: currentDate,
          world: normalizeWorldState(state.worldState),
          diplomacyPolicy: state.politicalState?.diplomacyPolicy ?? 'isolation',
          defensePolicy: monthGovernancePolicies.defense,
          roll: 0.5,
          sectWealth: spiritStones,
          sectStrength: calculateSectCombatPower(finalDisciples, currentBuildings).totalPower,
        });
        const worldSpiritDelta = worldResult.resourceDelta.spiritStones;
        // 观星台月度推演：把情报等级最低的一条升一档（写入世界状态；升至“已证实”时提示）
        let observatoryWorld: typeof worldResult.world | null = null;
        let observatoryIntelNote: string | null = null;
        if (observatoryLevel(currentBuildings) > 0) {
          const intelResult = advanceObservatoryIntel(worldResult.world, currentDate);
          if (intelResult.upgrade) {
            observatoryWorld = intelResult.world;
            observatoryIntelNote = intelResult.upgrade.text;
            if (intelResult.upgrade.to === 'verified') {
              newNotifications.push(createNotification('success', '观星台·情报证实', intelResult.upgrade.text, currentDate));
            }
          }
        }
        // 本月世界状态主副本：后续大比外交后果、年度迁入与落库都写在这一份上。
        let nextWorldBase: typeof worldResult.world = observatoryWorld ?? worldResult.world;
        const goalStoneReward = worldResult.goalEvents.reduce((sum, event) => sum + (event.resource?.spiritStones ?? 0), 0);
        const contractSpiritDelta = worldSpiritDelta - goalStoneReward;
        if (contractSpiritDelta > 0) {
          spiritStoneIncome.push({ source: '契约履约', amount: contractSpiritDelta });
        } else if (contractSpiritDelta < 0) {
          spiritStoneExpense.push({ source: '契约履约', amount: -contractSpiritDelta });
        }
        if (goalStoneReward > 0) {
          spiritStoneIncome.push({ source: '势力馈赠', amount: goalStoneReward });
        }
        accHerbs += worldResult.resourceDelta.herbs;
        accIron += worldResult.resourceDelta.iron;
        accPaper += worldResult.resourceDelta.paper;
        // 势力长期目标：阶段推进 / 达成 / 破裂 → 通知 + 宗门历史（奖励资源已计入上面的 resourceDelta）
        for (const goalEvent of worldResult.goalEvents) {
          newNotifications.push(createNotification(
            goalEvent.kind === 'completed' ? 'success' : goalEvent.kind === 'failed' ? 'warning' : 'info',
            `势力目标·${goalEvent.goalTitle}`,
            goalEvent.text,
            currentDate,
          ));
          pendingSectHistory.push({
            id: `power-goal-${goalEvent.goalId}-${goalEvent.kind}-${goalEvent.stage}-${currentDate.year}-${currentDate.month}`,
            date: currentDate,
            type: 'sect_promote',
            title: `${goalEvent.goalTitle}·${goalEvent.kind === 'completed' ? '功成' : goalEvent.kind === 'failed' ? '破裂' : `第${goalEvent.stage}阶段`}`,
            description: goalEvent.text,
          });
        }

        // 天下宗门自主演化：交兵/结盟/停战与年末天下年报 → 通知 + 宗门历史。
        // 贸易与寻常往来只写两宗关系，不打扰玩家；本宗与各家好感不受影响。
        for (const sectEvent of worldResult.sectEvents) {
          if (sectEvent.kind !== 'conflict' && sectEvent.kind !== 'alliance' && sectEvent.kind !== 'truce' && sectEvent.kind !== 'annual') continue;
          const title = sectEvent.kind === 'conflict' ? '天下宗门·交兵'
            : sectEvent.kind === 'alliance' ? '天下宗门·结盟'
              : sectEvent.kind === 'truce' ? '天下宗门·罢兵' : '天下宗门·年报';
          // ID 由事件本身派生：既不消耗 Math.random（避免扰动固定种子长局），也保证同一事件不重复弹。
          newNotifications.push({
            id: `sect-event-${sectEvent.id}`,
            type: sectEvent.kind === 'conflict' ? 'warning' : 'info',
            title,
            content: sectEvent.text,
            read: false,
            timestamp: currentDate,
          });
          pendingSectHistory.push({
            id: `sect-world-${sectEvent.id}`,
            date: currentDate,
            type: 'relation_action' as const,
            title,
            description: sectEvent.text,
          });
        }

        // 宗门扩张加成：每扩张一次 +5% 全局产出（附庸上贡与契约履约不享受该加成）
        const expansionMultiplier = 1 + state.expansionCount * 0.05;
        spiritStoneIncome = spiritStoneIncome.map(entry => {
          if (entry.source === '附庸上贡' || entry.source === '契约履约') return entry;
          return { ...entry, amount: Math.floor(entry.amount * expansionMultiplier) };
        });

        // 开山贺仪（开局经济缓冲）：新宗开山第一年，前 6 月每月 90、后 6 月每月 50 灵石，
        // 第 13 月起停止。放在扩张乘区之后入账，不吃建筑产出加成，只作为独立收入行进入月报与月净。
        // 此前开局首月固定净亏 -45.8 灵石，新手还没学会调班就先被赤字劝退。
        const openingSubsidy = openingSubsidyAmount(year, month);
        if (openingSubsidy > 0) {
          spiritStoneIncome.push({ source: '开山贺仪', amount: openingSubsidy });
          if (month === 1) {
            newNotifications.push(createNotification(
              'info', '开山贺仪',
              `新宗开山，四方道友送来贺仪：开山第一年按月拨付——前 6 个月每月 90 灵石，后 6 个月每月 50 灵石（共 ${OPENING_SUBSIDY_TOTAL} 灵石），第 13 个月起礼成停止。趁这一年把堂口与产业跑顺，别把贺仪当长久收入。`,
              currentDate,
            ));
          } else if (month === 6) {
            newNotifications.push(createNotification(
              'info', '开山贺仪减半',
              '开山贺仪已发满前 6 个月：自下月起由每月 90 灵石减为 50 灵石，再发 6 个月即止。可派弟子驻守杂役堂等产出堂口，或到「领地」新建、升级堂口补上收入缺口。',
              currentDate,
            ));
          } else if (month === 11) {
            newNotifications.push(createNotification(
              'warning', '开山贺仪将尽',
              '下个月是开山贺仪的最后一期（50 灵石），第 13 个月起不再拨付。请核对经济面板的预计月净，提前补足收入。',
              currentDate,
            ));
          } else if (month === 12) {
            newNotifications.push(createNotification(
              'info', '开山贺仪礼成',
              `一年的开山贺仪（共 ${OPENING_SUBSIDY_TOTAL} 灵石）已发完，此后月净全看本宗产业。到「经济」面板核对预计月净，亏空时优先给杂役堂派人或砍掉闲置堂口。`,
              currentDate,
            ));
          }
        }

        // 契约 2：前半段灵石只经 spiritStoneIncome / spiritStoneExpense 明细入账一次，余额按明细净额统一结算
        totalSpiritStoneIncome = spiritStoneIncome.reduce((sum, e) => sum + e.amount, 0);
        const baseExpenseTotal = spiritStoneExpense.reduce((sum, e) => sum + e.amount, 0);
        spiritStones = state.spiritStones + (totalSpiritStoneIncome - baseExpenseTotal);
        reputation += reputationChange + buildingReputation + orderReputationDelta + enshrinementBonus.reputationPerMonth;
        
        // 声望上限检查
        const repCap = SectLevelReputationCap[state.sectLevel];
        if (repCap !== null && reputation > repCap) {
          reputation = repCap;
        }
        
        // 日期推进与正邪度年度回归属于宗门自身规则，必须每月执行。
        // 此前这段被误包进停用旧外交的 if(false) 块，导致月结不再推进日期。
        let karmaYearlyRecover = 0;
        month += 1;
        if (month > 12) {
          month = 1;
          year += 1;
          // 善恶都会随时间淡化：极善回落到中立，极恶也回落到中立
          karmaYearlyRecover = state.karma > 0 ? -1 : state.karma < 0 ? 1 : 0;
          if (karmaYearlyRecover !== 0) {
            newNotifications.push(createNotification(
              'info', '正邪自然回归',
              `新的一年到來，宗门正邪度向中立回归 1 点（当前 ${state.karma + karmaYearlyRecover}）。`,
              { year, month },
            ));
          }
        }

        
        // 本月异闻：已处理事件 + 待处理事件
        const reportEvents = [
          ...state.eventHistory
            .filter(h => h.year === currentDate.year && h.month === currentDate.month)
            .map(h => `【${h.title}】${h.resultText}`),
          ...state.pendingEvents
            .filter(p => p.triggeredAt.year === currentDate.year && p.triggeredAt.month === currentDate.month)
            .map(p => `【${GAME_EVENT_MAP[p.eventId]?.title ?? '异闻'}】悬而未决，等待处置`),
        ];

        
        breakthroughEvents.forEach(bt => {
          if (bt.success) {
            newNotifications.push(
              createNotification('success', '突破成功', `${bt.discipleName} 成功突破至 ${bt.to}！`, currentDate)
            );
          } else {
            newNotifications.push(
              createNotification('warning', '突破失败', `${bt.discipleName} 突破 ${bt.to} 失败：修为倒退，${bt.costText ?? '根基受损'}。`, currentDate)
            );
          }
        });
        
        promotionEvents.forEach(p => {
          newNotifications.push(
            createNotification('info', '弟子晋升', `${p.discipleName} 晋升为 ${p.to}！`, currentDate)
          );
        });
        
        // 大比自动触发（仅在每年1月检查，三频率独立判断）
        const FREQUENCIES: TournamentFrequency[] = ['yearly', 'every5years', 'every10years'];
        const sectTournamentResults = { ...state.lastSectTournamentResults };
        const interSectTournamentResults = { ...state.lastInterSectTournamentResults };
        const sectYears = { ...state.lastSectTournamentYears };
        const interSectYears = { ...state.lastInterSectTournamentYears };
        let finalSpiritStones = spiritStones;
        let finalReputation = reputation;
        let finalPillInventory = [...accPillInventory];
        const tournamentNotifs: Notification[] = [];
        const tournamentHistoryAdditions: TournamentHistoryEntry[] = [];
        // 该分组是否有可参赛弟子（未成年不参赛）；没人就跳过，避免产生空大比记录
        const hasEligible = (division: Parameters<typeof discipleMatchesDivision>[1]) =>
          finalDisciples.some(d => d.age >= ADULT_AGE && discipleMatchesDivision(d, division));

        // 三种频率的自动举办月份不同（正月 / 七月 / 十月），避免同月连办数场
        {
          // 山门大比（三个频率分别检查）
          for (const freq of FREQUENCIES) {
            const freqConfig = state.sectTournamentConfig[freq];
            if (shouldTournamentTrigger(freq, freqConfig, year, month, sectYears[freq])
              && hasEligible(freqConfig.division)) {
              const result = runTournament({
                scope: 'sect',
                frequency: freq,
                config: freqConfig,
                disciples: finalDisciples,
                otherSects: nextWorldBase.sects ?? [],
                date: { year, month },
              });
              sectTournamentResults[freq] = result;
              sectYears[freq] = year;
              if (result.ourRank === 1) counterDelta.tournamentChampion_sect = (counterDelta.tournamentChampion_sect || 0) + 1;
              if (result.ourRank > 0 && result.ourRank <= 3) counterDelta.tournamentTop3 = (counterDelta.tournamentTop3 || 0) + 1;
              const rewards = applyTournamentRewards(
                { ...state, spiritStones: finalSpiritStones, reputation: finalReputation, pillInventory: finalPillInventory, talismanInventory: accTalismanInventory, artifactInventory: accArtifactInventory, disciples: finalDisciples } as GameState,
                result,
                freqConfig,
              );
              const stoneDelta = rewards.newSpiritStones - finalSpiritStones;
              finalSpiritStones = rewards.newSpiritStones;
              finalReputation = rewards.newReputation;
              finalPillInventory = rewards.newPillInventory;
              accTalismanInventory = rewards.newTalismanInventory;
              accArtifactInventory = rewards.newArtifactInventory;
              finalDisciples = rewards.newDisciples;
              // 大比贡献奖励流水
              for (const c of rewards.contributionChanges) {
                pendingContributionLogs.push({
                  id: newId('contribution'), discipleId: c.discipleId, date: currentDate,
                  type: 'tournament', amount: c.amount, balance: c.balance, description: c.description,
                });
              }
              const freqName = freq === 'yearly' ? '年度' : freq === 'every5years' ? '五年' : '十年';
              result.payout = rewards.payout;
              // 月报收支：内部大比是从宗门库存里发奖，属于支出
              if (stoneDelta < 0) {
                spiritStoneExpense.push({ source: `山门${freqName}大比奖赏`, amount: -stoneDelta });
              }
              tournamentHistoryAdditions.push({
                id: newId('tournament'), date: { year, month }, scope: 'sect', frequency: freq,
                divisionName: getDivisionName(result.division), ourRank: result.ourRank,
                champion: result.topThree[0]?.name ?? '无', championSect: result.topThree[0]?.sectName ?? '—',
                ourChampionName: result.ourChampionName, rewardSummary: result.rewardSummary,
              });
              tournamentNotifs.push(createNotification(
                result.ourRank > 0 ? 'success' : 'info',
                `山门${freqName}大比`,
                result.ourRank === 1
                  ? `${result.ourChampionName} 夺得山门${freqName}大比冠军！${result.rewardSummary.join('、')}`
                  : result.ourRank > 0
                    ? `山门${freqName}大比结束，本宗弟子获第${result.ourRank}名。${result.rewardSummary.join('、')}`
                    : `山门${freqName}大比结束，本宗弟子未入三甲。`,
                { year, month },
              ));
            }
          }
          // 宗门大比（三个频率分别检查）
          for (const freq of FREQUENCIES) {
            const freqConfig = state.interSectTournamentConfig[freq];
            if (shouldTournamentTrigger(freq, freqConfig, year, month, interSectYears[freq])
              && hasEligible(freqConfig.division)
              && (nextWorldBase.sects?.length ?? 0) > 0) {
              // 宗门间大比：奖励固定随机生成，不由玩家配置
              const generatedRewards = generateInterSectRewards(freq, year);
              const interConfig = { ...freqConfig, rewards: generatedRewards };
              const result = runTournament({
                scope: 'inter-sect',
                frequency: freq,
                config: interConfig,
                disciples: finalDisciples,
                otherSects: nextWorldBase.sects ?? [],
                date: { year, month },
              });
              // 大比外交后果：参赛宗门好感 + 交手记录写回 worldState.sects（方案二 · 唯一事实源）。
              const beforeFavor = new Map((nextWorldBase.sects ?? []).map(sect => [sect.id, sect.favorability]));
              nextWorldBase = applyTournamentDiplomacy(nextWorldBase, result, { year, month });
              const favorGained = (nextWorldBase.sects ?? []).filter(sect => (beforeFavor.get(sect.id) ?? sect.favorability) !== sect.favorability);
              if (favorGained.length > 0) {
                tournamentNotifs.push(createNotification(
                  'info', '大比扬名·四方观感',
                  `${favorGained.map(sect => `「${sect.name}」好感 ${Math.round(beforeFavor.get(sect.id) ?? 0)}→${Math.round(sect.favorability)}`).join('、')}。好感达 45 可议互不侵犯，达 65 可议互通门人。`,
                  { year, month },
                ));
              }
              interSectTournamentResults[freq] = result;
              interSectYears[freq] = year;
              if (result.ourRank === 1) counterDelta.tournamentChampion_inter = (counterDelta.tournamentChampion_inter || 0) + 1;
              if (result.ourRank > 0 && result.ourRank <= 3) counterDelta.tournamentTop3 = (counterDelta.tournamentTop3 || 0) + 1;
              const rewards = applyTournamentRewards(
                { ...state, spiritStones: finalSpiritStones, reputation: finalReputation, pillInventory: finalPillInventory, talismanInventory: accTalismanInventory, artifactInventory: accArtifactInventory, disciples: finalDisciples } as GameState,
                result,
                interConfig,
              );
              const stoneDelta = rewards.newSpiritStones - finalSpiritStones;
              finalSpiritStones = rewards.newSpiritStones;
              finalReputation = rewards.newReputation;
              finalPillInventory = rewards.newPillInventory;
              accTalismanInventory = rewards.newTalismanInventory;
              accArtifactInventory = rewards.newArtifactInventory;
              finalDisciples = rewards.newDisciples;
              // 大比贡献奖励流水
              for (const c of rewards.contributionChanges) {
                pendingContributionLogs.push({
                  id: newId('contribution'), discipleId: c.discipleId, date: currentDate,
                  type: 'tournament', amount: c.amount, balance: c.balance, description: c.description,
                });
              }
              const freqName = freq === 'yearly' ? '年度' : freq === 'every5years' ? '五年' : '十年';
              result.payout = rewards.payout;
              // 月报收支：宗门大比的灵石奖励来自外部
              if (stoneDelta > 0) {
                spiritStoneIncome.push({ source: `宗门${freqName}大比奖励`, amount: stoneDelta });
              } else if (stoneDelta < 0) {
                spiritStoneExpense.push({ source: `宗门${freqName}大比支出`, amount: -stoneDelta });
              }
              tournamentHistoryAdditions.push({
                id: newId('tournament'), date: { year, month }, scope: 'inter-sect', frequency: freq,
                divisionName: getDivisionName(result.division), ourRank: result.ourRank,
                champion: result.topThree[0]?.name ?? '无', championSect: result.topThree[0]?.sectName ?? '—',
                ourChampionName: result.ourChampionName, rewardSummary: result.rewardSummary,
              });
              tournamentNotifs.push(createNotification(
                result.ourRank > 0 ? 'success' : 'info',
                `宗门${freqName}大比`,
                result.ourRank === 1
                  ? `${result.ourChampionName} 夺得宗门${freqName}大比冠军，扬名天下！${result.rewardSummary.join('、')}`
                  : result.ourRank > 0
                    ? `宗门${freqName}大比结束，本宗弟子获第${result.ourRank}名。${result.rewardSummary.join('、')}`
                    : `宗门${freqName}大比结束，本宗弟子未入三甲，须勤加修炼。`,
                { year, month },
              ));
            }
          }
        }

        // ===== 试炼系统：每月推进进度 + 每年1月刷新任务列表 =====
        let finalTrials = [...state.trials];
        const trialNotifs: Notification[] = [];
        let trialSpiritStones = finalSpiritStones;
        let trialReputation = finalReputation;
        let trialHerbs = accHerbs;
        let trialIron = accIron;
        let trialPaper = accPaper;
        let pendingEncountersAcc = [...state.pendingEncounters];
        let accMapFragments = state.explorationMapFragments;
        let accHasCompleteMap = state.hasCompleteMap;

        // 每年1月刷新可用试炼（保留进行中的），加入按境界分层的保底试炼
        if (month === 1) {
          const combatResult = calculateSectCombatPower(finalDisciples, currentBuildings, schoolBonuses);
          const newTrials = generateTrials(combatResult.totalPower, finalDisciples.length, year, true);
          // 保留进行中的旧试炼，替换已完成的/失败的/可用的
          const inProgress = finalTrials.filter(t => t.status === 'in_progress');
          finalTrials = [...inProgress, ...newTrials];
          if (newTrials.length > 0) {
            trialNotifs.push(createNotification(
              'info', '试炼刷新', `本年度共 ${newTrials.length} 项试炼任务可供派遣。`, { year, month },
            ));
          }
        } else {
          // 每月随机追加 1~3 个新试炼（也含境界分层保底，保证高境界弟子有试炼可做）
          if (Math.random() < 0.9) {
            const combatResult = calculateSectCombatPower(finalDisciples, currentBuildings, schoolBonuses);
            // 每月数量较少：2~5 个，其中开启境界保底
            const monthlyCount = randomInt(1, 3);
            const batch = generateTrials(
              combatResult.totalPower,
              Math.max(1, Math.floor(finalDisciples.length * 0.5)),
              year,
              true,
            ).slice(0, monthlyCount + 5).sort(() => Math.random() - 0.5).slice(0, monthlyCount);
            if (batch.length > 0) {
              // 清理掉一部分旧的 available 试炼（避免无限累积），保留进行中 + 最近30个可用
              const inProgress = finalTrials.filter(t => t.status === 'in_progress');
              const available = finalTrials.filter(t => t.status === 'available').slice(-30);
              finalTrials = [...inProgress, ...available, ...batch];
              trialNotifs.push(createNotification(
                'info', '月度新试炼', `本月出现 ${batch.length} 项新的试炼任务。`, { year, month },
              ));
            }
          }
        }

        // ===== 自动试炼：每月为空闲弟子匹配可完成的试炼 =====
        // 策略：开启后，遍历 available 试炼（按难度升序、奖励降序），为每个试炼挑选
        //       战力最匹配的空闲弟子（战力 >= requiredPower 优先，至少 >= 0.8 倍避免必败）。
        //       每个弟子每月最多被自动派遣一次，避免冲突。
        if (state.autoTrialEnabled) {
          // 收集空闲弟子（非试炼中、非突破中、非学习秘籍、已成年、未离开）
          const idleDisciples = finalDisciples.filter(d =>
            !d.onTrialId && !d.isBreakingThrough && !d.isLearningSecret && d.status !== 'mortal' && d.age >= ADULT_AGE,
          );
          // 已被自动派遣占用的弟子ID集合
          const assignedIds = new Set<string>();
          // 按难度升序（easy→extreme）、同难度按奖励总价值降序排序
          const diffOrder: Record<string, number> = { easy: 0, normal: 1, hard: 2, extreme: 3 };
          const sortedAvail = finalTrials
            .filter(t => t.status === 'available')
            .sort((a, b) => {
              const da = diffOrder[a.difficulty] ?? 9;
              const db = diffOrder[b.difficulty] ?? 9;
              if (da !== db) return da - db;
              // 奖励价值粗略估算：灵石 + 声望*2 + 贡献*0.5
              const va = (a.rewards.spiritStones || 0) + (a.rewards.reputation || 0) * 2 + (a.rewards.contributionPoints || 0) * 0.5;
              const vb = (b.rewards.spiritStones || 0) + (b.rewards.reputation || 0) * 2 + (b.rewards.contributionPoints || 0) * 0.5;
              return vb - va;
            });
          // 标记本轮被派遣的试炼与弟子，最后统一应用
          const dispatchPairs: { trialId: string; discipleId: string }[] = [];
          for (const trial of sortedAvail) {
            if (idleDisciples.length === 0) break;
            // 找出尚未被占用的空闲弟子，按战力降序
            const candidates = idleDisciples
              .filter(d => !assignedIds.has(d.id))
              .map(d => ({ d, power: calculateDiscipleCombatPower(d) }))
              .sort((a, b) => b.power - a.power);
            if (candidates.length === 0) continue;
            // 筛选"能完成"的弟子：战力 >= requiredPower * 0.8（避免必败）
            const minPower = trial.requiredPower * 0.8;
            const qualified = candidates.filter(c => c.power >= minPower);
            // 优先选战力最接近 requiredPower（略高）的弟子，避免浪费高战力
            const pick = qualified.length > 0
              ? qualified.reduce((best, c) => {
                  // 偏好战力刚好覆盖 requiredPower 的弟子
                  const diffC = Math.abs(c.power - trial.requiredPower);
                  const diffBest = Math.abs(best.power - trial.requiredPower);
                  return diffC < diffBest ? c : best;
                })
              : null;
            if (pick) {
              dispatchPairs.push({ trialId: trial.id, discipleId: pick.d.id });
              assignedIds.add(pick.d.id);
            }
          }
          // 应用派遣：更新 finalTrials 与 finalDisciples
          if (dispatchPairs.length > 0) {
            const pairMap = new Map(dispatchPairs.map(p => [p.trialId, p.discipleId]));
            finalTrials = finalTrials.map(t => {
              const did = pairMap.get(t.id);
              if (!did) return t;
              return {
                ...t, status: 'in_progress' as const,
                assignedDiscipleId: did,
                startYear: year, startMonth: month, progress: 0,
              };
            });
            const dispatchedDiscipleIds = new Set(dispatchPairs.map(p => p.discipleId));
            finalDisciples = finalDisciples.map(d =>
              dispatchedDiscipleIds.has(d.id)
                ? (() => {
                  const tid = dispatchPairs.find(p => p.discipleId === d.id)!.trialId;
                  return { ...d, onTrialId: tid };
                })()
                : d,
            );
            if (dispatchPairs.length > 0) {
              trialNotifs.push(createNotification(
                'info', '自动试炼',
                `本月自动派遣 ${dispatchPairs.length} 名弟子执行试炼任务。`,
                { year, month },
              ));
            }
          }
        }

        // 探索区域解锁检测
        const currentUnlocked = [...state.unlockedExplorationRegions];
        EXPLORATION_REGIONS.forEach(region => {
          if (currentUnlocked.includes(region.id)) return;
          // 首个区域（宗门周边）初始已解锁，跳过
          if (region.id === 'outer') return;
          // 前置区域
          const prevRegionId = (() => {
            switch (region.id) {
              case 'forest': return 'outer';
              case 'ruins': return 'forest';
              case 'secret': return 'ruins';
              default: return null;
            }
          })();
          const prevCompleted = prevRegionId
            ? state.trials.some(t => t.type === `explore_${prevRegionId}` && t.status === 'completed')
            : false;
          // 声望门槛
          let repThreshold = 0;
          switch (region.id) {
            case 'forest': repThreshold = 100; break;
            case 'ruins': repThreshold = 300; break;
            case 'secret': repThreshold = 800; break;
          }
          // 地图碎片/完整地图条件
          const hasMapCondition = (() => {
            switch (region.id) {
              case 'ruins': return accMapFragments >= 3;
              case 'secret': return accHasCompleteMap;
              default: return false;
            }
          })();
          if (reputation >= repThreshold || prevCompleted || hasMapCondition) {
            currentUnlocked.push(region.id);
          }
        });
        if (currentUnlocked.length > state.unlockedExplorationRegions.length) {
          const newlyUnlocked = currentUnlocked.filter(r => !state.unlockedExplorationRegions.includes(r));
          newlyUnlocked.forEach(id => {
            const r = EXPLORATION_REGIONS.find(er => er.id === id);
            if (r) {
              trialNotifs.push(createNotification(
                'success', '探索区域解锁',
                `「${r.name}」现已开放探索！${r.description}`,
                { year, month },
              ));
            }
          });
        }

        // 推进进行中试炼的进度
        finalTrials = finalTrials.map(trial => {
          if (trial.status !== 'in_progress' || !trial.assignedDiscipleId) return trial;
          const progressInc = 100 / trial.durationMonths;
          const newProgress = Math.min(100, trial.progress + progressInc);

          // 探索试炼：每月有概率触发遭遇事件（每个探索独立判断）
          if (trial.progress < 99 && trial.type.startsWith('explore_') && !pendingEncountersAcc.some(e => e.trialId === trial.id)) {
            const region = getRegionById(trial.type.replace('explore_', ''));
            if (region && Math.random() < region.encounterChance) {
              const encounters = getEncountersByRegion(region.id);
              if (encounters.length > 0) {
                const encounter = encounters[Math.floor(Math.random() * encounters.length)];
                const expeditionDisciple = finalDisciples.find(d => d.id === trial.assignedDiscipleId);
                const expeditionAssistant = finalDisciples.find(d => d.onTrialId === trial.id && d.id !== trial.assignedDiscipleId);
                const expeditionBeastType = expeditionDisciple?.equippedBeast;
                const expeditionBeast = expeditionBeastType ? BEAST_CONFIGS[expeditionBeastType] : undefined;
                const expeditionArtifact = expeditionDisciple?.equippedArtifact
                  ? ARTIFACT_CONFIGS[expeditionDisciple.equippedArtifact]
                  : undefined;
                const expeditionTalismanType = expeditionDisciple?.equippedTalisman;
                const isExplorationTalisman = expeditionTalismanType === 'stealth_talisman' || expeditionTalismanType === 'divine_talisman';
                const encounterEffect = mergeEncounterEffects(
                  expeditionDisciple?.equippedArtifact
                    ? getArtifactEncounterEffect(expeditionDisciple.equippedArtifact)
                    : undefined,
                  expeditionBeastType ? getBeastEncounterEffect(expeditionBeastType) : undefined,
                  expeditionAssistant?.equippedBeast
                    ? getBeastEncounterEffect(expeditionAssistant.equippedBeast)
                    : undefined,
                  (expeditionArtifact?.tier === 'middle' || expeditionArtifact?.tier === 'high' || expeditionArtifact?.tier === 'top')
                    ? { successChance: 0.05, label: '高阶法器护持' }
                    : undefined,
                  (expeditionBeast?.tier ?? 0) >= 3
                    ? { successChance: 0.05, label: '高阶灵兽护持' }
                    : undefined,
                );
                const encounterChoices = encounter.choices.map(choice => {
                  const chance = Math.max(
                    choice.successChance,
                    Math.min(0.95, choice.successChance + (encounterEffect.successChance ?? 0)),
                  );
                  return {
                    ...choice,
                    successChance: chance,
                    effects: {
                      success: {
                        ...choice.effects.success,
                        herb: (choice.effects.success.herb ?? 0) + (encounterEffect.herbBonus ?? 0),
                        spiritStones: (choice.effects.success.spiritStones ?? 0) + (encounterEffect.spiritStoneBonus ?? 0),
                      },
                      failure: {
                        ...choice.effects.failure,
                        injuryReduction: encounterEffect.injuryReduction ?? 0,
                      },
                    },
                  };
                });
                pendingEncountersAcc.push({
                  id: encounter.id,
                  trialId: trial.id,
                  regionId: region.id,
                  name: encounter.name,
                  description: encounterEffect.label
                    ? `${encounter.description}（同行加成：${encounterEffect.label}）`
                    : encounter.description,
                  supportTalisman: isExplorationTalisman ? expeditionTalismanType : undefined,
                  choices: encounterChoices.map(choice => ({
                    label: choice.label,
                    description: choice.description,
                    successChance: choice.successChance,
                    effects: {
                      success: {
                        spiritStones: choice.effects.success.spiritStones,
                        reputation: choice.effects.success.reputation,
                        herb: choice.effects.success.herb,
                        iron: choice.effects.success.iron,
                        paper: choice.effects.success.paper,
                        specialMaterials: choice.effects.success.specialMaterials,
                        notificationText: choice.effects.success.notificationText,
                      },
                    failure: {
                      discipleInjury: choice.effects.failure.discipleInjury,
                      injuryReduction: choice.effects.failure.injuryReduction,
                      spiritStones: choice.effects.failure.spiritStones,
                        notificationText: choice.effects.failure.notificationText,
                      },
                    },
                  })),
                });
              }
            }
          }

          if (newProgress >= 100) {
            if (pendingEncountersAcc.some(e => e.trialId === trial.id)) return { ...trial, progress: 99 };
            const companions = new Set(finalDisciples.filter(d => d.onTrialId === trial.id && d.id !== trial.assignedDiscipleId).map(d => d.id));
            // 全队归宗，队长另行结算个人奖励或伤势。
            finalDisciples = finalDisciples.map(d => d.onTrialId === trial.id ? { ...d, onTrialId: null } : d);
            // 试炼结束，结算
            const disciple = finalDisciples.find(d => d.id === trial.assignedDiscipleId);
            if (!disciple) {
              return { ...trial, status: 'failed' as const, progress: 100 };
            }
            // 成功判定：弟子战力 vs 建议战力影响成功率
            const disciplePower = calculateDiscipleCombatPower(disciple);
            const powerRatio = disciplePower / Math.max(1, trial.requiredPower);
            // 战力越高，失败率越低
            const adjustedRisk = Math.max(0.02, trial.riskRate * (1 / Math.max(0.5, powerRatio)));
            const isSuccess = Math.random() > adjustedRisk;

            if (isSuccess) {
              // 发放奖励
              if (companions.size) finalDisciples = finalDisciples.map(d => companions.has(d.id) ? { ...d, combatExperience: Math.min(100, (d.combatExperience ?? 0) + 1) } : d);
              const r = trial.rewards;
              if (r.spiritStones) {
                trialSpiritStones += r.spiritStones;
                if (r.spiritStones > 0) spiritStoneIncome.push({ source: `试炼：${trial.name}`, amount: r.spiritStones });
                else spiritStoneExpense.push({ source: `试炼：${trial.name}`, amount: -r.spiritStones });
              }
              if (r.reputation) trialReputation += r.reputation;
              if (r.herbs) trialHerbs += r.herbs;
              if (r.iron) trialIron += r.iron;
              if (r.paper) trialPaper += r.paper;
              // 特殊材料掉落累加到 accSpecialMaterials
              if (r.specialMaterials && r.specialMaterials.length > 0) {
                for (const sm of r.specialMaterials) {
                  accSpecialMaterials[sm.resourceId] = (accSpecialMaterials[sm.resourceId] ?? 0) + sm.amount;
                }
              }
              // 探索地图碎片掉落
              if (trial.type === 'explore_forest' && Math.random() < 0.3) {
                const prevFragments = accMapFragments;
                accMapFragments += 1;
                trialNotifs.push(createNotification(
                  'success', '发现地图碎片',
                  `弟子 ${disciple.name} 在妖兽森林中发现了一块古老的地图碎片（${accMapFragments}/3）。`,
                  { year, month },
                ));
                // 仅在首次达到3块时触发"拼合完成"通知
                if (prevFragments < 3 && accMapFragments >= 3) {
                  trialNotifs.push(createNotification(
                    'success', '地图拼合完成',
                    '三块地图碎片拼合完成！古战场遗迹的入口位置已标记在图中。',
                    { year, month },
                  ));
                }
              }
              if (trial.type === 'explore_ruins' && !accHasCompleteMap && Math.random() < 0.2) {
                accHasCompleteMap = true;
                trialNotifs.push(createNotification(
                  'success', '获得完整地图',
                  `弟子 ${disciple.name} 在古战场遗迹深处发现了一张完整的上古秘境地图！天外秘境的方位已明了。`,
                  { year, month },
                ));
              }
              if (r.contributionPoints || r.satisfaction || r.combatExperience) {
                finalDisciples = finalDisciples.map(d => {
                  if (d.id !== disciple.id) return d;
                  const patch: Partial<Disciple> = { onTrialId: null };
                  if (r.contributionPoints) {
                    const newBal = d.contributionPoints + r.contributionPoints;
                    patch.contributionPoints = newBal;
                    pushContributionLog(
                      d.id, 'trial_reward', r.contributionPoints, newBal,
                      `试炼「${trial.name}」成功奖励 +${r.contributionPoints} 贡献`,
                    );
                  }
                  if (r.satisfaction) patch.satisfaction = Math.min(100, d.satisfaction + r.satisfaction);
                  if (r.combatExperience) {
                    const currentExp = d.combatExperience || 0;
                    const newExp = Math.min(100, currentExp + r.combatExperience);
                    patch.combatExperience = newExp;
                    if (currentExp < 100 && newExp >= 100) {
                      trialNotifs.push(createNotification(
                        'success', '战力大成',
                        `${d.name} 在试炼中突破极限，战力经验圆满！战力+5%。`,
                        { year, month },
                      ));
                    }
                  }
                  return { ...d, ...patch };
                });
              } else {
                finalDisciples = finalDisciples.map(d =>
                  d.id === disciple.id ? { ...d, onTrialId: null } : d,
                );
              }
              trialNotifs.push(createNotification(
                'success', '试炼成功',
                `${disciple.name} 完成「${trial.name}」！获得：${r.description}`,
                { year, month },
              ));
              counterDelta.trialCompleteCount = (counterDelta.trialCompleteCount || 0) + 1;
              return { ...trial, status: 'completed' as const, progress: 100 };
            } else {
              // 失败：可能受伤（修为倒退）
              const isInjured = Math.random() < trial.injuryRate;
              finalDisciples = finalDisciples.map(d => {
                if (d.id !== disciple.id) return d;
                const patch: Partial<Disciple> = { onTrialId: null };
                if (isInjured) {
                  // 受伤：修为倒退 10~30%
                  const rollback = Math.floor(d.realmProgress * (0.1 + Math.random() * 0.2));
                  patch.realmProgress = Math.max(0, d.realmProgress - rollback);
                  patch.satisfaction = Math.max(0, d.satisfaction - 10);
                }
                return { ...d, ...patch };
              });
              trialNotifs.push(createNotification(
                'warning', '试炼失败',
                `${disciple.name} 执行「${trial.name}」失败${isInjured ? '，弟子受伤修为倒退' : '，但全身而退'}。`,
                { year, month },
              ));
              return { ...trial, status: 'failed' as const, progress: 100 };
            }
          }
          return { ...trial, progress: newProgress };
        });

        // ===== 自动探索：已完成的探索区域若开了自动，重新派遣 =====
        // 从 finalTrials 中找出本月刚完成的探索试炼
        const completedExplorations = finalTrials.filter(t =>
          (t.status === 'completed' || t.status === 'failed') &&
          t.type.startsWith('explore_') && t.assignedDiscipleId &&
          // 仅当状态变化了（原本是 in_progress 且刚结束）才触发
          state.trials.some(old => old.id === t.id && old.status === 'in_progress')
        );
        for (const ct of completedExplorations) {
          const regionId = ct.type.replace('explore_', '');
          if (state.autoExploreRegions[regionId] === false) continue;
          // 找空闲弟子（优先原弟子，需非试炼中、非突破中）
          let autoDisciple = finalDisciples.find(d =>
            d.id === ct.assignedDiscipleId && !d.onTrialId && !d.isBreakingThrough
          );
          if (!autoDisciple) {
            autoDisciple = finalDisciples.find(d =>
              !d.onTrialId && !d.isBreakingThrough && d.status !== 'mortal'
            );
          }
          if (!autoDisciple) continue;
          const region = getRegionById(regionId);
          if (!region) continue;
          // 创建新的探索试炼
          const baseRewardsForAuto: TrialReward = (() => {
            switch (region.id) {
              case 'outer': return { spiritStones: 10, reputation: 3, herbs: 5, combatExperience: 3, description: '探索收获（灵石+10，声望+3，灵草+5，战力经验+3）' };
              case 'forest': return { spiritStones: 30, reputation: 8, herbs: 10, iron: 3, combatExperience: 5, description: '探索收获（灵石+30，声望+8，灵草+10，玄铁+3，战力经验+5）' };
              case 'ruins': return { spiritStones: 80, reputation: 15, iron: 8, paper: 5, specialMaterials: [{ resourceId: 'spirit_jade', amount: 1 }], combatExperience: 8, description: '探索收获（灵石+80，声望+15，玄铁+8，灵纸+5，灵玉×1，战力经验+8）' };
              case 'secret': return { spiritStones: 200, reputation: 30, herbs: 20, iron: 15, paper: 10, specialMaterials: [{ resourceId: 'void_stone', amount: 1 }, { resourceId: 'seven_treasure_sand', amount: 1 }], combatExperience: 12, description: '探索收获（灵石+200，声望+30，灵草+20，玄铁+15，灵纸+10，空冥石×1，七宝砂×1，战力经验+12）' };
              default: return { spiritStones: 10, reputation: 3, description: '探索收获' };
            }
          })();
          const newAutoTrial: Trial = {
            id: newId('trial'),
            type: region.trialType as TrialType,
            name: `探索·${region.name}`,
            description: `【自动探索】派遣弟子 ${autoDisciple.name} 前往「${region.name}」探索游历，预计耗时 ${region.baseDurationMonths} 个月。`,
            difficulty: 'normal',
            requiredPower: region.minPower,
            durationMonths: region.baseDurationMonths,
            rewards: baseRewardsForAuto,
            riskRate: region.riskRate * observatoryRiskMultiplier(currentBuildings),
            injuryRate: region.riskRate * 0.5,
            status: 'in_progress',
            assignedDiscipleId: autoDisciple.id,
            startYear: year,
            startMonth: month,
            progress: 0,
            generatedYear: year,
          };
          finalTrials = [...finalTrials, newAutoTrial];
          finalDisciples = finalDisciples.map(d =>
            d.id === autoDisciple!.id ? { ...d, onTrialId: newAutoTrial.id } : d,
          );
          trialNotifs.push(createNotification(
            'info', '自动探索',
            `弟子 ${autoDisciple.name} 自动出发前往「${region.name}」继续探索。`,
            { year, month },
          ));
        }

        finalSpiritStones = trialSpiritStones;
        finalReputation = trialReputation;
        accHerbs = trialHerbs;
        accIron = trialIron;
        accPaper = trialPaper;

        // ===== 自动交易（低买高卖）：基于阈值规则，每月批量执行一次 =====
        interface AutoTradeRecord {
          id: string;
          name: string;
          bought: number;
          sold: number;
          cost: number;
          gain: number;
        }
        const autoTradeRecords: AutoTradeRecord[] = [];
        {
          // 读取某 shopItem 当前库存（基于本月累加器，不走 state 因为最终 set 还没执行）
          const getStock = (item: typeof SHOP_ITEMS[number]): number => {
            if (item.pillType)
              return accPillInventory.find(p => p.type === item.pillType)?.quantity ?? 0;
            if (item.artifactType)
              return accArtifactInventory.find(a => a.type === item.artifactType)?.quantity ?? 0;
            if (item.talismanType)
              return accTalismanInventory.find(t => t.type === item.talismanType)?.quantity ?? 0;
            if (item.beastType)
              return newBeastInventory.find(b => b.type === item.beastType)?.quantity ?? 0;
            if (item.materialId) {
              return getMaterialCount(
                { herbInventory: accHerbs, ironInventory: accIron, paperInventory: accPaper, specialMaterials: accSpecialMaterials },
                item.materialId,
              );
            }
            return 0;
          };
          const addStock = (item: typeof SHOP_ITEMS[number]) => {
            if (item.pillType) {
              const idx = accPillInventory.findIndex(p => p.type === item.pillType);
              if (idx >= 0) accPillInventory[idx] = { ...accPillInventory[idx], quantity: accPillInventory[idx].quantity + 1 };
              else accPillInventory.push({ type: item.pillType!, quantity: 1 });
            } else if (item.artifactType) {
              const idx = accArtifactInventory.findIndex(a => a.type === item.artifactType);
              if (idx >= 0) accArtifactInventory[idx] = { ...accArtifactInventory[idx], quantity: accArtifactInventory[idx].quantity + 1 };
              else accArtifactInventory.push({ type: item.artifactType!, quantity: 1 });
            } else if (item.talismanType) {
              const idx = accTalismanInventory.findIndex(t => t.type === item.talismanType);
              if (idx >= 0) accTalismanInventory[idx] = { ...accTalismanInventory[idx], quantity: accTalismanInventory[idx].quantity + 1 };
              else accTalismanInventory.push({ type: item.talismanType!, quantity: 1 });
            } else if (item.beastType) {
              const idx = newBeastInventory.findIndex(b => b.type === item.beastType);
              if (idx >= 0) newBeastInventory[idx] = { ...newBeastInventory[idx], quantity: newBeastInventory[idx].quantity + 1 };
              else newBeastInventory.push({ type: item.beastType!, quantity: 1 });
            } else if (item.materialId) {
              const next = withMaterial(
                { herbInventory: accHerbs, ironInventory: accIron, paperInventory: accPaper, specialMaterials: accSpecialMaterials },
                item.materialId, 1,
              );
              accHerbs = next.herbInventory;
              accIron = next.ironInventory;
              accPaper = next.paperInventory;
              accSpecialMaterials = next.specialMaterials;
            }
          };
          const removeStock = (item: typeof SHOP_ITEMS[number]) => {
            if (item.pillType) {
              accPillInventory = accPillInventory.map(p =>
                p.type === item.pillType ? { ...p, quantity: Math.max(0, p.quantity - 1) } : p,
              ).filter(p => p.quantity > 0);
            } else if (item.artifactType) {
              accArtifactInventory = accArtifactInventory.map(a =>
                a.type === item.artifactType ? { ...a, quantity: Math.max(0, a.quantity - 1) } : a,
              ).filter(a => a.quantity > 0);
            } else if (item.talismanType) {
              accTalismanInventory = accTalismanInventory.map(t =>
                t.type === item.talismanType ? { ...t, quantity: Math.max(0, t.quantity - 1) } : t,
              ).filter(t => t.quantity > 0);
            } else if (item.beastType) {
              newBeastInventory = newBeastInventory.map(b =>
                b.type === item.beastType ? { ...b, quantity: Math.max(0, b.quantity - 1) } : b,
              ).filter(b => b.quantity > 0);
            } else if (item.materialId) {
              const next = withMaterial(
                { herbInventory: accHerbs, ironInventory: accIron, paperInventory: accPaper, specialMaterials: accSpecialMaterials },
                item.materialId, -1,
              );
              accHerbs = next.herbInventory;
              accIron = next.ironInventory;
              accPaper = next.paperInventory;
              accSpecialMaterials = next.specialMaterials;
            }
          };
          const sellPriceOf = (item: typeof SHOP_ITEMS[number]): number =>
            item.sellPrice ?? Math.floor(item.price * 0.5);

          for (const [shopItemId, rule] of Object.entries(state.autoTrade)) {
            if (!rule?.enabled) continue;
            const item = SHOP_ITEMS.find(i => i.id === shopItemId);
            if (!item) continue;
            // 配方类不参与交易（一次性解锁，不支持回收）
            const tradable = !!(item.pillType || item.artifactType || item.talismanType || item.beastType || item.materialId);
            if (!tradable) continue;

            let bought = 0;
            let sold = 0;
            let cost = 0;
            let gain = 0;

            // 低买：库存 < buyBelow 时买入
            if (rule.buyBelow > 0) {
              const maxBuy = Math.max(1, rule.monthlyBuyQty ?? 1);
              for (let i = 0; i < maxBuy; i++) {
                const stock = getStock(item);
                if (stock >= rule.buyBelow) break;
                if (finalSpiritStones < item.price) break;
                finalSpiritStones -= item.price;
                cost += item.price;
                addStock(item);
                bought += 1;
              }
            }

            // 高卖：库存 > sellAbove 时卖出
            if (rule.sellAbove > 0) {
              const maxSell = Math.max(1, rule.monthlySellQty ?? 1);
              for (let i = 0; i < maxSell; i++) {
                const stock = getStock(item);
                if (stock <= rule.sellAbove) break;
                const sp = sellPriceOf(item);
                finalSpiritStones += sp;
                gain += sp;
                removeStock(item);
                sold += 1;
              }
            }

            if (bought > 0 || sold > 0) {
              autoTradeRecords.push({ id: shopItemId, name: item.name, bought, sold, cost, gain });
              // 将自动交易收支加入月度结算明细
              if (cost > 0) {
                spiritStoneExpense.push({ source: `自动买入-${item.name}`, amount: cost });
              }
              if (gain > 0) {
                spiritStoneIncome.push({ source: `自动卖出-${item.name}`, amount: gain });
              }
            }
          }
        }
        if (autoTradeRecords.length > 0) {
          const buySummary = autoTradeRecords
            .filter(r => r.bought > 0)
            .map(r => `「${r.name}」×${r.bought}(-${r.cost}灵石)`)
            .join('、');
          const sellSummary = autoTradeRecords
            .filter(r => r.sold > 0)
            .map(r => `「${r.name}」×${r.sold}(+${r.gain}灵石)`)
            .join('、');
          const totalCost = autoTradeRecords.reduce((s, r) => s + r.cost, 0);
          const totalGain = autoTradeRecords.reduce((s, r) => s + r.gain, 0);
          const netLabel = totalGain - totalCost >= 0 ? `净+${totalGain - totalCost}` : `净${totalGain - totalCost}`;
          const body = [
            buySummary ? `买入：${buySummary}` : null,
            sellSummary ? `卖出：${sellSummary}` : null,
            `合计（${netLabel}灵石）`,
          ].filter(Boolean).join('；');
          newNotifications.push(createNotification(
            'info', '自动交易',
            body,
            { year, month },
          ));
        }
        // 自动交易修改了 accPillInventory（买卖丹药），而 finalPillInventory 是早前副本，
        // 刷新 finalPillInventory 以包含自动交易变更，同时保留后续炼制完成入库的修改。
        finalPillInventory = [...accPillInventory];

        // 家园失守信息先备好，最终灭亡判定放到连锁事件与天灾全部结算完之后统一执行
        const homeLost = worldResult.world.sectExiled === true;
        const survivingHeirs = finalDisciples.filter(d => d.status !== 'mortal' && d.identity !== 'deceased' && d.identity !== 'departed');
        const exileReason = survivingHeirs.length === 0
          ? '山门失守且无修行传人，道统断绝。'
          : availableRefugeRegions(worldResult.world).length === 0
            ? '山门失守，周边已无安全落脚之地。'
            : `山门失守，尚有 ${survivingHeirs.length} 名修行弟子存续。可择传人流亡重建。`;
        if (homeLost) newNotifications.unshift(createNotification('danger', '山门失守', exileReason, currentDate));

        // 处理连锁事件：检查到期的连锁事件
        const currentMonthTotal = year * 12 + month;
        let chainKarmaDelta = 0;
        const { activated: activatedChainEvents, remaining: remainingChainEvents } = processPendingChainEvents(
          state.pendingChainEvents,
          currentMonthTotal,
        );
        for (const chainEvent of activatedChainEvents) {
          const chainNotif = createNotification(
            chainEvent.type === 'auspicious' ? 'success' : 'danger',
            `【连锁】${chainEvent.title}`,
            chainEvent.description,
            { year, month },
          );
          newNotifications.push(chainNotif);
          pendingSectHistory.push({
            id: newId('history'),
            date: { year, month },
            type: 'building_event' as SectHistoryEntry['type'],
            title: chainEvent.title,
            description: chainEvent.description,
          });
          if (chainEvent.effects.spiritStoneChange) {
            const sc = chainEvent.effects.spiritStoneChange;
            finalSpiritStones += sc;
            if (sc > 0) spiritStoneIncome.push({ source: `连锁事件：${chainEvent.title}`, amount: sc });
            else spiritStoneExpense.push({ source: `连锁事件：${chainEvent.title}`, amount: -sc });
          }
          if (chainEvent.effects.reputationChange) finalReputation += chainEvent.effects.reputationChange;
          if (chainEvent.effects.karmaChange) chainKarmaDelta += chainEvent.effects.karmaChange;
          if (chainEvent.effects.satisfactionChange) {
            const target = activeDisciples[Math.floor(Math.random() * activeDisciples.length)];
            if (target) {
              target.satisfaction = Math.max(0, Math.min(100, target.satisfaction + (chainEvent.effects.satisfactionChange ?? 0)));
            }
          }
        }

        // 生成月度价格波动
        const currentPriceMultipliers = Object.keys(state.priceMultipliers).length > 0
          ? state.priceMultipliers
          : (() => {
              // 首次初始化所有商店物品的价格倍率为 1.0
              const initial: Record<string, number> = {};
              for (const item of SHOP_ITEMS) {
                initial[item.id] = 1.0;
              }
              return initial;
            })();
        const newPriceMultipliers = generatePriceFluctuations(currentPriceMultipliers, finalReputation, Math.random);

        // 宗门气运系统：月度更新
        // 气运自然波动（随机微调 ±1）
        const fortuneDrift = (Math.random() - 0.5) * 2 + newFallenDisciples.filter(f => f.heirName).length * 2 - depResult.defectedCount * 2;
        let newSectFortune = Math.max(-100, Math.min(100, state.sectFortune + fortuneDrift));
        // 检测天灾触发
        const calamityTriggered = checkCalamityTrigger(year, state.lastCalamityYear, newSectFortune, Math.random);
        let newActiveCalamity = state.activeCalamity;
        let newCalamityWarnings = [...state.calamityWarnings];
        let newLastCalamityYear = state.lastCalamityYear;
        // 天灾落地：一次性收支 + 满意度打击 + 弟子受伤 + 持续性产出减益
        const newSectEffects: SectActiveEffect[] = [];
        const landCalamity = (calamity: CalamityEvent) => {
          newLastCalamityYear = year;
          pendingSectHistory.push({
            id: newId('history'),
            date: { year, month },
            type: 'building_event' as SectHistoryEntry['type'],
            title: calamity.title,
            description: calamity.description,
          });
          if (calamity.effects.spiritStoneChange) {
            const sc = calamity.effects.spiritStoneChange;
            finalSpiritStones += sc;
            if (sc > 0) spiritStoneIncome.push({ source: `天灾：${calamity.title}`, amount: sc });
            else spiritStoneExpense.push({ source: `天灾：${calamity.title}`, amount: -sc });
          }
          if (calamity.effects.reputationChange) finalReputation += calamity.effects.reputationChange;
          const satChange = calamity.effects.satisfactionChange ?? 0;
          if (satChange !== 0) {
            finalDisciples = finalDisciples.map(d => ({
              ...d,
              satisfaction: Math.max(0, Math.min(100, d.satisfaction + satChange)),
            }));
          }
          // 弟子受伤：逐个按概率判定，伤者额外掉满意度（与试炼受伤同一口径）
          const injuryChance = calamity.effects.discipleInjuryChance ?? 0;
          if (injuryChance > 0 && finalDisciples.length > 0) {
            let injured = 0;
            finalDisciples = finalDisciples.map(d => {
              if (Math.random() >= injuryChance) return d;
              injured += 1;
              return { ...d, satisfaction: Math.max(0, d.satisfaction - 15) };
            });
            if (injured > 0) {
              newNotifications.push(createNotification(
                'danger', '弟子受伤', `${calamity.title}中 ${injured} 名弟子受伤，需静养恢复。`, { year, month },
              ));
            }
          }
          // 持续产出减益：全宗所有建筑统一乘算
          const outputMul = calamity.effects.outputMultiplier;
          if (outputMul !== undefined && outputMul !== 1 && calamity.effects.durationMonths > 0) {
            // 只有带持续效果的天灾才成为「当前天灾」，一次性天灾（雷暴/魔道入侵）即时结算后结束
            newActiveCalamity = calamity;
            newSectEffects.push({
              id: newId('effect'),
              sourceId: calamity.id,
              title: calamity.title,
              kind: 'calamity',
              buildingType: null,
              outputMultiplier: outputMul,
              cultivationBonus: 0,
              cultivationScope: null,
              remainingMonths: calamity.effects.durationMonths,
            });
          }
        };
        if (calamityTriggered && !state.activeCalamity) {
          const calamity = generateCalamity(newSectFortune, Math.random);
          if (calamity.warningMonths > 0) {
            // 触发预警；观星台在此时提前 1 个月观测到征兆
            const warnMonths = observatoryWarningMonths(calamity.warningMonths, currentBuildings);
            newCalamityWarnings = [{ ...calamity, warningMonths: warnMonths, warningStartYear: year, warningStartMonth: month }];
            newNotifications.push(createNotification(
              'warning', `【天灾预警】${calamity.warningTitle}`,
              warnMonths > calamity.warningMonths
                ? `${calamity.warningDescription}（观星台提前一月观测到征兆）`
                : calamity.warningDescription,
              { year, month },
            ));
          } else {
            // 直接触发天灾
            newNotifications.push(createNotification(
              calamity.type === 'secret_realm_open' ? 'success' : 'danger',
              `【天灾】${calamity.title}`, calamity.description, { year, month },
            ));
            landCalamity(calamity);
          }
        }
        // 处理待触发的天灾预警（按预警月数等待后触发）
        const resolvedWarnings: CalamityEvent[] = [];
        for (const warning of newCalamityWarnings) {
          // 计算自预警开始经过的月数
          const startYear = warning.warningStartYear ?? year;
          const startMonth = warning.warningStartMonth ?? month;
          const monthsSinceWarning = (year - startYear) * 12 + (month - startMonth);
          if (monthsSinceWarning < warning.warningMonths) continue; // 预警期未到，继续等待
          // 预警到期触发
          newNotifications.push(createNotification(
            warning.type === 'secret_realm_open' ? 'success' : 'danger',
            `【天灾降临】${warning.title}`, warning.description, { year, month },
          ));
          newActiveCalamity = warning;
          newLastCalamityYear = year;
          resolvedWarnings.push(warning);
          landCalamity(warning);
        }
        newCalamityWarnings = newCalamityWarnings.filter(w => !resolvedWarnings.includes(w));

        // 契约 1：寿终/叛逃等自然离场也走统一离场管线（行囊已在 processDiscipleDepartures 结算，此处不重复回收）
        const naturalDeparturePlan = naturalDepartedIds.length > 0
          ? planDiscipleDepartures({
              disciples: [
                ...finalDisciples,
                ...updatedDisciples.filter(d => !survivorIdsAtDep.has(d.id) && !finalDisciples.some(fd => fd.id === d.id)),
              ],
              buildings: currentBuildings,
              trials: finalTrials,
              pendingEncounters: pendingEncountersAcc,
              followedDiscipleIds: state.followedDiscipleIds,
              wishes: state.wishes,
              entrustments: nextEntrustments,
            }, naturalDepartedIds, { reclaimInventory: false })
          : null;
        if (naturalDeparturePlan) {
          finalDisciples = naturalDeparturePlan.disciples;
          currentBuildings = naturalDeparturePlan.buildings;
          finalTrials = naturalDeparturePlan.trials;
          pendingEncountersAcc = naturalDeparturePlan.pendingEncounters;
          nextEntrustments = naturalDeparturePlan.entrustments;
          const fallenSet = new Set(depResult.fallenDisciples.map(f => f.id));
          useReformStore.setState(rs => ({
            organization: planReformDepartures(
              rs.organization,
              naturalDepartedIds.map(id => ({ id, status: fallenSet.has(id) ? 'deceased' as const : 'departed' as const })),
              currentDate,
            ),
          }));
        }

        // 契约 2：月内所有灵石流水（基础产业、订单、契约、大比、试炼、自动交易、连锁、天灾）已全部进入收支明细。
        // 最终余额、月净、历史曲线、连续赤字月数与破产判定统一从这份明细推导，不再多口径各算各的。
        const monthIncomeTotal = spiritStoneIncome.reduce((sum, entry) => sum + entry.amount, 0);
        const monthExpenseTotal = spiritStoneExpense.reduce((sum, entry) => sum + entry.amount, 0);
        const monthNet = monthIncomeTotal - monthExpenseTotal;
        finalSpiritStones = state.spiritStones + monthNet;
        const monthsNeg = monthNet < 0 ? (state.monthsConsecutiveNegative || 0) + 1 : 0;
        const collapseResult = checkSectCollapse(
          finalSpiritStones, activeDisciples, finalReputation, monthsNeg, state.sectLevel,
        );
        const finalCollapse = homeLost ? { collapsed: true, reason: exileReason } : collapseResult;
        const newSpiritStoneHistory = [
          ...state.spiritStoneHistory,
          { year, month, spiritStones: finalSpiritStones, netIncome: monthNet },
        ].slice(-24);

        // 灭亡判定结果只存状态，由 UI 展示灭亡界面
        const collapseState = {
          collapsed: finalCollapse.collapsed,
          collapseReason: finalCollapse.reason,
        };
        // 濒临破产预警：已连续赤字 3 个月且负债达到上限一半时提示，给玩家半年调整期
        const debtLimit = getSectDebtLimit(state.sectLevel);
        if (!collapseResult.collapsed && monthsNeg >= 3 && finalSpiritStones < -debtLimit * 0.5) {
          newNotifications.push(createNotification(
            'danger',
            '灵石枯竭警告',
            `宗门已连续 ${monthsNeg} 个月赤字，负债 ${Math.abs(Math.floor(finalSpiritStones))} 灵石。若连续 6 个月赤字且负债超过 ${debtLimit}，宗门将解散！`,
            { year, month },
          ));
        }

        // 旧宗门交易月结已停用。交易维护费、投资收益与旧好感度变化不得再进入新账本；
        // 外部契约的资源履约统一由 worldState / advanceWorldMonth 处理。

        // 贡献值流水：将本月新记录合并到状态头部，最多保留 5000 条（避免存档无限膨胀）
        const mergedContributionLogs = [...pendingContributionLogs, ...state.contributionLogs].slice(0, 5000);

        // 弟子心愿：过期结算 + 按概率生成新心愿（不阻塞时钟）
        const wishResult = processMonthlyWishes({
          disciples: finalDisciples,
          wishes: (naturalDeparturePlan ? naturalDeparturePlan.wishes : state.wishes) || [],
          year,
          month,
          pillInventory: finalPillInventory,
          spiritStones: finalSpiritStones,
          unlockedRegions: currentUnlocked,
          createNotification,
        });
        newNotifications.push(...wishResult.notifications);

        // 合并任务计数增量
        if (state.taskCounters.booksCompleted === undefined) {
          counterDelta.booksCompleted = (counterDelta.booksCompleted ?? 0) + state.disciples.reduce((n, d) => n + Number(Boolean(d.learnedTechnique)) + (d.learnedBattles?.length ?? 0), 0);
        }
        let mergedTaskCounters = state.taskCounters;
        if (Object.keys(counterDelta).length > 0) {
          mergedTaskCounters = { ...state.taskCounters };
          for (const [key, val] of Object.entries(counterDelta)) {
            mergedTaskCounters[key] = (mergedTaskCounters[key] || 0) + val;
          }
        }
        // 月度任务轮换：重置月度计数并给予「勤勉治宗」基础进度
        const nextMonthlyTaskIds = selectMonthlyTaskIds(MONTHLY_TASK_POOL);
        // 月度任务可重复领取：清掉新一轮月度任务的旧领取记录（主线/支线/成就不受影响）
        const nextClaimedTasks = { ...state.claimedTasks };
        for (const id of nextMonthlyTaskIds) delete nextClaimedTasks[id];

        // ===== 临时效果月度递减 =====
        // 本月结算前已存在的效果各扣 1 月；本月新生成的天灾效果保留到次月才扣
        const decayedEffects = activeEffectsAtStart
          .map(e => ({ ...e, remainingMonths: e.remainingMonths - 1 }))
          .filter(e => e.remainingMonths > 0);
        const expiredSourceIds = new Set(
          activeEffectsAtStart.filter(e => e.remainingMonths <= 1).map(e => e.sourceId),
        );
        const nextActiveEffects = [...decayedEffects, ...newSectEffects];
        // 天灾效果到期后必须解除天灾状态，否则新天灾永远不会再触发
        const nextActiveCalamity = newActiveCalamity && expiredSourceIds.has(newActiveCalamity.id)
          ? null
          : newActiveCalamity;
        if (!nextActiveCalamity && state.activeCalamity) {
          newNotifications.push(createNotification(
            'info', `【${state.activeCalamity.title}】已平息`,
            '宗门气象恢复如常，各项产出回到常态。', { year, month },
          ));
        }

        // ===== 批次 C：征调法令结算（唯一入口）=====
        // 私产层不在模拟范围内，征调直接从公库收物、按报价发弟子贡献点；
        // 库存减少与账本条目同源：条目金额记 0，只解释来源，避免与库存差额重复计一次。
        const levyDrafts: import('@/domain/ledger').LedgerDraft[] = [];
        const levyPolitical = state.politicalState ?? createDefaultPolitical({ year, month });
        const levy = settleLevyFromStock({
          date: { year, month },
          political: levyPolitical,
          stock: {
            herbs: Math.max(0, accHerbs),
            iron: Math.max(0, accIron),
            paper: Math.max(0, accPaper),
          },
          discipleIds: finalDisciples.filter(d => d.status !== 'mortal').map(d => d.id),
        });
        if (levy.ok) {
          accHerbs = Math.max(0, levy.stock.herbs ?? accHerbs);
          accIron = Math.max(0, levy.stock.iron ?? accIron);
          accPaper = Math.max(0, levy.stock.paper ?? accPaper);
          finalDisciples = finalDisciples.map(d => (levy.grants[d.id]
            ? { ...d, contributionPoints: (d.contributionPoints ?? 0) + levy.grants[d.id] }
            : d));
          for (const item of levy.collected) {
            levyDrafts.push({
              category: 'facility',
              subjectId: item.resourceId,
              resourceId: item.resourceId,
              amount: 0,
              reason: `征调${resourceLabel(item.resourceId)} ${item.amount}，折发贡献点 ${item.contribution}`,
              source: 'rule',
            });
          }
        }
        // 征集进度与授权额度回写政治状态，下一月从这里继续。
        const nextPoliticalBase = applyLevyProgress(
          { ...levyPolitical, authorizations: levy.authorizations },
          levy.offers,
        );

        // 百草庐月度熬药：从当月可入库灵草里扣 2/4/6（不足按可用扣并标记缺草）
        const herbCottageMonth = consumeHerbCottageHerbs(currentBuildings, Math.max(0, accHerbs));
        accHerbs = herbCottageMonth.stock;

        // 批次 B：空间设施只提供容量/停摆解释，产出由 buildings 月度结算唯一计算（避免双份产出）。
        const spaceState = state.sectSpace ?? createEmptySectSpace();
        const spaceSettlement = spaceToLedgerDrafts({
          date: { year, month },
          space: spaceState,
          buildings: currentBuildings,
          groups: useReformStore.getState().population ?? [],
          population: finalDisciples.length,
          stock: {
            spiritStones: finalSpiritStones,
            food: Math.max(0, state.foodInventory),
            materials: Math.max(0, accIron),
            paper: Math.max(0, accPaper),
          },
        });

        // ===== 批次 A：构造结算后事实并生成可解释账本 =====
        // 口粮的真实月变化由人口经济层在 advanceMonth（本函数稍后）结算，写入 report.food 供顶栏与月报展示。
        // 此处账本快照仍取结算前值：若填上结算后的库存数，会与 before 快照错位、凭空多出一条「口粮增加 XXX」的假账。
        const afterFacts: SectFactsSnapshot = {
          date: { year, month, day: 30 },
          resources: {
            spiritStones: finalSpiritStones,
            food: Math.max(0, state.foodInventory),
            materials: Math.max(0, accIron),
            herbInventory: Math.max(0, accHerbs),
            ironInventory: Math.max(0, accIron),
            paperInventory: Math.max(0, accPaper),
            housingCapacity: sectHousingCapacity(currentBuildings),
          },
          population: finalDisciples.length,
          populationByStatus: finalDisciples.reduce<Record<string, number>>((acc, d) => {
            acc[d.status] = (acc[d.status] ?? 0) + 1;
            return acc;
          }, {}),
          facilityCount: currentBuildings.length,
          activeFacilityCount: currentBuildings.filter(b => b.status === 'active').length,
          namedCharacterIds: Object.keys(useReformStore.getState().organization.characters ?? {}),
        };
        const extraDrafts: import('@/domain/ledger').LedgerDraft[] = [...levyDrafts];
        if (Math.abs(finalReputation - state.reputation) > 0.001) {
          extraDrafts.push({
            category: 'diplomacy',
            amount: finalReputation - state.reputation,
            reason: `宗门声望${finalReputation >= state.reputation ? '上升' : '下降'} ${Math.abs(finalReputation - state.reputation).toFixed(1)}`,
            source: 'rule',
          });
        }
        for (const ev of reportEvents) {
          extraDrafts.push({ category: 'event', amount: 0, reason: ev, source: 'event' });
        }
        // 空间设施生产草稿直接并入账本（资源已在前面真实写回库存，这里只补可解释条目，不重复改余额）。
        extraDrafts.push(...spaceSettlement.drafts);
        // 容量口径统一后，空间与修正层会给出同一句告警：同月同文只保留一条，避免账本重复。
        const capacityReasons = new Set(
          extraDrafts.filter(d => d.source === 'rule' && d.amount === 0).map(d => d.reason),
        );
        for (const warning of integratedModifiers.warnings) {
          if (capacityReasons.has(warning)) continue;
          capacityReasons.add(warning);
          extraDrafts.push({ category: 'event', amount: 0, reason: `宗门联动：${warning}`, source: 'rule' });
        }
        // 批次 D：区域/外部势力月推进已在构造结算后事实前完成（契约收益已落库）。
        extraDrafts.push(...worldResult.drafts);
        // 百草庐月度熬药（库存已在 accHerbs 里实扣，这里补可解释条目）
        if (herbCottageMonth.note) {
          extraDrafts.push({ category: 'facility', subjectId: 'herb_cottage', resourceId: 'herbs', amount: 0, reason: herbCottageMonth.note, source: 'rule' });
        }
        // 观星台月度推演（已写入世界状态情报）
        if (observatoryIntelNote) {
          extraDrafts.push({ category: 'diplomacy', subjectId: 'observatory', amount: 0, reason: `观星台·${observatoryIntelNote}`, source: 'rule' });
        }
        // 托付·照拂的月结说明（完成 / 落空），与手工动作留下的说明一起并入账本
        extraDrafts.push(...entrustLedgerDrafts);
        // 非月结动作（山门大典 / 拍卖会 / 区域兴修 / 人情往来）留下的说明：金额已在动作发生时结清，这里只入解释条目。
        for (const note of state.pendingLedgerNotes ?? []) {
          extraDrafts.push({ category: 'event', amount: 0, reason: note, source: 'manual' });
        }
        const nextWorldState = nextWorldBase;
        // 本月贡献流水：从贡献日志中筛出结算月前一个月度窗口的条目。
        const monthContributionLogs = pendingContributionLogs;
        const waitingPromotion = finalDisciples.filter(d =>
          ['servant', 'outer', 'inner'].includes(d.status)
          && (d.lifetimeWorkMerit ?? d.contributionPoints) >= (promotionRules[d.status === 'servant' ? 'servantToOuter' : d.status === 'outer' ? 'outerToInner' : 'innerToCore']?.minContribution ?? Infinity)
        ).length;
        const contributionLedger: ContributionDayLedger = summarizeContributionMonth(
          currentDate,
          monthContributionLogs,
          waitingPromotion,
        );
        const nextSectLedger = buildSettledLedger({
          saveFormatVersion: CURRENT_SAVE_FORMAT_VERSION,
          settlementDate,
          before: beforeFacts,
          after: afterFacts,
          extraDrafts,
          contribution: contributionLedger,
          previous: state.sectLedger ?? createEmptySectLedger(),
        });

        // ===== 批次 C：派系政治月推进，政治事件并入事件账本 =====
        const reformOrg = useReformStore.getState().organization;
        const masterId = reformOrg.leadership.currentMasterCharacterId;
        const master = masterId ? reformOrg.characters[masterId] : undefined;
        const leaderAffinity = master ? {
          mercantile: Math.round((master.attributes.craft - 50) / 5),
          traditional: Math.round((master.attributes.loyalty - 50) / 5),
          scholarly: Math.round((master.attributes.comprehension - 50) / 5),
          martial: Math.round((master.attributes.physique - 50) / 5),
          reform: Math.round((master.attributes.ambition - 50) / 5),
        } : undefined;
        const politicalResult = advancePoliticalMonth({
          date: currentDate,
          organization: reformOrg,
          diplomacyPolicy: nextPoliticalBase.diplomacyPolicy,
          world: nextWorldState,
          leaderAffinity,
          factionState: state.factionState ?? createEmptyFactionState(),
          political: nextPoliticalBase,
          conflictDampen: recruitHallConflictMultiplier(currentBuildings),
        });
        const priorGovernancePolicies = monthGovernancePolicies;
        const currentGovernancePolicies = politicalResult.political.governancePolicies ?? priorGovernancePolicies;
        const governanceLabels: Record<string, string> = {
          production_growth: '产业扩张', production_efficiency: '精益生产', cultivation_talent: '广育英才', cultivation_reserve: '稳健修行',
          construction_expansion: '积极营建', construction_conservation: '量入为出', defense_readiness: '戒备自强', defense_diplomacy: '外交缓冲',
          welfare_protection: '民生优先', welfare_austerity: '节用度日',
        };
        const domains = ['production', 'cultivation', 'construction', 'defense', 'welfare'] as const;
        for (const domain of domains) {
          if (priorGovernancePolicies[domain] === currentGovernancePolicies[domain]) continue;
          pendingSectHistory.unshift({
            id: `governance-policy-${domain}-${currentDate.year}-${currentDate.month}-${currentGovernancePolicies[domain]}`,
            date: currentDate,
            type: 'sect_promote',
            title: `${domain === 'production' ? '产业' : domain === 'cultivation' ? '修行' : domain === 'construction' ? '营建' : domain === 'defense' ? '防务' : '民生'}方针改为${governanceLabels[currentGovernancePolicies[domain]]}`,
            description: `持续施政议案通过，掌门将按「${governanceLabels[currentGovernancePolicies[domain]]}」执行。`,
          });
        }
        const previousDiplomacyPolicy = state.politicalState?.diplomacyPolicy ?? 'isolation';
        if (politicalResult.political.diplomacyPolicy !== previousDiplomacyPolicy) {
          const policyNames = { isolation: '闭门自守', allies: '广交盟友', trade_first: '商路优先' } as const;
          pendingSectHistory.unshift({
            id: `diplomacy-policy-${currentDate.year}-${currentDate.month}-${politicalResult.political.diplomacyPolicy}`,
            date: currentDate,
            type: 'sect_promote',
            title: `外交方针改为${policyNames[politicalResult.political.diplomacyPolicy ?? 'isolation']}`,
            description: `持续外交政策议案通过，宗门由「${policyNames[previousDiplomacyPolicy]}」转向「${policyNames[politicalResult.political.diplomacyPolicy ?? 'isolation']}」。` ,
          });
        }
        const nextSectLedgerWithPolitics = {
          ...nextSectLedger,
          events: syncEventLedger(nextSectLedger.events, politicalResult.ledgerEvents),
        };

        // ===== 批次 E：从 A-D 事实聚合历史节点，推进事件链，年/十年节点生成摘要 =====
        const historyInput = {
          date: currentDate,
          sectHistory: [...pendingSectHistory, ...state.sectHistory],
          factionState: politicalResult.factionState,
          politicalState: politicalResult.political,
          worldState: nextWorldState,
          disciples: finalDisciples.map(d => ({ id: d.id, name: d.name, milestones: d.milestones })),
        };
        const historyAdvance = advanceHistoryMonth(
          normalizeHistoryState(state.historyState),
          state.eventChains,
          historyInput,
        );
        let nextHistoryState = historyAdvance.history;

        // 弟子人生链达成时，把"一生进入宗门历史"兑现为可见的宗门增益。
        // 用链状态 diff 保证一次性：仅本月从 active 变 resolved 的弟子链才结算，读档不重复。
        const prevChainStatus = new Map(state.eventChains.chains.map(c => [c.chainId, c.status]));
        const newlyResolvedDiscipleChains = historyAdvance.chains.chains.filter(c =>
          c.chainId.startsWith('chain:disciple-') && c.status === 'resolved' && prevChainStatus.get(c.chainId) !== 'resolved');
        for (const chain of newlyResolvedDiscipleChains) {
          const isAscension = chain.chainId === 'chain:disciple-ascension';
          const isLegacy = chain.chainId === 'chain:disciple-legacy';
          const repGain = isAscension ? 30 : isLegacy ? 8 : 12;
          finalReputation += repGain;
          newSectFortune = Math.max(-100, Math.min(100, newSectFortune + (isAscension ? 6 : 2)));
          pendingSectHistory.unshift({
            id: `disciple-chain:${chain.chainId}:${currentDate.year}-${currentDate.month}`,
            date: currentDate,
            type: 'disciple_choice',
            title: `人生链达成 · ${chain.chainId === 'chain:disciple-rise' ? '草根登云' : isAscension ? '飞升余泽' : '薪火相传'}`,
            description: chain.outcome ?? '弟子的一生进入宗门史册。',
          });
          newNotifications.push(createNotification('success', '弟子青史留名', chain.outcome ?? '弟子的人生链达成。', currentDate));
        }
        // 年末生成年度摘要；逢十年额外生成十年史与多结局。
        if (currentDate.month === 12) {
          const beforeRes = beforeFacts?.resources ?? {};
          const afterRes = afterFacts?.resources ?? {};
          const spiritDelta = (afterRes.spiritStones ?? 0) - (beforeRes.spiritStones ?? 0);
          const summaryInput: import('@/domain/narrativeSummary').SummaryInput = {
            state: nextHistoryState,
            date: currentDate,
            kind: 'annual',
            year: currentDate.year,
            metrics: {
              spiritDelta,
              populationDelta: (afterFacts?.population ?? 0) - (beforeFacts?.population ?? 0),
              eventCount: nextSectLedgerWithPolitics.currentMonth?.entries.length ?? 0,
              successionCount: nextHistoryState.nodes.filter(n => n.kind === 'succession' && n.date.year === currentDate.year).length,
              treatyCount: nextWorldState.treaties.filter(t => t.startDate.year === currentDate.year).length,
              factionConflictCount: politicalResult.factionState.incidents.filter(i => i.date.year === currentDate.year).length,
              explorationCount: state.sectHistory.filter(h => h.date.year === currentDate.year && h.type === 'building_event').length,
            },
          };
          nextHistoryState = closePeriod(nextHistoryState, summaryInput);
          const worldReview = captureWorldYear(nextWorldState);
          nextHistoryState = {
            ...nextHistoryState,
            periods: nextHistoryState.periods.map(period => period.kind === 'annual' && period.year === currentDate.year && !period.worldReview
              ? { ...period, worldReview }
              : period),
          };
          if (currentDate.year % 10 === 0) {
            nextHistoryState = closePeriod(nextHistoryState, {
              ...summaryInput,
              kind: 'decade',
              endYear: currentDate.year,
            });
          }
        }

        // 普通人口与具名弟子共享本月口粮与原料事实：影子人口层负责普通人口演化与粮食供养，
        // 其专业原料变动由此回填主账；普通人口不产生也不扣除灵石（灵石只走建筑/任务/贸易等原有账）。
        // 每年正月：与 ally / friendly 的天下宗门会有人慕名来投（好感与互动换来的真实人口流入）。
        const annualMigrants = month === 1 ? sectYearlyMigrants(nextWorldState) : [];
        useReformStore.getState().advanceMonth({
          year, month, spiritStones: finalSpiritStones, buildings: currentBuildings, foodStock: state.foodInventory,
          populationMode: 'active', namedPopulation: state.disciples.length,
          annualMigration: annualMigrants.length > 0 ? annualMigrants : undefined,
        });
        // 政务账持续跟随弟子账：本月突破的境界、新结的师承好友、新增弟子都投影进派系账，
        // 让「后续游戏过程」里的差异化与派系联动持续生效，而不只是开局快照。
        useReformStore.getState().syncFromDisciples(finalDisciples, year);
        const migrationInTotal = annualMigrants.reduce((sum, item) => sum + item.count, 0);
        if (migrationInTotal > 0) {
          const migrantLabel = annualMigrants.map(item => `「${item.name}」${item.count} 人`).join('、');
          newNotifications.push(createNotification(
            'success', '宗门慕名来投',
            `${migrantLabel}因与本宗交好，开春迁入山门成为普通成员（合计 +${migrationInTotal} 人，已并入人口组等待分工）。`,
            { year, month },
          ));
          pendingSectHistory.push({
            id: `annual-migrants-${year}`,
            date: { year, month },
            type: 'relation_action',
            title: `${year} 年开春 · 四方来投`,
            description: `${migrantLabel}慕名来投，合计 ${migrationInTotal} 人入籍本宗。`,
          });
        }
        const reformNow = useReformStore.getState();
        const economyResult = reformNow.lastEconomy;
        const econ = economyResult?.report;
        if (economyResult?.resourceDelta) {
          const econResourceDelta = economyResult.resourceDelta;
          accHerbs += econResourceDelta.herbs;
          accIron += econResourceDelta.iron;
          accPaper += econResourceDelta.paper;
        }

        // 月结收支反馈：
        // ① 过去只在余额跌穿 0 时提示，开局"每月净亏但余额还够"的阶段完全静默，
        //    现在把结构性月亏讲清楚：亏多少、余额能撑几个月、开销大头、几座堂口无人驻守；
        // ② 这里用同一份月报明细与最终余额校正历史末条和连续赤字月数，
        //    保证顶栏「月净」、历史曲线与真实余额一致。

        const unstaffedHallCount = buildings.filter(b =>
          b.status === 'active'
          && buildingCapacity(b) > 0
          && b.assignedDisciples.length === 0
          && !RESIDENCE_TYPES_WITH_CAVE.includes(b.type),
        ).length;
        const topExpenses = [...spiritStoneExpense]
          .sort((a, b) => b.amount - a.amount)
          .slice(0, 2)
          .map(entry => `${entry.source} ${entry.amount}`)
          .join('、');
        if (finalSpiritStones < 0) {
          const displayPressure = computeDebtPressure(finalSpiritStones, monthsNeg);
          newNotifications.push(createNotification(
            'warning', '灵石告急',
            `本月净亏 ${Math.round(Math.abs(monthNet))} 灵石（收入 ${Math.round(monthIncomeTotal)}，支出 ${Math.round(monthExpenseTotal)}），余额 ${Math.floor(finalSpiritStones)} 已现赤字${topExpenses ? `；开销大头：${topExpenses}` : ''}。${displayPressure.label}：弟子满意度 -${displayPressure.satisfactionLoss}、修炼效率 -${Math.round((1 - displayPressure.cultivationMultiplier) * 100)}%${unstaffedHallCount > 0 ? `。仍有 ${unstaffedHallCount} 座堂口无人驻守，可派弟子入驻或停用闲置建筑` : ''}。`,
            currentDate,
          ));
        } else if (monthNet < 0 && (monthsNeg === 1 || monthsNeg % 3 === 0)) {
          // 连续亏空时首月提示，之后每 3 个月提醒一次，避免刷屏
          const runway = Math.floor(finalSpiritStones / -monthNet);
          newNotifications.push(createNotification(
            'warning', '入不敷出',
            `本月净亏 ${Math.round(-monthNet)} 灵石（收入 ${Math.round(monthIncomeTotal)}，支出 ${Math.round(monthExpenseTotal)}），余额 ${Math.floor(finalSpiritStones)}，按此速度约可支撑 ${runway} 个月${topExpenses ? `；开销大头：${topExpenses}` : ''}${unstaffedHallCount > 0 ? `。当前有 ${unstaffedHallCount} 座堂口无人驻守（月产为 0，仍计维护费），可在堂口详情里派驻弟子，或到「领地」停用闲置建筑` : ''}。`,
            currentDate,
          ));
        }

        const report = generateMonthlyReport(
          currentDate,
          spiritStoneIncome,
          spiritStoneExpense,
          breakthroughEvents,
          promotionEvents,
          newDisciples,
          // 用实际声望差值（含藏经阁、供奉、宿敌、上限截断），而不是只算基础增长
          finalReputation - state.reputation,
          depResult.departureList,
          reportEvents,
        );

        // 季报 / 年报：由最近 3 / 12 期月报聚合
        const isQuarterEnd = currentDate.month % 3 === 0;
        const isYearEnd = currentDate.month === 12;
        const newReportHistory = [...state.reportHistory, report].slice(-24);
        const newQuarterlyReport = isQuarterEnd
          ? buildPeriodicReport('quarterly', newReportHistory)
          : state.quarterlyReport;
        const newAnnualReport = isYearEnd
          ? buildPeriodicReport('annual', newReportHistory)
          : state.annualReport;

        const newUnreadReports = { ...state.unreadReports, monthly: true };
        if (isQuarterEnd) newUnreadReports.quarterly = true;
        if (isYearEnd) newUnreadReports.annual = true;
        // 强制弹窗优先级：年报 > 季报 > 月报
        const forcedKind = (['annual', 'quarterly', 'monthly'] as ReportKind[])
          .find(k => state.reportSettings[k] && (k === 'monthly' || (k === 'quarterly' && isQuarterEnd) || (k === 'annual' && isYearEnd)));
        let nextReportView = state.reportView;
        // 已有事件弹窗时，报告只记录未读，不强制弹出
        if (forcedKind && !state.activeEventId) {
          nextReportView = forcedKind;
          newUnreadReports[forcedKind] = false;
        }

        // specs/07 §3 / specs/11 §3：把当月供养结算回填进月报，让玩家在报告里
        // 直接看到粮食产需、断粮与未来可支撑月数（此前只有顶栏悬浮层有）。
        if (econ) {
          report.food = {
            population: econ.population,
            produced: econ.foodProduced,
            consumed: econ.foodConsumed,
            demand: econ.foodDemand,
            shortage: econ.foodShortage,
            monthsOfFood: econ.warningMonthsOfFood,
            warning: econ.explanations.find(line => line.includes('粮食') || line.includes('存粮')) ?? null,
          };
        }
        const deviation = reformNow.lastGovernanceOutcome;
        if (deviation && !deviation.accepted) report.governanceDeviation = `${deviation.reason}（偏差 ${deviation.deviation}）`;

        set({
          year,
          month,
          sectLevel: state.sectLevel,
          reputation: finalReputation,
          spiritStones: finalSpiritStones,
          foodInventory: Math.max(0, economyResult?.stock.food ?? state.foodInventory),
          herbInventory: Math.max(0, accHerbs),
          ironInventory: Math.max(0, accIron),
          paperInventory: Math.max(0, accPaper),
          specialMaterials: accSpecialMaterials,
          disciples: finalDisciples,
          buildings: [...currentBuildings],
          pillInventory: finalPillInventory,
          wishes: wishResult.wishes,
          fallenDisciples: [...(state.fallenDisciples || []), ...newFallenDisciples],
          artifactInventory: accArtifactInventory,
          talismanInventory: accTalismanInventory,
          beastInventory: newBeastInventory,
          libraryBooks: libraryBooksAfter,
          monthlyReport: report,
          showReport: nextReportView !== null,
          reportView: nextReportView,
          unreadReports: newUnreadReports,
          reportHistory: newReportHistory,
          quarterlyReport: newQuarterlyReport,
          annualReport: newAnnualReport,
          taskCounters: mergedTaskCounters,
          monthlyTaskCounters: { monthlyAdvance: 1 },
          monthlyTaskIds: nextMonthlyTaskIds,
          claimedTasks: nextClaimedTasks,
          productionOrders: accProductionOrders,
          notifications: [...orderNotifs, ...trialNotifs, ...tournamentNotifs, ...newNotifications, ...state.notifications].slice(0, 50),
          trials: finalTrials,
          lastSectTournamentResults: sectTournamentResults,
          lastInterSectTournamentResults: interSectTournamentResults,
          lastSectTournamentYears: sectYears,
          lastInterSectTournamentYears: interSectYears,
          tournamentHistory: [...tournamentHistoryAdditions, ...(state.tournamentHistory ?? [])].slice(0, 50),
          spiritStoneHistory: newSpiritStoneHistory,
          contributionLogs: mergedContributionLogs,
          sectHistory: [...pendingSectHistory, ...state.sectHistory].slice(0, 200),
          // 涌现事件状态（分支抉择由世界节拍随时弹入，此处不重置）
          pendingChainEvents: remainingChainEvents,
          pendingEncounters: pendingEncountersAcc,
          unlockedExplorationRegions: currentUnlocked,
          explorationMapFragments: accMapFragments,
          hasCompleteMap: accHasCompleteMap,
          monthsConsecutiveNegative: monthsNeg,
          sectCollapsed: collapseState.collapsed,
          sectCollapseReason: collapseState.collapseReason,
          // 价格波动
          priceMultipliers: newPriceMultipliers,
          // 气运状态
          sectFortune: newSectFortune,
          activeCalamity: nextActiveCalamity,
          calamityWarnings: newCalamityWarnings,
          activeEffects: nextActiveEffects,
          lastCalamityYear: newLastCalamityYear,
          // 正邪度年度自然回归（每年向中立回归 1 点）+ 本月连锁事件的正邪度变化
          karma: Math.max(-100, Math.min(100, state.karma + karmaYearlyRecover + chainKarmaDelta)),
          settlementGuard: guardResult.guard,
          sectLedger: nextSectLedgerWithPolitics,
          factionState: politicalResult.factionState,
          politicalState: politicalResult.political,
          worldState: nextWorldState,
          historyState: nextHistoryState,
          eventChains: historyAdvance.chains,
          // 上月的非月结动作说明已写入账本，清空待入账队列
          pendingLedgerNotes: [],
          // 进行中的「托付·照拂」（期满 / 落空者已移除）
          entrustments: nextEntrustments,
          followedDiscipleIds: naturalDeparturePlan ? naturalDeparturePlan.followedDiscipleIds : state.followedDiscipleIds,
        });
        // 月结后复用堂主任命入口，以相同规则更新双向岗位与锁定状态。
        for (const hall of state.buildings) {
          if (!hall.managerId || activeIdSet.has(hall.managerId)) continue;
          const live = get();
          const currentHall = live.buildings.find(b => b.id === hall.id);
          if (!currentHall || (currentHall.managerId && currentHall.managerId !== hall.managerId)) continue;
          const heirId = depResult.fallenDisciples.find(f => f.id === hall.managerId)?.heirId;
          const heir = live.disciples.find(d => d.id === heirId);
          const eligible = heir && !heir.onTrialId && !heir.managingBuilding && RealmOrder.indexOf(heir.realm) >= RealmOrder.indexOf('golden') && !RESIDENCE_TYPES_WITH_CAVE.includes(hall.type);
          live.setBuildingManager(hall.id, eligible ? heir.id : null);
          if (eligible) set(s => ({ notifications: [createNotification('info', '堂口交接', `${heir.name} 接任${buildingName(hall)}堂主。`, currentDate), ...s.notifications].slice(0, 50) }));
        }
        // 每月结束后同步排行榜（防抖 30 秒）
        const finalState = get();
        const totalPower = calculateSectCombatPower(finalState.disciples, finalState.buildings, schoolBonuses).totalPower;
        syncLeaderboardScores(finalState.spiritStones, totalPower);
      },
      
      dismissReport: () => {
        set({ reportView: null, showReport: false });
      },

      openReport: (kind) => {
        // 事件弹窗未处理完时，不叠加报告弹窗
        if (get().activeEventId) return;
        set(state => {
          const unreadReports = { ...state.unreadReports, [kind]: false };
          // 季报覆盖月报、年报覆盖季报/月报的未读，避免同一批数据反复提示
          if (kind === 'quarterly' || kind === 'annual') unreadReports.monthly = false;
          if (kind === 'annual') unreadReports.quarterly = false;
          return {
            reportView: kind,
            showReport: true,
            unreadReports,
          };
        });
      },

      setReportSetting: (kind, enabled) => {
        set(state => ({ reportSettings: { ...state.reportSettings, [kind]: enabled } }));
      },

      // ===== 随机事件 =====
      /**
       * 世界事件节拍（每 5 个游戏日一次）：把异闻、建筑变故、弟子结交、分支抉择
       * 从月结算里解绑，改在月中随机时刻发生；经济影响即时生效，不必等到月末。
       */
      tickWorldEvents: () => {
        const cur = get();
        if (!cur.gameStarted || cur.showMainMenu || cur.reportView) return;
        if (cur.sectCollapsed) return;
        if (cur.pendingEncounters.length > 0) return;

        // 1) 随机异闻：只进待处理队列，不打断时间
        get().checkEventTrigger();

        const now = get();
        const date = { year: now.year, month: now.month };

        // 2) 建筑变故 / 弟子结交：按节拍折算概率
        const buildingEvents = generateBuildingEvents(now.buildings, Math.random, BUILDING_EVENT_CHANCE_PER_TICK);
        const relations = generateDiscipleRelationships(now.disciples, Math.random, RELATION_CHANCE_PER_TICK);

        // 3) 分支抉择：同一时间只允许一个待决，且不与异闻弹窗叠加
        const choiceEvent = !now.choiceEvent && !now.activeEventId
          ? generateChoiceEvent(date, now.reputation, now.spiritStones, Math.random, CHOICE_EVENT_CHANCE_PER_TICK)
          : null;

        if (buildingEvents.length === 0 && relations.length === 0 && !choiceEvent) return;

        set(state => {
          let spiritStones = state.spiritStones;
          let reputation = state.reputation;
          let disciples = state.disciples;
          const notifications: Notification[] = [];
          const histories: SectHistoryEntry[] = [];
          const newEffects: SectActiveEffect[] = [];

          // 建筑变故：灵石/声望即时结算并过非负闸门，满意度随机落在一名弟子身上
          for (const ev of buildingEvents) {
            spiritStones = boundedResourceChange(spiritStones, ev.effects.spiritStoneChange ?? 0);
            reputation = boundedResourceChange(reputation, ev.effects.reputationChange ?? 0);
            notifications.push(createNotification(
              ev.type === 'auspicious' ? 'success' : 'danger',
              `【${ev.title}】`, ev.description, date,
            ));
            histories.push({ id: newId('history'), date, type: 'building_event', title: ev.title, description: ev.description });
            // 产出倍率 / 修炼加成：写入临时效果，按月递减并参与月末结算
            if (ev.effects.outputMultiplier !== undefined || ev.effects.cultivationBonus) {
              const scope = ev.effects.cultivationBonus === 'inner' ? 'inner'
                : ev.effects.cultivationBonus === 'all' ? 'all' : null;
              newEffects.push({
                id: newId('effect'),
                sourceId: ev.id,
                title: ev.title,
                kind: 'building',
                buildingType: ev.buildingType || null,
                outputMultiplier: ev.effects.outputMultiplier ?? 1,
                cultivationBonus: scope === 'all' ? EFFECT_CULTIVATION_BONUS_ALL
                  : scope === 'inner' ? EFFECT_CULTIVATION_BONUS_INNER : 0,
                cultivationScope: scope,
                remainingMonths: Math.max(1, ev.duration),
              });
            }
            const sat = ev.effects.satisfactionChange ?? 0;
            if (sat !== 0 && disciples.length > 0) {
              const idx = Math.floor(Math.random() * disciples.length);
              disciples = disciples.map((d, i) => (i === idx
                ? { ...d, satisfaction: Math.max(0, Math.min(100, d.satisfaction + sat)) }
                : d));
            }
          }

          // 弟子结交：好友 / 道侣 / 宿敌写回双向关系
          if (relations.length > 0) {
            const relMap = new Map<string, { type: 'friend' | 'dao_partner' | 'rival'; otherId: string }[]>();
            for (const rel of relations) {
              const add = (id: string, otherId: string) => {
                const list = relMap.get(id) ?? [];
                list.push({ type: rel.type, otherId });
                relMap.set(id, list);
              };
              add(rel.a.id, rel.b.id);
              add(rel.b.id, rel.a.id);
            }
            disciples = disciples.map(d => {
              const rels = relMap.get(d.id);
              if (!rels) return d;
              let next = d;
              for (const r of rels) {
                if (r.type === 'friend') {
                  if (!next.friendIds.includes(r.otherId)) next = { ...next, friendIds: [...next.friendIds, r.otherId] };
                } else if (r.type === 'dao_partner') next = { ...next, daoPartnerId: r.otherId };
                else next = { ...next, rivalId: r.otherId };
              }
              return next;
            });
            for (const rel of relations) {
              if (rel.type === 'friend') {
                notifications.push(createNotification('info', '结交好友', `${rel.a.name}与${rel.b.name}结为好友。`, date));
              } else if (rel.type === 'dao_partner') {
                notifications.push(createNotification('success', '喜结道侣', `${rel.a.name}与${rel.b.name}结为道侣，双修可增益修为。`, date));
              } else {
                notifications.push(createNotification('warning', '结为宿敌', `${rel.a.name}与${rel.b.name}成为宿敌，需留意内部矛盾。`, date));
              }
            }
          }

          // 批次 A：把本节拍的世界事件并入事件账本（稳定指纹去重，读档不重复）。
          const ledgerEvents: EnqueueEventInput[] = [];
          for (const ev of buildingEvents) {
            ledgerEvents.push({
              id: ev.id,
              templateId: `building:${ev.type}`,
              date,
              targetIds: [],
              choices: [],
            });
          }
          if (choiceEvent) {
            ledgerEvents.push({
              id: choiceEvent.id,
              templateId: `choice:${choiceEvent.id}`,
              date,
              targetIds: [],
              choices: (choiceEvent.choices ?? []).map((o, i) => ({ id: String(i), label: o.label ?? `选项${i + 1}` })),
            });
          }
          const nextEvents = ledgerEvents.length > 0
            ? syncEventLedger(state.sectLedger?.events ?? createEventLedger(), ledgerEvents)
            : state.sectLedger?.events;

          return {
            spiritStones,
            reputation,
            disciples,
            choiceEvent: choiceEvent ?? state.choiceEvent,
            activeEffects: [...newEffects, ...state.activeEffects].slice(0, 20),
            notifications: [...notifications, ...state.notifications].slice(0, 50),
            sectHistory: [...histories, ...state.sectHistory].slice(0, 200),
            ...(nextEvents
              ? { sectLedger: { ...(state.sectLedger ?? createEmptySectLedger()), events: nextEvents } }
              : {}),
          };
        });
      },

      checkEventTrigger: () => {
        const state = get();
        if (!state.gameStarted || state.reportView || state.activeEventId) return null;
        if (state.choiceEvent || state.pendingEncounters.length > 0) return null;
        if (state.pendingEvents.length >= 3) return null;

        // 每次节拍（5 日）检定一次：约 4.5% 触发；连续多次未中则保底
        const pity = state.eventCheckMisses >= EVENT_PITY_MISSES;
        if (!pity && Math.random() > EVENT_TRIGGER_CHANCE) {
          set({ eventCheckMisses: state.eventCheckMisses + 1 });
          return null;
        }
        const view = toEventView(state);
        const config = selectEvent(GAME_EVENTS, view, Math.random);
        if (!config) {
          set({ eventCheckMisses: state.eventCheckMisses + 1 });
          return null;
        }
        const pending = createPendingEvent(config, view, Math.random);
        // 事件只进待处理队列，不主动弹窗、不暂停时钟：玩家可通过「待处理异闻」入口自行处理
        set({
          pendingEvents: [...state.pendingEvents, pending],
          eventCheckMisses: 0,
          notifications: [
            createNotification('info', '异闻现世', `【${config.title}】${config.description}`, { year: state.year, month: state.month }),
            ...state.notifications,
          ].slice(0, 50),
        });
        return pending;
      },

      openEvent: (eventId) => {
        const state = get();
        if (state.reportView) return;
        if (!state.pendingEvents.some(p => p.eventId === eventId)) return;
        set({ activeEventId: eventId });
      },

      closeEvent: () => {
        set({ activeEventId: null });
      },

      resolveEvent: (eventId, choiceId, auto = false) => {
        const state = get();
        const pending = state.pendingEvents.find(p => p.eventId === eventId);
        if (!pending) return { ok: false, reason: '事件不存在或已处理' };
        const config = GAME_EVENT_MAP[eventId];
        if (!config) return { ok: false, reason: '事件配置缺失' };
        const choice = config.choices.find(c => c.id === choiceId) ?? config.choices[0];

        const view = toEventView(state);
        // 契约 7.3 / 新 Bug #5：auto 不是免检通行证，超时结算同样必须可负担
        const afford = canAffordChoice(view, choice);
        if (!afford.ok) return { ok: false, reason: afford.reason };

        const resolution = applyEventEffects(view, config, choice, pending.targetDiscipleId, Math.random);
        const patch = resolution.patch;

        let disciples = patch.disciples ?? state.disciples;
        let buildingsAfter: Building[] = patch.buildings ?? state.buildings;
        const extraNotices: Notification[] = [];
        let addDiscipleFailed = !!patch.addDiscipleBlocked;
        if (patch.addDiscipleRequest) {
          const nd = createInitialDisciple('outer', 'qi', 'founding', undefined, undefined, new Set(disciples.map(d => d.name)));
          const bonus = patch.addDiscipleRequest.talentBonus;
          nd.hiddenTalents = {
            ...nd.hiddenTalents,
            spiritRhythm: (nd.hiddenTalents.spiritRhythm || 0) + bonus,
            daoFate: (nd.hiddenTalents.daoFate || 0) + bonus,
          };
          // 新弟子必须住得下：与山门招收同口径，先找床位；无床位则不硬塞人
          const { buildingId: bedId, newBuildings } = autoAssignResidence(nd, buildingsAfter);
          if (bedId) {
            buildingsAfter = newBuildings;
            // 顺手安排岗位（居所/藏经阁由分配器自动跳过），暂无空岗就留待月结重排
            const job = autoAssignBuilding(nd, buildingsAfter);
            buildingsAfter = job.newBuildings;
            nd.assignedBuilding = job.buildingId ?? null;
            disciples = [...disciples, nd];
          } else {
            addDiscipleFailed = true;
          }
        }
        if (addDiscipleFailed) {
          extraNotices.push(createNotification(
            'info', config.title, '宗门弟子名额已满或外门居所已无空床，未能再收新人。',
            { year: state.year, month: state.month },
          ));
        }

        const removed = new Set(patch.removeDiscipleIds || []);
        const eventRemovedIds = Array.from(new Set([
          ...Array.from(removed),
          ...state.disciples.filter(d => !disciples.some(nd => nd.id === d.id)).map(d => d.id),
        ]));
        // 被事件放行/移出的弟子：装备与行囊收归宗门库房（统一由离场管线回收一次）
        const baseInv: DepartureInventoryBag = {
          pillInventory: (patch.pillInventory ?? state.pillInventory).map(p => ({ ...p })),
          artifactInventory: (patch.artifactInventory ?? state.artifactInventory).map(a => ({ ...a })),
          talismanInventory: (patch.talismanInventory ?? state.talismanInventory).map(t => ({ ...t })),
          beastInventory: (patch.beastInventory ?? state.beastInventory).map(b => ({ ...b })),
          specialMaterials: { ...(patch.specialMaterials ?? state.specialMaterials) },
          herbInventory: patch.herbInventory ?? state.herbInventory,
          ironInventory: patch.ironInventory ?? state.ironInventory,
          paperInventory: patch.paperInventory ?? state.paperInventory,
        };
        // 把离场者的移除前快照一并交给离场管线：管线自己过滤人、并从他们身上回收装备行囊
        const eventInputDisciples = [
          ...disciples,
          ...state.disciples.filter(d => eventRemovedIds.includes(d.id) && !disciples.some(nd => nd.id === d.id)),
        ];
        const eventPlan = planDiscipleDepartures({
          disciples: eventInputDisciples,
          buildings: buildingsAfter,
          trials: state.trials,
          pendingEncounters: state.pendingEncounters,
          followedDiscipleIds: state.followedDiscipleIds,
          wishes: state.wishes,
          entrustments: state.entrustments,
          inventories: baseInv,
        }, eventRemovedIds, { reclaimInventory: true });
        if (eventRemovedIds.length > 0) {
          useReformStore.setState(rs => ({
            organization: planReformDepartures(rs.organization, eventRemovedIds.map(id => ({ id, status: 'departed' as const })), { year: state.year, month: state.month }),
          }));
          useReformStore.getState().syncFromDisciples(eventPlan.disciples, state.year);
        }

        const absNow = getAbsMonth(state.year, state.month);
        const eventFlags = { ...state.eventFlags };
        for (const flag of resolution.flags || []) eventFlags[flag] = absNow;

        const historyEntry: EventHistoryEntry = {
          eventId,
          title: config.title,
          choiceId: choice.id,
          choiceLabel: choice.label,
          year: state.year,
          month: state.month,
          resultText: resolution.resultText,
        };

        const summary = `【${config.title}】${resolution.resultText}`;
        const monthlyReport = state.monthlyReport
          && state.monthlyReport.date.year === state.year
          && state.monthlyReport.date.month === state.month
          ? { ...state.monthlyReport, events: [...state.monthlyReport.events, summary] }
          : state.monthlyReport;

        set({
          spiritStones: patch.spiritStones ?? state.spiritStones,
          reputation: patch.reputation ?? state.reputation,
          karma: patch.karma ?? state.karma,
          herbInventory: eventPlan.inventories!.herbInventory,
          ironInventory: eventPlan.inventories!.ironInventory,
          paperInventory: eventPlan.inventories!.paperInventory,
          specialMaterials: eventPlan.inventories!.specialMaterials,
          disciples: eventPlan.disciples,
          buildings: eventPlan.buildings,
          pillInventory: eventPlan.inventories!.pillInventory,
          artifactInventory: eventPlan.inventories!.artifactInventory,
          talismanInventory: eventPlan.inventories!.talismanInventory,
          beastInventory: eventPlan.inventories!.beastInventory,
          unlockedPillRecipes: patch.unlockedPillRecipes ?? state.unlockedPillRecipes,
          unlockedArtifactRecipes: patch.unlockedArtifactRecipes ?? state.unlockedArtifactRecipes,
          unlockedTalismanRecipes: patch.unlockedTalismanRecipes ?? state.unlockedTalismanRecipes,
          refinedItems: patch.refinedItems ?? state.refinedItems,
          followedDiscipleIds: eventPlan.followedDiscipleIds,
          trials: eventPlan.trials,
          pendingEncounters: eventPlan.pendingEncounters,
          wishes: eventPlan.wishes,
          entrustments: eventPlan.entrustments,
          pendingEvents: state.pendingEvents.filter(p => p.eventId !== eventId),
          eventHistory: [historyEntry, ...state.eventHistory].slice(0, 200),
          eventCooldowns: { ...state.eventCooldowns, [eventId]: absNow },
          eventFlags,
          monthlyReport,
          taskCounters: incCounter(state.taskCounters, 'eventResolveCount'),
          monthlyTaskCounters: incCounter(state.monthlyTaskCounters, 'monthlyEvent'),
          notifications: [
            createNotification(
              auto ? 'warning' : 'info',
              auto ? '事件自行发展' : config.title,
              auto
                ? `「${config.title}」久未处置，已按默认方式发展：${resolution.resultText}`
                : resolution.resultText,
              { year: state.year, month: state.month },
            ),
            ...extraNotices,
            ...state.notifications,
          ].slice(0, 50),
        });

        return { ok: true, resultText: resolution.resultText };
      },

      expireEvents: () => {
        const state = get();
        const absNow = getAbsMonth(state.year, state.month);
        const expired = state.pendingEvents.filter(p => p.expiresAt <= absNow && p.eventId !== state.activeEventId);
        for (const p of expired) {
          const config = GAME_EVENT_MAP[p.eventId];
          if (!config) continue;
          // 默认选项：优先使用事件配置的 defaultChoiceId，缺省取第一项
          const preferred = config.choices.find(c => c.id === config.defaultChoiceId) ?? config.choices[0];
          // 超时自动结算不应逼玩家破财：默认项负担不起时，退而选择第一个可负担项
          const view = toEventView(get());
          const firstAffordable = config.choices.find(c => canAffordChoice(view, c).ok);
          const chosen = canAffordChoice(view, preferred).ok ? preferred : firstAffordable;
          if (!chosen) {
            // 全部选项均需付费且都付不起（如 W06 全付费商队）：安全作废，绝不零支出白拿收益
            set(s => ({
              pendingEvents: s.pendingEvents.filter(x => x !== p),
              notifications: [createNotification(
                'warning',
                `${config.title}·已错过`,
                '宗门灵石与丹药不足以成交，这次机缘便随岁月散去了。',
                { year: s.year, month: s.month },
              ), ...s.notifications].slice(0, 50),
            }));
            continue;
          }
          get().resolveEvent(p.eventId, chosen.id, true);
        }
      },

      // ===== 任务领奖 =====
      claimTaskReward: (taskId) => {
        const state = get();
        const task = TASK_MAP[taskId];
        if (!task) return { ok: false, reason: '任务不存在' };
        const check = canClaimTask(task, toTaskView(state));
        if (!check.ok) return { ok: false, reason: check.reason };

        const r = task.rewards;
        let pillInventory = state.pillInventory;
        let artifactInventory = state.artifactInventory;
        let talismanInventory = state.talismanInventory;
        let beastInventory = state.beastInventory;
        const specialMaterials = { ...state.specialMaterials };
        const unlockedPillRecipes = [...state.unlockedPillRecipes];
        const unlockedArtifactRecipes = [...state.unlockedArtifactRecipes];
        const unlockedTalismanRecipes = [...state.unlockedTalismanRecipes];
        const descs: string[] = [];
        if (r.spiritStones) descs.push(`灵石+${r.spiritStones}`);
        if (r.reputation) descs.push(`声望+${r.reputation}`);
        if (r.contribution) descs.push(`全体弟子贡献+${r.contribution}`);
        (r.pills || []).forEach(p => { pillInventory = addToInventory(pillInventory, p.type, p.qty); });
        (r.artifacts || []).forEach(a => { artifactInventory = addToInventory(artifactInventory, a.type, a.qty); });
        (r.talismans || []).forEach(t => { talismanInventory = addToInventory(talismanInventory, t.type, t.qty); });
        (r.beasts || []).forEach(b => { beastInventory = addToInventory(beastInventory, b.type, b.qty); });
        (r.specialMaterials || []).forEach(m => {
          specialMaterials[m.resourceId] = (specialMaterials[m.resourceId] || 0) + m.amount;
          descs.push(`${getMaterialName(m.resourceId)}+${m.amount}`);
        });
        (r.unlockPillRecipes || []).forEach(t => { if (!unlockedPillRecipes.includes(t)) unlockedPillRecipes.push(t); });
        (r.unlockArtifactRecipes || []).forEach(t => { if (!unlockedArtifactRecipes.includes(t)) unlockedArtifactRecipes.push(t); });
        (r.unlockTalismanRecipes || []).forEach(t => { if (!unlockedTalismanRecipes.includes(t)) unlockedTalismanRecipes.push(t); });
        if (r.pills?.length) descs.push('丹药');
        if (r.artifacts?.length) descs.push('法器');
        if (r.talismans?.length) descs.push('符箓');
        if (r.beasts?.length) descs.push('灵兽');
        if (r.unlockPillRecipes?.length) descs.push('解锁丹方');

        set({
          spiritStones: boundedResourceChange(state.spiritStones, r.spiritStones || 0),
          reputation: boundedResourceChange(state.reputation, r.reputation || 0),
          // 宗门贡献按弟子贡献点发放（上游已移除宗门总贡献字段）
          disciples: r.contribution
            ? state.disciples.map(d => ({
                ...d,
                contributionPoints: (d.contributionPoints || 0) + r.contribution!,
              }))
            : state.disciples,
          pillInventory,
          artifactInventory,
          talismanInventory,
          beastInventory,
          specialMaterials,
          unlockedPillRecipes,
          unlockedArtifactRecipes,
          unlockedTalismanRecipes,
          claimedTasks: { ...state.claimedTasks, [taskId]: { year: state.year, month: state.month } },
          pendingLedgerNotes: r.spiritStones
            ? [...(state.pendingLedgerNotes ?? []), `任务「${task.title}」奖励：+${r.spiritStones} 灵石`].slice(-40)
            : (state.pendingLedgerNotes ?? []),
          notifications: [
            createNotification('success', '任务完成', `「${task.title}」奖励已领取：${descs.join('、') || '无'}`, { year: state.year, month: state.month }),
            ...state.notifications,
          ].slice(0, 50),
        });
        return { ok: true, rewardsText: descs.join('、') };
      },

      
      markNotificationRead: (id: string) => {
        set(state => ({
          notifications: state.notifications.map(n => 
            n.id === id ? { ...n, read: true } : n
          ),
        }));
      },
      
      assignDiscipleToBuilding: (discipleId: string, buildingId: string | null) => {
        // 单次分配的准入 / 容量 / 换房语义统一在 domain/discipleAllocation，批量与一键补位共用同一份规则。
        set(state => {
          const res = applyDiscipleAssignment(state.disciples, state.buildings, discipleId, buildingId ?? '');
          if (!res.changed) return state;
          return { disciples: res.disciples, buildings: res.buildings };
        });
      },

      removeDiscipleFromResidence: (discipleId: string, buildingId: string) => {
        set(state => {
          const res = removeDiscipleFromResidencePure(state.disciples, state.buildings, discipleId, buildingId);
          if (!res.changed) return state;
          return { disciples: res.disciples, buildings: res.buildings };
        });
      },

      batchAssignDisciples: (discipleIds: string[], buildingId: string | null) => {
        const state = get();
        if (discipleIds.length === 0) return { ok: false, assigned: 0, skipped: 0, reason: '尚未选择弟子' };
        const res = batchAssignPure(state.disciples, state.buildings, discipleIds, buildingId ?? '');
        if (res.assigned > 0) set({ disciples: res.disciples, buildings: res.buildings });
        const reason = res.assigned > 0
          ? `已为 ${res.assigned} 名弟子${buildingId ? '安排岗位' : '撤回岗位'}${res.skipped.length ? `，${res.skipped.length} 人未变动（${res.skipped[0].reason}）` : ''}`
          : `没有可处理的弟子（${res.skipped[0]?.reason ?? '无可变动'}）`;
        return { ok: res.assigned > 0, assigned: res.assigned, skipped: res.skipped.length, reason };
      },

      fillVacantPosts: () => {
        const state = get();
        const res = fillVacantPostsPure(state.disciples, state.buildings);
        const assigned = res.assignments.length;
        if (assigned > 0) set({ disciples: res.disciples, buildings: res.buildings });
        const vacant = countVacantWorkPosts(res.buildings);
        const reason = assigned > 0
          ? `一键补位：${assigned} 名弟子已到岗（${res.assignments.slice(0, 3).map(a => `${a.discipleName}→${a.buildingName}`).join('、')}${assigned > 3 ? ' 等' : ''}）`
          : vacant === 0 ? '当前没有空缺岗位' : '没有可补位的闲置弟子（在岗者已不动）';
        return { ok: assigned > 0, assigned, reason };
      },

      assignLabor: (buildingId: string, delta: number) => {
        if (!Number.isFinite(delta) || delta === 0) return { ok: false, reason: '派驻人数无效' };
        const state = get();
        const target = state.buildings.find(b => b.id === buildingId);
        if (!target) return { ok: false, reason: '建筑不存在' };
        const slots = target.laborSlots ?? laborCapacityOf(target.type);
        if (slots <= 0) return { ok: false, reason: '此建筑不接纳无名劳力' };

        // 可派劳力：人口组的成年/青年劳力（具名弟子不占用这个池，他们另有岗位）
        const groups = useReformStore.getState().population;
        const adult = groups.reduce((s, g) => s + (g.ageBands.adult ?? 0), 0);
        const youth = groups.reduce((s, g) => s + (g.ageBands.youth ?? 0), 0);
        const available = availableLaborFromPopulation(adult, youth);
        const alreadyAssigned = totalAssignedLabor(state.buildings);
        const idle = Math.max(0, available - alreadyAssigned);

        const current = target.assignedLabor ?? 0;
        if (delta > 0) {
          if (current + delta > slots) return { ok: false, reason: `岗位已满（${slots} 席）` };
          if (delta > idle) return { ok: false, reason: `待业劳力不足（仅 ${idle} 人）` };
        } else {
          if (current + delta < 0) return { ok: false, reason: '撤回人数超过在岗人数' };
        }
        set(s => ({
          buildings: s.buildings.map(b =>
            b.id === buildingId ? { ...b, assignedLabor: Math.max(0, (b.assignedLabor ?? 0) + delta) } : b,
          ),
        }));
        return { ok: true };
      },

      getLaborOverview: () => {
        const state = get();
        const groups = useReformStore.getState().population;
        const adult = groups.reduce((s, g) => s + (g.ageBands.adult ?? 0), 0);
        const youth = groups.reduce((s, g) => s + (g.ageBands.youth ?? 0), 0);
        const available = availableLaborFromPopulation(adult, youth);
        const assigned = totalAssignedLabor(state.buildings);
        const capacity = state.buildings.reduce((s, b) => s + (b.laborSlots ?? laborCapacityOf(b.type)), 0);
        return { available, assigned, idle: Math.max(0, available - assigned), capacity };
      },

      convertMortalToDisciple: (groupId, name) => {
        const state = get();
        const cap = SectLevelDiscipleCap[state.sectLevel];
        if (cap !== null && state.disciples.length >= cap) return { ok: false, reason: `宗门弟子已达上限（${cap} 人）` };
        const reform = useReformStore.getState();
        const group = reform.population.find(item => item.id === groupId);
        if (!group || group.realmBands.mortal <= 0) return { ok: false, reason: '该人口组没有可转修的凡人' };
        const preview = createInitialDisciple('outer', 'qi', state.sectLevel);
        const id = `convert:${groupId}:${state.year}-${state.month}:${Object.keys(reform.organization.characters).length}`;
        const projected = { ...preview, id, name: name.trim(), age: 20, status: 'outer' as const, realm: 'qi' as const, realmStage: 'early' as const, joinDate: { year: state.year, month: state.month }, milestones: [{ id: `convert:${id}`, date: { year: state.year, month: state.month }, type: 'joined' as const, title: '凡人试修入门', description: '由普通人口组转修，正式成为外门弟子。' }] };
        const residence = autoAssignResidence(projected, state.buildings);
        if (!residence.buildingId) return { ok: false, reason: '外门居所已满，无法安置新弟子，请先扩建居所。' };
        const converted = reform.convertMortalToCultivator(groupId, name, { year: state.year, month: state.month });
        if (!converted.ok) return converted;
        // 床位事实只写进居所的 assignedDisciples；assignedBuilding 只表示工作岗位，绝不能再写居所 id
        const finalDisciple = { ...projected, id: converted.characterId! };
        const record = useReformStore.getState().organization.characters[finalDisciple.id];
        useReformStore.setState(s => ({ organization: { ...s.organization, characters: { ...s.organization.characters, [finalDisciple.id]: { ...record, age: finalDisciple.age, identity: 'outer', realm: 'qi' } } } }));
        const notification = createNotification('success', '凡人试修入门', `${name.trim()} 脱离原人口组，成为外门弟子并入住宗门居所。`, { year: state.year, month: state.month });
        set({ disciples: [...state.disciples, finalDisciple], buildings: residence.newBuildings, notifications: [notification, ...state.notifications].slice(0, 50) });
        return { ok: true };
      },

      setBuildingManager: (buildingId: string, discipleId: string | null) => {
        const state = get();
        // 堂主任命规则：必须金丹期（golden）及以上；同一角色不能同时管理多个堂口。
        if (discipleId) {
          const candidate = state.disciples.find(d => d.id === discipleId);
          if (!candidate) return;
          const goldenIndex = RealmOrder.indexOf('golden');
          const candidateIndex = RealmOrder.indexOf(candidate.realm);
          if (candidateIndex < goldenIndex) return; // 修为不足，禁止任命
          const reform = useReformStore.getState();
          if (reform.hydrated && Object.values(reform.organization.positions).some(position =>
            !position.endedAt && position.positionType === 'hall_master' && position.characterId === discipleId && position.facilityId !== buildingId,
          )) return;
        }
        const RESIDENCE_TYPES_SET = new Set<string>(RESIDENCE_TYPES_WITH_CAVE);

        set(state => {
          // 1. 移除该弟子在其他建筑的管理身份（含锁定）
          let newBuildings = state.buildings.map(b => {
            if (discipleId && b.managerId === discipleId && b.id !== buildingId) {
              return { ...b, managerId: null, managerLocked: false };
            }
            return b;
          });

          // 2. 如果弟子原来在他堂（非居所）的 assignedDisciples 中，先记录要移除
          const crossRemoves: { buildingId: string; discipleId: string }[] = [];
          if (discipleId) {
            for (const b of newBuildings) {
              if (b.id === buildingId) continue;
              if (RESIDENCE_TYPES_SET.has(b.type)) continue;
              if (b.assignedDisciples.includes(discipleId)) {
                crossRemoves.push({ buildingId: b.id, discipleId });
              }
            }
          }

          // 3. 更新目标建筑的 manager 与 锁定标记，并把 manager 加入 assignedDisciples（未满）
          newBuildings = newBuildings.map(b => {
            if (b.id !== buildingId) return b;
            const next: Building = {
              ...b,
              managerId: discipleId,
              managerLocked: discipleId !== null, // 玩家指派 = 锁定
            };
            if (discipleId &&
                !RESIDENCE_TYPES_SET.has(b.type) &&
                !b.assignedDisciples.includes(discipleId) &&
                b.assignedDisciples.length < buildingCapacity(b)) {
              next.assignedDisciples = [...b.assignedDisciples, discipleId];
            }
            return next;
          });

          // 4. 应用 crossRemoves：把 manager 从其他堂剔除
          if (crossRemoves.length > 0) {
            newBuildings = newBuildings.map(b => {
              const hit = crossRemoves.find(r => r.buildingId === b.id);
              if (!hit) return b;
              return { ...b, assignedDisciples: b.assignedDisciples.filter(id => id !== hit.discipleId) };
            });
          }

          // 5. 更新弟子：设 managingBuilding，若已分配到该建筑就同步 assignedBuilding
          const newDisciples = state.disciples.map(d => {
            if (d.id === discipleId) {
              return {
                ...d,
                managingBuilding: buildingId,
                assignedBuilding:
                  discipleId !== null && !RESIDENCE_TYPES_SET.has(
                    state.buildings.find(b => b.id === buildingId)?.type || ''
                  )
                    ? buildingId
                    : d.assignedBuilding,
              };
            }
            // 其他弟子：如果本建筑的经理被替换了，就清掉他的 managingBuilding
            if (d.managingBuilding === buildingId && d.id !== discipleId) {
              return { ...d, managingBuilding: null };
            }
            return d;
          });

          return { buildings: newBuildings, disciples: newDisciples };
        });

        // 第三阶段角色事实桥：主线任命与组织任期原子对齐。权限规则为一人一座堂口。
        // 旧档或尚未完成重构水合时保持主线 manager 字段可用，不阻断旧流程。
        const reform = useReformStore.getState();
        if (reform.hydrated) {
          const building = get().buildings.find(entry => entry.id === buildingId);
          if (building) {
            const date = { year: state.year, month: state.month };
            const activePosition = Object.values(reform.organization.positions).find(position =>
              !position.endedAt && position.positionType === 'hall_master' && position.facilityId === buildingId,
            );
            const otherPosition = discipleId ? Object.values(reform.organization.positions).find(position =>
              !position.endedAt && position.positionType === 'hall_master' && position.characterId === discipleId && position.facilityId !== buildingId,
            ) : undefined;
            if (otherPosition) {
              // 回滚主线 manager，不能让组织层与建筑层出现权限双写。
              get().setBuildingManager(buildingId, activePosition?.characterId ?? null);
              return;
            }
            if (activePosition && activePosition.characterId !== discipleId) reform.endCharacterPosition(activePosition.id, date);
            if (discipleId && activePosition?.characterId !== discipleId) {
              const character = reform.organization.characters[discipleId];
              if (character?.status === 'active') reform.appointCharacterPosition({ characterId: discipleId, positionType: 'hall_master', facilityId: buildingId, date, authority: 60 });
            }
          }
        }
      },

      upgradeBuilding: (buildingId: string): boolean => {
        const state = get();
        const building = state.buildings.find(b => b.id === buildingId);

        if (!building) return false;
        if (building.level >= buildingConfig(building).maxLevel) return false;

        // 统一使用配置中的升级费用。洞府(cave_mansion)单独走升级费用函数
        let upgradeCost;
        const isCaveMansion = building.type === 'cave_mansion';
        const isResidence = RESIDENCE_TYPES.includes(building.type);
        if (isCaveMansion) {
          upgradeCost = getCaveMansionUpgradeCost(building.level);
          if (!upgradeCost) return false;
        } else if (isResidence) {
          upgradeCost = getResidenceUpgradeCost(building);
          if (!upgradeCost) return false;
        } else {
          // 以配置表为准，避免旧存档中建筑自带的 upgradeCosts 仍保留"首次免费"档位
          upgradeCost = BUILDING_CONFIGS[building.type].upgradeCosts[building.level - 1];
          if (!upgradeCost) return false;
        }

        // 资源校验（灵石 + 声望；贡献为弟子属性，不作为建筑升级门槛）
        if (state.spiritStones < upgradeCost.spiritStones) return false;
        const needReputation = upgradeCost.reputation ?? 0;
        if (state.reputation < needReputation) return false;

        // 计算升级后的新容量（实例不存容量副本，按 type + newLevel 现算）
        const newLevel = building.level + 1;
        const newCapacity = getBuildingCapacityAtLevel(building.type, newLevel);

        const historyEntry: SectHistoryEntry = {
          id: newId('history'),
          date: { year: state.year, month: state.month },
          type: 'building_upgrade',
          title: '建筑升级',
          description: `${BuildingTypeNames[building.type]} ${building.level} 级 → ${newLevel} 级，消耗 ${upgradeCost.spiritStones} 灵石${needReputation > 0 ? `、${needReputation} 声望` : ''}。`,
        };

        set(state => ({
          spiritStones: state.spiritStones - upgradeCost.spiritStones,
          reputation: state.reputation - needReputation,
          buildings: state.buildings.map(b =>
            b.id === buildingId
              ? { ...b, level: newLevel }
              : b
          ),
          sectHistory: [historyEntry, ...state.sectHistory].slice(0, 200),
          // 建筑与地图设施一一对应：升级必须同步设施等级，否则地图侧的等级加成不会生效。
          sectSpace: state.sectSpace
            ? {
                ...state.sectSpace,
                placements: state.sectSpace.placements.map(p =>
                  p.facilityId === buildingId ? { ...p, level: newLevel, capacity: newCapacity } : p,
                ),
              }
            : state.sectSpace,
          taskCounters: incCounter(state.taskCounters, 'buildingUpgradeCount'),
          monthlyTaskCounters: incCounter(state.monthlyTaskCounters, 'monthlyUpgrade'),
        }));

        return true;
      },

      downgradeBuilding: (buildingId: string): { success: boolean; refundSpiritStones: number; refundReputation: number; reason?: string } => {
        const state = get();
        const building = state.buildings.find(b => b.id === buildingId);

        if (!building) return { success: false, refundSpiritStones: 0, refundReputation: 0, reason: '建筑不存在' };
        if (building.level <= 1) return { success: false, refundSpiritStones: 0, refundReputation: 0, reason: '已是最低等级' };

        const isCaveMansion = building.type === 'cave_mansion';
        const isResidence = RESIDENCE_TYPES.includes(building.type);

        // 计算返还资源：从 (level-1) 升级到 level 时花费的全部资源
        let refundSpiritStones = 0;
        let refundReputation = 0;
        if (isCaveMansion) {
          const cost = getCaveMansionUpgradeCost(building.level - 1);
          if (cost) {
            refundSpiritStones = cost.spiritStones;
          }
        } else if (isResidence) {
          // 优先使用建筑实际记录的升级费用（旧存档为旧价格，避免多退）
          const storedCost = buildingConfig(building).upgradeCosts[building.level - 2];
          if (storedCost) {
            refundSpiritStones = storedCost.spiritStones;
            refundReputation = storedCost.reputation ?? 0;
          } else {
            const prevLevelBuilding = { ...building, level: building.level - 1 };
            const cost = getResidenceUpgradeCost(prevLevelBuilding);
            if (cost) {
              refundSpiritStones = cost.spiritStones;
              refundReputation = cost.reputation ?? 0;
            }
          }
        } else {
          const cost = buildingConfig(building).upgradeCosts[building.level - 2];
          if (cost) {
            refundSpiritStones = cost.spiritStones;
            refundReputation = cost.reputation ?? 0;
          }
        }

        const newLevel = building.level - 1;
        const newCapacity = getBuildingCapacityAtLevel(building.type, newLevel);

        // 居所降级会缩减床位：超出新容量的住户必须迁往其他有空位的居所。
        // 若全宗已没有空床位，则拒绝降级——不能既不迁人（超编）又把人赶成无床可睡。
        let relocatedBuildings: Building[] | null = null;
        if (isResidence || isCaveMansion) {
          const residents = building.assignedDisciples;
          if (residents.length > newCapacity) {
            let working: Building[] = state.buildings.map(b =>
              b.id === buildingId
                ? {
                    ...b,
                    level: newLevel,
                    assignedDisciples: residents.slice(0, newCapacity),
                  }
                : b,
            );
            for (const id of residents.slice(newCapacity)) {
              const evicted = state.disciples.find(d => d.id === id);
              if (!evicted) continue;
              const res = autoAssignResidence(evicted, working);
              if (!res.buildingId) {
                return {
                  success: false,
                  refundSpiritStones: 0,
                  refundReputation: 0,
                  reason: `降级后床位不足（现有 ${residents.length} 人，新容量 ${newCapacity} 人），其他居所也已满员，请先腾出床位或扩建其他居所。`,
                };
              }
              working = res.newBuildings;
            }
            relocatedBuildings = working;
          }
        }

        set(state => ({
          spiritStones: state.spiritStones + refundSpiritStones,
          reputation: state.reputation + refundReputation,
          buildings: relocatedBuildings ?? state.buildings.map(b =>
            b.id === buildingId
              ? { ...b, level: newLevel }
              : b
          ),
          // 降级同样同步地图设施等级，避免建筑与设施等级脱节。
          sectSpace: state.sectSpace
            ? {
                ...state.sectSpace,
                placements: state.sectSpace.placements.map(p =>
                  p.facilityId === buildingId ? { ...p, level: newLevel, capacity: newCapacity } : p,
                ),
              }
            : state.sectSpace,
        }));

        return { success: true, refundSpiritStones, refundReputation };
      },

      toggleBuilding: (buildingId: string) => {
        set(state => {
          const building = state.buildings.find(b => b.id === buildingId);
          if (!building) return {};
          const nextActive = building.status !== 'active';
          return {
            buildings: state.buildings.map(b =>
              b.id === buildingId ? { ...b, status: nextActive ? 'active' : 'closed' } : b
            ),
            // 建筑停运必须同步地图设施，否则地图仍按“在用”计入容量与解释。
            sectSpace: state.sectSpace
              ? {
                  ...state.sectSpace,
                  placements: state.sectSpace.placements.map(p =>
                    p.facilityId === buildingId ? { ...p, operational: nextActive } : p,
                  ),
                }
              : state.sectSpace,
          };
        });
      },

      // 驱逐弟子出门：从弟子列表、建筑岗位、堂主位置中移除
      kickDisciple: (discipleId) => {
        const state = get();
        const d = state.disciples.find(x => x.id === discipleId);
        if (!d) return { ok: false, reason: '弟子不存在' };
        // 掌门保护（用户定案）：主线掌门或治理层当前掌门均不可直接逐出，需先禅让/另立掌门
        const reformMasterId = useReformStore.getState().organization.leadership.currentMasterCharacterId;
        if (isMasterProtectedDisciple(d, reformMasterId)) {
          return { ok: false, reason: MASTER_DIRECT_KICK_REASON };
        }
        const date = { year: state.year, month: state.month };
        const plan = planDiscipleDepartures({ ...state, inventories: pickDepartureInventories(state) }, [discipleId], { reclaimInventory: true });
        const inv = plan.inventories!;
        useReformStore.setState(rs => ({
          organization: planReformDepartures(rs.organization, [{ id: discipleId, status: 'departed', summary: '被逐出山门' }], date),
        }));
        useReformStore.getState().syncFromDisciples(plan.disciples, state.year);
        const kickNotif = createNotification(
          'warning',
          '弟子逐出',
          `${d.name} 已被逐出山门，其随身装备与行囊已收归宗门库房。`,
          date,
        );
        set({
          disciples: plan.disciples,
          buildings: plan.buildings,
          trials: plan.trials,
          pendingEncounters: plan.pendingEncounters,
          wishes: plan.wishes,
          entrustments: plan.entrustments,
          karma: Math.max(-100, state.karma - 3),
          pillInventory: inv.pillInventory,
          artifactInventory: inv.artifactInventory,
          talismanInventory: inv.talismanInventory,
          beastInventory: inv.beastInventory,
          specialMaterials: inv.specialMaterials,
          herbInventory: inv.herbInventory,
          ironInventory: inv.ironInventory,
          paperInventory: inv.paperInventory,
          followedDiscipleIds: plan.followedDiscipleIds,
          notifications: [kickNotif, ...state.notifications].slice(0, 50),
        });
        return { ok: true };
      },
      
      placeSectFacility: input => {
        const state = get();
        const config = BUILDING_CONFIGS[input.blueprintId as BuildingType];
        if (!config) return { ok: false, reason: '未知设施类型' };
        // 地图设施与建筑实例一一对应；只有设定为唯一的核心设施禁止重复建造。
        if ((UNIQUE_FACILITY_TYPES.has(input.blueprintId as BuildingType) || input.blueprintId === 'cave_mansion') && state.buildings.some(b => b.type === input.blueprintId)) {
          return { ok: false, reason: `宗门已建有${config.name}，此设施全宗仅可建造一座` };
        }
        // 解锁条件必须在这里校验：旧弹窗废弃后，这条规则只能在唯一建造入口生效。
        const requirement = buildRequirementReason(config.unlockRequirement, {
          sectLevel: state.sectLevel,
          reputation: state.reputation,
          buildings: state.buildings,
        });
        if (requirement) return { ok: false, reason: `${config.name}尚未解锁：${requirement}` };
        const buildCost = config.buildCost?.spiritStones ?? 0;
        if (state.spiritStones < buildCost) {
          return { ok: false, reason: `灵石不足：建造${config.name}需要 ${buildCost} 灵石` };
        }
        const result = tryPlaceFacility(state.sectSpace ?? createEmptySectSpace(), {
          ...input,
          date: { year: state.year, month: state.month },
        });
        if (!result.ok) return { ok: false, reason: result.reason };

        const level = input.level ?? 1;
        const newBuilding: Building = {
          id: input.facilityId,
          type: input.blueprintId as BuildingType,
          level,
          status: 'active',
          elderBonus: 0,
          assignedDisciples: [],
          laborSlots: laborCapacityOf(input.blueprintId as BuildingType),
          assignedLabor: 0,
          managerId: null,
          productionTargets: getDefaultProductionTargets(input.blueprintId as BuildingType, {
            pills: state.unlockedPillRecipes,
            artifacts: state.unlockedArtifactRecipes,
            talismans: state.unlockedTalismanRecipes,
          }),
        };

        // 设施容量与建筑容量必须同源：居所容量按等级表计算，不能沿用蓝图初值。
        const space = {
          ...result.space,
          placements: result.space.placements.map(p =>
            p.facilityId === newBuilding.id ? { ...p, capacity: buildingCapacity(newBuilding) } : p,
          ),
        };

        set(s => ({
          sectSpace: space,
          spiritStones: s.spiritStones - buildCost,
          buildings: [...s.buildings, newBuilding],
        }));
        return { ok: true, reason: `${config.name}已落成` };
      },
      unlockSectRegion: regionId => {
        const state = get();
        const region = state.sectSpace.regions.find(r => r.id === regionId);
        if (!region) return { ok: false, reason: '没有这片区域' };
        if (!region.locked) return { ok: false, reason: '这片区域已经开垦过了' };
        const req = region.unlockRequirement;
        if (!req) return { ok: false, reason: '这片区域无法开垦' };
        // 等级门槛：按宗门等级顺序比较，不用字符串比大小。
        const levelIndex = SectLevelOrder.indexOf(state.sectLevel);
        const needIndex = SectLevelOrder.indexOf(req.sectLevel as SectLevel);
        if (needIndex >= 0 && levelIndex < needIndex) {
          return { ok: false, reason: `需宗门晋升至「${SectLevelNames[req.sectLevel as SectLevel]}」方可开垦` };
        }
        if (state.reputation < req.reputation) {
          return { ok: false, reason: `声望不足（需 ${req.reputation}，现有 ${Math.floor(state.reputation)}）` };
        }
        if (state.spiritStones < req.cost) {
          return { ok: false, reason: `灵石不足（需 ${req.cost}，现有 ${Math.floor(state.spiritStones)}）` };
        }
        // 开垦：解除锁定并补齐该区域地块（ensurePlotGrid 会按区域定义生成）。
        const unlocked = { ...region, locked: false };
        const nextSpace = ensurePlotGrid({
          ...state.sectSpace,
          regions: state.sectSpace.regions.map(r => (r.id === regionId ? unlocked : r)),
        });
        set(s => ({
          sectSpace: nextSpace,
          spiritStones: s.spiritStones - req.cost,
          notifications: [
            createNotification('success', '开垦新区域', `${region.name}已开垦，可在此建设新的宗门设施。`, { year: s.year, month: s.month }),
            ...s.notifications,
          ].slice(0, 50),
        }));
        return { ok: true, reason: `${region.name}已开垦` };
      },
      removeSectFacility: facilityId => {
        set(state => {
          const building = state.buildings.find(b => b.id === facilityId);
          // 山门是宗门根基：拆除会失去门面与防御中枢，直接禁止。
          if (building?.type === 'mountain_gate') {
            return {
              notifications: [
                createNotification('warning', '山门不可拆除', '山门是宗门根基，无法拆除。', { year: state.year, month: state.month }),
                ...state.notifications,
              ].slice(0, 50),
            };
          }
          const space = tryRemoveFacility(state.sectSpace ?? createEmptySectSpace(), facilityId);
          if (!building) return { sectSpace: space };
          // 拆除即销毁建筑：同步解除弟子任职，避免出现“建筑已拆、弟子仍挂在空 id 上”。
          return {
            sectSpace: space,
            buildings: state.buildings.filter(b => b.id !== facilityId),
            disciples: state.disciples.map(d =>
              d.assignedBuilding === facilityId || d.managingBuilding === facilityId
                ? {
                    ...d,
                    assignedBuilding: d.assignedBuilding === facilityId ? null : d.assignedBuilding,
                    managingBuilding: d.managingBuilding === facilityId ? null : d.managingBuilding,
                  }
                : d,
            ),
          };
        });
      },
      toggleSectFacility: facilityId => {
        set(state => {
          const space = state.sectSpace ?? createEmptySectSpace();
          const placement = space.placements.find(p => p.facilityId === facilityId);
          if (!placement) return {};
          const nextOperational = !placement.operational;
          // 地图启停与建筑启停是同一件事：只改一侧会导致「地图停摆、产出照发」。
          return {
            sectSpace: {
              ...space,
              placements: space.placements.map(p =>
                p.facilityId === facilityId ? { ...p, operational: nextOperational } : p,
              ),
            },
            buildings: state.buildings.map(b =>
              b.id === facilityId
                ? { ...b, status: nextOperational ? 'active' : 'closed' }
                : b,
            ),
          };
        });
      },
      placeSectRoad: (roadId, plotIds) => {
        const state = get();
        const space = state.sectSpace ?? createEmptySectSpace();
        const issues = validateRoad(space, plotIds);
        if (issues.length) return { ok: false, reason: issues.join('、') };
        try {
          set({ sectSpace: placeRoad(space, { roadId, plotIds, date: { year: state.year, month: state.month } }) });
          return { ok: true, reason: '道路已铺设' };
        } catch (error) {
          return { ok: false, reason: error instanceof Error ? error.message : '铺路失败' };
        }
      },
      removeSectRoad: roadId => {
        const state = get();
        const space = state.sectSpace ?? createEmptySectSpace();
        if (!space.roads.some(road => road.id === roadId)) return { ok: false, reason: '道路不存在' };
        set({ sectSpace: removeRoad(space, roadId) });
        return { ok: true, reason: '道路已拆除' };
      },
      isFacilityRoadConnected: facilityId => isFacilityRoadConnected(get().sectSpace ?? createEmptySectSpace(), facilityId),
      placeSectDecoration: input => {
        const state = get();
        const def = decorationById(input.type);
        if (!def) return { ok: false, reason: '未知装饰类型' };
        const space = state.sectSpace ?? createEmptySectSpace();
        const issues = validateDecoration(space, input.cellId);
        if (issues.length) return { ok: false, reason: issues.join('、') };
        if (state.spiritStones < def.cost) return { ok: false, reason: `灵石不足：${def.name}需 ${def.cost} 灵石` };
        try {
          const next = placeDecoration(space, {
            id: newId(`decor:${input.type}`),
            type: input.type,
            cellId: input.cellId,
            date: { year: state.year, month: state.month },
          });
          set({ sectSpace: next, spiritStones: state.spiritStones - def.cost });
          return { ok: true, reason: `${def.name}已落成` };
        } catch (error) {
          return { ok: false, reason: error instanceof Error ? error.message : '摆放失败' };
        }
      },
      removeSectDecoration: decorationId => {
        const state = get();
        const space = state.sectSpace ?? createEmptySectSpace();
        const target = decorationsOf(space).find(d => d.id === decorationId);
        if (!target) return { ok: false, reason: '装饰不存在' };
        set({ sectSpace: removeDecoration(space, decorationId) });
        return { ok: true, reason: `${decorationById(target.type)?.name ?? '装饰'}已拆除` };
      },
      setProposalAgenda: proposalId => {
        set(state => ({ politicalState: setAgenda(state.politicalState ?? createDefaultPolitical({ year: state.year, month: state.month }), proposalId) }));
      },
      cancelDiplomacyPolicyProposal: () => {
        const political = get().politicalState;
        if (political.diplomacyProposal?.status === 'debating') {
          set({ politicalState: { ...political, diplomacyProposal: { ...political.diplomacyProposal, status: 'stalled' } } });
        }
      },
      cancelGovernancePolicyProposal: () => {
        const political = get().politicalState;
        if (political.governanceProposal?.status === 'debating') {
          set({ politicalState: { ...political, governanceProposal: { ...political.governanceProposal, status: 'stalled' } } });
        }
      },
      proposeDiplomacyPolicy: target => {
        const state = get();
        const political = state.politicalState ?? createDefaultPolitical({ year: state.year, month: state.month });
        if ((political.diplomacyPolicy ?? 'isolation') === target) return { ok: false, reason: '该方针已是现行政策' };
        if (political.diplomacyProposal?.status === 'debating' || political.governanceProposal?.status === 'debating') return { ok: false, reason: '已有持续政策议案正在议事' };
        const world = normalizeWorldState(state.worldState);
        const activeRoutes = world.tradeRoutes.filter(route => route.status === 'active').length;
        if (target === 'trade_first' && activeRoutes === 0) return { ok: false, reason: '商路优先需要先开通至少一条有效商路，先经营出支持它的基础' };
        const org = useReformStore.getState().organization;
        const factions = deriveFactions(org, { year: state.year, month: state.month });
        const mercantile = factions.find(f => f.stance === 'mercantile');
        const traditional = factions.find(f => f.stance === 'traditional');
        const leader = org.leadership.currentMasterCharacterId ? org.characters[org.leadership.currentMasterCharacterId] : undefined;
        const leaderAffinity = target === 'trade_first' ? (leader ? Math.round((leader.attributes.craft - 50) / 5) : 0)
          : target === 'allies' ? (leader ? Math.round((leader.attributes.prestige - 50) / 5) : 0)
            : (leader ? Math.round((leader.attributes.loyalty - 50) / 5) : 0);
        const supporter = target === 'isolation' ? traditional : mercantile;
        const opposition = target === 'isolation' ? mercantile : traditional;
        const supportScore = (supporter?.influence ?? 10) + leaderAffinity;
        const blockerScore = (opposition?.influence ?? 0) + Math.max(0, -leaderAffinity);
        const proposal = {
          id: `diplomacy-policy:${state.year}-${state.month}:${target}`,
          target,
          progress: 0,
          requiredProgress: Math.max(3, 8 + Math.ceil((blockerScore - supportScore) / 10)),
          proposedAt: { year: state.year, month: state.month },
          supportScore,
          blockerScore,
          leaderAffinity,
          status: 'debating' as const,
        };
        set({ politicalState: { ...political, diplomacyProposal: proposal } });
        return { ok: true, reason: `已提出外交方针议案；支持 ${supportScore}、阻力 ${blockerScore}，将按月议事推进` };
      },
      proposeGovernancePolicy: target => {
        const state = get();
        const political = state.politicalState ?? createDefaultPolitical({ year: state.year, month: state.month });
        const catalog: Record<import('@/types/politics').GovernancePolicyId, { domain: import('@/types/politics').GovernanceDomain; supporter: Faction['stance']; affinityAttribute: 'craft' | 'comprehension' | 'physique' | 'loyalty' | 'ambition' }> = {
          production_growth: { domain: 'production', supporter: 'mercantile', affinityAttribute: 'craft' },
          production_efficiency: { domain: 'production', supporter: 'traditional', affinityAttribute: 'loyalty' },
          cultivation_talent: { domain: 'cultivation', supporter: 'scholarly', affinityAttribute: 'comprehension' },
          cultivation_reserve: { domain: 'cultivation', supporter: 'traditional', affinityAttribute: 'loyalty' },
          construction_expansion: { domain: 'construction', supporter: 'reform', affinityAttribute: 'ambition' },
          construction_conservation: { domain: 'construction', supporter: 'traditional', affinityAttribute: 'loyalty' },
          defense_readiness: { domain: 'defense', supporter: 'martial', affinityAttribute: 'physique' },
          defense_diplomacy: { domain: 'defense', supporter: 'mercantile', affinityAttribute: 'craft' },
          welfare_protection: { domain: 'welfare', supporter: 'scholarly', affinityAttribute: 'comprehension' },
          welfare_austerity: { domain: 'welfare', supporter: 'traditional', affinityAttribute: 'loyalty' },
        };
        const config = catalog[target];
        const policies = political.governancePolicies ?? { production: 'production_efficiency', cultivation: 'cultivation_talent', construction: 'construction_conservation', defense: 'defense_diplomacy', welfare: 'welfare_protection' };
        if (policies[config.domain] === target) return { ok: false, reason: '该领域已经实行此项方针' };
        if (political.governanceProposal?.status === 'debating' || political.diplomacyProposal?.status === 'debating') return { ok: false, reason: '已有一项持续政策议案正在议事' };
        const org = useReformStore.getState().organization;
        const factions = deriveFactions(org, { year: state.year, month: state.month });
        const supporter = factions.find(f => f.stance === config.supporter);
        const oppositionStance = target.endsWith('_growth') || target.endsWith('_expansion') || target.endsWith('_readiness') ? 'traditional'
          : config.supporter === 'traditional' ? 'reform'
            : config.supporter === 'scholarly' ? 'martial' : 'traditional';
        const opposition = factions.find(f => f.stance === oppositionStance);
        const leader = org.leadership.currentMasterCharacterId ? org.characters[org.leadership.currentMasterCharacterId] : undefined;
        const leaderAffinity = leader ? Math.round((leader.attributes[config.affinityAttribute] - 50) / 5) : 0;
        const supportScore = (supporter?.influence ?? 10) + leaderAffinity;
        const blockerScore = opposition?.influence ?? 0;
        const proposal = {
          id: `governance-policy:${state.year}-${state.month}:${target}`, target, domain: config.domain, supporterStance: config.supporter,
          progress: 0, requiredProgress: Math.max(3, 8 + Math.ceil((blockerScore - supportScore) / 10)),
          proposedAt: { year: state.year, month: state.month }, supportScore, blockerScore, leaderAffinity,
          status: 'debating' as const,
        };
        set({ politicalState: { ...political, governancePolicies: policies, governanceProposal: proposal } });
        return { ok: true, reason: `已提出${config.domain === 'production' ? '产业' : config.domain === 'cultivation' ? '修行' : config.domain === 'construction' ? '营建' : config.domain === 'defense' ? '防务' : '民生'}方针议案；支持 ${supportScore}、阻力 ${blockerScore}，议事按月推进` };
      },
      proposeDecree: input => {
        const state = get();
        const id = `proposal:${state.year}-${state.month}:${input.kind}:${state.politicalState.proposals.length}`;
        const factionId = state.factionState.factions[0]?.id ?? 'faction:traditional';
        const proposal = {
          id, title: input.title, kind: input.kind, proposedByFactionId: factionId,
          desiredClause: input.clause, status: 'draft' as const,
          createdAt: { year: state.year, month: state.month },
          rationale: input.rationale, possibleConcession: input.concession,
        };
        set(s => ({ politicalState: { ...s.politicalState, proposals: [...s.politicalState.proposals, proposal] } }));
      },
      voteOnProposal: (proposalId, positions) => {
        const state = get();
        const political = state.politicalState ?? createDefaultPolitical({ year: state.year, month: state.month });
        const proposal = political.proposals.find(p => p.id === proposalId);
        if (!proposal) return { ok: false, reason: '提案不存在' };
        const factionByCharacter: Record<string, string> = {};
        for (const f of state.factionState.factions) {
          for (const id of f.memberIds) factionByCharacter[id] = f.id;
        }
        const date = { year: state.year, month: state.month };
        const vote = castPoliticalVote({
          proposalId, date, seats: political.councilSeats, positions, factionByCharacter,
        });
        set({ politicalState: resolvePoliticalProposal({ state: political, proposal, vote, date }) });
        return { ok: true, reason: vote.reason, passed: vote.passed };
      },
      grantEmergencyAuthorization: input => {
        const state = get();
        const political = state.politicalState ?? createDefaultPolitical({ year: state.year, month: state.month });
        const decree = activeDecree(political, 'private_tribute');
        if (!decree) return { ok: false, reason: '现行法未授权征集，无法紧急授权' };
        const auth = grantAuthorization({
          sourceDecreeId: decree.id, situation: input.situation, resourceIds: input.resourceIds,
          expiresAt: input.expiresAt, quota: input.quota,
        });
        set({ politicalState: { ...political, authorizations: [...political.authorizations, auth] } });
        return { ok: true, reason: '紧急授权已按现行法生效' };
      },
      establishTradeRoute: input => {
        const state = get();
        const world = normalizeWorldState(state.worldState);
        const from = world.regions.find(region => region.id === input.fromRegionId);
        const to = world.regions.find(region => region.id === input.toRegionId);
        if (!from || !to || from.id === to.id) return { ok: false, reason: '请选择两个不同的有效区域' };
        if (!connected(world, from.id, to.id)) return { ok: false, reason: '两地之间没有可通行的区域路线' };
        if (from.controlledBy || to.controlledBy) return { ok: false, reason: '路线经过势力控制区域，暂不可开通' };
        if (input.partnerPowerId && !world.powers.some(power => power.id === input.partnerPowerId && power.capabilities.includes('trade') && power.relation >= -25)) {
          return { ok: false, reason: '该势力无法或不愿与宗门通商' };
        }
        const amount = Math.max(1, Math.min(50, Math.floor(input.monthlyAmount)));
        if (!Number.isFinite(amount)) return { ok: false, reason: '月运量无效' };
        const duplicate = world.tradeRoutes.some(route => route.status === 'active' && route.fromRegionId === from.id && route.toRegionId === to.id && route.resourceId === input.resourceId);
        if (duplicate) return { ok: false, reason: '这条资源商路已经开通' };
        const route = {
          id: `route:${from.id}:${to.id}:${input.resourceId}:${state.year}-${state.month}`,
          fromRegionId: from.id, toRegionId: to.id, resourceId: input.resourceId,
          monthlyAmount: amount, partnerPowerId: input.partnerPowerId, status: 'active' as const,
          createdAt: { year: state.year, month: state.month },
        };
        set({ worldState: { ...world, tradeRoutes: [...world.tradeRoutes, route] } });
        return { ok: true, reason: `商路已开通：每月运送 ${amount} 单位资源` };
      },
      cancelTradeRoute: routeId => {
        const world = normalizeWorldState(get().worldState);
        if (!world.tradeRoutes.some(route => route.id === routeId)) return { ok: false, reason: '商路不存在' };
        set({ worldState: { ...world, tradeRoutes: world.tradeRoutes.filter(route => route.id !== routeId) } });
        return { ok: true, reason: '商路已撤销' };
      },
      signTreaty: proposal => {
        const validity = validProposal(proposal);
        if (!validity.ok) return { ok: false, reason: validity.reason ?? '契约无效' };
        const state = get();
        const date = { year: state.year, month: state.month };
        const world = normalizeWorldState(state.worldState);
        // 契约方既可是外部势力（powers），也可是天下宗门（world.sects，方案二并入同一事实源）。
        const power = world.powers.find(p => p.id === proposal.powerId);
        const sect = power ? undefined : (world.sects ?? []).find(s => s.id === proposal.powerId);
        if (!power && !sect) return { ok: false, reason: '势力不存在' };
        if (sect) {
          const verdict = validateSectProposal(sect, proposal);
          if (!verdict.ok) return { ok: false, reason: verdict.reason ?? '对方不愿签约' };
        }
        // 交纳一次性签约代价：先校验全部资源，再原子扣除，避免只扣灵石。
        const resourceKeys = {
          spiritStones: 'spiritStones',
          herbs: 'herbInventory',
          iron: 'ironInventory',
          paper: 'paperInventory',
        } as const;
        const costs = new Map<keyof typeof resourceKeys, number>();
        for (const cost of proposal.upfrontCost) {
          const balanceKey = resourceKeys[cost.resourceId as keyof typeof resourceKeys];
          if (!balanceKey) return { ok: false, reason: `签约需要未接入的资源：${cost.resourceId}` };
          const key = cost.resourceId as keyof typeof resourceKeys;
          costs.set(key, (costs.get(key) ?? 0) + cost.amount);
        }
        for (const [resourceId, amount] of costs) {
          const balanceKey = resourceKeys[resourceId];
          if (state[balanceKey] < amount) {
            const label = resourceId === 'spiritStones' ? '灵石' : resourceId === 'herbs' ? '灵草' : resourceId === 'iron' ? '玄铁' : '灵纸';
            return { ok: false, reason: `${label}不足，签约需 ${amount}` };
          }
        }
        const treaty = signWorldTreaty(proposal, date);
        // 防重入：同月同势力重复签约会产生相同契约 ID，被历史事实去重合并，直接拒绝。
        if (world.treaties.some(t => t.id === treaty.id)) {
          return { ok: false, reason: '本月已与该势力签订契约，请下月再议' };
        }
        const nextWorld = attachTreatyToPower(withTreaties(world, [...world.treaties, treaty]), proposal.powerId, treaty.id);
        const resourceDelta = Object.fromEntries(
          [...costs.entries()].map(([resourceId, amount]) => {
            const balanceKey = resourceKeys[resourceId];
            return [balanceKey, state[balanceKey] - amount];
          }),
        ) as Partial<Pick<GameState, 'spiritStones' | 'herbInventory' | 'ironInventory' | 'paperInventory'>>;
        set({ worldState: nextWorld, ...resourceDelta });
        return { ok: true, reason: '契约已签订' };
      },
      renewTreaty: treatyId => {
        const state = get();
        const world = normalizeWorldState(state.worldState);
        const treaty = world.treaties.find(t => t.id === treatyId);
        if (!treaty) return { ok: false, reason: '契约不存在' };
        const renewed = renewWorldTreaty(treaty, { year: state.year, month: state.month });
        // 防重入：同月重复续签会产生相同续签 ID，直接拒绝避免重复条目。
        if (world.treaties.some(t => t.id === renewed.id)) {
          return { ok: false, reason: '本月已续签过该契约' };
        }
        const renewedWorld = attachTreatyToPower(withTreaties(world, [...world.treaties, renewed]), renewed.parties[1], renewed.id);
        set({ worldState: renewedWorld });
        return { ok: true, reason: '契约已续签' };
      },
      verifyIntel: (intelId, value) => {
        const state = get();
        const world = normalizeWorldState(state.worldState);
        if (!world.intel.some(i => i.id === intelId)) return { ok: false, reason: '情报不存在' };
        const cost = 20;
        if (state.spiritStones < cost) return { ok: false, reason: '灵石不足，核实情报需 20 灵石' };
        const nextWorld = verifyWorldIntel(world, intelId, value, { year: state.year, month: state.month });
        set({ worldState: nextWorld, spiritStones: state.spiritStones - cost });
        return { ok: true, reason: '情报已核实' };
      },
      holdCeremony: tierId => {
        const state = get();
        const now = { year: state.year, month: state.month };
        const tier = ceremonyTier(tierId);
        const check = checkCeremony(state.lastCeremony, now, state.spiritStones, tierId);
        if (!tier || !check.ok) return { ok: false, reason: check.reason ?? '当前无法举办大典' };
        const gift = rollCeremonyGift(tier.id, Math.random());
        const repCap = SectLevelReputationCap[state.sectLevel];
        const nextRep = repCap === null ? state.reputation + tier.reputation : Math.min(repCap, state.reputation + tier.reputation);
        const repGain = Math.max(0, nextRep - state.reputation);
        const nextDisciples = state.disciples.map(d => ({
          ...d, satisfaction: Math.max(0, Math.min(100, (d.satisfaction ?? 0) + tier.satisfaction)),
        }));
        const giftText = gift ? `另有回礼：${gift.text}。` : '四方来客如云，礼成而散。';
        const history = {
          id: `ceremony-${now.year}-${now.month}-${tier.id}`,
          date: now,
          type: 'ceremony' as const,
          title: `山门大典·${tier.name}`,
          description: `宗门斥 ${tier.cost} 灵石举办${tier.name}：声望 +${repGain}，全体弟子满意度 +${tier.satisfaction}。${giftText}`,
        };
        set({
          spiritStones: state.spiritStones - tier.cost + (gift?.spiritStones ?? 0),
          herbInventory: state.herbInventory + (gift?.herbs ?? 0),
          ironInventory: state.ironInventory + (gift?.iron ?? 0),
          paperInventory: state.paperInventory + (gift?.paper ?? 0),
          reputation: nextRep,
          disciples: nextDisciples,
          lastCeremony: now,
          sectHistory: [history, ...state.sectHistory].slice(0, 200),
          pendingLedgerNotes: [...(state.pendingLedgerNotes ?? []), `山门大典·${tier.name}：斥 ${tier.cost} 灵石（声望 +${repGain}、满意度 +${tier.satisfaction}）`],
          notifications: [createNotification('success', `山门大典·${tier.name}`, `${tier.name}礼成：斥 ${tier.cost} 灵石，声望 +${repGain}，全体弟子满意度 +${tier.satisfaction}。${giftText}下次大典需 ${CEREMONY_COOLDOWN_MONTHS} 个月后。`, now), ...state.notifications].slice(0, 50),
        });
        return { ok: true, reason: `大典礼成：声望 +${repGain}，满意度 +${tier.satisfaction}${gift ? `，${gift.text}` : ''}` };
      },
      placeAuctionBid: tierId => {
        const state = get();
        const now = { year: state.year, month: state.month };
        const lot = createAuctionOffer(now, { iron: state.ironInventory, paper: state.paperInventory });
        const key = auctionQuarterKey(now);
        const existing = state.auctionRecords?.[key];
        if (existing) return { ok: false, reason: `本季拍卖已落槌（${existing.lotName}），下季再来` };
        if (!AUCTION_BID_TIERS.some(tier => tier.id === tierId)) return { ok: false, reason: '未知的出价档位' };
        const result = resolveAuctionBid(lot, tierId as (typeof AUCTION_BID_TIERS)[number]['id']);
        if (result.win && state.spiritStones < result.bid) return { ok: false, reason: `灵石不足（出价 ${result.bid} 灵石）` };
        const record = {
          quarterKey: key, lotName: lot.name, tierId,
          win: result.win, paid: result.win ? result.bid : 0, rewardText: lot.rewardText,
        };
        const records = { ...(state.auctionRecords ?? {}), [key]: record };
        // 只保留最近 8 季记录，避免存档无限膨胀
        const trimmed = Object.fromEntries(Object.entries(records).slice(-8));
        if (!result.win) {
          set({
            auctionRecords: trimmed,
            notifications: [createNotification('info', '万宝拍卖会·流拍', `本季「${lot.name}」：${result.text}`, now), ...state.notifications].slice(0, 50),
          });
          return { ok: true, win: false, paid: 0, reason: result.text };
        }
        const reward = lot.reward;
        const repCap = SectLevelReputationCap[state.sectLevel];
        const nextRep = repCap === null ? state.reputation + (reward.reputation ?? 0) : Math.min(repCap, state.reputation + (reward.reputation ?? 0));
        set({
          spiritStones: state.spiritStones - result.bid + (reward.spiritStones ?? 0),
          herbInventory: state.herbInventory + (reward.herbs ?? 0),
          ironInventory: state.ironInventory + (reward.iron ?? 0),
          paperInventory: state.paperInventory + (reward.paper ?? 0),
          foodInventory: state.foodInventory + (reward.food ?? 0),
          reputation: nextRep,
          specialMaterials: reward.specialMaterial
            ? { ...state.specialMaterials, [reward.specialMaterial.resourceId]: (state.specialMaterials[reward.specialMaterial.resourceId] ?? 0) + reward.specialMaterial.amount }
            : state.specialMaterials,
          auctionRecords: trimmed,
          notifications: [createNotification('success', '万宝拍卖会·成交', `${result.text} 拍品已列入库房；本季拍卖落槌，下季再来。`, now), ...state.notifications].slice(0, 50),
          pendingLedgerNotes: [...(state.pendingLedgerNotes ?? []), `万宝拍卖会：以 ${result.bid} 灵石拍下「${lot.name}」（${lot.rewardText}）`],
        });
        return { ok: true, win: true, paid: result.bid, reason: result.text };
      },
      investRegionDevelopment: regionId => {
        const state = get();
        const world = normalizeWorldState(state.worldState);
        const project = regionProject(regionId);
        if (!project) return { ok: false, reason: '此地无可兴修项目' };
        const cost = nextRegionDevCost(world, regionId);
        if (cost === null) return { ok: false, reason: `${project.name}已至满级` };
        if (state.spiritStones < cost) return { ok: false, reason: `灵石不足（兴修需 ${cost} 灵石）` };
        const result = investRegionPure(world, regionId);
        if (!result.ok) return { ok: false, reason: result.reason ?? '无法兴修' };
        const gift = result.gift ?? {};
        const now = { year: state.year, month: state.month };
        const history = {
          id: `region-dev-${regionId}-${result.level}-${now.year}-${now.month}`,
          date: now,
          type: 'region_develop' as const,
          title: `兴修·${project.name}至 ${result.level} 级`,
          description: result.text,
        };
        set({
          worldState: result.world,
          spiritStones: state.spiritStones - cost + (gift.spiritStones ?? 0),
          herbInventory: state.herbInventory + (gift.herbs ?? 0),
          ironInventory: state.ironInventory + (gift.iron ?? 0),
          paperInventory: state.paperInventory + (gift.paper ?? 0),
          sectHistory: [history, ...state.sectHistory].slice(0, 200),
          pendingLedgerNotes: [...(state.pendingLedgerNotes ?? []), `区域兴修·${project.name}：拨款 ${cost} 灵石（升至 ${result.level} 级）`],
          notifications: [createNotification('success', `区域兴修·${project.name}`, `${result.text}。经此区起止的商路月运量随兴修等级提升（每级 +10%）。`, now), ...state.notifications].slice(0, 50),
        });
        return { ok: true, reason: result.text, level: result.level };
      },
      fundRecruitment: () => {
        const state = get();
        const level = recruitHallLevel(state.buildings);
        if (level <= 0) return { ok: false, reason: '尚未建成招贤馆，无法悬赏招贤' };
        if ((state.lastFundedRecruitYear ?? 0) === state.year) {
          return { ok: false, reason: '今年已张榜悬赏一次，明年再议' };
        }
        const cost = recruitHallFundCost(state.buildings);
        if (state.spiritStones < cost) {
          return { ok: false, reason: `灵石不足：悬赏招贤需要 ${cost} 灵石` };
        }
        const date = { year: state.year, month: state.month };
        // 悬赏保底：先按常规生成一名弟子，再把最高一项天赋抬到招贤馆保底线（82/86/90）
        const usedNames = new Set([...state.disciples.map(d => d.name), ...state.recruitCandidates.map(c => c.name)]);
        const boosted = enhanceFundedCandidate(createInitialDisciple('servant', 'qi', state.sectLevel, undefined, undefined, usedNames), state.buildings);
        const topTalent = Math.max(
          boosted.hiddenTalents.rootBone,
          boosted.hiddenTalents.spiritRhythm,
          boosted.hiddenTalents.constitution,
          boosted.hiddenTalents.daoFate,
        );
        const funded: Disciple = {
          ...boosted,
          id: `recruit:funded:${state.year}:${state.month}:${state.recruitCandidates.length}`,
          assignedBuilding: null,
          contributionPoints: 0,
          joinDate: date,
        };
        // 在改革层候选名册登记一名同源候选：招收时走同一套“具名入册”路径（扣人口、建角色）。
        const reform = useReformStore.getState();
        let sourceGroup = reform.population.find(g => (g.realmBands?.qi ?? 0) > 0 && (g.ageBands?.adult ?? 0) > 0);
        let ageBand: AgeBand = 'adult';
        let realmBand: RealmBand = 'qi';
        if (!sourceGroup) {
          sourceGroup = [...reform.population].sort((a, b) => populationTotal(b) - populationTotal(a))[0];
          if (sourceGroup) {
            ageBand = (Object.entries(sourceGroup.ageBands).find(([, n]) => n > 0)?.[0] ?? 'adult') as AgeBand;
            realmBand = (Object.entries(sourceGroup.realmBands).find(([, n]) => n > 0)?.[0] ?? 'qi') as RealmBand;
          }
        }
        if (sourceGroup) {
          reform.registerCandidate({
            id: funded.id,
            displayName: funded.name,
            sourceGroupId: sourceGroup.id,
            ageBand,
            realmBand,
            discoveredAt: date,
            observationUntilYear: date.year + 1,
            status: 'observing',
            discoverySource: 'steward_recommendation',
            knownTags: [{ key: 'steward_recommendation', label: '张榜悬赏', confidence: 'observed', source: '悬赏招贤' }],
            estimatedCeiling: 'foundation',
            potentialRange: { min: 60, max: 95 },
            discoveryReason: '招贤馆张榜悬赏，四方贤才慕名而来，经管事举荐入册。',
            hiddenPotential: { cultivationCeiling: 'foundation', breakthroughBias: 0.35, hiddenTraits: ['悬赏保底'] },
          });
        }
        const note = `悬赏招贤：张榜耗灵石 ${cost}，招得贤才 ${funded.name}（最高天赋 ${topTalent}）`;
        set({
          spiritStones: state.spiritStones - cost,
          recruitCandidates: [...state.recruitCandidates, funded],
          lastFundedRecruitYear: state.year,
          pendingLedgerNotes: [...(state.pendingLedgerNotes ?? []), note],
          notifications: [
            createNotification('success', '悬赏招贤', note, date),
            ...state.notifications,
          ].slice(0, 50),
        });
        return { ok: true, reason: note };
      },
      matchmakeDisciples: (aId, bId) => {
        const state = get();
        const now = { year: state.year, month: state.month };
        const a = state.disciples.find(d => d.id === aId);
        const b = state.disciples.find(d => d.id === bId);
        const check = matchmakeEligibility(a, b, now, state.relationCooldowns);
        if (!check.ok || !a || !b) return { ok: false, reason: check.reason ?? '两人无缘' };
        if (state.spiritStones < MATCHMAKE_COST) {
          return { ok: false, reason: `灵石不足：撮合谢媒礼需 ${MATCHMAKE_COST} 灵石` };
        }
        const success = Math.random() * 100 < check.chance;
        const applied = applyMatchmake(state.disciples, aId, bId, success, now);
        const key = matchmakePairKey(aId, bId);
        const cooldowns = success
          ? (state.relationCooldowns ?? {})
          : { ...(state.relationCooldowns ?? {}), [key]: now };
        const note = success
          ? `撮合良缘·${a.name}与${b.name}：谢媒礼 ${MATCHMAKE_COST} 灵石（喜结道侣）`
          : `撮合良缘·${a.name}与${b.name}：谢媒礼 ${MATCHMAKE_COST} 灵石（缘分未到，先结好友）`;
        const history: SectHistoryEntry | null = success ? {
          id: `matchmake-${key}-${now.year}-${now.month}`,
          date: now,
          type: 'relation_action',
          title: `撮合良缘·${a.name}与${b.name}结为道侣`,
          description: `掌门出面撮合，${a.name}与${b.name}喜结道侣。谢媒礼 ${MATCHMAKE_COST} 灵石，二人满意而归。`,
        } : null;
        set({
          disciples: applied.disciples,
          spiritStones: state.spiritStones - MATCHMAKE_COST,
          relationCooldowns: cooldowns,
          ...(history ? { sectHistory: [history, ...state.sectHistory].slice(0, 200) } : {}),
          pendingLedgerNotes: [...(state.pendingLedgerNotes ?? []), note],
          notifications: [
            createNotification(success ? 'success' : 'info', success ? '喜结道侣' : '撮合未成',
              success
                ? `掌门出面撮合，${a.name}与${b.name}结为道侣（成功率 ${check.chance}%，谢媒礼 ${MATCHMAKE_COST} 灵石）。`
                : `${a.name}与${b.name}相谈甚欢却未及谈婚论嫁，先结为好友（成功率 ${check.chance}%）；${MATCHMAKE_COOLDOWN_MONTHS} 个月后可再撮合。`,
              now),
            ...state.notifications,
          ].slice(0, 50),
        });
        return {
          ok: true,
          success,
          chance: check.chance,
          reason: success ? `${a.name}与${b.name}喜结道侣` : `${a.name}与${b.name}缘分未到，先结为好友`,
        };
      },
      mediateRivals: (aId, bId) => {
        const state = get();
        const now = { year: state.year, month: state.month };
        const a = state.disciples.find(d => d.id === aId);
        const b = state.disciples.find(d => d.id === bId);
        const check = mediateEligibility(a, b);
        if (!check.ok || !a || !b) return { ok: false, reason: check.reason ?? '两人并无宿怨' };
        if (state.spiritStones < MEDIATION_COST) {
          return { ok: false, reason: `灵石不足：置办和头酒席需 ${MEDIATION_COST} 灵石` };
        }
        const applied = applyMediation(state.disciples, aId, bId, now);
        const history: SectHistoryEntry = {
          id: `mediate-${aId}-${bId}-${now.year}-${now.month}`,
          date: now,
          type: 'relation_action',
          title: `调解宿怨·${a.name}与${b.name}握手言和`,
          description: `掌门设和头酒席（${MEDIATION_COST} 灵石）亲自调停，${a.name}与${b.name}宿怨冰释，结为好友。`,
        };
        set({
          disciples: applied.disciples,
          spiritStones: state.spiritStones - MEDIATION_COST,
          karma: Math.max(-100, Math.min(100, state.karma + 2)),
          sectHistory: [history, ...state.sectHistory].slice(0, 200),
          pendingLedgerNotes: [...(state.pendingLedgerNotes ?? []), `调解宿怨·${a.name}与${b.name}：和头酒席 ${MEDIATION_COST} 灵石（宿怨冰释）`],
          notifications: [createNotification('success', '调解宿怨', `${a.name}与${b.name}在掌门调停下握手言和，同门情谊更胜从前。`, now), ...state.notifications].slice(0, 50),
        });
        return { ok: true, reason: `${a.name}与${b.name}握手言和` };
      },
      entrustDisciple: (holderId, targetId) => {
        const state = get();
        const holder = state.disciples.find(d => d.id === holderId);
        const target = state.disciples.find(d => d.id === targetId);
        const check = entrustEligibility(holder, target, state.entrustments);
        if (!check.ok || !holder || !target) return { ok: false, reason: check.reason ?? '无法托付' };
        const now = { year: state.year, month: state.month };
        const entrustment = createEntrustment(holder, target, now);
        const history: SectHistoryEntry = {
          id: `entrust-${entrustment.id}`,
          date: now,
          type: 'relation_action',
          title: `托付·照拂：${holder.name}受托照拂${target.name}`,
          description: `掌门将${target.name}托付给${holder.name}照拂 ${ENTRUST_DURATION_MONTHS} 个月：${target.name}修炼得同门前辈提点，二人情谊渐深。`,
        };
        set({
          entrustments: [...activeEntrustments(state.entrustments), entrustment],
          sectHistory: [history, ...state.sectHistory].slice(0, 200),
          pendingLedgerNotes: [...(state.pendingLedgerNotes ?? []), `托付·照拂：${holder.name}受托照拂${target.name}（为期 ${ENTRUST_DURATION_MONTHS} 个月）`],
          notifications: [createNotification('info', '托付·照拂', `${holder.name}受托照拂${target.name} ${ENTRUST_DURATION_MONTHS} 个月，期满同门情谊更进一层。`, now), ...state.notifications].slice(0, 50),
        });
        return { ok: true, reason: `${holder.name}受托照拂${target.name}` };
      },
      dismissReformCandidate: id => {
        useReformStore.getState().returnCandidate(id);
        set(state => ({ recruitCandidates: state.recruitCandidates.filter(entry => entry.id !== id) }));
      },
      nameReformCandidate: (id, name) => {
        const state = get();
        if (!name.trim()) return { ok: false, reason: '角色姓名不能为空' };
        if (id.startsWith('recruit:')) {
          const preview = state.recruitCandidates.find(entry => entry.id === id);
          return preview ? state.recruitConfirmDisciple(preview, name) : { ok: false, reason: '该候选已离开本次招募名册。' };
        }
        const reform = useReformStore.getState();
        const candidate = reform.roster.candidates[id];
        if (!candidate) return { ok: false, reason: '候选不存在' };
        const discipleCap = SectLevelDiscipleCap[state.sectLevel];
        if (discipleCap !== null && state.disciples.length >= discipleCap) {
          return { ok: false, reason: `宗门弟子已达上限（${discipleCap} 人），请晋升宗门等级或遣散弟子。` };
        }
        const realm = candidate.realmBand === 'goldenPlus' ? 'golden' : candidate.realmBand;
        const disciple = createInitialDisciple(realm === 'mortal' ? 'mortal' : 'outer', realm, state.sectLevel, candidate.potentialRange.max);
        const residenceCheck = autoAssignResidence({ ...disciple, id: candidate.id }, state.buildings);
        if (!residenceCheck.buildingId) {
          return { ok: false, reason: '外门居所已满，无法安置新弟子，请先升级或扩建外门居所。' };
        }
        // 具名化 = 正式招收：与山门招募同一套费用公式，避免出现“免费招弟子”的第二条路径。
        const hireCost = calculateRecruitCost(disciple);
        if (state.spiritStones < hireCost) {
          return { ok: false, reason: `灵石不足（招收该弟子需 ${hireCost} 灵石）` };
        }
        const result = reform.nameCandidate(id, name, state.year, disciple.hiddenTalents);
        if (!result.ok) return result;
        const character = useReformStore.getState().organization.characters[result.characterId!];
        const date = { year: state.year, month: state.month };
        const projectedDisciple = { ...disciple, id: character.id, name: character.name, age: character.age, realmStage: character.realmStage, joinDate: date, milestones: disciple.milestones.map(event => ({ ...event, date })) };
        const { buildingId, newBuildings } = autoAssignResidence(projectedDisciple, state.buildings);
        if (!buildingId) return { ok: false, reason: '外门居所已满，无法安置新弟子，请先升级或扩建外门居所。' };
        // 居所归属只记在 building.assignedDisciples（上面 autoAssignResidence 已写入），
        // assignedBuilding 保持为空，避免被分配面板误算成岗位/与外门居所重复计数。
        set({
          disciples: [...state.disciples, projectedDisciple],
          buildings: newBuildings,
          spiritStones: state.spiritStones - hireCost,
        });
        return { ok: true, cost: hireCost };
      },

      // 具名角色降层：治理层降回候选名册后，主线同步移除弟子与岗位（尊严回归，非驱逐，不扣 karma）。
      demoteReformCharacter: (characterId) => {
        const state = get();
        const date = { year: state.year, month: state.month };
        const result = useReformStore.getState().demoteCharacterToRoster(characterId, date);
        if (!result.ok) return result;
        // 降层角色在政务层标记 retired 后，所有未结束任期同步写 endedAt（契约 1）
        useReformStore.setState(rs => ({
          organization: planReformDepartures(rs.organization, [{ id: characterId }], date),
        }));
        const d = state.disciples.find(x => x.id === characterId);
        const plan = planDiscipleDepartures({ ...state, inventories: pickDepartureInventories(state) }, [characterId], { reclaimInventory: true });
        const inv = plan.inventories!;
        const notif = createNotification(
          'info',
          '弟子降层',
          `${d?.name ?? '在册角色'} 退居轻量名册，履历与身份尊严保留，可再次具名。`,
          date,
        );
        set({
          disciples: plan.disciples,
          buildings: plan.buildings,
          trials: plan.trials,
          pendingEncounters: plan.pendingEncounters,
          wishes: plan.wishes,
          entrustments: plan.entrustments,
          pillInventory: inv.pillInventory,
          artifactInventory: inv.artifactInventory,
          talismanInventory: inv.talismanInventory,
          beastInventory: inv.beastInventory,
          specialMaterials: inv.specialMaterials,
          herbInventory: inv.herbInventory,
          ironInventory: inv.ironInventory,
          paperInventory: inv.paperInventory,
          followedDiscipleIds: plan.followedDiscipleIds,
          notifications: [notif, ...state.notifications].slice(0, 50),
        });
        return { ok: true };
      },

      recruitDisciple: (opts) => {
        const state = get();
        const batchMonth = state.year * 12 + state.month;
        if (state.taskCounters.recruitBatchMonth === batchMonth || (!opts?.refresh && state.recruitCandidates.length)) return { candidates: state.recruitCandidates };
        // 每月最多开启一次山门招募。
        const refreshCost = getRecruitRefreshCost(state.sectLevel);
        // 灵石不足：拒绝生成/刷新候选（返回空数组，UI 会显示无候选）
        if (state.spiritStones < refreshCost) {
          return { candidates: [] };
        }
        const reform = useReformStore.getState();
        reform.hydrateFromGame(state);
        state.clearRecruitCandidates();
        const date = { year: state.year, month: state.month };
        const discovered = reform.discoverRecruits(date, recruitHallCandidateCap(4, state.buildings));
        const rule = state.promotionRules.recruitment;
        const candidates = discovered.map(candidate => {
          const realm = candidate.realmBand === 'goldenPlus' ? 'golden' : candidate.realmBand;
          let preview = createInitialDisciple('servant', realm, state.sectLevel);
          for (let attempt = 1; attempt < 5; attempt++) {
            const t = preview.hiddenTalents;
            if ((t.rootBone >= rule.minRootBone && t.spiritRhythm >= rule.minSpiritRhythm && t.constitution >= rule.minConstitution && t.daoFate >= rule.minDaoFate) || Math.max(t.rootBone, t.spiritRhythm, t.constitution, t.daoFate) >= rule.exceptionalThreshold) break;
            preview = createInitialDisciple('servant', realm, state.sectLevel);
          }
          // 后来者也有脸：按天赋/潜力派生境界阶段与满意度，不消耗随机数（长局随机流不变）。
          const traits = deriveRecruitTraits({
            realm, talents: preview.hiddenTalents, potentialMax: candidate.potentialRange.max,
          });
          return {
            ...preview, realmStage: traits.realmStage, satisfaction: traits.satisfaction,
            age: candidateAge(candidate), id: candidate.id, name: candidate.displayName,
            assignedBuilding: null, contributionPoints: 0, joinDate: date,
          };
        });
        if (!candidates.length) return { candidates };
        set({
          taskCounters: { ...state.taskCounters, recruitBatchMonth: batchMonth },
          recruitCandidates: candidates,
          spiritStones: state.spiritStones - refreshCost,
        });
        return { candidates };
      },

      // 确认招收候选弟子：按天赋收取招收费
      recruitConfirmDisciple: (preview, name) => {
        const state = get();
        const candidate = state.recruitCandidates.find(entry => entry.id === preview.id);
        if (!candidate) return { ok: false, reason: '该候选已离开本次招募名册。' };

        // 1) 弟子上限：由宗门等级决定
        const discipleCap = SectLevelDiscipleCap[state.sectLevel];
        if (discipleCap !== null && state.disciples.length >= discipleCap) {
          return { ok: false, reason: `宗门弟子已达上限（${discipleCap} 人），请晋升宗门等级或遣散弟子。` };
        }

        // 2) 招收费用：按候选主天赋定价，天赋越高越贵
        const hireCost = calculateRecruitCost(candidate);
        if (state.spiritStones < hireCost) {
          return { ok: false, reason: `灵石不足（招收该弟子需 ${hireCost} 灵石）` };
        }

        const newDisciple: Disciple = { ...candidate, name: name?.trim() || candidate.name, id: `character:${candidate.id}` };

        // 师承关系
        const potentialMasters = state.disciples.filter(
          d => d.id !== newDisciple.id && RealmOrder.indexOf(d.realm) > RealmOrder.indexOf(newDisciple.realm),
        );
        if (potentialMasters.length > 0) {
          const master = potentialMasters[randomInt(0, potentialMasters.length - 1)];
          newDisciple.masterId = master.id;
        }
        // 好友（排除师傅，按 ID 排除，重名不误伤）
        const potentialFriends = state.disciples.filter(
          d => d.id !== newDisciple.id && d.id !== newDisciple.masterId,
        );
        if (potentialFriends.length > 0) {
          const friendCount = Math.min(randomInt(1, 2), potentialFriends.length);
          const shuffled = [...potentialFriends].sort(() => Math.random() - 0.5);
          newDisciple.friendIds = shuffled.slice(0, friendCount).map(d => d.id);
        }

        let currentBuildings = state.buildings;
        // 只能把新弟子派进「启用中且还有空位」的杂役堂：停用/满员的堂口不能接人
        const servantHall = currentBuildings.find(
          b => b.type === 'servant_hall' && b.status === 'active' && b.assignedDisciples.length < buildingCapacity(b),
        );
        if (servantHall) {
          currentBuildings = currentBuildings.map(b =>
            b.id === servantHall.id
              ? { ...b, assignedDisciples: [...b.assignedDisciples, newDisciple.id] }
              : b
          );
          newDisciple.assignedBuilding = servantHall.id;
        } else {
          // 没有可用杂役堂时保持未分配岗位，等月结重排或玩家手动安排
          newDisciple.assignedBuilding = null;
        }
        // 3) 床位：杂役也要睡外门通铺，没有空床位就不能再招人
        const { buildingId: bedBuildingId, newBuildings } = autoAssignResidence(newDisciple, currentBuildings);
        if (!bedBuildingId) {
          return { ok: false, reason: '外门居所已满，无法安置新弟子，请先升级或扩建外门居所。' };
        }
        const accepted = useReformStore.getState().nameCandidate(candidate.id, newDisciple.name, state.year, newDisciple.hiddenTalents);
        if (!accepted.ok) return accepted;
        // 后续招募的弟子立刻以弟子账权威投影进政务账：四项天赋统一口径、政治画像、
        // 境界阶段、师承好友一次到位。修复了旧路径「灵韵塞悟性、丢工巧/画像/师承、
        // 把阶段洗成 early 再反覆盖弟子账」的断桥。人口守恒仍由 nameCandidate 负责。
        useReformStore.getState().syncFromDisciples([...state.disciples, newDisciple], state.year);

        const joinNotif = createNotification(
          'success', '新弟子加入',
          `${newDisciple.name} 以 ${hireCost} 灵石拜入山门，从杂役做起。`,
          { year: state.year, month: state.month },
        );
        set(state => ({
          // 师承双向登记：与 autoAssignMasters 同口径，师傅的 apprenticeIds 不能漏记这名亲传弟子
          disciples: [
            ...state.disciples.map(d => (newDisciple.masterId && d.id === newDisciple.masterId
              ? { ...d, apprenticeIds: [...new Set([...(d.apprenticeIds || []), newDisciple.id])] }
              : d)),
            newDisciple,
          ],
          buildings: newBuildings,
          spiritStones: state.spiritStones - hireCost,
          recruitCandidates: state.recruitCandidates.filter(c => c.id !== candidate.id),
          monthlyTaskCounters: incCounter(state.monthlyTaskCounters, 'monthlyRecruit'),
          notifications: [joinNotif, ...state.notifications].slice(0, 50),
        }));
        return { ok: true };
      },

      // 清空招收候选
      clearRecruitCandidates: () => {
        for (const preview of get().recruitCandidates) {
          const reform = useReformStore.getState();
          const candidate = reform.roster.candidates[preview.id];
          if (candidate?.status === 'observing' || candidate?.status === 'focused') reform.returnCandidate(preview.id);
        }
        set({ recruitCandidates: [] });
      },
      
      getDiscipleById: (id: string) => {
        return get().disciples.find(d => d.id === id);
      },
      
      getBuildingById: (id: string) => {
        return get().buildings.find(b => b.id === id);
      },

      buildBuilding: (): boolean => {
        // 建造入口已统一到「空间」地图：放置设施时同步创建建筑。
        // 保留该接口只为兼容旧调用点，不再直接往 buildings 里塞建筑，避免出现第二套建造体系。
        const state = get();
        set({
          notifications: [
            createNotification(
              'info', '建造入口已统一',
              '请到「空间」面板在地图上选址建造，设施落成时会同步登记为宗门建筑。',
              { year: state.year, month: state.month },
            ),
            ...state.notifications,
          ].slice(0, 50),
        });
        return false;
      },

      enshrineDisciple: (fallenId: string): boolean => {
        const state = get();
        const hall = state.buildings.find(b => b.type === 'enshrinement_hall');
        if (!hall || hall.status !== 'active') return false;
        const fallen = state.fallenDisciples.find(f => f.id === fallenId);
        if (!fallen) return false;
        const enshrinedCount = state.fallenDisciples.filter(f => f.enshrined).length;
        const check = canEnshrine(fallen, hall.level, enshrinedCount);
        if (!check.ok) return false;

        set(prev => ({
          fallenDisciples: prev.fallenDisciples.map(f =>
            f.id === fallenId ? { ...f, enshrined: true } : f,
          ),
          notifications: [
            createNotification(
              'success', '英灵入祠',
              `${fallen.name}（${DiscipleStatusNames[fallen.status]}·${RealmNames[fallen.realm]}）已供奉于英灵祠，英灵庇佑宗门。`,
              { year: prev.year, month: prev.month },
            ),
            ...prev.notifications,
          ].slice(0, 50),
        }));
        return true;
      },

      unenshrineDisciple: (fallenId: string): boolean => {
        const state = get();
        const fallen = state.fallenDisciples.find(f => f.id === fallenId);
        if (!fallen || !fallen.enshrined) return false;

        set(prev => ({
          fallenDisciples: prev.fallenDisciples.map(f =>
            f.id === fallenId ? { ...f, enshrined: false } : f,
          ),
          notifications: [
            createNotification(
              'info', '英灵移出',
              `${fallen.name} 的英灵牌位已从英灵祠移出。`,
              { year: prev.year, month: prev.month },
            ),
            ...prev.notifications,
          ].slice(0, 50),
        }));
        return true;
      },

      updatePromotionRules: (rules: Partial<PromotionRules>) => {
        set(state => ({
          promotionRules: {
            ...state.promotionRules,
            ...rules,
          },
        }));
      },
      
      learnBook: (discipleId: string, bookId: string): boolean => {
        const state = get();
        
        const book = state.libraryBooks.find(b => b.id === bookId);
        if (!book) return false;
        
        const disciple = state.disciples.find(d => d.id === discipleId);
        if (!disciple) return false;
        
        // 与 LibraryPanel 共用同一资格与自动替换判定（契约 7.1 / 新 Bug #3）
        const cost = state.libraryCosts[book.tier];
        const availability = getLearnBookAvailability(disciple, book, cost);
        if (!availability.ok) return false;
        const autoForget = availability.autoForget ?? null;

        // 开始学习
        const newBalance = disciple.contributionPoints - cost;
        const updatedDisciples = state.disciples.map(d => {
          if (d.id !== discipleId) return d;
          const changed: Disciple = {
            ...d,
            contributionPoints: newBalance,
            learningBook: {
              bookId: book.id,
              name: book.name,
              type: book.type,
              tier: book.tier,
              attribute: book.attribute,
              cultivationBonus: book.cultivationBonus,
              combatBonus: book.combatBonus,
              progress: 0,
              totalDays: book.learnDays,
              isLearned: false,
            },
            isLearningSecret: true,
          };
          // 自动 forget 低级
          if (autoForget) {
            if (autoForget.bookType === 'technique') {
              changed.learnedTechnique = null;
            } else {
              changed.learnedBattles = d.learnedBattles.filter(b => b.bookId !== autoForget!.bookId);
            }
          }
          return changed;
        });

        // 藏经阁学习秘籍扣贡献流水
        const currentDate = { year: state.year, month: state.month };
        const logEntry: ContributionLog = {
          id: newId('contribution'),
          discipleId,
          date: currentDate,
          type: 'learn_secret',
          amount: -cost,
          balance: newBalance,
          description: `藏经阁学习「${book.name}」，扣除 ${cost} 贡献`,
        };

        set({
          disciples: updatedDisciples,
          contributionLogs: [logEntry, ...state.contributionLogs].slice(0, 5000),
        });
        return true;
      },
      
      forgetBook: (discipleId: string, bookType: 'technique' | 'battle', bookId: string): boolean => {
        const state = get();
        const disciple = state.disciples.find(d => d.id === discipleId);
        if (!disciple) return false;
        
        const updatedDisciples = state.disciples.map(d => {
          if (d.id !== discipleId) return d;
          
          if (bookType === 'technique' && d.learnedTechnique?.bookId === bookId) {
            return {
              ...d,
              learnedTechnique: null,
            };
          }
          
          if (bookType === 'battle') {
            return {
              ...d,
              learnedBattles: d.learnedBattles.filter(b => b.bookId !== bookId),
            };
          }
          
          return d;
        });
        
        set({ disciples: updatedDisciples });
        return true;
      },
      
      buyRandomBook: (tier: BookTier): BookConfig | null => {
        const state = get();
        const price = getBookPrice(tier);
        
        if (state.spiritStones < price) return null;
        
        const newBook = generateRandomBook(tier, Math.random() < 0.4 ? 'technique' : 'battle');
        
        set({
          spiritStones: state.spiritStones - price,
          libraryBooks: [...state.libraryBooks, newBook],
        });
        
        return newBook;
      },
      
      setLibraryCost: (tier: BookTier, cost: number) => {
        const state = get();
        set({
          libraryCosts: {
            ...state.libraryCosts,
            [tier]: Math.max(0, cost),
          },
        });
      },

      // ===== 藏经阁推演：手动开始/取消推演 =====
      startDeducingBook: (discipleId: string, type: BookType, tierOverride?: BookTier) => {
        const state = get();
        const disciple = state.disciples.find(d => d.id === discipleId);
        if (!disciple) return { success: false, reason: '弟子不存在' };
        // 必须是藏经阁分配弟子（或长老/核心在藏经阁）
        const assigned = state.buildings.find(
          b => b.type === 'secret_library' && b.status === 'active' && b.assignedDisciples.includes(discipleId),
        );
        const library = assigned ?? state.buildings.find(b => b.type === 'secret_library' && b.status === 'active');
        if (!library) return { success: false, reason: '藏经阁尚未启用' };
        if (!assigned && disciple.status !== 'elder' && disciple.status !== 'core') {
          return { success: false, reason: '弟子未分配至藏经阁，无法进行推演' };
        }
        if (disciple.learningBook) return { success: false, reason: '正在学习秘籍，请等学成后再推演' };
        if (disciple.deducingBook) return { success: false, reason: `当前正在推演《${disciple.deducingBook.name}》` };
        const realmIdx = RealmOrder.indexOf(disciple.realm);
        if (realmIdx < RealmOrder.indexOf('qi')) return { success: false, reason: '凡人无法推演秘籍' };
        const tier = tierOverride ?? getMaxDeduceTier(disciple.realm, library.level);
        const tiers: BookTier[] = ['qi', 'foundation', 'golden', 'nascent'];
        const libraryMaxTier = tiers[Math.min(Math.max(1, library.level) - 1, 3)];
        if (tiers.indexOf(tier) > tiers.indexOf(libraryMaxTier)) {
          return { success: false, reason: `藏经阁仅 ${library.level} 级，最高可推演 ${BookTierNames[libraryMaxTier]}` };
        }
        const deducing = createDeducingBook(disciple, type, tier, library.level);
        set({
          disciples: state.disciples.map(d =>
            d.id === discipleId ? { ...d, deducingBook: deducing } : d,
          ),
        });
        return { success: true, reason: `已开启推演《${deducing.name}》` };
      },

      cancelDeducingBook: (discipleId: string): boolean => {
        const state = get();
        const disciple = state.disciples.find(d => d.id === discipleId);
        if (!disciple || !disciple.deducingBook) return false;
        set({
          disciples: state.disciples.map(d =>
            d.id === discipleId ? { ...d, deducingBook: null } : d,
          ),
        });
        return true;
      },
      
      buyCaveMansion: (elderId: string): boolean => {
        const state = get();
        const elder = state.disciples.find(d => d.id === elderId);
        if (!elder || elder.status !== 'elder') return false;

        // 长老不能同时拥有多处洞府居住权
        const alreadyInCave = state.buildings.some(b =>
          b.type === 'cave_mansion' && b.assignedDisciples.includes(elderId)
        );
        if (alreadyInCave) return false;

        const caveConfig = BUILDING_CONFIGS['cave_mansion'];
        const existingCave = state.buildings.find(b => b.type === 'cave_mansion');
        if (existingCave && existingCave.status !== 'active') {
          set(s => ({
            notifications: [
              createNotification('warning', '洞府已封', '洞府当前处于停运状态，请先在地图上重新启用再安排入住。', { year: s.year, month: s.month }),
              ...s.notifications,
            ].slice(0, 50),
          }));
          return false;
        }
        let caveBuilding = existingCave;
        const contributionCost = 1000;

        if (!caveBuilding) {
          // 首次开洞府：必须走唯一建造入口，否则会出现「建筑有了、地图上没有」的幽灵建筑，
          // 并且反过来把地图上的洞府建造挡住。
          if (!caveConfig.buildCost) return false;
          if (state.spiritStones < caveConfig.buildCost.spiritStones) return false;
          if (elder.contributionPoints < contributionCost) return false;
          const plots = recommendPlots(state.sectSpace ?? createEmptySectSpace(), 'cave_mansion', 1)[0];
          if (!plots) {
            set(s => ({
              notifications: [
                createNotification('warning', '无处开府', '宗门已无合适地块可供开凿洞府，请先在地图上腾出灵脉地块。', { year: s.year, month: s.month }),
                ...s.notifications,
              ].slice(0, 50),
            }));
            return false;
          }
          const placed = get().placeSectFacility({
            facilityId: `cave:${elderId}`,
            blueprintId: 'cave_mansion',
            plotIds: plots,
          });
          if (!placed.ok) return false;
          caveBuilding = get().buildings.find(b => b.type === 'cave_mansion');
          if (!caveBuilding) return false;
        } else if (caveBuilding.assignedDisciples.length >= buildingCapacity(caveBuilding)) {
          // 洞府已满，不能直接入住，需通过挑战获取
          return false;
        }

        // 入住洞府统一收取仪式贡献：无论是首次开府还是后来入住，规则只保留一条。
        const contributionCostTotal = contributionCost;
        if (elder.contributionPoints < contributionCostTotal) return false;
        const newBalance = Math.max(0, elder.contributionPoints - contributionCostTotal);
        const newDisciples = state.disciples.map(d =>
          d.id === elderId ? { ...d, contributionPoints: newBalance } : d
        );
        const currentDate = { year: state.year, month: state.month };
        const logEntry: ContributionLog = {
          id: newId('contribution'),
          discipleId: elderId,
          date: currentDate,
          type: 'deduct',
          amount: -contributionCostTotal,
          balance: newBalance,
          description: caveBuilding.assignedDisciples.length === 0
            ? `开凿洞府并入住，扣除 ${contributionCostTotal} 贡献`
            : `入住洞府，扣除 ${contributionCostTotal} 贡献`,
        };

        set(s => ({
          buildings: s.buildings.map(b => {
            if (b.id === caveBuilding!.id) {
              return {
                ...b,
                assignedDisciples: b.assignedDisciples.includes(elderId)
                  ? b.assignedDisciples
                  : [...b.assignedDisciples, elderId],
                // 洞府的 managerId 由第一位入住长老担任；若已有则保留
                managerId: b.managerId ?? elderId,
              };
            }
            // 一人一床：入住洞府必须同时退出原居所，否则会在两处各占一个床位
            if (RESIDENCE_TYPES_WITH_CAVE.includes(b.type) && b.assignedDisciples.includes(elderId)) {
              return { ...b, assignedDisciples: b.assignedDisciples.filter(id => id !== elderId) };
            }
            return b;
          }),
          disciples: newDisciples,
          contributionLogs: [logEntry, ...s.contributionLogs].slice(0, 5000),
        }));

        return true;
      },

      // 洞府挑战：挑战方必须是长老且未住在洞府；被挑战方必须是洞府居住长老；胜者保留/获得洞府居住权
      challengeCaveMansion: (challengerId: string, defenderId: string): {
        success: boolean; reason?: string; winnerId?: string; loserId?: string;
      } => {
        const state = get();
        const challenger = state.disciples.find(d => d.id === challengerId);
        const defender = state.disciples.find(d => d.id === defenderId);
        if (!challenger || !defender) return { success: false, reason: '弟子不存在' };
        if (challenger.status !== 'elder') return { success: false, reason: '仅长老可挑战洞府' };
        if (defender.status !== 'elder') return { success: false, reason: '被挑战者必须为长老' };

        const cave = state.buildings.find(b => b.type === 'cave_mansion' && b.status === 'active');
        if (!cave) return { success: false, reason: '当前无活跃洞府' };
        if (!cave.assignedDisciples.includes(defenderId)) {
          return { success: false, reason: '被挑战长老未居住在洞府' };
        }
        if (cave.assignedDisciples.includes(challengerId)) {
          return { success: false, reason: '挑战方已居住在洞府' };
        }

        // 贡献门槛：1000 贡献
        const contributionCost = 1000;
        if (challenger.contributionPoints < contributionCost) {
          return { success: false, reason: `挑战需消耗 ${contributionCost} 贡献，当前不足` };
        }

        // 计算双方战力
        const cPower = calculateDiscipleCombatPower(challenger);
        const dPower = calculateDiscipleCombatPower(defender);

        // 胜率：战力越高胜率越高，但仍存在低战力翻盘的可能性（+/-20% 随机浮动）
        const baseWinRate = cPower / (cPower + dPower);
        const winRate = Math.min(0.95, Math.max(0.05, baseWinRate + (Math.random() - 0.5) * 0.4));
        const challengerWins = Math.random() < winRate;

        const winner = challengerWins ? challenger : defender;
        const loser = challengerWins ? defender : challenger;

        // 更新洞府内的居住者：胜者入住，败者移出
        let newBuildings = state.buildings.map(b => {
          if (b.id !== cave.id) {
            // 一人一床：胜者入住洞府时退出原居所
            if (RESIDENCE_TYPES_WITH_CAVE.includes(b.type) && b.assignedDisciples.includes(winner.id)) {
              return { ...b, assignedDisciples: b.assignedDisciples.filter(id => id !== winner.id) };
            }
            return b;
          }
          const filtered = b.assignedDisciples.filter(id => id !== loser.id);
          if (!filtered.includes(winner.id)) filtered.push(winner.id);
          return {
            ...b,
            assignedDisciples: filtered,
            managerId: b.managerId === loser.id ? winner.id : b.managerId,
          };
        });

        // 败者被移出洞府后，若仍为长老，则尝试重新分配居所（可能被降到核心居所）
        const loserObj = state.disciples.find(d => d.id === loser.id);
        if (loserObj && loserObj.status === 'elder') {
          const reassigned = autoAssignResidence({ ...loserObj, status: 'elder' }, newBuildings);
          newBuildings = reassigned.newBuildings;
        }

        // 扣除挑战方贡献
        const newChallengerBalance = challenger.contributionPoints - contributionCost;
        const newDisciples = state.disciples.map(d => {
          if (d.id === challengerId) return { ...d, contributionPoints: newChallengerBalance };
          return d;
        });

        const currentDate = { year: state.year, month: state.month };
        const challengerLog: ContributionLog = {
          id: newId('contribution'),
          discipleId: challengerId,
          date: currentDate,
          type: 'deduct',
          amount: -contributionCost,
          balance: newChallengerBalance,
          description: `挑战「${defender.name}」争夺洞府居住权`,
        };

        // 通知胜负
        const title = challengerWins ? '洞府挑战胜利' : '洞府挑战失败';
        const content = challengerWins
          ? `长老「${challenger.name}」战胜「${defender.name}」，夺得了洞府居住权！`
          : `长老「${challenger.name}」挑战「${defender.name}」失败，未能夺得洞府居住权。`;

        set({
          buildings: newBuildings,
          disciples: newDisciples,
          contributionLogs: [challengerLog, ...state.contributionLogs].slice(0, 5000),
          notifications: [
            createNotification('info', title, content, currentDate),
            ...state.notifications,
          ],
        });

        return { success: true, winnerId: winner.id, loserId: loser.id };
      },

      challengeSkyscraperTower: (discipleId: string): {
        success: boolean; reason?: string; ascended?: boolean;
      } => {
        const state = get();

        const tower = state.buildings.find(b => b.type === 'skyscraper_tower' && b.status === 'active');
        if (!tower) return { success: false, reason: '宗门内无通天塔' };

        const disciple = state.disciples.find(d => d.id === discipleId);
        if (!disciple) return { success: false, reason: '弟子不存在' };

        const cPower = calculateDiscipleCombatPower(disciple);
        if (cPower < SKYSCRAPER_TOWER_COMBAT_POWER) {
          return { success: false, reason: `战力不足（${cPower}/${SKYSCRAPER_TOWER_COMBAT_POWER}）` };
        }

        // 胜率：弟子战力 vs 通天塔战力，±10% 随机浮动；O04「举宗护法」气运期内额外 +15%
        const towerPower = SKYSCRAPER_TOWER_COMBAT_POWER;
        const baseWinRate = cPower / (cPower + towerPower);
        const ascensionBuffActive = isEventFlagActive(state.eventFlags, 'ascension_buff', state.year, state.month);
        const flagBonus = ascensionBuffActive ? ASCENSION_BUFF_WIN_RATE_BONUS : 0;
        const winRate = Math.min(0.95, Math.max(0.05, baseWinRate + flagBonus + (Math.random() - 0.5) * 0.2));
        const challengerWins = Math.random() < winRate;
        const buffNote = ascensionBuffActive
          ? `（飞升护法气运 +${Math.round(ASCENSION_BUFF_WIN_RATE_BONUS * 100)}%）`
          : '';

        const currentDate = { year: state.year, month: state.month };

        if (challengerWins) {
          // 飞升：弟子离开宗门，留下宗门遗泽（统一离场管线清理关系/试炼/遭遇并回收行囊）
          const ascPlan = planDiscipleDepartures({ ...state, inventories: pickDepartureInventories(state) }, [discipleId], { reclaimInventory: true });
          const ascInv = ascPlan.inventories!;
          useReformStore.setState(rs => ({
            organization: planReformDepartures(rs.organization, [{ id: discipleId, status: 'ascended' as const }], currentDate),
          }));
          useReformStore.getState().syncFromDisciples(ascPlan.disciples, state.year);

          set({
            buildings: ascPlan.buildings,
            disciples: ascPlan.disciples,
            gameWon: true,
            spiritStones: state.spiritStones + SKYSCRAPER_ASCENSION_STONES,
            pillInventory: ascInv.pillInventory,
            artifactInventory: ascInv.artifactInventory,
            talismanInventory: ascInv.talismanInventory,
            beastInventory: ascInv.beastInventory,
            specialMaterials: ascInv.specialMaterials,
            herbInventory: ascInv.herbInventory,
            ironInventory: ascInv.ironInventory,
            paperInventory: ascInv.paperInventory,
            followedDiscipleIds: ascPlan.followedDiscipleIds,
            trials: ascPlan.trials,
            pendingEncounters: ascPlan.pendingEncounters,
            wishes: ascPlan.wishes,
            entrustments: ascPlan.entrustments,
            sectHistory: [{ id: `ascension-${discipleId}`, type: 'ascension' as const, date: currentDate,
              title: `${disciple.name} 白日飞升`, description: `为后辈留下 ${SKYSCRAPER_ASCENSION_STONES} 灵石，随身装备与行囊收归宗门库房。` }, ...state.sectHistory].slice(0, 200),
            victoryInfo: { discipleName: disciple.name, year: currentDate.year, month: currentDate.month },
            notifications: [
              createNotification('success', '飞升仙界', `${disciple.name} 战胜通天塔${buffNote}，白日飞升，踏足仙界！为宗门留下 ${SKYSCRAPER_ASCENSION_STONES} 灵石。`, currentDate),
              ...state.notifications,
            ].slice(0, 50),
          });
          return { success: true, ascended: true };
        } else {
          // 渡劫失败：修为受损，境界跌落一级
          const realmIdx = RealmOrder.indexOf(disciple.realm);
          const newRealm = realmIdx > 0 ? RealmOrder[realmIdx - 1] : disciple.realm;
          const newDisciples = state.disciples.map(d =>
            d.id === discipleId
              ? { ...d, realm: newRealm, realmStage: 'late' as const, realmProgress: 0 }
              : d
          );
          set({
            disciples: newDisciples,
            notifications: [
              createNotification('danger', '渡劫失败', `${disciple.name} 挑战通天塔失败${buffNote}，修为受损，境界跌落至${RealmNames[newRealm]}。`, currentDate),
              ...state.notifications,
            ].slice(0, 50),
          });
          return { success: true, ascended: false };
        }
      },

      canPromoteSect: () => {
        const state = get();
        const currentIndex = SectLevelOrder.indexOf(state.sectLevel);
        
        // 已经是最高等级
        if (currentIndex >= SectLevelOrder.length - 1) {
          return { canPromote: false, nextLevel: null, reasons: ['已达最高等级'] };
        }
        
        const nextLevel = SectLevelOrder[currentIndex + 1];
        const req = SectLevelRequirementsMap[nextLevel];
        const reasons: string[] = [];
        
        // 声望检查
        if (state.reputation < req.reputation) {
          reasons.push(`声望不足（${Math.floor(state.reputation)}/${req.reputation}）`);
        }
        
        // 灵石检查
        if (state.spiritStones < req.spiritStones) {
          reasons.push(`灵石不足（${Math.floor(state.spiritStones)}/${req.spiritStones}）`);
        }
        
        // 弟子数量检查
        if (req.discipleCount && state.disciples.length < req.discipleCount) {
          reasons.push(`弟子数量不足（${state.disciples.length}/${req.discipleCount}）`);
        }
        
        // Lv2建筑数量检查
        if (req.level2Buildings) {
          const lv2Count = state.buildings.filter(b => b.level >= 2 && b.status === 'active').length;
          if (lv2Count < req.level2Buildings) {
            reasons.push(`Lv2建筑不足（${lv2Count}/${req.level2Buildings}）`);
          }
        }
        
        // Lv3建筑数量检查
        if (req.level3Buildings) {
          const lv3Count = state.buildings.filter(b => b.level >= 3 && b.status === 'active').length;
          if (lv3Count < req.level3Buildings) {
            reasons.push(`Lv3建筑不足（${lv3Count}/${req.level3Buildings}）`);
          }
        }
        
        // 全部建筑Lv2检查
        if (req.allLevel2) {
          const activeBuildings = state.buildings.filter(b => b.status === 'active');
          const allLv2 = activeBuildings.every(b => b.level >= 2);
          if (!allLv2) {
            reasons.push('所有建筑需达到 2 级以上');
          }
        }
        
        const tradition = getTraditionRequirement(nextLevel, state);
        if (tradition && tradition.current < tradition.required) reasons.push(tradition.label);

        // 长老数量检查
        if (req.elderCount) {
          const elderCount = state.disciples.filter(d => d.status === 'elder').length;
          if (elderCount < req.elderCount) {
            reasons.push(`长老数量不足（${elderCount}/${req.elderCount}）`);
          }
        }
        
        // 晋升消耗检查
        if (state.spiritStones < req.promotionCost) {
          reasons.push(`晋升消耗不足（${Math.floor(state.spiritStones)}/${req.promotionCost}灵石）`);
        }

        return {
          canPromote: reasons.length === 0,
          nextLevel,
          reasons,
        };
      },
      
      promoteSect: (): boolean => {
        const state = get();
        const { canPromote, nextLevel } = state.canPromoteSect();
        
        if (!canPromote || !nextLevel) return false;
        
        const req = SectLevelRequirementsMap[nextLevel];
        
        // 扣除晋升消耗（灵石）
        const newSpiritStones = state.spiritStones - req.promotionCost;
        
        // 创建通知
        const currentDate = { year: state.year, month: state.month };
        const promotionNotification = createNotification(
          'success',
          '宗门晋升',
          `恭喜！宗门已晋升为「${SectLevelNames[nextLevel]}」，解锁了更多内容！`,
          currentDate
        );

        // 首次晋升时提示选择流派
        let schoolNotification: Notification | null = null;
        if (!state.sectSchool) {
          schoolNotification = createNotification(
            'info',
            '选择宗门流派',
            '宗门已晋升，可在宗务面板选择宗门流派（剑修/丹修/阵修/器修/均衡），获得流派专属加成！',
            currentDate,
          );
        }

        const historyEntry: SectHistoryEntry = {
          id: newId('history'),
          date: currentDate,
          type: 'sect_promote',
          title: '宗门晋升',
          description: `宗门由「${SectLevelNames[state.sectLevel]}」晋升为「${SectLevelNames[nextLevel]}」，消耗 ${req.promotionCost} 灵石。`,
        };

        set({
          sectLevel: nextLevel,
          spiritStones: newSpiritStones,
          notifications: [
            ...(schoolNotification ? [schoolNotification] : []),
            promotionNotification,
            ...state.notifications,
          ].slice(0, 50),
          sectHistory: [historyEntry, ...state.sectHistory].slice(0, 200),
        });
        
        return true;
      },

      toggleFollowDisciple: (discipleId: string) => {
        const state = get();
        const exists = state.followedDiscipleIds.includes(discipleId);
        const newList = exists
          ? state.followedDiscipleIds.filter(id => id !== discipleId)
          : [...state.followedDiscipleIds, discipleId];
        set({ followedDiscipleIds: newList });
      },

      // 任命核心弟子为长老：校验境界/贡献，转 status，从工作建筑移除并重分居所；扣除贡献并写流水
      appointElder: (discipleId: string) => {
        const state = get();
        const disciple = state.disciples.find(d => d.id === discipleId);
        if (!disciple) return { success: false, reason: '弟子不存在' };
        if (disciple.status !== 'core') return { success: false, reason: '仅核心弟子可任命为长老' };
        const rule = state.promotionRules.coreToElder;
        if (RealmOrder.indexOf(disciple.realm) < RealmOrder.indexOf(rule.minRealm)) {
          return { success: false, reason: `境界需达到${RealmNames[rule.minRealm]}` };
        }
        if (disciple.contributionPoints < rule.minContribution) {
          return { success: false, reason: `贡献点需达到${rule.minContribution}` };
        }
        const cost = rule.minContribution;
        const newBalance = disciple.contributionPoints - cost;

        // 从工作建筑移除（长老不再参与生产/管理）：同时解除被指向堂口的堂主锁定，
        // 否则 managerId 置空后 managerLocked 仍为 true，自动任命堂主会永远跳过该堂。
        let newBuildings: Building[] = state.buildings.map(b => {
          const isManager = b.managerId === discipleId;
          return {
            ...b,
            assignedDisciples: b.assignedDisciples.filter(id => id !== discipleId),
            managerId: isManager ? null : b.managerId,
            managerLocked: isManager ? false : b.managerLocked,
          };
        });
        // 重分居所（长老→核心居所/洞府，autoAssignResidence 会按身份映射并移除原居所床位）
        const residenceResult = autoAssignResidence({ ...disciple, status: 'elder' }, newBuildings);
        newBuildings = residenceResult.newBuildings;

        // 构造贡献值流水：晋升长老扣除
        const currentDate = { year: state.year, month: state.month };
        const logEntry: ContributionLog = {
          id: newId('contribution'),
          discipleId,
          date: currentDate,
          type: 'promotion',
          amount: -cost,
          balance: newBalance,
          description: `手动任命长老，扣除 ${cost} 贡献`,
        };

        set({
          disciples: state.disciples.map(d =>
            d.id === discipleId
              ? {
                  ...d,
                  status: 'elder' as DiscipleStatus,
                  contributionPoints: newBalance,
                  // 长老不再占岗位；保留残余 assignedBuilding 会让界面显示「仍在该堂任职」
                  assignedBuilding: null,
                  managingBuilding: null,
                }
              : d
          ),
          buildings: newBuildings,
          contributionLogs: [logEntry, ...state.contributionLogs].slice(0, 5000),
        });
        return { success: true };
      },

      // 卸任长老：长老降为核心弟子，好感度-30，从管理建筑移除
      resignElder: (discipleId: string) => {
        const state = get();
        const disciple = state.disciples.find(d => d.id === discipleId);
        if (!disciple) return { success: false, reason: '弟子不存在' };
        if (disciple.status !== 'elder') return { success: false, reason: '仅长老可卸任' };

        // 从管理建筑移除并解除锁定（managerId 置空但 managerLocked 仍为 true 会让该堂口
        // 永远被自动任命跳过，且弟子 managingBuilding 残留指向已不再管理的堂口）
        let newBuildings: Building[] = state.buildings.map(b => {
          const isManager = b.managerId === discipleId;
          return {
            ...b,
            managerId: isManager ? null : b.managerId,
            managerLocked: isManager ? false : b.managerLocked,
          };
        });

        // 满意度-30
        const newSatisfaction = Math.max(0, Math.min(100, (disciple.satisfaction ?? 80) - 30));
        const resigned: Disciple = {
          ...disciple,
          status: 'core',
          satisfaction: newSatisfaction,
          assignedBuilding: null,
          managingBuilding: null,
        };
        // 卸任后按核心弟子重排居所：不再占着长老洞府/长老居所的床位（与 appointElder 对称）
        newBuildings = autoAssignResidence(resigned, newBuildings).newBuildings;

        set({
          disciples: state.disciples.map(d =>
            d.id === discipleId
              ? {
                  ...d,
                  status: 'core' as DiscipleStatus,
                  satisfaction: newSatisfaction,
                  assignedBuilding: null,
                  managingBuilding: null,
                }
              : d
          ),
          buildings: newBuildings,
        });
        return { success: true };
      },

      setAutoAppointElder: (enabled: boolean) => {
        set({ autoAppointElder: enabled });
      },

      setBreakthroughHold: (id, hold) => set(state => ({
        disciples: state.disciples.map(d => d.id === id ? { ...d, holdBreakthrough: hold } : d),
      })),
      setDiscipleAutoDeduce: (discipleId: string, disable: boolean) => {
        const state = get();
        set({
          disciples: state.disciples.map(d =>
            d.id === discipleId ? { ...d, disableAutoDeduce: disable } : d
          ),
        });
      },

      updateSectTournamentFreqConfig: (frequency, partial) => {
        const state = get();
        const freqConfig = { ...state.sectTournamentConfig[frequency], ...partial };
        set({
          sectTournamentConfig: {
            ...state.sectTournamentConfig,
            [frequency]: freqConfig,
          },
        });
      },

      updateInterSectTournamentFreqConfig: (frequency, partial) => {
        const state = get();
        const freqConfig = { ...state.interSectTournamentConfig[frequency], ...partial };
        set({
          interSectTournamentConfig: {
            ...state.interSectTournamentConfig,
            [frequency]: freqConfig,
          },
        });
      },

      triggerSectTournament: (frequency) => {
        const state = get();
        const freqConfig = state.sectTournamentConfig[frequency];
        // 手动举办不受月份限制，只服从冷却
        if (!canManuallyHoldTournament(frequency, freqConfig, state.year, state.lastSectTournamentYears[frequency])) {
          return null;
        }
        // 该分组没有可参赛弟子时不办，避免产生空战报
        if (!state.disciples.some(d => d.age >= ADULT_AGE && discipleMatchesDivision(d, freqConfig.division))) {
          return null;
        }
        const result = runTournament({
          scope: 'sect',
          frequency,
          config: freqConfig,
          disciples: state.disciples,
          otherSects: state.worldState?.sects ?? [],
          date: { year: state.year, month: state.month },
        });

        const { newSpiritStones, newReputation, newPillInventory, newTalismanInventory, newArtifactInventory, newDisciples, contributionChanges, payout } =
          applyTournamentRewards(state, result, freqConfig);
        result.payout = payout;

        // 构造贡献值流水记录
        const currentDate = { year: state.year, month: state.month };
        const newLogs: ContributionLog[] = contributionChanges.map(c => ({
          id: newId('contribution'), discipleId: c.discipleId, date: currentDate,
          type: 'tournament', amount: c.amount, balance: c.balance, description: c.description,
        }));

        const freqName = frequency === 'yearly' ? '年度' : frequency === 'every5years' ? '五年' : '十年';
        const notif = createNotification(
          result.ourRank > 0 ? 'success' : 'info',
          `山门${freqName}大比`,
          result.ourRank === 1
            ? `${result.ourChampionName} 夺得山门${freqName}大比冠军！${result.rewardSummary.join('、')}`
            : result.ourRank > 0
              ? `山门${freqName}大比结束，本宗弟子获得第${result.ourRank}名。${result.rewardSummary.join('、')}`
              : `山门${freqName}大比结束，本宗弟子未入三甲。`,
          { year: state.year, month: state.month },
        );

        set({
          taskCounters: result.ourRank > 0 && result.ourRank <= 3 ? incCounter(state.taskCounters, 'tournamentTop3') : state.taskCounters,
          lastSectTournamentResults: {
            ...state.lastSectTournamentResults,
            [frequency]: result,
          },
          lastSectTournamentYears: {
            ...state.lastSectTournamentYears,
            [frequency]: state.year,
          },
          spiritStones: newSpiritStones,
          reputation: newReputation,
          pillInventory: newPillInventory,
          talismanInventory: newTalismanInventory,
          artifactInventory: newArtifactInventory,
          disciples: newDisciples,
          notifications: [notif, ...state.notifications].slice(0, 50),
          contributionLogs: [...newLogs, ...state.contributionLogs].slice(0, 5000),
          tournamentHistory: [
            {
              id: newId('tournament'), date: currentDate, scope: 'sect' as const, frequency,
              divisionName: getDivisionName(result.division), ourRank: result.ourRank,
              champion: result.topThree[0]?.name ?? '无', championSect: result.topThree[0]?.sectName ?? '—',
              ourChampionName: result.ourChampionName, rewardSummary: result.rewardSummary,
            },
            ...(state.tournamentHistory ?? []),
          ].slice(0, 50),
        });
        return result;
      },

      triggerInterSectTournament: (frequency) => {
        const state = get();
        const freqConfig = state.interSectTournamentConfig[frequency];
        // 手动举办不受月份限制，只服从冷却
        if (!canManuallyHoldTournament(frequency, freqConfig, state.year, state.lastInterSectTournamentYears[frequency])) {
          return null;
        }
        // 没有天下宗门就没有对手，不能办宗门大比
        const world = normalizeWorldState(state.worldState);
        const sects = world.sects ?? [];
        if (sects.length === 0) return null;
        // 宗门间大比：奖励固定随机生成，不由玩家配置
        const generatedRewards = generateInterSectRewards(frequency, state.year);
        const interConfig = { ...freqConfig, rewards: generatedRewards };
        const currentDate = { year: state.year, month: state.month };
        const result = runTournament({
          scope: 'inter-sect',
          frequency,
          config: interConfig,
          disciples: state.disciples,
          otherSects: sects,
          date: currentDate,
        });

        const { newSpiritStones, newReputation, newPillInventory, newTalismanInventory, newArtifactInventory, newDisciples, contributionChanges, payout } =
          applyTournamentRewards(state, result, interConfig);
        result.payout = payout;

        // 大比外交后果：参赛宗门好感与交手记录写回 worldState.sects（与自动大比同一规则）。
        const nextWorld = applyTournamentDiplomacy(world, result, currentDate);

        // 构造贡献值流水记录
        const newLogs: ContributionLog[] = contributionChanges.map(c => ({
          id: newId('contribution'), discipleId: c.discipleId, date: currentDate,
          type: 'tournament', amount: c.amount, balance: c.balance, description: c.description,
        }));

        const freqName = frequency === 'yearly' ? '年度' : frequency === 'every5years' ? '五年' : '十年';
        const notif = createNotification(
          result.ourRank > 0 ? 'success' : 'info',
          `宗门${freqName}大比`,
          result.ourRank === 1
            ? `${result.ourChampionName} 夺得宗门${freqName}大比冠军，扬名天下！${result.rewardSummary.join('、')}`
            : result.ourRank > 0
              ? `宗门${freqName}大比结束，本宗弟子获得第${result.ourRank}名。${result.rewardSummary.join('、')}`
              : `宗门${freqName}大比结束，本宗弟子未入三甲，须勤加修炼。`,
          { year: state.year, month: state.month },
        );

        set({
          taskCounters: result.ourRank > 0 && result.ourRank <= 3 ? incCounter(state.taskCounters, 'tournamentTop3') : state.taskCounters,
          lastInterSectTournamentResults: {
            ...state.lastInterSectTournamentResults,
            [frequency]: result,
          },
          lastInterSectTournamentYears: {
            ...state.lastInterSectTournamentYears,
            [frequency]: state.year,
          },
          spiritStones: newSpiritStones,
          reputation: newReputation,
          pillInventory: newPillInventory,
          talismanInventory: newTalismanInventory,
          artifactInventory: newArtifactInventory,
          disciples: newDisciples,
          worldState: nextWorld,
          notifications: [notif, ...state.notifications].slice(0, 50),
          contributionLogs: [...newLogs, ...state.contributionLogs].slice(0, 5000),
          tournamentHistory: [
            {
              id: newId('tournament'), date: currentDate, scope: 'inter-sect' as const, frequency,
              divisionName: getDivisionName(result.division), ourRank: result.ourRank,
              champion: result.topThree[0]?.name ?? '无', championSect: result.topThree[0]?.sectName ?? '—',
              ourChampionName: result.ourChampionName, rewardSummary: result.rewardSummary,
            },
            ...(state.tournamentHistory ?? []),
          ].slice(0, 50),
        });
        return result;
      },
      sendEnvoy: sectId => {
        const state = get();
        if (state.spiritStones < ENVOY_COST) return { ok: false, reason: `灵石不足，遣使修好需 ${ENVOY_COST} 灵石` };
        const world = normalizeWorldState(state.worldState);
        const result = applyEnvoy(world, sectId, { year: state.year, month: state.month });
        if (!result.ok) return { ok: false, reason: result.reason };
        const sect = (result.world.sects ?? []).find(item => item.id === sectId);
        const now = { year: state.year, month: state.month };
        set({
          worldState: result.world,
          spiritStones: state.spiritStones - ENVOY_COST,
          pendingLedgerNotes: [...(state.pendingLedgerNotes ?? []), `遣使修好${sect?.name ?? ''}：耗 ${ENVOY_COST} 灵石，好感 ${Math.round(sect?.favorability ?? 0)}`],
          sectHistory: [{
            id: `envoy-${sectId}-${now.year}`,
            date: now,
            type: 'relation_action' as const,
            title: `遣使修好·${sect?.name ?? '天下宗门'}`,
            description: `${result.reason}。${sect ? `如今${sect.name}视本宗为「${SectRelationNames[sect.relation]}」。` : ''}`,
          }, ...state.sectHistory].slice(0, 200),
          notifications: [createNotification('success', '遣使修好', result.reason, now), ...state.notifications].slice(0, 50),
        });
        return { ok: true, reason: result.reason };
      },
      mediateSectRelation: (aId, bId) => {
        const state = get();
        if (state.spiritStones < SECT_MEDIATION_COST) {
          return { ok: false, reason: `灵石不足，出面调停需 ${SECT_MEDIATION_COST} 灵石` };
        }
        const now = { year: state.year, month: state.month };
        const world = normalizeWorldState(state.worldState);
        const a = world.sects?.find(sect => sect.id === aId);
        const b = world.sects?.find(sect => sect.id === bId);
        const result = mediateSectConflict(world, aId, bId, now);
        if (!result.ok) return { ok: false, reason: result.reason };
        set({
          worldState: result.world,
          spiritStones: state.spiritStones - SECT_MEDIATION_COST,
          pendingLedgerNotes: [...(state.pendingLedgerNotes ?? []), `调停两宗·${a?.name ?? ''}与${b?.name ?? ''}：耗 ${SECT_MEDIATION_COST} 灵石`],
          sectHistory: [{
            id: `sect-mediation-${aId}-${bId}-${now.year}-${now.month}`,
            date: now,
            type: 'relation_action' as const,
            title: `调停两宗·${a?.name ?? ''}与${b?.name ?? ''}`,
            description: result.reason,
          }, ...state.sectHistory].slice(0, 200),
          notifications: [createNotification('success', '调停两宗', result.reason, now), ...state.notifications].slice(0, 50),
        });
        return { ok: true, reason: result.reason };
      },
      // ===== 试炼系统 =====
      refreshTrials: () => {
        const state = get();
        const combatResult = calculateSectCombatPower(state.disciples, state.buildings);
        const newTrials = generateTrials(combatResult.totalPower, state.disciples.length, state.year, true);
        // 保留进行中的旧试炼
        const inProgress = state.trials.filter(t => t.status === 'in_progress');
        set({ trials: [...inProgress, ...newTrials] });
      },

      dispatchDiscipleToTrial: (trialId, discipleId) => {
        const state = get();
        const trial = state.trials.find(t => t.id === trialId);
        if (!trial) return { ok: false, reason: '试炼不存在' };
        if (trial.status !== 'available') return { ok: false, reason: '该试炼不可派遣' };
        const disciple = state.disciples.find(d => d.id === discipleId);
        if (!disciple) return { ok: false, reason: '弟子不存在' };
        const dispatchCheck = canDispatchTrial(disciple);
        if (!dispatchCheck.ok) return { ok: false, reason: dispatchCheck.reason || '该弟子当前不可派遣试炼' };

        set({
          trials: state.trials.map(t =>
            t.id === trialId ? {
              ...t, status: 'in_progress' as const,
              assignedDiscipleId: discipleId,
              startYear: state.year, startMonth: state.month, progress: 0,
            } : t,
          ),
          disciples: state.disciples.map(d =>
            d.id === discipleId ? { ...d, onTrialId: trialId } : d,
          ),
          monthlyTaskCounters: incCounter(state.monthlyTaskCounters, 'monthlyTrial'),
        });
        return { ok: true };
      },

      cancelTrial: (trialId) => {
        const state = get();
        const trial = state.trials.find(t => t.id === trialId);
        if (!trial || trial.status !== 'in_progress') return;
        set({
          pendingEncounters: state.pendingEncounters.filter(e => e.trialId !== trialId),
          trials: trial.type.startsWith('explore_') ? state.trials.filter(t => t.id !== trialId) : state.trials.map(t =>
            t.id === trialId ? { ...t, status: 'available' as const, assignedDiscipleId: null, progress: 0 } : t,
          ),
          disciples: state.disciples.map(d =>
            d.onTrialId === trialId ? { ...d, onTrialId: null } : d,
          ),
        });
      },

      toggleAutoTrial: () => {
        const state = get();
        set({ autoTrialEnabled: !state.autoTrialEnabled });
      },

      toggleEncourageDaoPartners: () => {
        const state = get();
        set({ encourageDaoPartners: !state.encourageDaoPartners });
      },

      acceptWish: (wishId) => {
        const state = get();
        const wish = state.wishes.find(w => w.id === wishId);
        if (!wish || wish.status !== 'pending') return { ok: false, reason: '心愿不存在或已处理' };
        const disciple = state.disciples.find(d => d.id === wish.discipleId);
        if (!disciple) return { ok: false, reason: '该弟子已不在宗门' };

        // 师徒联动：师傅在宗门内时替徒弟贴补一半灵石（无灵石花费的心愿不触发）
        const master = disciple.masterId
          ? state.disciples.find(d => d.id === disciple.masterId)
          : undefined;
        const baseStoneCost = wish.cost.spiritStones ?? 0;
        const subsidized = !!master && baseStoneCost > 0;
        const stoneCost = getEffectiveWishStoneCost(wish.cost, !!master);
        if (stoneCost > 0 && state.spiritStones < stoneCost) {
          return { ok: false, reason: `灵石不足（需 ${stoneCost}）` };
        }
        if (wish.cost.pillType) {
          const pill = state.pillInventory.find(p => p.type === wish.cost.pillType);
          if (!pill || pill.quantity <= 0) return { ok: false, reason: '所需丹药库存不足' };
        }

        // 结伴历练：直接派遣弟子前往指定区域
        if (wish.kind === 'explore') {
          if (!wish.cost.regionId) return { ok: false, reason: '目的地缺失' };
          const res = get().initiateExploration(wish.cost.regionId, wish.discipleId);
          if (!res.ok) return { ok: false, reason: res.reason || '该弟子暂无暇外出历练' };
        }

        // 道侣同行：道侣空闲（不在进行中的试炼）时一同前往，获得历练收益
        const daoPartner = wish.kind === 'explore' && disciple.daoPartnerId
          ? state.disciples.find(d => d.id === disciple.daoPartnerId)
          : undefined;
        const partnerAvailable = !!daoPartner && !state.trials.some(
          t => t.status === 'in_progress' && t.assignedDiscipleId === daoPartner.id,
        );

        const stageReq = getStageBreakthroughRequired(disciple.realm, disciple.realmStage);
        set(prev => {
          let pillInventory = prev.pillInventory;
          if (wish.cost.pillType) {
            pillInventory = removeItem(prev.pillInventory, wish.cost.pillType as PillType);
          }
          const disciples = prev.disciples.map(d => {
            // 师傅满意度提升：徒弟心愿得偿，师傅也有面子
            if (subsidized && master && d.id === master.id) {
              return { ...d, satisfaction: Math.min(100, d.satisfaction + 4) };
            }
            // 道侣同行：满意度与战斗经验提升
            if (partnerAvailable && daoPartner && d.id === daoPartner.id) {
              return {
                ...d,
                satisfaction: Math.min(100, d.satisfaction + 6),
                combatExperience: Math.min(100, d.combatExperience + 10),
              };
            }
            if (d.id !== wish.discipleId) return d;
            // 徒弟额外满意度：师傅代付时更感激
            const extra = subsidized ? 4 : 0;
            switch (wish.kind) {
              case 'pill':
                return {
                  ...d,
                  satisfaction: Math.min(100, d.satisfaction + 12 + extra),
                  realmProgress: Math.min(stageReq, d.realmProgress + Math.ceil(stageReq * 0.15)),
                };
              case 'book':
                return {
                  ...d,
                  satisfaction: Math.min(100, d.satisfaction + 10 + extra),
                  contributionPoints: d.contributionPoints + 30,
                };
              case 'home_visit':
                return { ...d, satisfaction: Math.min(100, d.satisfaction + 15 + extra) };
              case 'reconcile':
                return { ...d, satisfaction: Math.min(100, d.satisfaction + 10 + extra), rivalId: null };
              case 'explore':
                return { ...d, satisfaction: Math.min(100, d.satisfaction + 8 + extra) };
              default:
                return d;
            }
          });
          return {
            wishes: prev.wishes.map(w => w.id === wishId
              ? { ...w, status: 'accepted' as const, resolvedYear: prev.year, resolvedMonth: prev.month }
              : w),
            disciples,
            pillInventory,
            spiritStones: prev.spiritStones - stoneCost,
            karma: wish.kind === 'reconcile'
              ? Math.max(-100, Math.min(100, prev.karma + 2))
              : prev.karma,
          };
        });

        const st = get();
        const wishContent = partnerAvailable && daoPartner
          ? `宗门应允了 ${wish.discipleName} 的心愿「${wish.title}」，道侣 ${daoPartner.name} 一同前往历练。`
          : subsidized && master
            ? `宗门应允了 ${wish.discipleName} 的心愿「${wish.title}」，师傅 ${master.name} 代为贴补一半灵石。`
            : `宗门应允了 ${wish.discipleName} 的心愿「${wish.title}」。`;
        const notif = createNotification(
          'success', '心愿已了',
          wishContent,
          { year: st.year, month: st.month },
        );
        set(prev => ({ notifications: [notif, ...prev.notifications].slice(0, 50) }));
        return { ok: true };
      },

      rejectWish: (wishId) => {
        const state = get();
        const wish = state.wishes.find(w => w.id === wishId);
        if (!wish || wish.status !== 'pending') return { ok: false, reason: '心愿不存在或已处理' };
        set(prev => ({
          wishes: prev.wishes.map(w => w.id === wishId
            ? { ...w, status: 'rejected' as const, resolvedYear: prev.year, resolvedMonth: prev.month }
            : w),
          disciples: prev.disciples.map(d => d.id === wish.discipleId
            ? { ...d, satisfaction: Math.max(0, d.satisfaction - 8) }
            : d),
        }));
        const st = get();
        const notif = createNotification(
          'info', '心愿被拒',
          `${wish.discipleName} 的心愿「${wish.title}」未获应允，心中略有失落。`,
          { year: st.year, month: st.month },
        );
        set(prev => ({ notifications: [notif, ...prev.notifications].slice(0, 50) }));
        return { ok: true };
      },

      toggleAutoExplore: (regionId: string) => {
        const state = get();
        // 缺省视为开启（自动探索默认全开），点击一次即关闭
        const current = state.autoExploreRegions[regionId] ?? true;
        set({ autoExploreRegions: { ...state.autoExploreRegions, [regionId]: !current } });
      },

      // ===== 灵兽系统 =====
      buyBeast: (type) => {
        const state = get();
        const beast = BEAST_CONFIGS[type];
        if (!beast) return { ok: false, reason: '灵兽品种不存在' };
        const cost = beast.spiritStoneCost;
        if (state.spiritStones < cost) return { ok: false, reason: `灵石不足（需${cost}）` };
        set({
          spiritStones: state.spiritStones - cost,
          beastInventory: addToInventory(state.beastInventory, type, 1),
        });
        const updated = get();
        const notif = createNotification('success', '灵兽入苑', `花费 ${cost} 灵石购得${beast.name}。`, { year: updated.year, month: updated.month });
        set(current => ({ notifications: [notif, ...current.notifications].slice(0, 50) }));
        return { ok: true };
      },

      captureBeast: (discipleId, type) => {
        const state = get();
        const disciple = state.disciples.find(d => d.id === discipleId);
        if (!disciple) return { ok: false, reason: '弟子不存在' };
        if (disciple.onTrialId) return { ok: false, reason: '弟子正在试炼中' };
        if (disciple.isBreakingThrough) return { ok: false, reason: '弟子正在突破' };
        const site = BEAST_HABITATS[type];
        if (!site) return { ok: false, reason: '未发现该灵兽的栖地线索' };
        if (!state.buildings.some(b => b.type === 'spirit_beast_garden' && b.status === 'active')) {
          return { ok: false, reason: '灵兽原未开放' };
        }
        if (!state.unlockedExplorationRegions.includes(site.regionId)) {
          return { ok: false, reason: `尚未解锁${getRegionById(site.regionId)?.name ?? '对应区域'}，无法前往${site.name}` };
        }
        if (state.herbInventory < site.herbCost) return { ok: false, reason: `灵草不足，布置诱饵需要 ${site.herbCost} 株` };
        const power = calculateDiscipleCombatPower(disciple);
        if (power < site.minimumPower) return { ok: false, reason: `${site.name}凶险，弟子战力至少需要 ${site.minimumPower}` };
        const captureRate = beastCaptureChance(power, site.minimumPower);
        const foundMaterial = site.foundMaterial;
        const isSuccess = Math.random() < captureRate;
        const updatedInventory = isSuccess ? addToInventory(state.beastInventory, type, 1) : state.beastInventory;
        set({
          herbInventory: state.herbInventory - site.herbCost,
          beastInventory: updatedInventory,
          ...(isSuccess && foundMaterial ? {
            specialMaterials: { ...state.specialMaterials, [foundMaterial]: (state.specialMaterials[foundMaterial] ?? 0) + 1 },
          } : {}),
        });
        const updated = get();
        const title = isSuccess ? '寻兽归来' : '栖地空返';
        const message = isSuccess
          ? `${disciple.name} 在${site.name}寻得${BEAST_CONFIGS[type].name}${foundMaterial ? `，另带回${getMaterialName(foundMaterial)}×1` : ''}，灵草诱饵消耗 ${site.herbCost} 株。`
          : `${disciple.name} 在${site.name}未能建立灵契，灵草诱饵消耗 ${site.herbCost} 株。`;
        const notif = createNotification(isSuccess ? 'success' : 'info', title, message, { year: updated.year, month: updated.month });
        set(current => ({ notifications: [notif, ...current.notifications].slice(0, 50) }));
        return isSuccess ? { ok: true } : { ok: false, reason: `${site.name}寻兽失败（成功率 ${Math.round(captureRate * 100)}%）` };
      },

      trainBeastBond: (discipleId) => {
        const state = get();
        const disciple = state.disciples.find(d => d.id === discipleId);
        if (!disciple) return { ok: false, reason: '弟子不存在' };
        if (!disciple.equippedBeast) return { ok: false, reason: '请先为弟子装备灵兽' };
        const beastType = disciple.equippedBeast;
        const currentLevel = Math.min(5, Math.max(0, Math.floor(disciple.beastBonds?.[beastType] ?? 0)));
        if (currentLevel >= 5) return { ok: false, reason: '该灵兽灵契已达 5 级' };
        if (!state.buildings.some(building => building.type === 'spirit_beast_garden' && building.status === 'active')) {
          return { ok: false, reason: '灵兽苑未开放，无法安排灵兽饲养与合练' };
        }
        if (state.herbInventory < 3) return { ok: false, reason: '灵草不足，合练需要 3 株灵草' };
        const level = currentLevel + 1;
        set({
          herbInventory: state.herbInventory - 3,
          disciples: state.disciples.map(d => d.id === discipleId
            ? { ...d, beastBonds: { ...(d.beastBonds ?? {}), [beastType]: level } }
            : d),
        });
        const updated = get();
        const notification = createNotification(
          'success',
          '灵契精进',
          `${disciple.name} 与${BeastTypeNames[beastType]}的灵契提升至 ${level} 阶，消耗 3 株灵草完成合练。`,
          { year: updated.year, month: updated.month },
        );
        set(current => ({ notifications: [notification, ...current.notifications].slice(0, 50) }));
        return { ok: true, level };
      },

      refineEquippedArtifact: (discipleId) => {
        const state = get();
        const disciple = state.disciples.find(d => d.id === discipleId);
        if (!disciple) return { ok: false, reason: '弟子不存在' };
        if (!disciple.equippedArtifact) return { ok: false, reason: '请先为弟子装备法器' };
        const level = Math.min(5, Math.max(0, Math.floor(disciple.artifactRefinements?.[disciple.equippedArtifact] ?? 0)));
        if (level >= 5) return { ok: false, reason: '法器已淬炼至 5 阶' };
        const artifactType = disciple.equippedArtifact;
        if ((state.artifactInventory.find(item => item.type === artifactType)?.quantity ?? 0) < 1) {
          return { ok: false, reason: `缺少同类法器「${ArtifactTypeNames[artifactType]}」` };
        }
        if (state.ironInventory < 10) return { ok: false, reason: '玄铁不足，淬炼需要 10 块' };
        set({
          artifactInventory: adjustInv(state.artifactInventory, artifactType, -1),
          ironInventory: state.ironInventory - 10,
          disciples: state.disciples.map(d => d.id === discipleId
            ? { ...d, artifactRefinements: { ...(d.artifactRefinements ?? {}), [artifactType]: level + 1 } }
            : d),
        });
        const updated = get();
        const notification = createNotification('success', '法器淬炼', `${disciple.name} 消耗一件同类法器与 10 块玄铁，将${ArtifactTypeNames[artifactType]}淬炼至 ${level + 1} 阶。`, { year: updated.year, month: updated.month });
        set(current => ({ notifications: [notification, ...current.notifications].slice(0, 50) }));
        return { ok: true, level: level + 1 };
      },

      studyEquippedTalisman: (discipleId) => {
        const state = get();
        const disciple = state.disciples.find(d => d.id === discipleId);
        if (!disciple) return { ok: false, reason: '弟子不存在' };
        if (!disciple.equippedTalisman) return { ok: false, reason: '请先为弟子装备符箓' };
        const level = Math.min(5, Math.max(0, Math.floor(disciple.talismanInsights?.[disciple.equippedTalisman] ?? 0)));
        if (level >= 5) return { ok: false, reason: '符箓参悟已达 5 阶' };
        const talismanType = disciple.equippedTalisman;
        if ((state.talismanInventory.find(item => item.type === talismanType)?.quantity ?? 0) < 1) {
          return { ok: false, reason: `缺少同类符箓「${TalismanTypeNames[talismanType]}」` };
        }
        if (state.paperInventory < 10) return { ok: false, reason: '灵纸不足，参悟需要 10 张' };
        set({
          talismanInventory: adjustInv(state.talismanInventory, talismanType, -1),
          paperInventory: state.paperInventory - 10,
          disciples: state.disciples.map(d => d.id === discipleId
            ? { ...d, talismanInsights: { ...(d.talismanInsights ?? {}), [talismanType]: level + 1 } }
            : d),
        });
        const updated = get();
        const notification = createNotification('success', '符箓参悟', `${disciple.name} 消耗一张同类符箓与 10 张灵纸，将${TalismanTypeNames[talismanType]}参悟至 ${level + 1} 阶。`, { year: updated.year, month: updated.month });
        set(current => ({ notifications: [notification, ...current.notifications].slice(0, 50) }));
        return { ok: true, level: level + 1 };
      },

      maintainEquipment: (discipleId, slot) => {
        const state = get();
        const disciple = state.disciples.find(d => d.id === discipleId);
        if (!disciple) return { ok: false, reason: '弟子不存在' };
        const slotNames = { artifact: '法器', talisman: '符箓', beast: '灵兽' } as const;
        const equipped = slot === 'artifact'
          ? disciple.equippedArtifact
          : slot === 'talisman'
            ? disciple.equippedTalisman
            : disciple.equippedBeast;
        if (!equipped) return { ok: false, reason: `请先为弟子装备${slotNames[slot]}` };
        const wear = Math.min(3, Math.max(0, Math.floor(disciple.equipmentWear?.[slot] ?? 0)));
        if (wear === 0) return { ok: false, reason: `${slotNames[slot]}无需保养` };
        const baseCost = { artifact: 60, talisman: 30, beast: 40 }[slot];
        const cost = baseCost * wear;
        if (state.spiritStones < cost) return { ok: false, reason: `灵石不足，保养需要 ${cost} 灵石` };
        set({
          spiritStones: state.spiritStones - cost,
          disciples: state.disciples.map(d => d.id === discipleId
            ? { ...d, equipmentWear: { ...(d.equipmentWear ?? {}), [slot]: 0 } }
            : d),
          pendingLedgerNotes: [...(state.pendingLedgerNotes ?? []), `装备保养·${disciple.name}${slotNames[slot]}：耗 ${cost} 灵石`].slice(-40),
        });
        const updated = get();
        set(current => ({
          notifications: [
            createNotification(
              'success',
              '装备保养',
              `${disciple.name} 花费 ${cost} 灵石保养了${slotNames[slot]}，装备战力加成恢复。`,
              { year: updated.year, month: updated.month },
            ),
            ...current.notifications,
          ].slice(0, 50),
        }));
        return { ok: true, cost };
      },

      polishItem: (kind, type) => {
        const state = get();
        const key = `${kind}:${type}`;
        const normalInv = kind === 'pill' ? state.pillInventory : state.talismanInventory;
        if ((normalInv.find(i => i.type === type)?.quantity ?? 0) < 1) {
          return { ok: false, reason: '缺少可开光的普通品' };
        }
        const material: SpecialResourceId = kind === 'pill' ? 'spirit_jade' : 'seven_treasure_sand';
        if ((state.specialMaterials[material] ?? 0) < 2) {
          return { ok: false, reason: `开光需要 ${getMaterialName(material)}×2` };
        }
        const applyPolish = (current: GameState) => ({
          specialMaterials: { ...current.specialMaterials, [material]: (current.specialMaterials[material] ?? 0) - 2 },
          refinedItems: { ...current.refinedItems, [key]: (current.refinedItems[key] ?? 0) + 1 },
        });
        if (kind === 'pill') {
          set(current => ({ ...applyPolish(current), pillInventory: adjustInv(current.pillInventory, type, -1) }));
        } else {
          set(current => ({ ...applyPolish(current), talismanInventory: adjustInv(current.talismanInventory, type, -1) }));
        }
        const updated = get();
        const itemName = kind === 'pill'
          ? (PILL_CONFIGS[type as PillType]?.name ?? type)
          : (TALISMAN_CONFIGS[type as TalismanType]?.name ?? type);
        set(current => ({
          notifications: [
            createNotification(
              'success',
              '开光加工',
              `${itemName} 已用 ${material}×2 开光为上品，效果提升 20%。`,
              { year: updated.year, month: updated.month },
            ),
            ...current.notifications,
          ].slice(0, 50),
        }));
        return { ok: true };
      },

      // ===== 存档槽系统 =====
      saveToSlot: (slotIndex: number) => {
        const state = get();
        const reformSnapshot = useReformStore.getState().exportSnapshot();
        const snapshot = { ...state, saveFormatVersion: CURRENT_SAVE_FORMAT_VERSION, reformSnapshot };
        const clockSnapshot = useClockStore.getState().getSnapshot();
        const r = saveToSlotUtil(slotIndex, snapshot, undefined, clockSnapshot);
        if (!r.ok) return { ok: false, reason: 'reason' in r && r.reason ? r.reason : '保存失败：本地存储不可用' };
        // 主存档确认落盘后再同步政务槽快照与排行榜，避免主档没写上、政务副档先挂到槽位上的不一致
        useReformStore.getState().syncSlotSnapshot(slotIndex, reformSnapshot);
        const totalPower = calculateSectCombatPower(state.disciples, state.buildings).totalPower;
        syncLeaderboardScores(state.spiritStones, totalPower);
        return { ok: true };
      },
      acknowledgeUnsupportedSave: () => set({ unsupportedSaveNotice: false }),
      loadFromSlot: (slotIndex: number) => {
        bumpAutoLedgerEpoch();
        const result = loadFromSlotUtil(slotIndex);
        if (result.ok === false) {
          if (result.reason === 'unsupported_version') set({ unsupportedSaveNotice: true });
          return false;
        }
        const snapshot = result.snapshot;
        if (!snapshot || snapshot.saveFormatVersion !== CURRENT_SAVE_FORMAT_VERSION || !validReformSnapshot(snapshot.reformSnapshot) || !validSettlementGuard(snapshot.settlementGuard) || !Array.isArray(snapshot.disciples) || !Array.isArray(snapshot.recruitCandidates) || !Array.isArray(snapshot.buildings) || !Array.isArray(snapshot.fallenDisciples)) {
          set({ unsupportedSaveNotice: true });
          return false;
        }
        let restored;
        let totalPower: number;
        try {
          const slotBuildings = migrateLegacyStarterResidence(sanitizeBuildings(snapshot.buildings));
          restored = stripLegacyAdReward({ ...snapshot, otherSects: undefined, refinedItems: snapshot.refinedItems ?? {}, ...restoreAscension(snapshot), disciples: normalizeDiscipleIdentities(snapshot.disciples.map(applyBackground)), recruitCandidates: snapshot.recruitCandidates.map(applyBackground), sectLedger: normalizeSectLedger(snapshot.sectLedger), buildings: slotBuildings, sectSpace: repairLoadedSettlement(syncSpaceWithBuildings(normalizeSectSpace(snapshot.sectSpace), slotBuildings), snapshot.sectSpace), factionState: normalizeFactionState(snapshot.factionState), politicalState: normalizePolitical(snapshot.politicalState, { year: snapshot.year ?? 1, month: snapshot.month ?? 1 }), worldState: normalizeWorldState(snapshot.worldState, (snapshot as { otherSects?: unknown }).otherSects), historyState: normalizeHistoryState(snapshot.historyState), eventChains: normalizeChains(snapshot.eventChains), reportSettings: { monthly: false, quarterly: false, annual: false }, unsupportedSaveNotice: false, showMainMenu: false, gameStarted: true });
          totalPower = calculateSectCombatPower(restored.disciples, restored.buildings).totalPower;
        } catch {
          set({ unsupportedSaveNotice: true });
          return false;
        }
        useReformStore.getState().restoreSnapshot(snapshot.reformSnapshot);
        set(restored);
        if (!useReformStore.getState().hydrated) useReformStore.getState().hydrateFromGame(get());
        useReformStore.getState().syncFromDisciples(get().disciples, get().year);
        // 恢复时钟日内进度；旧档缺失或快照损坏时，restoreSnapshot 会退回月初相位并暂停
        useClockStore.getState().restoreSnapshot(result.clockSnapshot);
        resetTransientUiForCrossGame(false);
        syncLeaderboardScores(restored.spiritStones, totalPower);
        return true;
      },
      buyShopItem: (itemId: string): { success: boolean; reason?: string } => {
        const item = SHOP_ITEMS.find(i => i.id === itemId);
        if (!item) return { success: false, reason: '商品不存在' };

        const state = get();
        if (state.spiritStones < item.price) return { success: false, reason: '灵石不足' };

        // 配方类：检查是否已解锁
        if (item.category === 'pill_recipe') {
          if (item.recipePillType && state.unlockedPillRecipes.includes(item.recipePillType)) {
            return { success: false, reason: '该丹方已解锁' };
          }
        } else if (item.category === 'artifact_recipe') {
          if (item.recipeArtifactType && state.unlockedArtifactRecipes.includes(item.recipeArtifactType)) {
            return { success: false, reason: '该图谱已解锁' };
          }
        } else if (item.category === 'talisman_recipe') {
          if (item.recipeTalismanType && state.unlockedTalismanRecipes.includes(item.recipeTalismanType)) {
            return { success: false, reason: '该符谱已解锁' };
          }
        }

        set(state => {
          const patch: Partial<GameState> = {
            spiritStones: state.spiritStones - item.price,
            pendingLedgerNotes: [...(state.pendingLedgerNotes ?? []), `坊市购入「${item.name}」：耗 ${item.price} 灵石`].slice(-40),
          };

          // 成品类：增加库存
          if (item.pillType) {
            patch.pillInventory = addItem(state.pillInventory, item.pillType);
          } else if (item.artifactType) {
            patch.artifactInventory = addItem(state.artifactInventory, item.artifactType);
          } else if (item.talismanType) {
            patch.talismanInventory = addItem(state.talismanInventory, item.talismanType);
          } else if (item.beastType) {
            patch.beastInventory = addItem(state.beastInventory, item.beastType);
          }
          // 配方类：加入解锁列表
          else if (item.recipePillType) {
            patch.unlockedPillRecipes = [...state.unlockedPillRecipes, item.recipePillType];
          } else if (item.recipeArtifactType) {
            patch.unlockedArtifactRecipes = [...state.unlockedArtifactRecipes, item.recipeArtifactType];
          } else if (item.recipeTalismanType) {
            patch.unlockedTalismanRecipes = [...state.unlockedTalismanRecipes, item.recipeTalismanType];
          }
          // 原材料类：增加材料库存（基础材料进标量字段，特殊材料进 specialMaterials）
          else if (item.materialId) {
            Object.assign(patch, withMaterial(state, item.materialId, 1));
          }

          return patch;
        });

        return { success: true };
      },
      buyFood: (quantity: number): { success: boolean; reason?: string; cost?: number } => {
        const amount = Math.floor(quantity);
        if (!Number.isFinite(quantity) || amount <= 0) return { success: false, reason: '采购数量必须大于零' };
        const state = get();
        const pricePerFood = Math.max(0.5, 1 * (state.priceMultipliers.food ?? 1));
        const cost = Math.round(amount * pricePerFood * 10) / 10;
        if (state.spiritStones < cost) return { success: false, reason: `灵石不足：采购需要 ${cost} 灵石` };
        set({ spiritStones: state.spiritStones - cost, foodInventory: state.foodInventory + amount });
        return { success: true, cost };
      },
      sellShopItem: (itemId: string): { success: boolean; reason?: string; gain?: number } => {
        const item = SHOP_ITEMS.find(i => i.id === itemId);
        if (!item) return { success: false, reason: '商品不存在' };

        // 成品类与原材料可出售（配方为一次性解锁，不支持回收）
        const isSellable = !!(item.pillType || item.artifactType || item.talismanType || item.beastType || item.materialId);
        if (!isSellable) return { success: false, reason: '该物品不可出售' };

        const state = get();
        // 校验库存
        let inv: { type: string; quantity: number }[] | null = null;
        let type: string | undefined;
        if (item.pillType) { inv = state.pillInventory; type = item.pillType; }
        else if (item.artifactType) { inv = state.artifactInventory; type = item.artifactType; }
        else if (item.talismanType) { inv = state.talismanInventory; type = item.talismanType; }
        else if (item.beastType) { inv = state.beastInventory; type = item.beastType; }
        let have = inv?.find(i => i.type === type)?.quantity ?? 0;
        // 原材料库存校验：统一走 getMaterialCount
        if (item.materialId) have = getMaterialCount(state, item.materialId);
        if (have <= 0) return { success: false, reason: '库存不足' };

        // 出售价 = 优先用 sellPrice，未设置则 fallback floor(price * 0.5)
        const gain = item.sellPrice ?? Math.floor(item.price * 0.5);

        set(state => {
          const patch: Partial<GameState> = {
            spiritStones: state.spiritStones + gain,
            pendingLedgerNotes: [...(state.pendingLedgerNotes ?? []), `坊市售出「${item.name}」：得 ${gain} 灵石`].slice(-40),
          };
          if (item.pillType) patch.pillInventory = removeItem(state.pillInventory, item.pillType);
          else if (item.artifactType) patch.artifactInventory = removeItem(state.artifactInventory, item.artifactType);
          else if (item.talismanType) patch.talismanInventory = removeItem(state.talismanInventory, item.talismanType);
          else if (item.beastType) patch.beastInventory = removeItem(state.beastInventory, item.beastType);
          else if (item.materialId) {
            Object.assign(patch, withMaterial(state, item.materialId, -1));
          }
          return patch;
        });

        return { success: true, gain };
      },

      buyShopItemBatch: (itemId, quantity): { success: boolean; bought: number; cost: number; reason?: string } => {
        const item = SHOP_ITEMS.find(i => i.id === itemId);
        if (!item) return { success: false, bought: 0, cost: 0, reason: '商品不存在' };
        const requested = Math.floor(quantity);
        if (!Number.isFinite(requested) || requested <= 0) return { success: false, bought: 0, cost: 0, reason: '数量必须大于零' };

        const state = get();
        const isRecipe = item.category === 'pill_recipe' || item.category === 'artifact_recipe' || item.category === 'talisman_recipe';
        if (isRecipe) {
          const unlocked = item.category === 'pill_recipe'
            ? (item.recipePillType && state.unlockedPillRecipes.includes(item.recipePillType))
            : item.category === 'artifact_recipe'
              ? (item.recipeArtifactType && state.unlockedArtifactRecipes.includes(item.recipeArtifactType))
              : (item.recipeTalismanType && state.unlockedTalismanRecipes.includes(item.recipeTalismanType));
          if (unlocked) return { success: false, bought: 0, cost: 0, reason: '该配方已解锁' };
          // 配方一次性解锁，批量买入等同于买 1 件
          const r = get().buyShopItem(itemId);
          return r.success
            ? { success: true, bought: 1, cost: item.price }
            : { success: false, bought: 0, cost: 0, reason: r.reason };
        }

        const affordable = item.price > 0 ? Math.floor(state.spiritStones / item.price) : requested;
        const bought = Math.max(0, Math.min(requested, affordable));
        if (bought <= 0) return { success: false, bought: 0, cost: 0, reason: '灵石不足' };
        const cost = bought * item.price;

        set(state => {
          const patch: Partial<GameState> = { spiritStones: state.spiritStones - cost };
          if (item.pillType) patch.pillInventory = adjustInvBatch(state.pillInventory, item.pillType, bought);
          else if (item.artifactType) patch.artifactInventory = adjustInvBatch(state.artifactInventory, item.artifactType, bought);
          else if (item.talismanType) patch.talismanInventory = adjustInvBatch(state.talismanInventory, item.talismanType, bought);
          else if (item.beastType) patch.beastInventory = adjustInvBatch(state.beastInventory, item.beastType, bought);
          else if (item.materialId) {
            Object.assign(patch, withMaterial(state, item.materialId, bought));
          }
          return patch;
        });
        return { success: true, bought, cost };
      },

      sellShopItemBatch: (itemId, quantity): { success: boolean; sold: number; gain: number; reason?: string } => {
        const item = SHOP_ITEMS.find(i => i.id === itemId);
        if (!item) return { success: false, sold: 0, gain: 0, reason: '商品不存在' };
        const isSellable = !!(item.pillType || item.artifactType || item.talismanType || item.beastType || item.materialId);
        if (!isSellable) return { success: false, sold: 0, gain: 0, reason: '该物品不可出售' };
        const requested = Math.floor(quantity);
        if (!Number.isFinite(requested) || requested <= 0) return { success: false, sold: 0, gain: 0, reason: '数量必须大于零' };

        const state = get();
        let have = 0;
        if (item.pillType) have = state.pillInventory.find(i => i.type === item.pillType)?.quantity ?? 0;
        else if (item.artifactType) have = state.artifactInventory.find(i => i.type === item.artifactType)?.quantity ?? 0;
        else if (item.talismanType) have = state.talismanInventory.find(i => i.type === item.talismanType)?.quantity ?? 0;
        else if (item.beastType) have = state.beastInventory.find(i => i.type === item.beastType)?.quantity ?? 0;
        else if (item.materialId) have = getMaterialCount(state, item.materialId);
        const sold = Math.max(0, Math.min(requested, Math.floor(have)));
        if (sold <= 0) return { success: false, sold: 0, gain: 0, reason: '库存不足' };
        const unitGain = item.sellPrice ?? Math.floor(item.price * 0.5);
        const gain = sold * unitGain;

        set(state => {
          const patch: Partial<GameState> = { spiritStones: state.spiritStones + gain };
          if (item.pillType) patch.pillInventory = adjustInvBatch(state.pillInventory, item.pillType, -sold);
          else if (item.artifactType) patch.artifactInventory = adjustInvBatch(state.artifactInventory, item.artifactType, -sold);
          else if (item.talismanType) patch.talismanInventory = adjustInvBatch(state.talismanInventory, item.talismanType, -sold);
          else if (item.beastType) patch.beastInventory = adjustInvBatch(state.beastInventory, item.beastType, -sold);
          else if (item.materialId) {
            Object.assign(patch, withMaterial(state, item.materialId, -sold));
          }
          return patch;
        });
        return { success: true, sold, gain };
      },

      // 宗门传承：选择流派（首次晋升时触发）
      selectSchool: (school: SectSchool) => {
        const state = get();
        if (state.sectSchool) return; // 已选择过流派，不可更改
        set({ sectSchool: school });
      },

      // 宗门传承：解锁天赋节点
      unlockTalent: (talentId: string) => {
        const state = get();
        if (!state.sectSchool) return { ok: false, reason: '请先选择宗门流派' };
        if (state.unlockedTalents.includes(talentId)) return { ok: false, reason: '该天赋已解锁' };
        const tree = SCHOOL_TALENT_TREES[state.sectSchool];
        const talent = tree.find(t => t.id === talentId);
        if (!talent) return { ok: false, reason: '天赋节点不存在' };
        // 检查前置节点
        for (const prereq of talent.prerequisites) {
          if (!state.unlockedTalents.includes(prereq)) return { ok: false, reason: '前置天赋未解锁' };
        }
        // 检查消耗（仅灵石）
        if (state.spiritStones < talent.spiritStoneCost) return { ok: false, reason: '灵石不足' };
        set({
          spiritStones: state.spiritStones - talent.spiritStoneCost,
          unlockedTalents: [...state.unlockedTalents, talentId],
        });
        return { ok: true, reason: '' };
      },

      // 宗门扩张：每次扩张增加 5% 全局产出加成（含灵石、灵草、材料、声望等）
      expandSect: () => {
        const state = get();
        const cost = calculateExpansionCost(state.expansionCount);
        if (state.spiritStones < cost) return { ok: false, reason: `灵石不足，需要 ${cost} 灵石` };
        const newCount = state.expansionCount + 1;
        set({
          spiritStones: state.spiritStones - cost,
          expansionCount: newCount,
        });
        return { ok: true, cost, newCapacity: newCount };
      },

      // 发放弟子福利
      distributeWelfare: (generosityLevel: number) => {
        const state = get();
        const yearsSinceLastUse = state.year - state.welfareLastUsed;
        if (state.welfareLastUsed > 0 && yearsSinceLastUse < 5) {
          const remaining = 5 - yearsSinceLastUse;
          return { ok: false, reason: `弟子福利还需 ${remaining} 年后才能再次发放` };
        }
        const activeCount = state.disciples.filter(d => d.status !== 'mortal').length;
        const { cost, satisfactionGain } = calculateDiscipleWelfareCost(activeCount, generosityLevel);
        if (state.spiritStones < cost) return { ok: false, reason: `灵石不足，需要 ${cost} 灵石` };
        const updatedDisciples = state.disciples.map(d => ({
          ...d,
          satisfaction: Math.min(100, d.satisfaction + satisfactionGain),
        }));
        set({
          spiritStones: state.spiritStones - cost,
          disciples: updatedDisciples,
          welfareLastUsed: state.year,
          notifications: [
            createNotification('success', '弟子福利', `发放了价值 ${cost} 灵石的福利，全体弟子满意度 +${satisfactionGain}。`, { year: state.year, month: state.month }),
            ...state.notifications,
          ].slice(0, 50),
        });
        return { ok: true, cost, satisfactionGain };
      },

      // 设置某物品自动交易规则（buyBelow=0 表示关闭自动买，sellAbove=0 表示关闭自动卖，qty<1 会被钳制到 1）
      setAutoTradeRule: (shopItemId: string, rule: Partial<AutoTradeRule>) => {
        set(state => {
          const prev: AutoTradeRule = state.autoTrade[shopItemId] ?? {
            enabled: false, buyBelow: 0, sellAbove: 0, monthlyBuyQty: 1, monthlySellQty: 1,
          };
          const next: AutoTradeRule = {
            ...prev,
            ...rule,
            monthlyBuyQty: Math.max(1, rule.monthlyBuyQty ?? prev.monthlyBuyQty ?? 1),
            monthlySellQty: Math.max(1, rule.monthlySellQty ?? prev.monthlySellQty ?? 1),
            buyBelow: Math.max(0, Math.floor(rule.buyBelow ?? prev.buyBelow ?? 0)),
            sellAbove: Math.max(0, Math.floor(rule.sellAbove ?? prev.sellAbove ?? 0)),
          };
          return { autoTrade: { ...state.autoTrade, [shopItemId]: next } };
        });
      },
      toggleAutoTrade: (shopItemId: string, enabled: boolean) => {
        set(state => {
          const prev: AutoTradeRule = state.autoTrade[shopItemId] ?? {
            enabled: false, buyBelow: 0, sellAbove: 0, monthlyBuyQty: 1, monthlySellQty: 1,
          };
          return { autoTrade: { ...state.autoTrade, [shopItemId]: { ...prev, enabled } } };
        });
      },

      setProductionTarget: (buildingId: string, slotIndex: number, target: NonNullable<Building['productionTargets']>[number]) => {
        set(state => ({
          buildings: state.buildings.map(b => {
            if (b.id !== buildingId) return b;
            const slots = [...(b.productionTargets || [])];
            // 确保数组长度覆盖到 slotIndex
            while (slots.length <= slotIndex) slots.push({});
            slots[slotIndex] = target;
            return { ...b, productionTargets: slots };
          }),
        }));
      },
      clearProductionTarget: (buildingId: string, slotIndex: number) => {
        set(state => ({
          buildings: state.buildings.map(b => {
            if (b.id !== buildingId) return b;
            const slots = [...(b.productionTargets || [])];
            if (slotIndex < slots.length) {
              slots[slotIndex] = {};
            }
            return { ...b, productionTargets: slots };
          }),
        }));
      },
      craftNow: (buildingId) => {
        const state = get();
        const building = state.buildings.find(b => b.id === buildingId);
        if (!building) return { ok: false, reason: '找不到这座建筑' };
        const isCraftHall = building.type === 'pill_hall' || building.type === 'forge_hall' || building.type === 'talisman_hall';
        if (!isCraftHall) return { ok: false, reason: '只有丹堂、炼器堂、符堂可以开炉' };
        if (building.status !== 'active') return { ok: false, reason: `${buildingName(building)}已停运，请先启用` };

        const targets = (building.productionTargets || []).filter(t => t && (t.pillType || t.artifactType || t.talismanType));
        if (targets.length === 0) return { ok: false, reason: '尚未设置生产目标，请先选择要炼制的丹方/图谱/符谱' };

        // 在岗弟子：与月结同一口径（building.assignedDisciples → state.disciples）
        const assigned = (building.assignedDisciples || [])
          .map(id => state.disciples.find(d => d.id === id))
          .filter((d): d is Disciple => !!d);
        if (assigned.length === 0) return { ok: false, reason: `${buildingName(building)}没有在岗弟子，请先在「弟子分配」安排人手` };

        // 预估可支配贡献：与月结一致，避免月初贡献为 0 就一律跳过
        const projected = assigned.map(d => ({
          ...d,
          contributionPoints: (d.contributionPoints || 0) + computeMonthlyContribution(d, building),
        }));

        // 原料副本：produceWorkBuilding 会就地扣减，绝不直接改 state
        const mats = { herbs: state.herbInventory, iron: state.ironInventory, paper: state.paperInventory };
        const specialMats = { ...state.specialMaterials };
        const prods = produceWorkBuilding(building, state, mats, specialMats, projected);

        const date = { year: state.year, month: state.month };
        const produced: { name: string; quantity: number }[] = [];
        const warnings: string[] = [];
        let herbDelta = 0, ironDelta = 0, paperDelta = 0;
        const specialDelta: Partial<Record<SpecialResourceId, number>> = {};
        const contributionByDisciple = new Map<string, number>();

        for (const prod of prods) {
          const itemName = prod.pillType ? PILL_CONFIGS[prod.pillType]?.name
            : prod.artifactType ? ARTIFACT_CONFIGS[prod.artifactType]?.name
            : prod.talismanType ? TALISMAN_CONFIGS[prod.talismanType]?.name : '未知';
          if (prod.skippedReason) {
            warnings.push(`${itemName}：${prod.skippedReason}`);
            continue;
          }
          if (prod.quantity <= 0) continue;

          // 原料消耗（用函数返回的真实消耗量，而非副本差值）
          herbDelta += prod.herbsConsumed;
          ironDelta += prod.ironConsumed;
          paperDelta += prod.paperConsumed;
          for (const [id, amount] of Object.entries(prod.specialConsumed)) {
            const key = id as SpecialResourceId;
            specialDelta[key] = (specialDelta[key] || 0) + amount;
          }
          // 贡献按在岗弟子均摊，与月结同源
          if (prod.contributionCost > 0 && prod.discipleIds.length > 0) {
            const per = Math.ceil(prod.contributionCost / prod.discipleIds.length);
            for (const did of prod.discipleIds) contributionByDisciple.set(did, (contributionByDisciple.get(did) || 0) + per);
          }

          produced.push({ name: itemName || '成品', quantity: prod.quantity });
        }

        if (produced.length === 0) {
          const detail = warnings.length > 0 ? warnings.join('；') : '原料不足或没有可用的在岗弟子';
          return { ok: false, reason: `本次未能开炉：${detail}` };
        }

        // 库存写回：成品入库、原料扣减
        const pillInventory = state.pillInventory.map(item => ({ ...item }));
        const artifactInventory = state.artifactInventory.map(item => ({ ...item }));
        const talismanInventory = state.talismanInventory.map(item => ({ ...item }));
        for (const prod of prods) {
          if (prod.quantity <= 0 || prod.skippedReason) continue;
          if (prod.pillType) {
            const ex = pillInventory.find(p => p.type === prod.pillType);
            if (ex) ex.quantity += prod.quantity; else pillInventory.push({ type: prod.pillType, quantity: prod.quantity });
          } else if (prod.artifactType) {
            const ex = artifactInventory.find(a => a.type === prod.artifactType);
            if (ex) ex.quantity += prod.quantity; else artifactInventory.push({ type: prod.artifactType, quantity: prod.quantity });
          } else if (prod.talismanType) {
            const ex = talismanInventory.find(t => t.type === prod.talismanType);
            if (ex) ex.quantity += prod.quantity; else talismanInventory.push({ type: prod.talismanType, quantity: prod.quantity });
          }
        }
        const specialMaterials = { ...state.specialMaterials };
        for (const [id, amount] of Object.entries(specialDelta)) {
          const key = id as SpecialResourceId;
          specialMaterials[key] = Math.max(0, (specialMaterials[key] || 0) - amount);
        }
        // 贡献扣减：手动操作即时生效（月结里的麦单是延后统一扣，这里没有那层时序，故直接扣）
        const disciples = state.disciples.map(d => {
          const cost = contributionByDisciple.get(d.id) || 0;
          return cost > 0 ? { ...d, contributionPoints: Math.max(0, (d.contributionPoints || 0) - cost) } : d;
        });

        const craftCountDelta = prods.reduce((delta, prod) => {
          if (prod.quantity <= 0 || prod.skippedReason) return delta;
          delta.monthlyCraft += prod.quantity;
          if (prod.pillType) delta.pillCraftCount += prod.quantity;
          if (prod.artifactType) delta.artifactCraftCount += prod.quantity;
          if (prod.talismanType) delta.talismanCraftCount += prod.quantity;
          return delta;
        }, { monthlyCraft: 0, pillCraftCount: 0, artifactCraftCount: 0, talismanCraftCount: 0 });
        const summary = produced.map(p => `${p.name}×${p.quantity}`).join('、');
        const notifs = [...state.notifications];
        notifs.unshift(createNotification('success', '开炉成', `${buildingName(building)}开炉，产出 ${summary}`, date));
        for (const w of warnings) {
          notifs.unshift(createNotification('warning', '开炉跳过', `${buildingName(building)}·${w}`, date));
        }

        set({
          herbInventory: Math.max(0, state.herbInventory - herbDelta),
          ironInventory: Math.max(0, state.ironInventory - ironDelta),
          paperInventory: Math.max(0, state.paperInventory - paperDelta),
          specialMaterials,
          pillInventory,
          artifactInventory,
          talismanInventory,
          disciples,
          taskCounters: {
            ...state.taskCounters,
            pillCraftCount: (state.taskCounters.pillCraftCount || 0) + craftCountDelta.pillCraftCount,
            artifactCraftCount: (state.taskCounters.artifactCraftCount || 0) + craftCountDelta.artifactCraftCount,
            talismanCraftCount: (state.taskCounters.talismanCraftCount || 0) + craftCountDelta.talismanCraftCount,
          },
          monthlyTaskCounters: {
            ...state.monthlyTaskCounters,
            monthlyCraft: (state.monthlyTaskCounters.monthlyCraft || 0) + craftCountDelta.monthlyCraft,
          },
          notifications: notifs.slice(0, 50),
        });

        return { ok: true, produced, reason: warnings.length > 0 ? `另有 ${warnings.length} 项未成：${warnings.join('；')}` : undefined };
      },
      setBuildingContributionSettings: (buildingId, settings) => {
        set(state => ({
          buildings: state.buildings.map(b =>
            b.id === buildingId ? {
              ...b,
              contributionSettings: {
                ...b.contributionSettings,
                ...settings,
              },
            } : b
          ),
        }));
      },
      exchangeItemByDisciple: (discipleId, kind, itemType, legacyCostParam) => {
        const state = get();
        const disciple = state.disciples.find(d => d.id === discipleId);
        if (!disciple) return { ok: false, reason: '弟子不存在' };
        const legacyErr = legacyExchangeParamError(legacyCostParam);
        if (legacyErr) return { ok: false, reason: legacyErr };
        const contributionCost = getItemContributionUnitPrice(kind, itemType);
        if (!Number.isFinite(contributionCost) || !Number.isInteger(contributionCost) || contributionCost <= 0) {
          return { ok: false, reason: '该物品暂无固定兑换价格' };
        }
        // 校验物品库存
        let invKey: 'pillInventory' | 'artifactInventory' | 'talismanInventory' | 'beastInventory' | null = null;
        if (kind === 'pill') invKey = 'pillInventory';
        else if (kind === 'artifact') invKey = 'artifactInventory';
        else if (kind === 'talisman') invKey = 'talismanInventory';
        else if (kind === 'beast') invKey = 'beastInventory';
        if (!invKey) return { ok: false, reason: '未知物品类型' };
        const item = state[invKey].find(i => i.type === itemType);
        // 只有丹药走“服用”路径才吃上品（装备槽不吃上品）；此前不看 kind 一律按 pill: 前缀查，
        // 对符箓/法器/灵兽属残留误查。
        const refinedKey = `pill:${itemType}`;
        const refinedAvailable = kind === 'pill' && (state.refinedItems[refinedKey] ?? 0) > 0;
        if ((!item || item.quantity <= 0) && !refinedAvailable) return { ok: false, reason: '物品库存不足' };
        if (disciple.contributionPoints < contributionCost) {
          return { ok: false, reason: `贡献不足（需${contributionCost}，现有${Math.floor(disciple.contributionPoints)}）` };
        }

        // 扣贡献 + 减库存 + 给弟子物品（直接进弟子装备槽，若弟子已有装备则进不了装备槽——先尝试装备，装备失败则直接丢弃？
        // 按修仙游戏常规：兑换后直接装到对应槽位；若已有则保留在宗门仓库但扣贡献。
        // 更简单通用：直接发放给弟子——但弟子 Inventory 未实现，所以兑换等同于"给弟子装备一件"（或直接消耗贡献，作为弟子获得了物品）。
        // 为避免复杂度：此处实现为"弟子消耗贡献，从仓库取走一件物品"，物品归属到弟子的当前装备槽位；若槽位已有，物品视为被弟子领用（消耗），同时给弟子小幅满意度奖励。
        let slot: 'artifact' | 'talisman' | 'beast' | null = null;
        if (kind === 'artifact') slot = 'artifact';
        else if (kind === 'talisman') slot = 'talisman';
        else if (kind === 'beast') slot = 'beast';
        // 丹药类不进装备槽，直接给弟子加 buff（恢复/增寿等简单实现：加满意度+小额突破加成）
        const newBalance = disciple.contributionPoints - contributionCost;
        set(state => {
          const useRefined = slot === null && (state.refinedItems[refinedKey] ?? 0) > 0;
          const invPatch: Partial<GameState> = {};
          const nextDisciples = state.disciples.map(d => {
            if (d.id !== discipleId) return d;
            const patch: Partial<Disciple> = {
              contributionPoints: newBalance,
              // 兑换物品奖励小幅满意度（物品到手本身就是一种激励）
              satisfaction: Math.min(100, d.satisfaction + 2),
            };
            if (slot) {
              // 装备槽：旧装备归还仓库、新装备扣 1 件、灵兽同步寿元上限
              const eq = equipFromWarehouse(state, d, slot, itemType);
              Object.assign(invPatch, eq.inventory);
              Object.assign(patch, eq.equipped);
            } else {
              // 丹药类：复用唯一服用算法（含首次延寿幂等）
              Object.assign(patch, computePillConsumptionPatch(d, itemType as PillType, useRefined));
            }
            return { ...d, ...patch };
          });
          if (slot === null && !useRefined) {
            Object.assign(invPatch, adjustInventoryInState(state, invKey!, itemType, -1));
          }
          // 兑换物品扣贡献流水
          const logEntry: ContributionLog = {
            id: newId('contribution'),
            discipleId,
            date: { year: state.year, month: state.month },
            type: 'deduct',
            amount: -contributionCost,
            balance: newBalance,
            description: `兑换物品「${displayItemName(kind, itemType)}」，扣除 ${contributionCost} 贡献`,
          };
          return {
            ...state,
            ...invPatch,
            refinedItems: useRefined
              ? { ...state.refinedItems, [refinedKey]: (state.refinedItems[refinedKey] ?? 0) - 1 }
              : state.refinedItems,
            disciples: nextDisciples,
            contributionLogs: [logEntry, ...state.contributionLogs].slice(0, 5000),
          };
        });
        const st = get();
        const notif = createNotification(
          'info',
          '弟子兑换成功',
          `${disciple.name} 花费 ${contributionCost} 贡献兑换了一件「${displayItemName(kind, itemType)}」`,
          { year: st.year, month: st.month }
        );
        set(state => ({ notifications: [notif, ...state.notifications].slice(0, 50) }));
        return { ok: true };
      },
      giftItemToDisciple: (discipleId, kind, itemType, satisfactionBonus) => {
        const state = get();
        const disciple = state.disciples.find(d => d.id === discipleId);
        if (!disciple) return { ok: false, reason: '弟子不存在' };
        let invKey: 'pillInventory' | 'artifactInventory' | 'talismanInventory' | 'beastInventory' | null = null;
        if (kind === 'pill') invKey = 'pillInventory';
        else if (kind === 'artifact') invKey = 'artifactInventory';
        else if (kind === 'talisman') invKey = 'talismanInventory';
        else if (kind === 'beast') invKey = 'beastInventory';
        if (!invKey) return { ok: false, reason: '未知物品类型' };
        const item = state[invKey].find(i => i.type === itemType);
        // 同上：只有丹药服用路径吃上品，其余 kind 不得去查 pill: 前缀的键。
        const refinedAvailable = kind === 'pill' && (state.refinedItems[`pill:${itemType}`] ?? 0) > 0;
        if ((!item || item.quantity <= 0) && !refinedAvailable) return { ok: false, reason: '物品库存不足' };

        // 默认满意度：丹药 +10，法器 +15，符箓 +10，灵兽 +20
        const defaultGain =
          kind === 'beast' ? 20 :
          kind === 'artifact' ? 15 : 10;
        const gain = typeof satisfactionBonus === 'number' ? satisfactionBonus : defaultGain;

        let slot: 'artifact' | 'talisman' | 'beast' | null = null;
        if (kind === 'artifact') slot = 'artifact';
        else if (kind === 'talisman') slot = 'talisman';
        else if (kind === 'beast') slot = 'beast';

        set(state => {
          const useRefined = slot === null && (state.refinedItems[`pill:${itemType}`] ?? 0) > 0;
          const invPatch: Partial<GameState> = {};
          const nextDisciples = state.disciples.map(d => {
            if (d.id !== discipleId) return d;
            const patch: Partial<Disciple> = {
              satisfaction: Math.min(100, d.satisfaction + gain),
            };
            if (slot) {
              // 装备槽：旧装备归还仓库、新装备扣 1 件、灵兽同步寿元上限
              const eq = equipFromWarehouse(state, d, slot, itemType);
              Object.assign(invPatch, eq.inventory);
              Object.assign(patch, eq.equipped);
            } else {
              // 丹药类：复用唯一服用算法（含首次延寿幂等）
              Object.assign(patch, computePillConsumptionPatch(d, itemType as PillType, useRefined));
            }
            return { ...d, ...patch };
          });
          if (slot === null && !useRefined) {
            Object.assign(invPatch, adjustInventoryInState(state, invKey!, itemType, -1));
          }
          return {
            ...state,
            ...invPatch,
            refinedItems: useRefined
              ? { ...state.refinedItems, [`pill:${itemType}`]: (state.refinedItems[`pill:${itemType}`] ?? 0) - 1 }
              : state.refinedItems,
            disciples: nextDisciples,
          };
        });
        const st = get();
        const notif = createNotification(
          'success',
          '已赠送弟子',
          `将「${displayItemName(kind, item.type)}」赠给 ${disciple.name}，满意度 +${gain}`,
          { year: st.year, month: st.month }
        );
        set(state => ({ notifications: [...state.notifications, notif] }));
        return { ok: true };
      },
      equipItem: (discipleId: string, slot: 'artifact' | 'talisman' | 'beast', type: string): boolean => {
        const state = get();
        const disciple = state.disciples.find(d => d.id === discipleId);
        if (!disciple) return false;

        // 校验库存中有该物品
        let hasItem = false;
        if (slot === 'artifact') {
          hasItem = (state.artifactInventory.find(a => a.type === type)?.quantity ?? 0) > 0;
        } else if (slot === 'talisman') {
          hasItem = (state.talismanInventory.find(t => t.type === type)?.quantity ?? 0) > 0;
        } else if (slot === 'beast') {
          hasItem = (state.beastInventory.find(b => b.type === type)?.quantity ?? 0) > 0;
        }
        if (!hasItem) return false;

        set(state => {
          // 若该槽已有装备，归还旧装备到库存
          const oldEquipped = disciple[slot === 'artifact' ? 'equippedArtifact' : slot === 'talisman' ? 'equippedTalisman' : 'equippedBeast'];
          let newArtifactInv = state.artifactInventory.map(a => ({ ...a }));
          let newTalismanInv = state.talismanInventory.map(t => ({ ...t }));
          let newBeastInv = state.beastInventory.map(b => ({ ...b }));

          if (oldEquipped) {
            if (slot === 'artifact') {
              const ex = newArtifactInv.find(a => a.type === oldEquipped);
              if (ex) ex.quantity += 1; else newArtifactInv.push({ type: oldEquipped as ArtifactType, quantity: 1 });
            } else if (slot === 'talisman') {
              const ex = newTalismanInv.find(t => t.type === oldEquipped);
              if (ex) ex.quantity += 1; else newTalismanInv.push({ type: oldEquipped as TalismanType, quantity: 1 });
            } else {
              const ex = newBeastInv.find(b => b.type === oldEquipped);
              if (ex) ex.quantity += 1; else newBeastInv.push({ type: oldEquipped as BeastType, quantity: 1 });
            }
          }

          // 从库存扣除新装备
          if (slot === 'artifact') {
            const ex = newArtifactInv.find(a => a.type === type);
            if (ex) { ex.quantity -= 1; if (ex.quantity <= 0) newArtifactInv = newArtifactInv.filter(a => a.type !== type); }
          } else if (slot === 'talisman') {
            const ex = newTalismanInv.find(t => t.type === type);
            if (ex) { ex.quantity -= 1; if (ex.quantity <= 0) newTalismanInv = newTalismanInv.filter(t => t.type !== type); }
          } else {
            const ex = newBeastInv.find(b => b.type === type);
            if (ex) { ex.quantity -= 1; if (ex.quantity <= 0) newBeastInv = newBeastInv.filter(b => b.type !== type); }
          }

          // 灵兽寿命加成：装备时增加，卸下旧灵兽时扣除
          let lifespanDelta = 0;
          if (slot === 'beast') {
            if (oldEquipped) {
              const oldBeastCfg = BEAST_CONFIGS[oldEquipped as BeastType];
              lifespanDelta -= oldBeastCfg?.lifespanBonus ?? 0;
            }
            const newBeastCfg = BEAST_CONFIGS[type as BeastType];
            lifespanDelta += newBeastCfg?.lifespanBonus ?? 0;
          }

          return {
            artifactInventory: newArtifactInv,
            talismanInventory: newTalismanInv,
            beastInventory: newBeastInv,
            disciples: state.disciples.map(d =>
              d.id === discipleId
                ? {
                    ...d,
                    equippedArtifact: slot === 'artifact' ? type as ArtifactType : d.equippedArtifact,
                    equippedTalisman: slot === 'talisman' ? type as TalismanType : d.equippedTalisman,
                    equippedBeast: slot === 'beast' ? type as BeastType : d.equippedBeast,
                    ...(lifespanDelta !== 0 ? { maxAge: d.maxAge + lifespanDelta } : {}),
                  }
                : d
            ),
          };
        });
        return true;
      },
      unequipItem: (discipleId: string, slot: 'artifact' | 'talisman' | 'beast') => {
        set(state => {
          const disciple = state.disciples.find(d => d.id === discipleId);
          if (!disciple) return state;
          const oldEquipped = disciple[slot === 'artifact' ? 'equippedArtifact' : slot === 'talisman' ? 'equippedTalisman' : 'equippedBeast'];
          if (!oldEquipped) return state;

          const newArtifactInv = state.artifactInventory.map(a => ({ ...a }));
          const newTalismanInv = state.talismanInventory.map(t => ({ ...t }));
          const newBeastInv = state.beastInventory.map(b => ({ ...b }));
          if (slot === 'artifact') {
            const ex = newArtifactInv.find(a => a.type === oldEquipped);
            if (ex) ex.quantity += 1; else newArtifactInv.push({ type: oldEquipped as ArtifactType, quantity: 1 });
          } else if (slot === 'talisman') {
            const ex = newTalismanInv.find(t => t.type === oldEquipped);
            if (ex) ex.quantity += 1; else newTalismanInv.push({ type: oldEquipped as TalismanType, quantity: 1 });
          } else {
            const ex = newBeastInv.find(b => b.type === oldEquipped);
            if (ex) ex.quantity += 1; else newBeastInv.push({ type: oldEquipped as BeastType, quantity: 1 });
          }

          // 灵兽寿命加成：卸下时扣除
          let lifespanDelta = 0;
          if (slot === 'beast' && oldEquipped) {
            const oldBeastCfg = BEAST_CONFIGS[oldEquipped as BeastType];
            lifespanDelta -= oldBeastCfg?.lifespanBonus ?? 0;
          }

          return {
            artifactInventory: newArtifactInv,
            talismanInventory: newTalismanInv,
            beastInventory: newBeastInv,
            disciples: state.disciples.map(d =>
              d.id === discipleId
                ? {
                    ...d,
                    equippedArtifact: slot === 'artifact' ? null : d.equippedArtifact,
                    equippedTalisman: slot === 'talisman' ? null : d.equippedTalisman,
                    equippedBeast: slot === 'beast' ? null : d.equippedBeast,
                    ...(lifespanDelta !== 0 ? { maxAge: d.maxAge + lifespanDelta } : {}),
                  }
                : d
            ),
          };
        });
      },

      // 弟子背包：从宗门仓库转移物品到弟子背包
      giveItemToDisciple: (discipleId, kind, itemType, quantity = 1) => {
        const state = get();
        const disciple = state.disciples.find(d => d.id === discipleId);
        if (!disciple) return { ok: false, reason: '弟子不存在' };
        if (quantity < 1) return { ok: false, reason: '数量必须大于 0' };
        let invKey: 'pillInventory' | 'artifactInventory' | 'talismanInventory' | 'beastInventory' | null = null;
        if (kind === 'pill') invKey = 'pillInventory';
        else if (kind === 'artifact') invKey = 'artifactInventory';
        else if (kind === 'talisman') invKey = 'talismanInventory';
        else if (kind === 'beast') invKey = 'beastInventory';
        if (!invKey) return { ok: false, reason: '未知物品类型' };
        const item = state[invKey].find(i => i.type === itemType);
        if (!item || item.quantity < quantity) return { ok: false, reason: '物品库存不足' };
        // 与读档同源的校验入口构造背包条目（仓库命中已保证 itemType 合法）
        const entry = normalizeBackpackItems([{ kind, itemType, quantity }])[0];
        if (!entry) return { ok: false, reason: '未知物品类型' };
        const key = invKey;

        set(state => {
          const nextDisciples = state.disciples.map(d => {
            if (d.id !== discipleId) return d;
            const bp = d.backpack ? [...d.backpack] : [];
            const existing = bp.find(b => b.kind === entry.kind && b.itemType === entry.itemType);
            if (existing) {
              existing.quantity += quantity;
            } else {
              bp.push({ ...entry });
            }
            return { ...d, backpack: bp };
          });
          return { ...adjustInventoryInState(state, key, itemType, -quantity), disciples: nextDisciples };
        });
        return { ok: true };
      },

      // 弟子背包：从弟子背包取回物品到宗门仓库
      takeItemFromDisciple: (discipleId, kind, itemType, quantity = 1) => {
        const state = get();
        const disciple = state.disciples.find(d => d.id === discipleId);
        if (!disciple) return { ok: false, reason: '弟子不存在' };
        if (quantity < 1) return { ok: false, reason: '数量必须大于 0' };
        const bpItem = disciple.backpack?.find(b => b.kind === kind && b.itemType === itemType);
        if (!bpItem || bpItem.quantity < quantity) return { ok: false, reason: '弟子背包物品不足' };

        // 阶段 5d：原材料直接是 kind='material' + ResourceId，不再解析旧前缀/中文名
        if (kind === 'material') {
          if (!isResourceId(itemType)) return { ok: false, reason: '未知材料' };
          const materialId = itemType;
          set(state => {
            const patch: Partial<GameState> = { ...withMaterial(state, materialId, quantity) };
            const nextDisciples = state.disciples.map(d => {
              if (d.id !== discipleId) return d;
              const bp = (d.backpack || []).map(b =>
                b.kind === 'material' && b.itemType === materialId
                  ? { ...b, quantity: b.quantity - quantity }
                  : b,
              ).filter(b => b.quantity > 0);
              return { ...d, backpack: bp };
            });
            return { ...patch, disciples: nextDisciples };
          });
          return { ok: true };
        }

        let invKey: 'pillInventory' | 'artifactInventory' | 'talismanInventory' | 'beastInventory' | null = null;
        if (kind === 'pill') invKey = 'pillInventory';
        else if (kind === 'artifact') invKey = 'artifactInventory';
        else if (kind === 'talisman') invKey = 'talismanInventory';
        else if (kind === 'beast') invKey = 'beastInventory';
        if (!invKey) return { ok: false, reason: '未知物品类型' };
        const key = invKey;

        set(state => {
          const nextDisciples = state.disciples.map(d => {
            if (d.id !== discipleId) return d;
            const bp = (d.backpack || []).map(b => {
              if (b.kind === kind && b.itemType === itemType) {
                return { ...b, quantity: b.quantity - quantity };
              }
              return b;
            }).filter(b => b.quantity > 0);
            return { ...d, backpack: bp };
          });
          return { ...adjustInventoryInState(state, key, itemType, quantity), disciples: nextDisciples };
        });
        return { ok: true };
      },

      // 弟子用贡献兑换原材料（基础或特殊），转移到弟子背包
      exchangeMaterialByDisciple: (discipleId, resourceId, quantity, legacyCostParam) => {
        const state = get();
        const disciple = state.disciples.find(d => d.id === discipleId);
        if (!disciple) return { ok: false, reason: '弟子不存在' };
        if (!isValidExchangeQuantity(quantity)) return { ok: false, reason: '兑换数量必须为大于等于 1 的整数' };
        const legacyErr = legacyExchangeParamError(legacyCostParam);
        if (legacyErr) return { ok: false, reason: legacyErr };
        const unitPrice = getMaterialContributionUnitPrice(resourceId);
        const totalCost = unitPrice * quantity;
        if (!Number.isInteger(unitPrice) || unitPrice <= 0 || !Number.isFinite(totalCost) || !Number.isInteger(totalCost) || totalCost <= 0) {
          return { ok: false, reason: '该材料暂无固定兑换价格' };
        }
        if ((disciple.contributionPoints || 0) < totalCost) return { ok: false, reason: `贡献值不足（需 ${totalCost}）` };

        // 库存校验口径统一走 getMaterialCount
        if (getMaterialCount(state, resourceId) < quantity) return { ok: false, reason: '仓库原材料不足' };
        const displayName = getMaterialName(resourceId);
        const contributionCost = totalCost;

        set(state => {
          const newBalance = (disciple.contributionPoints || 0) - contributionCost;
          const disciplePatch: Partial<Disciple> = { contributionPoints: newBalance };
          // 扣减原材料库存
          const statePatch: Partial<GameState> = { ...withMaterial(state, resourceId, -quantity) };

          // 阶段 5d：原材料用独立 kind='material' 入包，itemType 直接是 ResourceId，不再伪装成法器
          const nextDisciples = state.disciples.map(d => {
            if (d.id !== discipleId) return d;
            const bp = d.backpack ? [...d.backpack] : [];
            const existing = bp.find(b => b.kind === 'material' && b.itemType === resourceId);
            if (existing) {
              existing.quantity += quantity;
            } else {
              bp.push({ kind: 'material', itemType: resourceId, quantity });
            }
            return { ...d, ...disciplePatch, backpack: bp };
          });

          // 贡献流水
          const logEntry: ContributionLog = {
            id: newId('contribution'),
            discipleId,
            date: { year: state.year, month: state.month },
            type: 'deduct',
            amount: -contributionCost,
            balance: newBalance,
            description: `兑换原材料「${displayName}」×${quantity}，扣除 ${contributionCost} 贡献`,
          };
          return { ...statePatch, disciples: nextDisciples, contributionLogs: [logEntry, ...state.contributionLogs].slice(0, 5000) };
        });
        const st = get();
        const notif = createNotification(
          'info',
          '弟子兑换原材料',
          `${disciple.name} 花费 ${contributionCost} 贡献兑换「${displayName}」×${quantity}，已存入其背包，可随时取回`,
          { year: st.year, month: st.month }
        );
        set(state => ({ notifications: [notif, ...state.notifications].slice(0, 50) }));
        return { ok: true };
      },

      // 检查弟子是否可以晋升到下一级（用于 UI 展示阈值提示）
      canPromoteDisciple: (discipleId: string) => {
        const st = get();
        const d = st.disciples.find(x => x.id === discipleId);
        if (!d) return { canPromote: false, nextStatus: null, reason: '弟子不存在' };
        if (d.age < ADULT_AGE) return { canPromote: false, nextStatus: null, reason: '未成年弟子尚不能晋升，成年后方可考核' };
        const rules = st.promotionRules;
        const statusOrder: DiscipleStatus[] = ['servant', 'outer', 'inner', 'core', 'elder'];
        const curIdx = statusOrder.indexOf(d.status as DiscipleStatus);

        // 长老已是最高
        if (curIdx < 0 || curIdx >= statusOrder.length - 1) {
          return { canPromote: false, nextStatus: null, reason: '已是最高身份' };
        }
        const nextStatus = statusOrder[curIdx + 1];

        // ===== servant → outer =====
        if (d.status === 'servant') {
          const rule = rules.servantToOuter;
          const contributionOk =
            (d.lifetimeWorkMerit ?? d.contributionPoints) >= rule.minContribution &&
            d.contributionPoints >= rule.minContribution;
          const rootBoneOk = d.hiddenTalents.rootBone >= rule.minRootBone;
          const realmOk = RealmOrder.indexOf(d.realm) >= RealmOrder.indexOf('qi' as Realm);
          const exceptionalOk = rule.enableExceptional && (d.hiddenTalents.rootBone >= rule.exceptionalThreshold);
          if (contributionOk && (rootBoneOk || realmOk)) {
            return {
              canPromote: true, nextStatus,
              reason: '达标：贡献达标且根骨或境界满足',
              minContribution: rule.minContribution, minRootBone: rule.minRootBone,
            };
          }
          if (exceptionalOk) {
            return {
              canPromote: true, nextStatus,
              reason: `破格：根骨 ≥${rule.exceptionalThreshold}（不扣贡献）`,
              minRootBone: rule.exceptionalThreshold,
            };
          }
          const missing: string[] = [];
          if (!contributionOk) missing.push(`贡献不足（${Math.floor(d.contributionPoints)}/${rule.minContribution}）`);
          if (!rootBoneOk && !exceptionalOk) missing.push(`根骨不足（${d.hiddenTalents.rootBone}/${rule.minRootBone}；破格需≥${rule.exceptionalThreshold}）`);
          return {
            canPromote: false, nextStatus, reason: missing.join('；'),
            minContribution: rule.minContribution, minRootBone: rule.minRootBone,
          };
        }

        // ===== outer → inner =====
        if (d.status === 'outer') {
          const rule = rules.outerToInner;
          const minRealmIdx = RealmOrder.indexOf(rule.minRealm);
          const curRealmIdx = RealmOrder.indexOf(d.realm);
          const contributionOk =
            (d.lifetimeWorkMerit ?? d.contributionPoints) >= rule.minContribution &&
            d.contributionPoints >= rule.minContribution;
          const realmOk = curRealmIdx >= minRealmIdx;
          if (contributionOk && realmOk) {
            return {
              canPromote: true, nextStatus,
              reason: '达标：贡献和境界均满足',
              minContribution: rule.minContribution, minRealm: RealmNames[rule.minRealm],
            };
          }
          const missing: string[] = [];
          if (!contributionOk) missing.push(`贡献不足（${Math.floor(d.contributionPoints)}/${rule.minContribution}）`);
          if (!realmOk) missing.push(`境界不足（需达到${RealmNames[rule.minRealm]}）`);
          return {
            canPromote: false, nextStatus, reason: missing.join('；'),
            minContribution: rule.minContribution, minRealm: RealmNames[rule.minRealm],
          };
        }

        // ===== inner → core =====
        if (d.status === 'inner') {
          const rule = rules.innerToCore;
          const minRealmIdx = RealmOrder.indexOf(rule.minRealm);
          const curRealmIdx = RealmOrder.indexOf(d.realm);
          const contributionOk =
            (d.lifetimeWorkMerit ?? d.contributionPoints) >= rule.minContribution &&
            d.contributionPoints >= rule.minContribution;
          const realmOk = curRealmIdx >= minRealmIdx;
          if (contributionOk && realmOk) {
            return {
              canPromote: true, nextStatus,
              reason: '达标：贡献和境界均满足',
              minContribution: rule.minContribution, minRealm: RealmNames[rule.minRealm],
            };
          }
          const missing: string[] = [];
          if (!contributionOk) missing.push(`贡献不足（${Math.floor(d.contributionPoints)}/${rule.minContribution}）`);
          if (!realmOk) missing.push(`境界不足（需达到${RealmNames[rule.minRealm]}）`);
          return {
            canPromote: false, nextStatus, reason: missing.join('；'),
            minContribution: rule.minContribution, minRealm: RealmNames[rule.minRealm],
          };
        }

        // ===== core → elder =====
        if (d.status === 'core') {
          const rule = rules.coreToElder;
          const minRealmIdx = RealmOrder.indexOf(rule.minRealm);
          const curRealmIdx = RealmOrder.indexOf(d.realm);
          const contributionOk =
            (d.lifetimeWorkMerit ?? d.contributionPoints) >= rule.minContribution &&
            d.contributionPoints >= rule.minContribution;
          const realmOk = curRealmIdx >= minRealmIdx;
          if (contributionOk && realmOk) {
            return {
              canPromote: true, nextStatus,
              reason: '达标：贡献和境界均满足',
              minContribution: rule.minContribution, minRealm: RealmNames[rule.minRealm],
            };
          }
          const missing: string[] = [];
          if (!contributionOk) missing.push(`贡献不足（${Math.floor(d.contributionPoints)}/${rule.minContribution}）`);
          if (!realmOk) missing.push(`境界不足（需达到${RealmNames[rule.minRealm]}）`);
          return {
            canPromote: false, nextStatus, reason: missing.join('；'),
            minContribution: rule.minContribution, minRealm: RealmNames[rule.minRealm],
          };
        }

        return { canPromote: false, nextStatus: null, reason: '当前状态无法晋升' };
      },

      // 玩家手动提升弟子身份（每次晋升一级）。成功后：扣贡献（破格提升不扣）+ 调岗+调居所 + 写流水 + 返回结果
      promoteDisciple: (discipleId: string) => {
        const st = get();
        const d = st.disciples.find(x => x.id === discipleId);
        if (!d) return { ok: false, reason: '弟子不存在' };
        const { canPromote, nextStatus } = st.canPromoteDisciple(discipleId);
        if (!canPromote || !nextStatus) {
          const info = st.canPromoteDisciple(discipleId);
          return { ok: false, reason: info.reason || '晋升条件未满足' };
        }
        const rules = st.promotionRules;
        let cost = 0;  // 贡献扣费
        let deductionDesc = '';
        // 判断是否为破格提升（仅 servant→outer 可能破格）
        if (d.status === 'servant') {
          const rule = rules.servantToOuter;
          const contributionOk =
            (d.lifetimeWorkMerit ?? d.contributionPoints) >= rule.minContribution &&
            d.contributionPoints >= rule.minContribution;
          const rootBoneOk = d.hiddenTalents.rootBone >= rule.minRootBone;
          const realmOk = RealmOrder.indexOf(d.realm) >= RealmOrder.indexOf('qi' as Realm);
          const exceptional = rule.enableExceptional && (d.hiddenTalents.rootBone >= rule.exceptionalThreshold);
          if (contributionOk && (rootBoneOk || realmOk)) {
            cost = rule.minContribution;
            deductionDesc = `晋升外门弟子，扣除 ${cost} 贡献`;
          } else if (exceptional) {
            cost = 0;
            deductionDesc = `破格晋升外门弟子（根骨优异，不扣贡献）`;
          }
        } else if (d.status === 'outer') {
          cost = rules.outerToInner.minContribution;
          deductionDesc = `晋升内门弟子，扣除 ${cost} 贡献`;
        } else if (d.status === 'inner') {
          cost = rules.innerToCore.minContribution;
          deductionDesc = `晋升核心弟子，扣除 ${cost} 贡献`;
        } else if (d.status === 'core') {
          cost = rules.coreToElder.minContribution;
          deductionDesc = `晋升长老，扣除 ${cost} 贡献`;
        }
        const newBalance = Math.max(0, d.contributionPoints - cost);

        // 调整建筑：从旧工作建筑中移除（居所保留，等下 autoAssignResidence 覆盖）；
        // 若该弟子是堂主则同步解除 managerLocked 与 managingBuilding
        const wasManager = st.buildings.some(b => b.managerId === discipleId);
        let newBuildings = st.buildings.map(b => ({
          ...clearManager(b, discipleId),
          assignedDisciples: (b.type === 'outer_residence' || b.type === 'inner_residence' || b.type === 'core_residence' || b.type === 'cave_mansion')
            ? b.assignedDisciples
            : b.assignedDisciples.filter(id => id !== discipleId),
        }));

        // 如果新身份是长老：不再参与生产（居所由 autoAssignResidence 处理）
        if (nextStatus === 'elder') {
          newBuildings = newBuildings.map(b => ({
            ...b,
            assignedDisciples: b.assignedDisciples.filter(id => id !== discipleId),
          }));
        } else {
          // 自动分配新工作建筑
          const workRes = autoAssignBuilding({ ...d, status: nextStatus }, newBuildings);
          newBuildings = workRes.newBuildings;
        }
        // 重新分配居所
        const resRes = autoAssignResidence({ ...d, status: nextStatus }, newBuildings);
        newBuildings = resRes.newBuildings;

        // 构造流水
        const currentDate = { year: st.year, month: st.month };
        const logEntry: ContributionLog = {
          id: newId('contribution'),
          discipleId,
          date: currentDate,
          type: 'promotion',
          amount: -cost,
          balance: newBalance,
          description: deductionDesc,
        };

        // 新身份的岗位 ID：若非长老，从新建筑找分配到的工作建筑
        let newAssignedBuilding: string | null = d.assignedBuilding;
        if (nextStatus !== 'elder') {
          const found = newBuildings.find(b =>
            !(b.type === 'outer_residence' || b.type === 'inner_residence' || b.type === 'core_residence' || b.type === 'cave_mansion') &&
            b.assignedDisciples.includes(discipleId)
          );
          newAssignedBuilding = found?.id ?? null;
        } else {
          newAssignedBuilding = null;
        }

        set(state => ({
          disciples: state.disciples.map(x =>
            x.id === discipleId
              ? { ...x, status: nextStatus, contributionPoints: newBalance, assignedBuilding: newAssignedBuilding, managingBuilding: wasManager ? null : x.managingBuilding, milestones: [{ id: `promotion-${x.id}-${st.year}-${st.month}-${nextStatus}`, date: currentDate, type: 'promotion' as const, title: `晋升为${DiscipleStatusNames[nextStatus]}`, description: `${x.name} 凭贡献晋升身份。` }, ...(x.milestones ?? [])].slice(0, 30) }
              : x
          ),
          buildings: newBuildings,
          contributionLogs: [logEntry, ...state.contributionLogs].slice(0, 5000),
          notifications: [
            createNotification(
              'success',
              '手动晋升',
              `${d.name} 已晋升为「${DiscipleStatusNames[nextStatus]}」${cost > 0 ? `，扣除 ${cost} 贡献` : '（破格）'}`,
              currentDate,
            ),
            ...state.notifications,
          ].slice(0, 50),
        }));
        return { ok: true, newStatus: nextStatus, cost };
      },

      // 身份权威层玩法入口：任命客卿/掌门或撤销。只写 identity/tenures，不碰 status/realm。
      appointDiscipleIdentity: (discipleId: string, identity: 'guest' | 'master' | null) => {
        const st = get();
        const d = st.disciples.find(x => x.id === discipleId);
        if (!d) return { ok: false, reason: '弟子不存在' };
        const current = resolveIdentity(d);
        if (current === 'departed' || current === 'deceased') {
          return { ok: false, reason: '已离宗或已故的弟子无法任命' };
        }
        const date = { year: st.year, month: st.month };
        if (identity === null) {
          if (current !== 'master' && current !== 'guest') {
            return { ok: false, reason: '该弟子没有需要撤销的特殊身份' };
          }
          // 掌门单一权威桥：撤销掌门同步治理层无主（幂等；客卿撤销不涉及治理层）
          if (current === 'master') useReformStore.getState().clearMasterFromGame(discipleId, date);
          const updated = revokeSpecialIdentity(d, date);
          set(state => ({
            disciples: state.disciples.map(x => x.id === discipleId ? updated : x),
            notifications: [createNotification('info', '撤去身份', `${d.name} 已回归弟子名册，待遇与境界不变。`, date), ...state.notifications].slice(0, 50),
          }));
          return { ok: true };
        }
        if (current === identity) {
          return { ok: false, reason: identity === 'guest' ? '该弟子已是客卿' : '该弟子已是掌门' };
        }
        // 掌门单一权威桥：任命掌门同步治理层交接（幂等；若治理层已是该角色则跳过，防止来回震荡）
        if (identity === 'master') useReformStore.getState().adoptMasterFromGame(discipleId, date);
        const updated = identity === 'guest' ? appointGuest(d, date) : appointMaster(d, date);
        const label = identity === 'guest' ? '客卿' : '掌门';
        set(state => ({
          disciples: state.disciples.map(x => x.id === discipleId ? updated : x),
          notifications: [createNotification('success', '任命', `${d.name} 受命为「${label}」，待遇与境界维持原状。`, date), ...state.notifications].slice(0, 50),
        }));
        return { ok: true };
      },
      };
    },
    {
      name: 'sect-game-save',
      storage: createJSONStorage(() => {
        const storage = localStorage;
        let autoSaveWarned = false;
        return {
        getItem: key => {
          try {
            const raw = storage.getItem(key);
            if (raw === null) return null;
            try {
              const envelope = JSON.parse(raw);
              if (envelope && Number.isInteger(envelope.version) && envelope.state) return raw;
            } catch { /* 无法解析的自动档使用同一版本提示 */ }
            return JSON.stringify({ version: -1, state: {} });
          } catch {
            // 隐私模式/存储被禁用时读取也不外抛
            return null;
          }
        },
        setItem: (key, value) => {
          // 契约 3：配额满（QuotaExceededError）或隐私模式下，自动档写盘失败绝不向业务调用方抛异常。
          // 否则 zustand persist 的 set 链会先改内存再抛错，造成 newGame/nextMonth 半途崩溃与半更新状态。
          try {
            const envelope = JSON.parse(value);
            if (envelope && envelope.state) {
              envelope.state.clockSnapshot = useClockStore.getState().getSnapshot();
              storage.setItem(key, JSON.stringify(envelope));
              return;
            }
          } catch { /* 序列化/注入异常或写盘失败时走下方原样兜底写入 */ }
          try {
            storage.setItem(key, value);
          } catch (err) {
            // 吞掉写盘异常，内存状态已完整更新、游戏可继续；仅打一次警告不刷屏
            if (!autoSaveWarned) {
              autoSaveWarned = true;
              console.warn('[存档] 自动档写入本地存储失败（可能空间已满），游戏将在内存中继续；建议立即手动保存或清理旧存档。', err);
            }
          }
        },
        removeItem: key => {
          try { storage.removeItem(key); } catch { /* 存储禁用时忽略 */ }
        },
        };
      }),
      version: 23,
      migrate: () => ({ ...createInitialState(), unsupportedSaveNotice: true }),
      merge: (saved, current) => mergeSavedGame(saved, current),
    }
  )
);
