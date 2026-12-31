import type { Building } from '@/types/building';
import { RESIDENCE_TYPES_WITH_CAVE } from '@/types/building';
import type { Disciple, DiscipleStatus } from '@/types/disciple';
import { autoAssignBuilding, ADULT_AGE } from '@/utils/gameLogic';

import { buildingCapacity, buildingConfig, buildingName, lookupBuildingName } from '@/domain/buildingLookup';
/**
 * 批量分配与一键补位（第三优先）：把「逐个点」的派工收敛成可复用的纯规则。
 * 单次分配、批量分配、一键补位共用同一套准入 / 容量 / 换房语义，
 * 由 store 的 assignDiscipleToBuilding / batchAssignDisciples / fillVacantPosts 调用。
 */

/** 居所类建筑：分配语义是「换房」，不覆盖工作岗位。 */
export const RESIDENCE_TYPES_SET: ReadonlySet<string> = new Set<string>(RESIDENCE_TYPES_WITH_CAVE);

const STATUS_ORDER: DiscipleStatus[] = ['mortal', 'servant', 'outer', 'inner', 'core', 'elder'];

/** 不参与自动补位 / 不算作空岗的堂口（与 autoAssignBuilding 的过滤保持一致）。 */
function isAssignableWorkBuilding(b: Building): boolean {
  return b.status === 'active'
    && buildingCapacity(b) > 0
    && !RESIDENCE_TYPES_SET.has(b.type)
    && b.type !== 'secret_library';
}

export interface AssignmentResult {
  ok: boolean;
  changed: boolean;
  reason?: string;
  disciples: Disciple[];
  buildings: Building[];
}

/**
 * 单名弟子分配到某建筑（或传空撤回岗位）。
 * 语义与旧 store.assignDiscipleToBuilding 一致：
 *  - 目标是居所 → 只换房，不动工作岗位；
 *  - 目标是工作堂（或清空）→ 清掉所有工作堂登记，保留居所；
 *  - 身份门槛不足 / 容量已满 → 拒绝并给出中文原因。
 */
export function applyDiscipleAssignment(
  disciples: Disciple[],
  buildings: Building[],
  discipleId: string,
  buildingId: string | null,
): AssignmentResult {
  const targetId = buildingId && buildingId.length > 0 ? buildingId : null;
  const disciple = disciples.find(d => d.id === discipleId);
  if (!disciple) return { ok: false, changed: false, reason: '弟子不存在', disciples, buildings };
  const target = targetId ? buildings.find(b => b.id === targetId) : undefined;
  if (targetId && !target) return { ok: false, changed: false, reason: '建筑不存在', disciples, buildings };
  const targetIsResidence = !!target && RESIDENCE_TYPES_SET.has(target.type);

  if (target) {
    if (buildingConfig(target).minDiscipleStatus) {
      const need = STATUS_ORDER.indexOf(buildingConfig(target).minDiscipleStatus);
      const own = STATUS_ORDER.indexOf(disciple.status as DiscipleStatus);
      if (own < need) {
        return { ok: false, changed: false, reason: `身份不足（${buildingName(target)}需更高身份）`, disciples, buildings };
      }
    }
    if (!target.assignedDisciples.includes(discipleId) && target.assignedDisciples.length >= buildingCapacity(target)) {
      return { ok: false, changed: false, reason: targetIsResidence ? '居所已满' : '席位已满', disciples, buildings };
    }
  }

  // 无变化直返原引用，避免无意义重渲染
  if (targetIsResidence && target) {
    const inTarget = target.assignedDisciples.includes(discipleId);
    const otherResidence = buildings.some(b => b.id !== target.id && RESIDENCE_TYPES_SET.has(b.type) && b.assignedDisciples.includes(discipleId));
    if (inTarget && !otherResidence) return { ok: true, changed: false, disciples, buildings };
  } else if (targetId) {
    if (disciple.assignedBuilding === targetId && target?.assignedDisciples.includes(discipleId)) {
      return { ok: true, changed: false, disciples, buildings };
    }
  } else if (!disciple.assignedBuilding && !buildings.some(b => !RESIDENCE_TYPES_SET.has(b.type) && b.assignedDisciples.includes(discipleId))) {
    return { ok: true, changed: false, disciples, buildings };
  }

  let buildingsChanged = false;
  const cleared = buildings.map(b => {
    const isResidence = RESIDENCE_TYPES_SET.has(b.type);
    if (targetIsResidence) {
      if (!isResidence || b.id === targetId) return b;
      if (!b.assignedDisciples.includes(discipleId)) return b;
      buildingsChanged = true;
      return { ...b, assignedDisciples: b.assignedDisciples.filter(id => id !== discipleId) };
    }
    if (isResidence) return b;
    if (!b.assignedDisciples.includes(discipleId)) return b;
    buildingsChanged = true;
    return { ...b, assignedDisciples: b.assignedDisciples.filter(id => id !== discipleId) };
  });

  let nextBuildings = cleared;
  if (targetId) {
    nextBuildings = cleared.map(b => {
      if (b.id !== targetId || b.assignedDisciples.includes(discipleId)) return b;
      buildingsChanged = true;
      return { ...b, assignedDisciples: [...b.assignedDisciples, discipleId] };
    });
  }

  const nextAssigned = targetIsResidence ? disciple.assignedBuilding : (targetId ?? null);
  const disciplesChanged = disciple.assignedBuilding !== nextAssigned;
  const nextDisciples = disciplesChanged
    ? disciples.map(d => (d.id === discipleId ? { ...d, assignedBuilding: nextAssigned } : d))
    : disciples;

  return {
    ok: true,
    changed: buildingsChanged || disciplesChanged,
    disciples: nextDisciples,
    buildings: nextBuildings,
  };
}

