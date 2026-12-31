import type { Realm, RealmStage, SectIdentity as DiscipleSectIdentity } from '@/types/disciple';
import type { Faction } from '@/types/faction';
import type { GameDate } from '@/types/game';

export type CharacterStatus = 'active' | 'retired' | 'ascended' | 'departed' | 'deceased';

export type SectIdentity = Exclude<
  DiscipleSectIdentity,
  'master' | 'departed' | 'deceased'
>;

export type PositionType =
  | 'sect_master'
  | 'acting_sect_master'
  | 'elder'
  | 'hall_master'
  | 'steward'
  | 'lecturer'
  | 'exploration_leader'
  | 'work_role';

export type AttentionLevel = 'roster' | 'focused' | 'core';
export type HealthState = 'healthy' | 'injured' | 'ill' | 'frail' | 'critical';

export type { GameDate } from '@/types/game';

export interface CharacterAttributes {
  cultivation: number;
  physique: number;
  comprehension: number;
  craft: number;
  management: number;
  teaching: number;
  loyalty: number;
  prestige: number;
  ambition: number;
}

export interface KnownTalent {
  key: string;
  label: string;
  confidence: 'observed' | 'estimated' | 'confirmed';
  source: string;
}

export interface PotentialProfile {
  cultivationCeiling: Realm;
  breakthroughBias: number;
  hiddenTraits: string[];
}

export interface HistoryEntry {
  id: string;
  date: GameDate;
  type: string;
  summary: string;
  importance: 'minor' | 'major' | 'legacy';
}

export interface PositionTenure {
  id: string;
  characterId: string;
  positionType: PositionType;
  facilityId?: string;
  startedAt: GameDate;
  endedAt?: GameDate;
  authority: number;
  performance: number;
  successionPlanCharacterId?: string;
}

export interface Character {
  id: string;
  name: string;
  birthYear: number;
  age: number;
  status: CharacterStatus;
  identity: SectIdentity;
  realm: Realm;
  realmStage: RealmStage;
  roleIds: string[];
  positionIds: string[];
  originGroupId?: string;
  parentCharacterIds: string[];
  mentorId?: string;
  /**
   * 师承是否被玩家在派系面板手动钉住。true 时增量同步不再用弟子账的 master 覆盖，
   * 保护「人物关系」页的手动任命不被月度重投影冲掉。老档无此字段视为 false。
   */
  mentorPinned?: boolean;
  /** 同门好友的角色 ID；与师父一同构成派系影响力的"关系"来源。 */
  friendIds?: string[];
  /**
   * 由弟子性格/志向/背景派生的派系立场倾向（0-100，可多立场）。
   * 仅用于开局具名弟子的政治画像；老档角色无此字段时按属性推断，行为不变。
   */
  politicalBias?: Partial<Record<Faction['stance'], number>>;
  knownTalents: KnownTalent[];
  hiddenPotential?: PotentialProfile;
  attributes: CharacterAttributes;
  health: HealthState;
  attention: AttentionLevel;
  history: HistoryEntry[];
}

export interface LeadershipTransition {
  id: string;
  fromCharacterId?: string;
  toCharacterId: string;
  date: GameDate;
  reason: 'voluntary' | 'deceased' | 'departed' | 'ascended' | 'health' | 'player_confirmed';
  supportBefore: number;
  supportAfter: number;
}

export interface SectLeadership {
  currentMasterCharacterId?: string;
  actingMasterCharacterId?: string;
  successionCandidateIds: string[];
  transitions?: LeadershipTransition[];
  pendingTransition?: { reason: 'voluntary' | 'deceased' | 'departed' | 'ascended' | 'health' | 'player_confirmed'; date: GameDate; previousSupport: number };
}

export interface ReformOrganizationState {
  characters: Record<string, Character>;
  positions: Record<string, PositionTenure>;
  leadership: SectLeadership;
}

export type AgeBand = 'child' | 'youth' | 'adult' | 'elder';
export type RealmBand = 'mortal' | 'qi' | 'foundation' | 'goldenPlus';
export type PopulationIdentity = 'mortal' | 'servant' | 'outer' | 'migrant';
export type JobType = 'farming' | 'crafting' | 'gathering' | 'guarding' | 'study' | 'servant_work' | 'unassigned';

export interface GrowthProfile {
  birthRate: number;
  migrationInRate: number;
  migrationOutRate: number;
  mortalityModifier: number;
  cultivationRate: number;
}

export interface PopulationGroup {
  id: string;
  locationId: string;
  identity: PopulationIdentity;
  ageBands: Record<AgeBand, number>;
  realmBands: Record<RealmBand, number>;
  assignedFacilityId?: string;
  assignedJobType?: JobType;
  householdCount: number;
  morale: number;
  health: number;
  growthProfile: GrowthProfile;
}

export interface PopulationFlowEvent {
  sourceGroupId?: string;
  targetGroupId?: string;
  amount: number;
  reason: 'birth' | 'death' | 'migration_in' | 'migration_out' | 'identity_change' | 'cultivation';
}

export interface MonthlyPopulationReport {
  date: GameDate;
  populationBefore: number;
  populationAfter: number;
  births: number;
  deaths: number;
  migrationIn: number;
  migrationOut: number;
  cultivationUpgrades: number;
  flows: PopulationFlowEvent[];
}

/** 年度外部迁入（天下宗门慕名来投）：只记来源与人数，不生成具名角色。 */
export interface AnnualMigrationInflow {
  sectId: string;
  name: string;
  count: number;
}

export interface AnnualPopulationReport extends MonthlyPopulationReport {
  ageBandTotals: Record<AgeBand, number>;
  realmBandTotals: Record<RealmBand, number>;
  identityTotals: Record<PopulationIdentity, number>;
}

export type CandidateStatus = 'observing' | 'focused' | 'named' | 'returned' | 'departed';
export type CandidateDiscoverySource = 'spirit_test' | 'work_performance' | 'lecture' | 'steward_recommendation' | 'exploration' | 'chance_encounter';

export interface Candidate {
  id: string;
  displayName: string;
  sourceGroupId: string;
  ageBand: AgeBand;
  realmBand: RealmBand;
  discoveredAt: GameDate;
  observationUntilYear: number;
  status: CandidateStatus;
  discoverySource: CandidateDiscoverySource;
  knownTags: KnownTalent[];
  estimatedCeiling: Realm;
  potentialRange: { min: number; max: number };
  discoveryReason: string;
  hiddenPotential: PotentialProfile;
}

export interface CandidateRoster {
  candidates: Record<string, Candidate>;
  focusedIds: string[];
}
