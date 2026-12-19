import type { GameDate } from '@/domain/reform/types';
import type { SettlementEffect } from '@/types/settlement';

/** 派系诉求的目标类型。 */
export type FactionDemandKind = 'position' | 'resource' | 'policy' | 'facility';

/**
 * 派系诉求目标、岗位与资源的中文名——UI 展示唯一来源。
 * 覆盖 factionPolitics 生成的全部 targetId 与常见岗位/资源 key，避免英文 key 直显。
 */
export const FACTION_TARGET_LABEL: Record<string, string> = {
  // 诉求 targetId
  any_seat: '任意席位', army_seat: '军务席位', defense: '防御事务', materials: '玄铁物资',
  private_tribute: '私产纳贡令', promotion: '晋升法则', secret_library: '藏经阁', spiritStones: '灵石',
  // 旧档/历史遗留的英文 targetId，统一中文化，避免英文混入叙事
  elder_seat: '长老席位', guard_seat: '护山席位',
  council_seat: '议事席位', hall_seat: '堂主席位', finance: '财务事务',
  army: '军务', agriculture: '农事', charity: '善堂',
  // 岗位 key（覆盖 reform 的全部 PositionType；elder 同时作诉求目标）
  sect_master: '掌门', acting_sect_master: '代理掌门', hall_master: '堂主',
  lecturer: '讲师', exploration_leader: '历练领队', work_role: '执事',
  leader: '掌门', guard: '护山', steward: '总管', elder: '长老',
  // 常见资源 key
  herbs: '灵草', iron: '玄铁', paper: '灵纸', food: '口粮',
  // 设施 key
  library: '藏经阁', forge: '炼器堂',
};

/** 展示用派系目标名；未知内部标识不外露，避免英文混搭。 */
export const factionTargetText = (id?: string): string => (id ? FACTION_TARGET_LABEL[id] ?? '未命名事务' : '—');

/**
 * 规整叙事文本中的英文岗位标识，覆盖三种历史写法：
 * 「any_seat」、'any_seat'、"any_seat"。未知 key 一律替换成中文，
 * 杜绝英文内部标识直接混入玩家可见文案。
 */
export const localizeFactionText = (text: string): string =>
  text.replace(/([「『'"'])([a-z][a-z0-9_]*)([」』'"'])/g, (match, open: string, key: string, close: string) => {
    const label = FACTION_TARGET_LABEL[key];
    return label ? `${open}${label}${close}` : label === undefined ? '相关事务' : match;
  });

export interface FactionDemand {
  id: string;
  kind: FactionDemandKind;
  targetId?: string;
  /** 诉求强度权重，1-10。 */
  weight: number;
  /** 满足这个诉求能提升的满意度。 */
  satisfactionBonus: number;
  expiresAt?: GameDate;
}

/** 派系：由具名角色构成，对岗位/资源/制度/继任有集体诉求。 */
export interface Faction {
  id: string;
  name: string;
  doctrineTags: string[];
  memberIds: string[];
  /** 影响力由成员、岗位、贡献、关系、资源加权计算，含边际递减。 */
  influence: number;
  satisfaction: number;
  demands: FactionDemand[];
  /** 主导立场，用于法案表态。 */
  stance: 'traditional' | 'reform' | 'martial' | 'scholarly' | 'mercantile';
}

/** 派系立场快照：面向 UI 的解释性结果。 */
export interface FactionStanding {
  factionId: string;
  memberCount: number;
  heldPositions: string[];
  influence: number;
  satisfaction: number;
  topDemands: FactionDemand[];
  /** 与其他派系的关系：支持/竞争/暂时联盟。 */
  relations: Array<{ otherFactionId: string; relation: 'ally' | 'rival' | 'neutral'; strength: number }>;
}

/** 政治事件：有原因、涉及对象、结果，进入事件账本。 */
export interface PoliticalIncident {
  id: string;
  date: GameDate;
  factionIds: string[];
  characterIds: string[];
  cause: string;
  outcome: string;
  effects: SettlementEffect[];
  severity: 'minor' | 'major' | 'critical';
}

/** 继任的派系支持评估。 */
export interface SuccessionSupport {
  characterId: string;
  factionId: string;
  support: number;
  reason: string;
}

/** 派系政治的持久化状态。 */
export interface FactionState {
  factions: Faction[];
  incidents: PoliticalIncident[];
  /** 关键任命的记录，用于证明影响持续一月以上。 */
  appointmentLog: Array<{ id: string; characterId: string; positionType: string; date: GameDate; factionId?: string }>;
}
