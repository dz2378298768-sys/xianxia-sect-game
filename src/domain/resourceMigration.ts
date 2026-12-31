/**
 * 材料旧键规整层（路线图阶段 2）。
 *
 * 旧存档（以及背包里的 `material:` 前缀条目、旧奖励表）用中文材料名当键，
 * 个别历史数据还带旧别名（灵铁/矿石 → 玄铁，符纸 → 灵纸，spirit_herb 等）。
 * 本文件是**唯一**允许写中文材料名字面量的迁移入口：读档时把旧键一次性归一为
 * ResourceId；业务代码不得再引用这里的中文名表。
 */
import type { BasicResourceId, MaterialAmount, ResourceId, SpecialResourceId } from '@/types/resource';
import { MATERIAL_NAMES, RESOURCE_IDS } from '@/types/resource';
import type { DiscipleBackpackItem } from '@/types/disciple';
import type { PillType } from '@/types/pill';
import type { ArtifactType } from '@/types/artifact';
import type { TalismanType } from '@/types/talisman';
import type { BeastType } from '@/types/beast';
import { PillTypeNames } from '@/types/pill';
import { ArtifactTypeNames } from '@/types/artifact';
import { TalismanTypeNames } from '@/types/talisman';
import { BeastTypeNames } from '@/types/beast';

/** 历史别名（中文别名 + 早期英文旧键）→ ResourceId */
const LEGACY_ALIASES: Record<string, ResourceId> = {
  '灵铁': 'iron',
  '矿石': 'iron',
  '符纸': 'paper',
  'spirit_herb': 'herb',
  'spirit_iron': 'iron',
  'spirit_paper': 'paper',
};

/** 中文展示名 → ResourceId（由 MATERIAL_NAMES 反向生成，只此一处） */
const NAME_TO_ID: Record<string, ResourceId> = Object.fromEntries(
  RESOURCE_IDS.map(id => [MATERIAL_NAMES[id], id]),
);

const RESOURCE_ID_SET: ReadonlySet<string> = new Set<string>(RESOURCE_IDS);

/** 解析任意写法的材料键（新 ID / 中文名 / 历史别名）；无法识别返回 null */
export function resolveLegacyResourceKey(raw: string): ResourceId | null {
  if (RESOURCE_ID_SET.has(raw)) return raw as ResourceId;
  return NAME_TO_ID[raw] ?? LEGACY_ALIASES[raw] ?? null;
}

export interface NormalizedSavedMaterials {
  /** 归一后的特殊材料库存 */
  specialMaterials: Partial<Record<SpecialResourceId, number>>;
  /** 旧档若把基础材料错写进 specialMaterials，折算成应补进标量字段的增量 */
  basicExtras: Partial<Record<BasicResourceId, number>>;
}

/**
 * 读档规整：把旧存档的 specialMaterials（中文键或英文旧键）统一成 ResourceId。
 * 非数字/负数/未知键一律丢弃，不阻断读档。
 */
export function normalizeSavedSpecialMaterials(raw: unknown): NormalizedSavedMaterials {
  const result: NormalizedSavedMaterials = { specialMaterials: {}, basicExtras: {} };
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return result;
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    const qty = typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;
    const id = resolveLegacyResourceKey(key);
    if (!id || qty <= 0) continue;
    if (id === 'herb' || id === 'iron' || id === 'paper') {
      result.basicExtras[id] = (result.basicExtras[id] ?? 0) + qty;
    } else {
      result.specialMaterials[id] = (result.specialMaterials[id] ?? 0) + qty;
    }
  }
  return result;
}

/** 旧档里原材料伪装成法器的前缀（仅迁移层识别，业务代码不得再使用） */
const LEGACY_MATERIAL_PREFIX = 'material:';

function hasKey(names: Record<string, string>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(names, key);
}

/**
 * 读档规整：弟子背包 → 阶段 5d 判别联合。
 * - 旧档材料 `{ kind:'artifact', itemType:'material:<中文名|别名|ResourceId>' }`（以及新写法
 *   `{ kind:'material', itemType: ResourceId | 'material:<旧键>' }`）一律升级为
 *   `{ kind:'material', itemType: ResourceId }`；无法识别的旧材料键按灵草兜底
 *   （与旧离宗回收口径一致，不吞物品）。
 * - 其余四类按各自类型表校验，未知/脏条目丢弃；同类同物品合并数量、数量取整。
 * - 幂等：规整后的背包再读一遍结果不变。
 */
export function normalizeBackpackItems(raw: unknown): DiscipleBackpackItem[] {
  if (!Array.isArray(raw)) return [];
  const out: DiscipleBackpackItem[] = [];
  const merge = (item: DiscipleBackpackItem) => {
    const existing = out.find(b => b.kind === item.kind && b.itemType === item.itemType);
    if (existing) existing.quantity += item.quantity;
    else out.push(item);
  };
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const e = entry as { kind?: unknown; itemType?: unknown; quantity?: unknown };
    const qty = typeof e.quantity === 'number' && Number.isFinite(e.quantity) ? Math.floor(e.quantity) : 0;
    if (qty <= 0 || typeof e.kind !== 'string' || typeof e.itemType !== 'string') continue;
    const { kind } = e;
    const itemType = e.itemType;
    if (kind === 'material' || (kind === 'artifact' && itemType.startsWith(LEGACY_MATERIAL_PREFIX))) {
      const rawKey = itemType.startsWith(LEGACY_MATERIAL_PREFIX)
        ? itemType.slice(LEGACY_MATERIAL_PREFIX.length)
        : itemType;
      merge({ kind: 'material', itemType: resolveLegacyResourceKey(rawKey) ?? 'herb', quantity: qty });
      continue;
    }
    if (kind === 'pill' && hasKey(PillTypeNames, itemType)) {
      merge({ kind: 'pill', itemType: itemType as PillType, quantity: qty });
    } else if (kind === 'artifact' && hasKey(ArtifactTypeNames, itemType)) {
      merge({ kind: 'artifact', itemType: itemType as ArtifactType, quantity: qty });
    } else if (kind === 'talisman' && hasKey(TalismanTypeNames, itemType)) {
      merge({ kind: 'talisman', itemType: itemType as TalismanType, quantity: qty });
    } else if (kind === 'beast' && hasKey(BeastTypeNames, itemType)) {
      merge({ kind: 'beast', itemType: itemType as BeastType, quantity: qty });
    }
  }
  return out;
}

/**
 * 读档规整：奖励/试炼里的材料列表（旧写法 `{ name, amount }` 或新写法 `{ resourceId, amount }`）
 * → `{ resourceId, amount }[]`。无法识别的条目丢弃。
 */
export function normalizeMaterialRewardList(raw: unknown): MaterialAmount[] {
  if (!Array.isArray(raw)) return [];
  const out: MaterialAmount[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const e = entry as { resourceId?: unknown; name?: unknown; amount?: unknown };
    const key = typeof e.resourceId === 'string' ? e.resourceId : typeof e.name === 'string' ? e.name : null;
    if (!key) continue;
    const id = resolveLegacyResourceKey(key);
    const amount = typeof e.amount === 'number' && Number.isFinite(e.amount) ? Math.floor(e.amount) : 0;
    if (!id || amount <= 0) continue;
    out.push({ resourceId: id, amount });
  }
  return out;
}
