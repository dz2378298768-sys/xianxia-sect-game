import type { GameDate } from '@/domain/reform/types';
import type {
  ContributionDayEntry,
  ContributionDayLedger,
  ContributionDecision,
  ContributionGood,
  ContributionGoal,
  ContributionUnmetReason,
  ContributionWallet,
} from '@/types/ledger';

/**
 * 贡献点统一账户的日结算引擎（批次 A）。
 *
 * 设计要点（对应设计文档「弟子如何使用贡献点」）：
 * 1. 紧急治伤优先，且允许动用晋升储蓄；享有基本救治待遇者先免费救治。
 * 2. 之后按个人目标决定：晋升储蓄者只为晋升费留余额，用结余买日常用品；
 *    日常修炼者用全部余额买日常用品。
 * 3. 具名弟子按个人钱包逐个结算；普通弟子按「身份 + 余额区间 + 目标」分组，
 *    跨过商品价格的分段要拆开，避免把不同承受力的弟子合并成一个错误决策。
 * 4. 月报分别统计：有意愿但缺货(shortage)、余额不足(insufficient)、主动留点(saving)。
 *
 * 本模块为纯函数，不读写 store，不依赖随机数；库存不足按分组人数顺序分配，
 * 因此同一输入产生同一结果，可被存档与回归测试复现。
 */

/** 把余额按商品价格阈值切分成区间标签，保证「跨价格区间须细分」。 */
export function balanceBand(balance: number, goods: ContributionGood[]): string {
  const thresholds = [...new Set(goods.map(g => g.price))].sort((a, b) => a - b);
  let band = 'below';
  for (const t of thresholds) {
    if (balance >= t) band = `>=${t}`;
    else break;
  }
  return band;
}

/** 单个弟子的结算决策。治伤允许动用储蓄；晋升者留足 reserve 后才买日常。 */
export function decideContribution(
  wallet: ContributionWallet,
  goods: ContributionGood[],
): ContributionDecision {
  const bought: ContributionDecision['bought'] = [];
  const unmet: ContributionDecision['unmet'] = [];
  let balance = Math.max(0, wallet.balance);
  let usedBasicCare = false;
  const need = wallet.need;

  // 1) 紧急治伤：有基本救治待遇者先免费，不消耗贡献与库存。
  if (need.urgentHeal) {
    const healGood = goods.find(g => g.purpose === 'heal');
    if (healGood) {
      if (need.basicCareEntitled) {
        usedBasicCare = true;
      } else if (balance >= healGood.price) {
        if (healGood.stock > 0) {
          balance -= healGood.price;
          bought.push({ discipleId: wallet.discipleId, goodId: healGood.id, amount: healGood.price });
        } else {
          unmet.push({ goodId: healGood.id, reason: 'shortage' });
        }
      } else if (healGood.stock <= 0) {
        unmet.push({ goodId: healGood.id, reason: 'shortage' });
      } else {
        unmet.push({ goodId: healGood.id, reason: 'insufficient' });
      }
    }
  }

  // 2) 日常修炼消费：晋升储蓄者只用超过 reserve 的结余。
  const dailyGoods = goods.filter(g => g.purpose === 'daily' && !bought.some(b => b.goodId === g.id));
  for (const good of dailyGoods) {
    if (good.stock <= 0) {
      unmet.push({ goodId: good.id, reason: 'shortage' });
      continue;
    }
    const spendable = need.goal === 'promotion'
      ? Math.max(0, balance - need.promotionReserve)
      : balance;
    if (spendable < good.price) {
      // 主动留点仅在 goal=promotion 且缺口来自 reserve 保留时计入；
      // 其余归入余额不足。这样「同余额的伤员与攒晋升费弟子」可产生不同统计。
      unmet.push({
        goodId: good.id,
        reason: need.goal === 'promotion' && balance >= good.price ? 'saving' : 'insufficient',
      });
      continue;
    }
    balance -= good.price;
    bought.push({ discipleId: wallet.discipleId, goodId: good.id, amount: good.price });
  }

  return { discipleId: wallet.discipleId, bought, unmet, balanceAfter: balance, usedBasicCare };
}

interface GroupKey {
  identity: string;
  goal: ContributionGoal;
  band: string;
}

function groupKey(wallet: ContributionWallet, goods: ContributionGood[]): string {
  const key: GroupKey = {
    identity: wallet.identity,
    goal: wallet.need.goal,
    band: balanceBand(wallet.balance, goods),
  };
  return `${key.identity}|${key.goal}|${key.band}`;
}

/**
 * 批量处理普通弟子：先按身份/余额区间/目标分组，组内按需求人数扣减共享库存，
 * 跨价格区间已由 balanceBand 细分，因此同一组内承受力一致，可整体结算。
 */
function decideGroups(
  groups: Map<string, ContributionWallet[]>,
  goods: ContributionGood[],
  stock: Record<string, number>,
): Map<string, ContributionDecision> {
  const decisions = new Map<string, ContributionDecision>();
  // 组按身份稳定排序，保证库存不足时先到先得的结果可复现。
  const keys = [...groups.keys()].sort();
  for (const key of keys) {
    const wallets = groups.get(key)!;
    for (const wallet of wallets) {
      // 用当前剩余库存覆盖商品快照，让组内成员共享并顺序扣减。
      const scopedGoods = goods.map(g => ({ ...g, stock: stock[g.id] ?? g.stock }));
      const decision = decideContribution(wallet, scopedGoods);
      for (const tx of decision.bought) {
        stock[tx.goodId] = Math.max(0, (stock[tx.goodId] ?? 0) - 1);
      }
      decisions.set(wallet.discipleId, decision);
    }
  }
  return decisions;
}

