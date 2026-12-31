import type { GameDate } from '@/domain/reform/types';
import type { Decree, PrivateTributeClause, PromotionLawClause, TributeResourceId } from '@/types/politics';
import type { ResourceId } from '@/types/resource';
import { activeDecree, authorizationActive, dateBefore } from './legislation';
import type { PoliticalState } from '@/types/politics';

/**
 * 私产纳贡与晋升折算（批次 C）。
 * 核心守恒：成交同时扣私产、增公库、发贡献；弟子兑换同时扣贡献与库存，缺货不扣点。
 * 具名时同步转出一人的余额与劳绩，全宗总额守恒。
 */

export interface TributeOffer {
  resourceId: string;
  /** 品名，供 UI 展示。 */
  name: string;
  /** 每 1 贡献点收多少该物资。 */
  pricePerContribution: number;
  quota: number;
  collected: number;
}

export interface TributeInput {
  date: GameDate;
  political: PoliticalState;
  /** 本次交易对方（弟子）的私产，键为 discipleId -> resourceId -> 数量。 */
  privateStock: Record<string, Record<string, number>>;
  /** 本次各弟子愿意交纳的物资数量，键为 discipleId -> resourceId -> 数量。 */
  offered: Record<string, Record<string, number>>;
  /** 弟子当前贡献余额，键为 discipleId。 */
  balances: Record<string, number>;
  /** 公库库存（收进的物资），键为 resourceId。 */
  treasury: Record<string, number>;
}

export interface TributeTransaction {
  discipleId: string;
  resourceId: string;
  /** 扣减的私产数量。 */
  amount: number;
  /** 发放的贡献点。 */
  contribution: number;
}

export interface TributeResult {
  transactions: TributeTransaction[];
  /** 更新后的余额。 */
  balances: Record<string, number>;
  /** 更新后的授权（额度已扣减），调用方写回政治状态。 */
  authorizations: PoliticalState['authorizations'];
  /** 更新后的公库。 */
  treasury: Record<string, number>;
  /** 更新后的征集额度进度。 */
  offers: TributeOffer[];
  issued: number;
  /** 因收满/无授权/额度不足被拒的原因。 */
  rejections: Array<{ discipleId: string; resourceId: string; reason: string }>;
}

/** 解析当前生效的征集报价；无授权模式时返回空（不能交易）。 */
export function resolveOffers(input: {
  decree?: Decree;
  date: GameDate;
  authorizations: PoliticalState['authorizations'];
}): { offers: TributeOffer[]; reason?: string } {
  const { decree, date, authorizations } = input;
  if (!decree || decree.kind !== 'private_tribute') return { offers: [], reason: '现行法未授权征集' };
  const clause = decree.clause as PrivateTributeClause;
  if (clause.deadline && (dateBefore(date, decree.effectiveFrom) || dateBefore(clause.deadline, date))) {
    return { offers: [], reason: '征集期限未到或已过' };
  }
  if (clause.mode === 'labor_only') return { offers: [], reason: '劳役取功模式不收私产' };
  const activeAuth = authorizations.find(a => authorizationActive(a, date));
  if (clause.mode === 'open_treasury' && !activeAuth) {
    return { offers: [], reason: '开库纳资需要有效的临时授权' };
  }
  const offers = clause.items.map(item => ({
    resourceId: item.resourceId,
    name: item.resourceId,
    pricePerContribution: Math.max(0.0001, item.pricePerContribution ?? 1),
    quota: Math.max(0, item.quota ?? 0),
    // 老数据 / 手写条款可能没有 collected，缺省按 0 起算，避免 undefined + n = NaN 把额度吃穿
    collected: item.collected ?? 0,
  }));
  return { offers };
}

