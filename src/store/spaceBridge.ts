import type { GameDate } from '@/domain/reform/types';
import type { PopulationGroup } from '@/domain/reform/types';
import type { SectSpaceState } from '@/types/space';
import type { LedgerDraft } from '@/domain/ledger';
import {
  INITIAL_DECORATIONS,
  INITIAL_ROADS,
  createInitialSpace,
  normalizeSpaceState,
  placeFacility,
  placeRoad,
  removeFacility,
  validatePlacement,
  validateRoad,
  blueprintById,
  placementIssueText,
} from '@/domain/spacePlanning';
import { placeDecoration } from '@/domain/decorations';
import { buildCapacityReport, type SectBuildingLike } from '@/domain/capacity';

/**
 * 空间经营桥接（批次 B）：把领域层的空间/容量接入 gameStore 的可持久化状态。
 * 空间设施只提供容量与停摆解释；产出由 buildings 月度结算唯一计算，不在此重复改动资源余额。
 */

export function createEmptySectSpace(): SectSpaceState {
  return createInitialSpace();
}

/**
 * 新档开局布置：在标准开局格局上铺好神道、东西两巷与北岭驿道，并沿神道摆上石灯与赤枫。
 * 只在「初始格局且尚未动工」时生效：旧档补落位、玩家已铺过路或摆过装饰时一律不重复铺。
 */
export function seedInitialSettlement(space: SectSpaceState): SectSpaceState {
  const gate = space.placements.find(p => p.blueprintId === 'mountain_gate');
  if (!gate || gate.plotIds.length !== 1 || gate.plotIds[0] !== 'valley:3,7') return space;
  if (space.roads.length || (space.decorations?.length ?? 0) > 0) return space;
  const date: GameDate = { year: 1, month: 1 };
  let result = space;
  for (const road of INITIAL_ROADS) {
    if (validateRoad(result, [...road.cells]).length) continue;
    result = placeRoad(result, { roadId: road.id, plotIds: [...road.cells], date });
  }
  for (const decor of INITIAL_DECORATIONS) {
    try {
      result = placeDecoration(result, { id: `initial-decor:${decor.cellId}`, type: decor.type, cellId: decor.cellId, date });
    } catch {
      // 小格被占用时略过这一件，不阻断开局
    }
  }
  return result;
}

export function normalizeSectSpace(value: unknown): SectSpaceState {
  return normalizeSpaceState(value);
}

/**
 * 读档自愈：旧存档（道路系统上线前创建）里没有 sectSpace.roads 字段，
 * 规整后 roads 会是空数组，导致石板路整片消失、弟子不沿路走、通路数骤降为 1/N。
 * 开局铺路只在「开辟新宗」时执行，读档路径不会补，所以必须在读档时自愈一次。
 *
 * 判定用「原始存档是否存在 roads 字段」而非「规整后 roads 是否为空」：
 * 后者无法区分「旧档从没铺过路」与「玩家主动拆光了路」，前者只命中前者，
 * 绝不误补玩家亲手拆掉的路网。命中后复用 seedInitialSettlement 的守卫（山门在开局位、
 * 尚无装饰）再铺，双重保险。
 */
export function repairLoadedSettlement(space: SectSpaceState, rawSectSpace: unknown): SectSpaceState {
  const raw = rawSectSpace as { roads?: unknown } | null | undefined;
  if (raw && Array.isArray(raw.roads)) return space; // 存档明确记录了路网（含玩家拆光后的空数组），尊重之
  return seedInitialSettlement(space);
}

export interface SpaceSettlementInput {
  date: GameDate;
  space: SectSpaceState;
  /** 建筑事实：容量报告与产出解释都必须按建筑口径计算。 */
  buildings?: SectBuildingLike[];
  groups: PopulationGroup[];
  population: number;
  stock: Record<string, number>;
  restrictedFacilityIds?: string[];
}

export interface SpaceSettlementResult {
  drafts: LedgerDraft[];
  warnings: string[];
  /** 兼容字段：空间层不再产生资源变化，产出统一由 buildings 月结计算，恒为空。 */
  resourceDelta: Record<string, number>;
}

/**
 * 生成空间相关账本草稿（解释层，不产资源）：
 * - 产出与维护费由 buildings 的月度结算唯一计算，这里不重复算一遍；
 * - 只写停摆原因（未启用/缺地块/契约限制）与容量告警，供玩家解释。
 */
export function spaceToLedgerDrafts(input: SpaceSettlementInput): SpaceSettlementResult {
  const capacity = buildCapacityReport({
    date: input.date,
    population: input.population,
    // 居住只安置弟子：这里固定只按弟子人数核算，不把外围户口算进居所。
    groups: [],
    space: input.space,
    buildings: input.buildings,
    storageUsed: 0,
  });

  const drafts: LedgerDraft[] = [];
  for (const placement of input.space.placements) {
    if (!placement.operational) {
      const name = blueprintById(placement.blueprintId)?.name ?? placement.facilityId;
      drafts.push({ category: 'facility', subjectId: placement.facilityId, amount: 0, reason: `${name} 未启用，本月不产出`, source: 'rule' });
    }
  }
  for (const warning of capacity.warnings) {
    drafts.push({ category: 'event', amount: 0, reason: warning, source: 'rule' });
  }
  return { drafts, warnings: capacity.warnings, resourceDelta: {} };
}

/** 玩家放置封装：校验冲突后写入，返回可读结果，不抛异常到 UI。 */
export function tryPlaceFacility(
  space: SectSpaceState,
  input: { facilityId: string; blueprintId: string; plotIds: string[]; date: GameDate; level?: number },
): { ok: boolean; reason: string; space: SectSpaceState } {
  const issues = validatePlacement(space, input.blueprintId, input.plotIds, input.facilityId);
  if (issues.length) return { ok: false, reason: `无法建造：${placementIssueText(issues)}`, space };
  try {
    return { ok: true, reason: '建造完成', space: placeFacility(space, input) };
  } catch (e) {
    return { ok: false, reason: e instanceof Error ? e.message : '建造失败', space };
  }
}

export function tryRemoveFacility(space: SectSpaceState, facilityId: string): SectSpaceState {
  return removeFacility(space, facilityId);
}
