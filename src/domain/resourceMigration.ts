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

/** 读档规整：背包里 `material:<旧中文名>` 统一成 `material:<ResourceId>`；无法识别的原样保留 */
export function normalizeBackpackMaterialItemType(itemType: string): string {
  const prefix = 'material:';
  if (!itemType.startsWith(prefix)) return itemType;
  const rawKey = itemType.slice(prefix.length);
  const id = resolveLegacyResourceKey(rawKey);
  return id ? `${prefix}${id}` : itemType;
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
