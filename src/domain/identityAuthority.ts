import type {
  Disciple,
  DiscipleStatus,
  IdentityChange,
  PositionTenureRecord,
  SectIdentity,
} from '@/types/disciple';
import { TERMINAL_IDENTITIES } from '@/types/disciple';

/**
 * 身份权威层（第一步移植的唯一事实源）。
 *
 * 职责边界：
 * - 社会身份 identity 是权威，但 status（待遇阶位）与 realm（境界）各自独立。
 * - 本模块不碰任何数值判定（月俸/晋升/准入），因此数值基线零风险。
 * - 老档缺 identity 字段时，从 status 幂等派生补全，绝不拒绝存档。
 *
 * 设计依据：specs/01 §4（三分独立）、§5（任期）、specs/08 §3（终结态）。
 */

/** 待遇阶位 → 社会身份的默认映射。 */
const STATUS_TO_IDENTITY: Record<DiscipleStatus, SectIdentity> = {
  mortal: 'mortal',
  servant: 'servant',
  outer: 'outer',
  inner: 'inner',
  core: 'core',
  elder: 'elder',
};

/** 社会身份 → 待遇阶位的默认映射。终结态沿用其生前的待遇档，不参与月俸。 */
const IDENTITY_TO_STATUS: Record<SectIdentity, DiscipleStatus> = {
  mortal: 'mortal',
  servant: 'servant',
  outer: 'outer',
  inner: 'inner',
  core: 'core',
  elder: 'elder',
  master: 'elder',
  guest: 'core',
  departed: 'outer',
  deceased: 'outer',
};

const ALL_IDENTITIES: readonly SectIdentity[] = [
  'mortal', 'servant', 'outer', 'inner', 'core', 'elder', 'master', 'guest', 'departed', 'deceased',
];

export function isSectIdentity(value: unknown): value is SectIdentity {
  return typeof value === 'string' && (ALL_IDENTITIES as readonly string[]).includes(value);
}

export function isTerminalIdentity(identity: SectIdentity): boolean {
  return (TERMINAL_IDENTITIES as readonly SectIdentity[]).includes(identity);
}

/** 从待遇阶位派生默认社会身份（老档兼容的核心）。 */
export function deriveIdentityFromStatus(status: DiscipleStatus): SectIdentity {
  return STATUS_TO_IDENTITY[status] ?? 'mortal';
}

/** 从社会身份派生默认待遇阶位。用于新建角色确定月俸/准入门槛。 */
export function deriveStatusFromIdentity(identity: SectIdentity): DiscipleStatus {
  return IDENTITY_TO_STATUS[identity] ?? 'mortal';
}

/**
 * 读取弟子的权威身份。老档缺字段时按 status 派生，但不写回——真正的写入
 * 由 normalizeDiscipleIdentity 在存档恢复/新档生成时统一完成，保证幂等。
 */
export function resolveIdentity(disciple: Readonly<Pick<Disciple, 'status' | 'identity'>>): SectIdentity {
  return disciple.identity && isSectIdentity(disciple.identity)
    ? disciple.identity
    : deriveIdentityFromStatus(disciple.status);
}

/**
 * 幂等补全单个弟子的身份权威字段。
 * 老档：补 identity、初始化空的 identityHistory/tenures。
 * 新档已带字段：原样保留，不重复派生、不增殖历史。
 */
export function normalizeDiscipleIdentity(disciple: Disciple): Disciple {
  const patch: Partial<Disciple> = {};
  if (!disciple.identity || !isSectIdentity(disciple.identity)) {
    patch.identity = deriveIdentityFromStatus(disciple.status);
  }
  if (!Array.isArray(disciple.identityHistory)) patch.identityHistory = [];
  if (!Array.isArray(disciple.tenures)) patch.tenures = [];
  return Object.keys(patch).length ? { ...disciple, ...patch } : disciple;
}

/** 批量补全，供存档 merge 与初始化调用。 */
export function normalizeDiscipleIdentities(disciples: Disciple[] | undefined): Disciple[] {
  if (!Array.isArray(disciples)) return [];
  return disciples.map(normalizeDiscipleIdentity);
}

/**
 * 月度结算后的身份同步：让"普通弟子"的社会身份随待遇阶位晋升保持一致。
 *
 * 保护规则（数值零风险 + 身份可独立）：
 * - 曾被显式变更身份（identityHistory 非空）的弟子，视为主力/客卿/特殊角色，
 *   其身份由玩家或事件决定，绝不被自动晋升覆盖。
 * - 身份不属于"标准派生集合"（master/guest/departed/deceased）的，保持原样。
 * - 只有 identity 恰好等于派生值、且无自定义历史的普通弟子，才跟随 status 更新。
 * - 同步 append 一条历史，保证变化可追溯（specs/01 §1）。
 */