/** 结算一次征集：按弟子顺序成交，收满即止，授权额度用尽即停。 */
export function settleTribute(input: TributeInput): TributeResult {
  const decree = activeDecree(input.political, 'private_tribute');
  const resolved = resolveOffers({ decree, date: input.date, authorizations: input.political.authorizations });
  const offers = resolved.offers.map(o => ({ ...o }));
  const balances = { ...input.balances };
  const treasury = { ...input.treasury };
  const transactions: TributeTransaction[] = [];
  const rejections: TributeResult['rejections'] = [];
  const auth = input.political.authorizations.find(a => authorizationActive(a, input.date));
  let remainingAuthQuota = auth?.remainingQuota ?? Infinity;
  let issued = 0;

  const discipleIds = Object.keys(input.offered).sort();
  for (const discipleId of discipleIds) {
    for (const offer of offers) {
      const want = Math.max(0, Math.floor(input.offered[discipleId]?.[offer.resourceId] ?? 0));
      if (want === 0) continue;
      const owned = Math.max(0, input.privateStock[discipleId]?.[offer.resourceId] ?? 0);
      const availableQuota = Math.max(0, offer.quota - offer.collected);
      if (availableQuota <= 0) {
        rejections.push({ discipleId, resourceId: offer.resourceId, reason: '收满停兑' });
        continue;
      }
      // 授权额度按发行贡献点计。
      const perUnit = 1 / Math.max(0.0001, offer.pricePerContribution);
      const maxByQuota = Math.floor(availableQuota * perUnit);
      const maxByAuth = Math.floor(remainingAuthQuota);
      const actual = Math.min(want, owned, maxByQuota, maxByAuth);
      if (actual <= 0) {
        rejections.push({ discipleId, resourceId: offer.resourceId, reason: owned <= 0 ? '私产不足' : '授权额度不足' });
        continue;
      }
      const contribution = Math.floor(actual / Math.max(0.0001, offer.pricePerContribution));
      if (contribution <= 0) {
        rejections.push({ discipleId, resourceId: offer.resourceId, reason: '不足一个贡献单位' });
        continue;
      }
      // 守恒：扣私产、增公库、发贡献。
      input.privateStock[discipleId][offer.resourceId] = owned - actual;
      treasury[offer.resourceId] = (treasury[offer.resourceId] ?? 0) + actual;
      balances[discipleId] = (balances[discipleId] ?? 0) + contribution;
      offer.collected += actual;
      issued += contribution;
      remainingAuthQuota -= contribution;
      transactions.push({ discipleId, resourceId: offer.resourceId, amount: actual, contribution });
    }
  }
  // 回写授权剩余额度。
  const authorizations = input.political.authorizations.map(a => {
    if (!authorizationActive(a, input.date)) return a;
    return { ...a, remainingQuota: Math.max(0, remainingAuthQuota) };
  });
  return {
    transactions,
    balances,
    authorizations,
    treasury,
    offers,
    issued,
    rejections,
  };
}

/** 兑换物资：同时扣贡献与库存，缺货不扣点。 */
export function redeemGoods(input: {
  discipleId: string;
  balances: Record<string, number>;
  stock: Record<string, number>;
  goodId: string;
  price: number;
}): { ok: boolean; reason: string; balance: number } {
  const balance = input.balances[input.discipleId] ?? 0;
  const stock = input.stock[input.goodId] ?? 0;
  if (stock <= 0) return { ok: false, reason: '缺货，不扣点', balance };
  if (balance < input.price) return { ok: false, reason: '贡献点不足', balance };
  input.balances[input.discipleId] = balance - input.price;
  input.stock[input.goodId] = stock - 1;
  return { ok: true, reason: '兑换成功', balance: input.balances[input.discipleId] };
}

/** 晋升资格：须同时满足资历、贡献余额与名额；缺名额不扣点。 */
export function canPromote(input: {
  seniority: number;
  requiredSeniority: number;
  balance: number;
  cost: number;
  quotaRemaining: number;
}): { ok: boolean; reason: string } {
  if (input.quotaRemaining <= 0) return { ok: false, reason: '无名额，不扣点' };
  if (input.seniority < input.requiredSeniority) return { ok: false, reason: '资历不足' };
  if (input.balance < input.cost) return { ok: false, reason: '贡献点不足' };
  return { ok: true, reason: '可晋升' };
}

/** 晋升法：纳贡所得是否计入资历；捐输折算受年度上限约束。 */
export function computeSeniority(input: {
  law: Decree;
  baseSeniority: number;
  tributeContribution: number;
  donationThisYear: number;
  date: GameDate;
}): number {
  if (input.law.kind !== 'promotion') return input.baseSeniority;
  const clause = input.law.clause as PromotionLawClause;
  if (clause.deadline && (dateBefore(input.date, clause.effectiveFrom) || dateBefore(clause.deadline, input.date))) {
    return input.baseSeniority;
  }
  let seniority = input.baseSeniority;
  if (clause.tributeCountsForSeniority) seniority += input.tributeContribution * 0.1;
  if (clause.donationCreditCap !== undefined) {
    const remaining = Math.max(0, clause.donationCreditCap - input.donationThisYear);
    seniority += Math.min(remaining, input.tributeContribution * 0.05);
  }
  return Math.round(seniority * 100) / 100;
}