/**
 * 把弟子从指定居所移出（退宿）。
 * 只改 building.assignedDisciples，不动工作岗位 assignedBuilding；
 * 若旧存档把居所 id 误写进了 assignedBuilding，这里顺手清回 null 自愈。
 */
export function removeDiscipleFromResidence(
  disciples: Disciple[],
  buildings: Building[],
  discipleId: string,
  buildingId: string,
): AssignmentResult {
  const disciple = disciples.find(d => d.id === discipleId);
  if (!disciple) return { ok: false, changed: false, reason: '弟子不存在', disciples, buildings };
  const building = buildings.find(b => b.id === buildingId);
  if (!building) return { ok: false, changed: false, reason: '居所不存在', disciples, buildings };
  if (!RESIDENCE_TYPES_SET.has(building.type)) {
    return { ok: false, changed: false, reason: '目标不是居所，请使用撤回岗位', disciples, buildings };
  }
  const inResidence = building.assignedDisciples.includes(discipleId);
  const staleWorkRef = disciple.assignedBuilding === buildingId;
  if (!inResidence && !staleWorkRef) {
    return { ok: true, changed: false, disciples, buildings };
  }
  const nextBuildings = inResidence
    ? buildings.map(b => (
        b.id === buildingId
          ? { ...b, assignedDisciples: b.assignedDisciples.filter(id => id !== discipleId) }
          : b
      ))
    : buildings;
  const nextDisciples = staleWorkRef
    ? disciples.map(d => (d.id === discipleId ? { ...d, assignedBuilding: null } : d))
    : disciples;
  return { ok: true, changed: true, disciples: nextDisciples, buildings: nextBuildings };
}

export interface BatchAssignResult {
  disciples: Disciple[];
  buildings: Building[];
  /** 本次实际发生分配 / 撤回的人数。 */
  assigned: number;
  /** 未处理（含已在该堂无需变动）的明细。 */
  skipped: { discipleId: string; name: string; reason: string }[];
}

/**
 * 批量分配：把一批弟子依次分配到同一栋建筑（或传 null 批量撤回岗位）。
 * 逐人按 applyDiscipleAssignment 判定，容量、身份门槛各自生效，失败者记录原因不中断整批。
 */