export function syncIdentityWithStatus(
  disciple: Disciple,
  date: { year: number; month: number },
): Disciple {
  const normalized = normalizeDiscipleIdentity(disciple);
  const history = normalized.identityHistory ?? [];
  const derivedNow = deriveIdentityFromStatus(normalized.status);
  // 只有「玩家/事件显式改过身份」才算自定义；自动同步写下的历史必须排除，
  // 否则第一次晋升同步后就会被自己的历史锁死，之后再也不跟随待遇阶位。
  const hasManualChange = history.some(entry => {
    if (entry.source) return entry.source === 'manual';
    // 老档兼容：自动同步的 reason 固定以「待遇晋升至」开头
    return !String(entry.reason || '').startsWith('待遇晋升至');
  });
  const isStandard = isSectIdentity(normalized.identity) && !isTerminalIdentity(normalized.identity)
    && normalized.identity !== 'master' && normalized.identity !== 'guest';
  if (!hasManualChange && isStandard && normalized.identity !== derivedNow) {
    return changeIdentity(normalized, derivedNow, date, `待遇晋升至${derivedNow}`, 'auto');
  }
  return normalized;
}

/** 批量同步，供月度结算写回前调用。 */
export function syncIdentitiesWithStatus(
  disciples: Disciple[],
  date: { year: number; month: number },
): Disciple[] {
  return disciples.map(d => syncIdentityWithStatus(d, date));
}

/**
 * 变更社会身份，并写入可追溯历史（specs/01 §1：变化不覆盖）。
 * 注意：身份变化不自动改 status / realm——三者独立是硬约束。
 */
export function changeIdentity(
  disciple: Disciple,
  next: SectIdentity,
  date: { year: number; month: number },
  reason: string,
  source: 'auto' | 'manual' = 'manual',
): Disciple {
  const from = resolveIdentity(disciple);
  if (from === next) return disciple;
  const entry: IdentityChange = { from, to: next, date: { ...date }, reason, source };
  return {
    ...disciple,
    identity: next,
    identityHistory: [...(disciple.identityHistory ?? []), entry],
  };
}

/**
 * 构造一个非标准组合角色，用于验证"身份 / 境界 / 待遇"三分独立。
 * 仅做字段装配，不接入经济系统——它是领域能力，不是玩法入口。
 */
export function composeCharacter(args: {
  base: Disciple;
  identity?: SectIdentity;
  status?: DiscipleStatus;
  reason?: string;
  date: { year: number; month: number };
}): Disciple {
  const { base, date } = args;
  let result: Disciple = { ...base };
  if (args.status && args.status !== result.status) {
    result = { ...result, status: args.status };
  }
  if (args.identity && args.identity !== resolveIdentity(result)) {
    result = changeIdentity(result, args.identity, date, args.reason ?? '身份调整');
  }
  return normalizeDiscipleIdentity(result);
}

/** 关键职位只能有一名现任：过滤掉已结束的任期后取首个。 */
export function currentTenure(
  disc: Readonly<Pick<Disciple, 'tenures'>>,
  positionType?: PositionTenureRecord['positionType'],
): PositionTenureRecord | undefined {
  return (disc.tenures ?? []).find(
    t => !t.endedAt && (!positionType || t.positionType === positionType),
  );
}

/** 追加一条任期，并把同类现任职位关闭（specs/09：单一现任）。 */
export function appointTenure(
  disciple: Disciple,
  tenure: PositionTenureRecord,
): Disciple {
  const tenures = (disciple.tenures ?? []).map(t =>
    !t.endedAt && t.positionType === tenure.positionType
      ? { ...t, endedAt: { ...tenure.startedAt } }
      : t,
  );
  return { ...disciple, tenures: [...tenures, tenure] };
}

/**
 * 玩法入口：把弟子任命为客卿（身份 guest + 任期）。
 * 只写身份权威字段与任期，绝不改 status / realm——月俸、晋升、准入全部照旧，数值零风险。
 * 客卿可有多名，任期类型为 'guest'。
 */
export function appointGuest(
  disciple: Disciple,
  date: { year: number; month: number },
  reason = '宗主礼聘为客卿',
): Disciple {
  const changed = changeIdentity(disciple, 'guest', date, reason);
  return appointTenure(changed, {
    positionType: 'guest',
    startedAt: { ...date },
    authority: 60,
    performance: 50,
  });
}

/**
 * 玩法入口：把弟子立为掌门（身份 master + 任期）。
 * 与客卿同样只动权威身份层；status 保持原待遇档（映射上 master→elder 仅供新建角色参考，不写回）。
 */
export function appointMaster(
  disciple: Disciple,
  date: { year: number; month: number },
  reason = '立为新任掌门',
): Disciple {
  const changed = changeIdentity(disciple, 'master', date, reason);
  return appointTenure(changed, {
    positionType: 'sect_master',
    startedAt: { ...date },
    authority: 100,
    performance: 50,
  });
}

/**
 * 玩法入口：撤销掌门/客卿的特殊身份，回落到待遇阶位派生的普通身份。
 * 同时关闭所有仍在进行中的特殊任期（sect_master / guest），保证组织层不残留"幽灵现任"。
 * 已故/离宗等终结态不受此操作影响。
 */
export function revokeSpecialIdentity(
  disciple: Disciple,
  date: { year: number; month: number },
  reason = '撤去特殊身份',
): Disciple {
  const current = resolveIdentity(disciple);
  if (current !== 'master' && current !== 'guest') return disciple;
  const fallback = deriveIdentityFromStatus(disciple.status);
  const changed = changeIdentity(disciple, fallback, date, reason);
  const tenures = (changed.tenures ?? []).map(t =>
    !t.endedAt && (t.positionType === 'sect_master' || t.positionType === 'guest')
      ? { ...t, endedAt: { ...date } }
      : t,
  );
  return { ...changed, tenures };
}