/* ==========================================================================
 * 征调落地（月结唯一入口）
 *
 * 设计决定：原「私产纳贡」需要一个「弟子私产」数据层，而游戏里并不模拟个人财物，
 * 于是法令在 UI 里能签、却永远不结算——这是对玩家的空承诺。
 * 这里改成「宗门征调」：以公库库存为唯一事实源，按法令报价收物、折算贡献点发给弟子。
 * 守恒：库存减少 = 实收数量；贡献点增量合计 = 发行量；两者都受「收满 / 授权额度 / 期限」约束。
 * ========================================================================== */

export interface LevyInput {
  date: GameDate;
  political: PoliticalState;
  /** 公库库存，键为 resourceId（herbs / iron / paper）。 */
  stock: Record<string, number>;
  /** 可接受贡献点的在册弟子，按 id 稳定排序后平均分配。 */
  discipleIds: string[];
}

export interface LevyResult {
  ok: boolean;
  reason?: string;
  /** 各品类实收数量与折算的贡献点。 */
  collected: Array<{ resourceId: string; amount: number; contribution: number }>;
  /** 实收后的公库。 */
  stock: Record<string, number>;
  /** 弟子贡献点增量，键为 discipleId。 */
  grants: Record<string, number>;
  issued: number;
  /** 更新后的征集进度（写回法令条款）。 */
  offers: TributeOffer[];
  /** 更新后的授权剩余额度（写回政治状态）。 */
  authorizations: PoliticalState['authorizations'];
}

/** 本期已发行的贡献点：由各品类已收数量折算，不另存计数器。 */
export function issuedFromOffers(offers: TributeOffer[]): number {
  return offers.reduce(
    (sum, o) => sum + Math.floor(o.collected / Math.max(0.0001, o.pricePerContribution)),
    0,
  );
}

export function settleLevyFromStock(input: LevyInput): LevyResult {
  const decree = activeDecree(input.political, 'private_tribute');
  const resolved = resolveOffers({ decree, date: input.date, authorizations: input.political.authorizations });
  const offers = resolved.offers.map(o => ({ ...o }));
  const stock = { ...input.stock };
  const collected: LevyResult['collected'] = [];
  const empty = {
    collected, stock, grants: {} as Record<string, number>, issued: 0,
    offers, authorizations: input.political.authorizations,
  };
  if (!decree || offers.length === 0) {
    return { ok: false, reason: resolved.reason ?? '现行法未开放征集', ...empty };
  }

  const auth = input.political.authorizations.find(a => authorizationActive(a, input.date));
  let remaining = auth?.remainingQuota ?? Infinity;
  if (decree.clause.kind === 'private_tribute' && decree.clause.mode === 'open_treasury') {
    const cap = decree.clause.issuanceCap;
    if (cap !== undefined) remaining = Math.min(remaining, Math.max(0, cap - issuedFromOffers(offers)));
  }

  for (const offer of offers) {
    const quotaLeft = Math.max(0, offer.quota - offer.collected);
    const have = Math.max(0, Math.floor(stock[offer.resourceId] ?? 0));
    const perUnit = Math.max(0.0001, offer.pricePerContribution);
    // 收满、库存、授权额度三者取最小；不足一个贡献单位的余数留在库里。
    const maxByAuth = Math.floor(remaining * perUnit);
    const want = Math.min(quotaLeft, have, maxByAuth);
    if (want <= 0) continue;
    const contribution = Math.floor(want / perUnit);
    if (contribution <= 0) continue;
    const actual = Math.min(want, Math.round(contribution * perUnit));
    stock[offer.resourceId] = have - actual;
    offer.collected += actual;
    remaining -= contribution;
    collected.push({ resourceId: offer.resourceId, amount: actual, contribution });
  }

  const issued = collected.reduce((sum, c) => sum + c.contribution, 0);
  const grants: Record<string, number> = {};
  const ids = [...input.discipleIds].sort();
  if (issued > 0 && ids.length > 0) {
    const per = Math.floor(issued / ids.length);
    const remainder = issued - per * ids.length;
    ids.forEach((id, index) => {
      grants[id] = per + (index < remainder ? 1 : 0);
    });
  }
  const authorizations = Number.isFinite(remaining)
    ? input.political.authorizations.map(a => (authorizationActive(a, input.date)
      ? { ...a, remainingQuota: Math.max(0, remaining) }
      : a))
    : input.political.authorizations;

  return {
    ok: collected.length > 0,
    reason: collected.length > 0 ? undefined : '本月无可征物资（库存不足或额度已满）',
    collected, stock, grants, issued, offers, authorizations,
  };
}

