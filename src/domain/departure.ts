/**
 * 离场唯一管线（契约 1）：所有让弟子从 `disciples` 消失的业务动作共用同一份引用/单据/行囊/政务任期清理规则。
 * 纯函数、不读写任何 store，方便做「离场因子 × 全量引用矩阵」笛卡尔积测试。
 */
import type { Disciple } from '@/types/disciple';
import type { Building } from '@/types/building';
import type { GameDate, Trial, ExplorationEncounter } from '@/types/game';
import type { SpecialResourceId } from '@/types/resource';
import type { PillInventory } from '@/types/pill';
import type { ArtifactInventory } from '@/types/artifact';
import type { TalismanInventory } from '@/types/talisman';
import type { BeastInventory } from '@/types/beast';
import type { Wish } from '@/types/wish';
import type { Entrustment } from './discipleRelations';
import type { ReformOrganizationState } from './reform/types';
import { endPosition } from './reform/positions';
import { archiveCharacter } from './reform/organization';
import { reclaimDisciplesInventory, mergeDepartureInventories } from '@/utils/gameLogic';

export const MASTER_DIRECT_KICK_REASON = '掌门之位不可轻废，请先禅让或另立掌门';

/** 掌门保护判定：主线权威身份为 master，或治理层当前掌门指针指向该弟子。 */
export function isMasterProtectedDisciple(
  disciple: Pick<Disciple, 'id' | 'identity'>,
  reformMasterCharacterId?: string | null,
): boolean {
  return disciple.identity === 'master'
    || (!!reformMasterCharacterId && disciple.id === reformMasterCharacterId);
}

export interface DepartureInventoryBag {
  pillInventory: PillInventory[];
  artifactInventory: ArtifactInventory[];
  talismanInventory: TalismanInventory[];
  beastInventory: BeastInventory[];
  specialMaterials: Partial<Record<SpecialResourceId, number>>;
  herbInventory: number;
  ironInventory: number;
  paperInventory: number;
}

/** 从 GameState（或任意含 8 类库存字段的对象）提取离场行囊包，避免漏传嵌套 inventories 导致运行时 undefined。 */
export function pickDepartureInventories(source: DepartureInventoryBag): DepartureInventoryBag {
  return {
    pillInventory: source.pillInventory,
    artifactInventory: source.artifactInventory,
    talismanInventory: source.talismanInventory,
    beastInventory: source.beastInventory,
    specialMaterials: source.specialMaterials,
    herbInventory: source.herbInventory,
    ironInventory: source.ironInventory,
    paperInventory: source.paperInventory,
  };
}

export interface DepartureInput {
  disciples: Disciple[];
  buildings: Building[];
  trials: Trial[];
  pendingEncounters: ExplorationEncounter[];
  followedDiscipleIds: string[];
  wishes?: Wish[];
  entrustments?: Entrustment[];
  inventories?: DepartureInventoryBag;
}

export interface DeparturePlan {
  disciples: Disciple[];
  buildings: Building[];
  trials: Trial[];
  pendingEncounters: ExplorationEncounter[];
  followedDiscipleIds: string[];
  wishes: Wish[];
  entrustments: Entrustment[];
  /** 本次被复位（普通试炼）或移除（探索试炼）的离场弟子在途试炼 ID */
  closedTrialIds: string[];
  inventories?: DepartureInventoryBag;
}

/**
 * 主线离场净账：
 * - 建筑 assignedDisciples 与 managerId/managerLocked 同步清理；
 * - 其他弟子的 masterId / apprenticeIds / daoPartnerId / friendIds / designatedHeirId 清除指向离场者的引用；
 * - 探索在途试炼直接移除（立即释放区域占用锁），普通在途试炼回 available 并清进度；随行弟子 onTrialId 一并解除；
 * - 未处理探索遭遇按 trialId 清理；followedDiscipleIds / wishes / entrustments 清除失效外键；
 * - reclaimInventory !== false 时把离场者装备与行囊统一收归库房（自然流失月结已自行处理行囊时传 false 防双收）。
 */