export interface ContributionDayInput {
  date: GameDate;
  /** 本月发行给弟子的贡献点：discipleId -> 数量（已含劳役报酬等）。 */
  grants?: Record<string, number>;
  wallets: ContributionWallet[];
  goods: ContributionGood[];
}

/** 生成一条日账条目，ID 稳定到弟子、日期与序号，读档不会重复。 */
function makeEntry(
  input: ContributionDayInput,
  discipleId: string,
  kind: ContributionDayEntry['kind'],
  amount: number,
  balanceAfter: number,
  reason: string,
  seq: number,
  goodId?: string,
): ContributionDayEntry {
  return {
    id: `contrib:${input.date.year}-${input.date.month}:${discipleId}:${kind}:${seq}`,
    date: input.date,
    discipleId,
    kind,
    amount,
    balanceAfter,
    goodId,
    reason,
  };
}

/** 结算一整日的贡献点，产出可直接进入月报的日账。 */
export function settleContributionDay(input: ContributionDayInput): ContributionDayLedger {
  const grants = input.grants ?? {};
  const stock: Record<string, number> = {};
  for (const good of input.goods) stock[good.id] = Math.max(0, good.stock);

  // 先发放，再消费：发行额并入钱包余额。
  const fundedWallets = input.wallets.map(w => ({
    ...w,
    balance: Math.max(0, w.balance + (grants[w.discipleId] ?? 0)),
  }));

  const named = fundedWallets.filter(w => w.named);
  const common = fundedWallets.filter(w => !w.named);

  // 具名弟子逐个结算；普通弟子按身份/余额区间/目标分组。
  const decisions = new Map<string, ContributionDecision>();
  for (const wallet of named) {
    const scopedGoods = input.goods.map(g => ({ ...g, stock: stock[g.id] ?? g.stock }));
    const decision = decideContribution(wallet, scopedGoods);
    for (const tx of decision.bought) stock[tx.goodId] = Math.max(0, (stock[tx.goodId] ?? 0) - 1);
    decisions.set(wallet.discipleId, decision);
  }
  const commonGroups = new Map<string, ContributionWallet[]>();
  for (const wallet of common) {
    const key = groupKey(wallet, input.goods);
    const list = commonGroups.get(key) ?? [];
    list.push(wallet);
    commonGroups.set(key, list);
  }
  for (const [id, decision] of decideGroups(commonGroups, input.goods, stock)) decisions.set(id, decision);

  const entries: ContributionDayEntry[] = [];
  const transactions: ContributionDayLedger['transactions'] = [];
  let issued = 0;
  let consumed = 0;
  let shortageCount = 0;
  let insufficientCount = 0;
  let savingCount = 0;
  let waitingPromotion = 0;

  const goodName = (id: string) => input.goods.find(g => g.id === id)?.name ?? '物资';

  for (const wallet of fundedWallets) {
    const grant = grants[wallet.discipleId] ?? 0;
    if (grant > 0) {
      issued += grant;
      entries.push(makeEntry(input, wallet.discipleId, 'grant', grant, wallet.balance, `劳役/事务发行 ${grant} 点`, entries.length));
    }
    if (wallet.need.goal === 'promotion' && wallet.need.promotionReserve > 0) waitingPromotion += 1;

    const decision = decisions.get(wallet.discipleId);
    if (!decision) continue;
    if (decision.usedBasicCare) {
      entries.push(makeEntry(input, wallet.discipleId, 'basic_care', 0, decision.balanceAfter, '基本救治待遇，免费', entries.length));
    }
    // 逐笔回滚余额：最终余额 + 所有后续支出 = 该笔交易完成后的余额。
    // 这样同一位弟子一天多笔消费时，每条账的余额都是当时真实值，而非整天末态。
    const totalSpent = decision.bought.reduce((s, b) => s + b.amount, 0);
    let runningBalance = decision.balanceAfter + totalSpent;
    for (const tx of decision.bought) {
      runningBalance -= tx.amount;
      consumed += tx.amount;
      transactions.push(tx);
      entries.push(makeEntry(input, wallet.discipleId, 'spend', -tx.amount, runningBalance, `兑换 ${goodName(tx.goodId)}`, entries.length, tx.goodId));
    }
    const unmetReasons: ContributionUnmetReason[] = [];
    for (const u of decision.unmet) {
      unmetReasons.push(u.reason);
    }
    if (unmetReasons.includes('shortage')) shortageCount += 1;
    else if (unmetReasons.includes('saving')) savingCount += 1;
    else if (unmetReasons.includes('insufficient')) insufficientCount += 1;
  }

  return {
    date: input.date,
    entries,
    transactions,
    issued,
    consumed,
    shortageCount,
    insufficientCount,
    savingCount,
    waitingPromotion,
  };
}