/* ==========================================================================
 * 征调品类事实源（面板与月结共用）
 *
 * 公库月结只向 settleLevyFromStock 提供 herbs / iron / paper 三种库存。
 * 面板若开放其它品类，玩家会选到「能立法却永远收不到」的空承诺——因此
 * 品类清单在此单点定义，UI 只能从这里取，杜绝空选项。
 * ========================================================================== */

export interface LevyResourceOption {
  resourceId: TributeResourceId;
  label: string;
}

/** 唯一可征品类：与 gameStore 月结传入的 stock 键一一对应。 */
export const LEVY_RESOURCES: readonly LevyResourceOption[] = [
  { resourceId: 'herbs', label: '灵草' },
  { resourceId: 'iron', label: '玄铁' },
  { resourceId: 'paper', label: '灵纸' },
];

/**
 * 政务物资键 → 材料 `ResourceId` 的显式映射（阶段 5 双账口径收口）。
 * 只有公库可征三品有材料对应：`herbs`→`herb`（复数与单数不同名，不是笔误）、`iron`→`iron`、`paper`→`paper`；
 * 其余政务键（灵石/口粮/建材）不是材料，不入映射。以后谁要跨账引用必须先走这张表。
 */
export const TRIBUTE_TO_MATERIAL_ID: Partial<Record<TributeResourceId, ResourceId>> = {
  herbs: 'herb',
  iron: 'iron',
  paper: 'paper',
};

export const LEVY_RESOURCE_IDS: ReadonlySet<TributeResourceId> = new Set(LEVY_RESOURCES.map(r => r.resourceId));

/** 单条征集草稿（面板输入）。 */
export interface LevyItemDraft {
  resourceId: TributeResourceId;
  pricePerContribution: number;
  quota: number;
}

/**
 * 把面板草稿规整为法令条款 items：
 * - 过滤非法品类（非公库可征品）与空配额；
 * - 同一品类重复时保留首条，避免月结重复结算；
 * - 报价/配额做下限保护，防止 0 或负数把额度/贡献折算算穿。
 */
export function buildLevyItems(drafts: LevyItemDraft[]): PrivateTributeClause['items'] {
  const seen = new Set<string>();
  const items: PrivateTributeClause['items'] = [];
  for (const draft of drafts) {
    if (!LEVY_RESOURCE_IDS.has(draft.resourceId) || seen.has(draft.resourceId)) continue;
    const price = Math.max(0.0001, Number.isFinite(draft.pricePerContribution) ? draft.pricePerContribution : 1);
    const quota = Math.max(0, Math.floor(Number.isFinite(draft.quota) ? draft.quota : 0));
    if (quota <= 0) continue;
    seen.add(draft.resourceId);
    items.push({ resourceId: draft.resourceId, pricePerContribution: price, quota, collected: 0 });
  }
  return items;
}

/** 把征集进度写回现行法令，供政治面板显示「已收/额度」。 */
export function applyLevyProgress(political: PoliticalState, offers: TributeOffer[]): PoliticalState {
  const active = activeDecree(political, 'private_tribute');
  if (!active) return political;
  const collectedBy = new Map(offers.map(o => [o.resourceId, o.collected]));
  const decrees = political.decrees.map(d => {
    if (d.id !== active.id || d.clause.kind !== 'private_tribute') return d;
    const clause = d.clause as PrivateTributeClause;
    return {
      ...d,
      clause: {
        ...clause,
        items: clause.items.map(item => ({
          ...item,
          collected: collectedBy.get(item.resourceId) ?? item.collected,
        })),
      },
    };
  });
  return { ...political, decrees };
}