export function planDiscipleDepartures(
  input: DepartureInput,
  departedIds: Iterable<string>,
  options: { reclaimInventory?: boolean } = {},
): DeparturePlan {
  const removed = new Set<string>();
  for (const id of departedIds) if (id) removed.add(id);

  if (removed.size === 0) {
    return {
      disciples: input.disciples,
      buildings: input.buildings,
      trials: input.trials,
      pendingEncounters: input.pendingEncounters,
      followedDiscipleIds: input.followedDiscipleIds,
      wishes: input.wishes ?? [],
      entrustments: input.entrustments ?? [],
      closedTrialIds: [],
      inventories: input.inventories,
    };
  }

  const departedDisciples = input.disciples.filter(d => removed.has(d.id));

  // 找出因离场者而必须中止的在途试炼：队长被移除，或参与队员（onTrialId）被移除
  const closedTrials = new Set<string>();
  for (const t of input.trials) {
    if (t.status !== 'in_progress' && !removed.has(t.assignedDiscipleId ?? '')) continue;
    const leaderGone = !!t.assignedDiscipleId && removed.has(t.assignedDiscipleId);
    const memberGone = input.disciples.some(d => removed.has(d.id) && d.onTrialId === t.id);
    if (leaderGone || memberGone) closedTrials.add(t.id);
  }

  const nextTrials: Trial[] = [];
  for (const t of input.trials) {
    if (!closedTrials.has(t.id)) {
      nextTrials.push(t);
    } else if (!(typeof t.type === 'string' && t.type.startsWith('explore_'))) {
      nextTrials.push({ ...t, status: 'available', assignedDiscipleId: null, progress: 0 });
    }
    // 探索试炼不保留占位（移除以释放区域探索锁）
  }

  const nextDisciples = input.disciples
    .filter(d => !removed.has(d.id))
    .map(d => {
      const patch: Partial<Disciple> = {};
      if (d.masterId && removed.has(d.masterId)) patch.masterId = null;
      if (d.daoPartnerId && removed.has(d.daoPartnerId)) patch.daoPartnerId = null;
      if (d.rivalId && removed.has(d.rivalId)) patch.rivalId = null;
      if (d.friendIds?.some(id => removed.has(id))) patch.friendIds = (d.friendIds || []).filter(id => !removed.has(id));
      if (d.apprenticeIds?.some(id => removed.has(id))) patch.apprenticeIds = (d.apprenticeIds || []).filter(id => !removed.has(id));
      if (d.designatedHeirId && removed.has(d.designatedHeirId)) patch.designatedHeirId = undefined;
      if (d.onTrialId && closedTrials.has(d.onTrialId)) patch.onTrialId = null;
      return Object.keys(patch).length > 0 ? { ...d, ...patch } : d;
    });

  const nextBuildings = input.buildings.map(b => {
    const hasMember = b.assignedDisciples.some(id => removed.has(id));
    const managerGone = !!b.managerId && removed.has(b.managerId);
    if (!hasMember && !managerGone) return b;
    return {
      ...b,
      assignedDisciples: b.assignedDisciples.filter(id => !removed.has(id)),
      ...(managerGone ? { managerId: null, managerLocked: false } : {}),
    };
  });

  const nextEncounters = input.pendingEncounters.filter(e => !closedTrials.has(e.trialId));
  const nextFollowed = input.followedDiscipleIds.filter(id => !removed.has(id));
  const nextWishes = (input.wishes ?? []).filter(w => !removed.has(w.discipleId));
  const nextEntrustments = (input.entrustments ?? []).filter(e => !removed.has(e.holderId) && !removed.has(e.targetId));

  let inventories = input.inventories;
  if (inventories && options.reclaimInventory !== false && departedDisciples.length > 0) {
    inventories = {
      pillInventory: inventories.pillInventory.map(p => ({ ...p })),
      artifactInventory: inventories.artifactInventory.map(a => ({ ...a })),
      talismanInventory: inventories.talismanInventory.map(t => ({ ...t })),
      beastInventory: inventories.beastInventory.map(b => ({ ...b })),
      specialMaterials: { ...inventories.specialMaterials },
      herbInventory: inventories.herbInventory,
      ironInventory: inventories.ironInventory,
      paperInventory: inventories.paperInventory,
    };
    mergeDepartureInventories(reclaimDisciplesInventory(departedDisciples), inventories);
  }

  return {
    disciples: nextDisciples,
    buildings: nextBuildings,
    trials: nextTrials,
    pendingEncounters: nextEncounters,
    followedDiscipleIds: nextFollowed,
    wishes: nextWishes,
    entrustments: nextEntrustments,
    closedTrialIds: Array.from(closedTrials),
    inventories,
  };
}

