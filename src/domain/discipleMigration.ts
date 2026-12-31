import type { Disciple } from '@/types/disciple';

/**
 * 阶段 3 读档规整层：人物关系由「按名存」改为「按 ID 存」。
 *
 * 旧档字段 `master / friends / daoPartner / rival / parents` 存的是姓名，重名时会串关系；
 * 新档统一为 `masterId / friendIds / daoPartnerId / rivalId / parentIds`。
 * 本文件与 `resourceMigration.ts` 同为「唯一允许读旧字段名」的规整层：
 * 在 `mergeSavedGame` 里把旧档读一次、按姓名映射成 ID，旧键随即剥离，业务代码只见 ID。
 *
 * 原则：不拒档、不升 formatVersion、幂等（已是新档格式时原样通过）。
 * 歧义处理：存档内重名弟子视为同一人，关系归第一个出现者，并记入 duplicateNames 供测试断言。
 */

export interface DiscipleRelationNormalization {
  disciples: Disciple[];
  /** 存档里出现重名的弟子姓名（关系归第一个出现的弟子）。 */
  duplicateNames: string[];
  /** 旧档里按名（或已失效的 ID）找不到对应弟子、被丢弃的关系值（如已离宗/已故者）。 */
  unresolvedNames: string[];
}

type RawRow = Record<string, unknown>;

function asRows(rawList: unknown): RawRow[] {
  if (!Array.isArray(rawList)) return [];
  return rawList.filter(
    (row): row is RawRow =>
      !!row && typeof row === 'object' && typeof (row as RawRow).id === 'string' && ((row as RawRow).id as string).length > 0,
  );
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

export function normalizeSavedDiscipleRelations(rawList: unknown): DiscipleRelationNormalization {
  const rows = asRows(rawList);
  const duplicateNames: string[] = [];
  const unresolvedNames: string[] = [];
  const knownIds = new Set<string>();
  const nameToId = new Map<string, string>();

  for (const row of rows) {
    const id = row.id as string;
    knownIds.add(id);
    const name = typeof row.name === 'string' ? row.name : '';
    if (!name) continue;
    if (nameToId.has(name)) {
      if (nameToId.get(name) !== id && !duplicateNames.includes(name)) duplicateNames.push(name);
      continue;
    }
    nameToId.set(name, id);
  }

  /** 新键给的是 ID 就直接认；旧键给的是姓名就按名映射（重名取第一个）。 */
  const resolveOne = (raw: unknown): string | null => {
    if (typeof raw !== 'string' || !raw) return null;
    if (knownIds.has(raw)) return raw;
    const id = nameToId.get(raw);
    if (id) return id;
    if (!unresolvedNames.includes(raw)) unresolvedNames.push(raw);
    return null;
  };

  const resolveMany = (raw: unknown): string[] => {
    const out: string[] = [];
    for (const item of asArray(raw)) {
      const id = resolveOne(item);
      if (id && !out.includes(id)) out.push(id);
    }
    return out;
  };

  /** 新键有效（非空）用新键；否则旧键存在就用旧键（兼容新旧字段并存的半迁移对象）。 */
  const hasValue = (value: unknown): boolean =>
    (typeof value === 'string' && value.length > 0) || (Array.isArray(value) && value.length > 0);
  const pickField = (row: RawRow, newKey: string, legacyKey: string): unknown => {
    if (hasValue(row[newKey])) return row[newKey];
    if (legacyKey in row) return row[legacyKey];
    return row[newKey];
  };

  const disciples = rows.map(row => {
    const selfId = row.id as string;
    const next: RawRow = { ...row };

    const masterId = resolveOne(pickField(row, 'masterId', 'master'));
    next.masterId = masterId && masterId !== selfId ? masterId : null;
    next.friendIds = resolveMany(pickField(row, 'friendIds', 'friends')).filter(id => id !== selfId);
    const partnerId = resolveOne(pickField(row, 'daoPartnerId', 'daoPartner'));
    next.daoPartnerId = partnerId && partnerId !== selfId ? partnerId : null;
    const rivalId = resolveOne(pickField(row, 'rivalId', 'rival'));
    next.rivalId = rivalId && rivalId !== selfId ? rivalId : null;
    const parentIds = resolveMany(pickField(row, 'parentIds', 'parents')).filter(id => id !== selfId);
    if (parentIds.length > 0) next.parentIds = parentIds;
    else delete next.parentIds;

    // 旧键剥离：读一次即弃，避免两套字段并存
    delete next.master;
    delete next.friends;
    delete next.daoPartner;
    delete next.rival;
    delete next.parents;
    return next as unknown as Disciple;
  });

  return { disciples, duplicateNames, unresolvedNames };
}