export function batchAssignDisciples(
  disciples: Disciple[],
  buildings: Building[],
  discipleIds: string[],
  buildingId: string | null,
): BatchAssignResult {
  let curDisciples = disciples;
  let curBuildings = buildings;
  let assigned = 0;
  const skipped: BatchAssignResult['skipped'] = [];
  const seen = new Set<string>();

  for (const id of discipleIds) {
    if (seen.has(id)) continue;
    seen.add(id);
    const name = curDisciples.find(d => d.id === id)?.name ?? '未知弟子';
    const res = applyDiscipleAssignment(curDisciples, curBuildings, id, buildingId);
    if (!res.ok) {
      skipped.push({ discipleId: id, name, reason: res.reason ?? '无法分配' });
      continue;
    }
    if (res.changed) assigned += 1;
    else if (curDisciples.some(d => d.id === id)) {
      skipped.push({ discipleId: id, name, reason: buildingId ? '已在该堂' : '本无岗位' });
    }
    curDisciples = res.disciples;
    curBuildings = res.buildings;
  }

  return { disciples: curDisciples, buildings: curBuildings, assigned, skipped };
}

/** 统计当前空岗数（仅工作堂口，不含居所与藏经阁）。 */
export function countVacantWorkPosts(buildings: Building[]): number {
  return buildings.reduce((sum, b) => {
    if (!isAssignableWorkBuilding(b)) return sum;
    return sum + Math.max(0, buildingCapacity(b) - b.assignedDisciples.length);
  }, 0);
}

function hasValidWorkPost(disciple: Disciple, buildings: Building[]): boolean {
  if (!disciple.assignedBuilding) return false;
  const b = buildings.find(x => x.id === disciple.assignedBuilding);
  return !!b && isAssignableWorkBuilding(b) && b.assignedDisciples.includes(disciple.id);
}

export interface FillAssignment {
  discipleId: string;
  discipleName: string;
  buildingId: string;
  buildingName: string;
}

export interface FillVacantPostsResult {
  disciples: Disciple[];
  buildings: Building[];
  assignments: FillAssignment[];
}

/**
 * 一键补位：按天赋 / 志向 / 专精 / 空岗比例（沿用 autoAssignBuilding 的匹配评分）
 * 把还没岗位的成年弟子（不含长老、凡人、外出试炼者）填进空缺席位。
 * 已经站在有效工作堂上的弟子不动（不拆玩家已有安排）。
 */
export function fillVacantPosts(disciples: Disciple[], buildings: Building[]): FillVacantPostsResult {
  let curDisciples = disciples;
  let curBuildings = buildings;
  const assignments: FillAssignment[] = [];

  const candidates = disciples.filter(d =>
    d.status !== 'mortal'
    && d.status !== 'elder'
    && d.age >= ADULT_AGE
    && !d.onTrialId
    && !hasValidWorkPost(d, curBuildings),
  );
  if (candidates.length === 0) return { disciples, buildings, assignments: [] };

  for (const candidate of candidates) {
    if (countVacantWorkPosts(curBuildings) <= 0) break;
    // 先把可能残留在旧堂（已停用/已拆/已换岗）的登记清掉，再按匹配分补新岗
    curBuildings = curBuildings.map(b => (
      !RESIDENCE_TYPES_SET.has(b.type) && b.assignedDisciples.includes(candidate.id)
        ? { ...b, assignedDisciples: b.assignedDisciples.filter(id => id !== candidate.id) }
        : b
    ));
    const current = curDisciples.find(d => d.id === candidate.id);
    if (!current) continue;
    const { buildingId, newBuildings } = autoAssignBuilding(current, curBuildings);
    if (!buildingId) continue;
    curBuildings = newBuildings;
    curDisciples = curDisciples.map(d => (d.id === candidate.id ? { ...d, assignedBuilding: buildingId } : d));
    assignments.push({
      discipleId: candidate.id,
      discipleName: candidate.name,
      buildingId,
      buildingName: lookupBuildingName(curBuildings.find(b => b.id === buildingId)?.type, ''),
    });
  }

  return { disciples: curDisciples, buildings: curBuildings, assignments };
}