export interface ReformDepartureEntry {
  id: string;
  /** 提供 status 时归档政务角色；仅传 id（不传 status）时只结束任期（用于降层已标记 retired 的场景） */
  status?: 'departed' | 'deceased' | 'ascended';
  summary?: string;
}

/**
 * 政务层离场净账：确保所有在任职位写入 endedAt（不依赖 character.positionIds 是否漏记），
 * 需要归档的角色走 archiveCharacter（同步清理掌门/代掌门指针、继任候选、待交接状态与履历）。
 */
export function planReformDepartures(
  organization: ReformOrganizationState,
  entries: ReformDepartureEntry[],
  date: GameDate,
): ReformOrganizationState {
  const valid = entries.filter(e => e.id && organization.characters[e.id]);
  if (valid.length === 0) return organization;
  const idSet = new Set(valid.map(e => e.id));
  let next = organization;

  const endActivePositions = () => {
    const activeIds = Object.values(next.positions)
      .filter(p => idSet.has(p.characterId) && !p.endedAt)
      .map(p => p.id);
    for (const pid of activeIds) {
      try {
        next = endPosition(next, pid, date);
      } catch {
        // 时钟/日期异常兜底：任期绝不允许因为日期异常而永远不结束
        const pos = next.positions[pid];
        if (pos && !pos.endedAt) {
          const ch = next.characters[pos.characterId];
          next = {
            ...next,
            positions: { ...next.positions, [pid]: { ...pos, endedAt: { ...date } } },
            characters: ch
              ? { ...next.characters, [ch.id]: { ...ch, positionIds: ch.positionIds.filter(x => x !== pid) } }
              : next.characters,
          };
        }
      }
    }
  };

  endActivePositions();

  for (const entry of valid) {
    if (!entry.status) continue;
    const ch = next.characters[entry.id];
    if (!ch || (ch.status !== 'active' && ch.status !== 'retired')) continue;
    try {
      next = archiveCharacter(next, entry.id, entry.status, date, entry.summary ?? (
        entry.status === 'deceased' ? '寿终或因危机离世' : entry.status === 'ascended' ? '白日飞升离宗' : '离开宗门'
      ));
    } catch {
      // 归档异常仍保底清掌门指针，防幽灵掌门指针悬挂
    }
  }

  // 二次兜底：归档动作若动过 positionIds 之外任期，或 leadership 指针仍残留
  endActivePositions();
  const cleanSuccession = next.leadership.successionCandidateIds.filter(id => !idSet.has(id));
  const cleanMaster = next.leadership.currentMasterCharacterId && idSet.has(next.leadership.currentMasterCharacterId)
    ? undefined
    : next.leadership.currentMasterCharacterId;
  const cleanActing = next.leadership.actingMasterCharacterId && idSet.has(next.leadership.actingMasterCharacterId)
    ? undefined
    : next.leadership.actingMasterCharacterId;
  if (
    cleanMaster !== next.leadership.currentMasterCharacterId
    || cleanActing !== next.leadership.actingMasterCharacterId
    || cleanSuccession.length !== next.leadership.successionCandidateIds.length
  ) {
    next = {
      ...next,
      leadership: {
        ...next.leadership,
        currentMasterCharacterId: cleanMaster,
        actingMasterCharacterId: cleanActing,
        successionCandidateIds: cleanSuccession,
      },
    };
  }

  return next;
}
