import type { GameDate } from '@/domain/reform/types';
import type { Treaty, TreatyFulfillment, TreatyProposal } from '@/types/treaty';
import { treatyActive } from '@/types/treaty';

/** 提案是否可接受：需有条款、且签约代价非负。 */
export function validProposal(proposal: TreatyProposal): { ok: boolean; reason?: string } {
  if (!proposal.terms.length) return { ok: false, reason: '契约没有条款' };
  if (proposal.upfrontCost.some(c => c.amount < 0)) return { ok: false, reason: '签约代价异常' };
  return { ok: true };
}

/** 由提案生成契约。 */
export function signTreaty(proposal: TreatyProposal, date: GameDate): Treaty {
  const end = proposal.durationMonths
    ? { year: date.year + Math.floor((date.month - 1 + proposal.durationMonths) / 12), month: ((date.month - 1 + proposal.durationMonths) % 12) + 1 }
    : undefined;
  return {
    id: `treaty:${proposal.powerId}:${date.year}-${date.month}`,
    parties: ['sect', proposal.powerId],
    terms: proposal.terms.map(t => ({ ...t })),
    startDate: date,
    endDate: end,
    breachState: 'valid',
    fulfilledMonths: 0,
  };
}

/** 续签：原契约到期或 strained 时可重签，条款沿用但重置履约状态。 */
export function renewTreaty(treaty: Treaty, date: GameDate): Treaty {
  return {
    ...treaty,
    id: `treaty:${treaty.parties[1]}:renew:${date.year}-${date.month}`,
    startDate: date,
    breachState: 'valid',
    fulfilledMonths: 0,
    lastFulfillmentNote: '已续签',
  };
}

/**
 * 履约结算：按条款把收益/义务折算为资源、安全、探索影响。
 * strained 状态只履行一半，breached/expired 不履行。
 */
export function fulfillTreaty(treaty: Treaty, date: GameDate, relation: number): TreatyFulfillment {
  if (!treatyActive(treaty, date)) {
    // 区分「自然到期」与「关系破裂」：到期必须是 expired，否则 UI 与任务口径会把旧契约一直当成有效。
    const passedEnd = !!treaty.endDate
      && (date.year > treaty.endDate.year || (date.year === treaty.endDate.year && date.month > treaty.endDate.month));
    const expired = treaty.breachState === 'expired' || passedEnd;
    return {
      treatyId: treaty.id, date,
      state: expired ? 'expired' : 'breached',
      effects: [],
      note: expired ? '契约已到期，不再履约' : '契约已破裂，停止履约',
    };
  }
  const factor = relation < -30 ? 0.5 : 1;
  const effects: TreatyFulfillment['effects'] = [];
  for (const term of treaty.terms) {
    if (term.resourceEffect) {
      effects.push({ resourceId: term.resourceEffect.resourceId, amount: Math.round(term.resourceEffect.amount * factor * 10) / 10 });
    }
    if (term.securityEffect) effects.push({ security: Math.round(term.securityEffect * factor) });
    if (term.explorationEffect) effects.push({ exploration: Math.round(term.explorationEffect * factor) });
  }
  const strained = factor < 1;
  return {
    treatyId: treaty.id,
    date,
    state: strained ? 'strained' : 'valid',
    effects,
    note: strained ? '关系恶化，对方按约减半履行' : '契约正常履行',
  };
}

/** 判断契约是否在本月到期，需要提醒续签。 */
export function expiringSoon(treaty: Treaty, date: GameDate): boolean {
  if (!treaty.endDate) return false;
  const monthsLeft = (treaty.endDate.year - date.year) * 12 + (treaty.endDate.month - date.month);
  return monthsLeft <= 2 && monthsLeft >= 0;
}

/** 预置契约提案模板：三种势力各有不同筹码，玩家可谈判选择。 */
export function proposalCatalog(powerId: string, regionId: string): TreatyProposal[] {
  if (powerId === 'merchant') {
    return [
      {
        id: `proposal:trade:${regionId}`, powerId, regionId,
        terms: [{ id: 'supply', kind: 'supply', obligation: '每月供给灵草', benefit: '稳定灵石入账', resourceEffect: { resourceId: 'spiritStones', amount: 12 } }],
        upfrontCost: [{ resourceId: 'spiritStones', amount: 50 }],
        durationMonths: 24,
        rationale: '交纳保证金，换取两年稳定灵石流入',
      },
      {
        // 纳贡（附庸）：商会以灵石纳贡，换取我宗灵草专供。贡物净流入我方，即「对方纳贡」。
        id: `proposal:tribute:${regionId}`, powerId, regionId,
        terms: [{ id: 'tribute', kind: 'tribute', obligation: '每季灵草专供', benefit: '商会按月纳贡灵石', resourceEffect: { resourceId: 'spiritStones', amount: 15 } }],
        upfrontCost: [{ resourceId: 'herbs', amount: 20 }],
        durationMonths: 18,
        rationale: '以灵草专供换取商会定期纳贡，形成事实上的附庸关系',
      },
    ];
  }
  if (powerId === 'martial') {
    return [
      {
        id: `proposal:prot:${regionId}`, powerId, regionId,
        terms: [{ id: 'non_aggression', kind: 'non_aggression', obligation: '每年供奉灵石', benefit: '边境安全提升', resourceEffect: { resourceId: 'spiritStones', amount: -8 }, securityEffect: 10 }],
        upfrontCost: [],
        durationMonths: 12,
        rationale: '定期供奉换取边境安宁，避免冲突损失',
      },
      {
        // 护持同盟：剑盟出兵协防，我宗每年出人出钱。同盟待遇含边境协防与部分战场默契。
        id: `proposal:alliance:${regionId}`, powerId, regionId,
        terms: [{ id: 'protection', kind: 'protection', obligation: '每年出人协防', benefit: '剑盟出兵护持边境', resourceEffect: { resourceId: 'spiritStones', amount: -10 }, securityEffect: 20 }],
        upfrontCost: [{ resourceId: 'spiritStones', amount: 80 }],
        durationMonths: 24,
        rationale: '以灵石与人力换取剑盟护持，正式结为同盟',
      },
    ];
  }
  if (powerId === 'herb-guild') {
    return [
      {
        id: `proposal:herb-buy:${regionId}`, powerId, regionId,
        terms: [{ id: 'supply', kind: 'supply', obligation: '每月供给灵草', benefit: '丹盟按月回购', resourceEffect: { resourceId: 'spiritStones', amount: 16 } }],
        upfrontCost: [{ resourceId: 'spiritStones', amount: 60 }],
        durationMonths: 24,
        rationale: '与丹盟签订灵草回购，以稳定灵石流入换取专供',
      },
      {
        id: `proposal:herb-seed:${regionId}`, powerId, regionId,
        terms: [{ id: 'tribute', kind: 'tribute', obligation: '让出泽畔药圃岁收', benefit: '丹盟回赠灵种与灵石', resourceEffect: { resourceId: 'spiritStones', amount: 12 } }],
        upfrontCost: [{ resourceId: 'herbs', amount: 15 }],
        durationMonths: 18,
        rationale: '以泽畔药圃岁收入股丹盟，换得每月分红',
      },
    ];
  }
  if (powerId === 'frost-blade') {
    return [
      {
        id: `proposal:prot:${regionId}`, powerId, regionId,
        terms: [{ id: 'non_aggression', kind: 'non_aggression', obligation: '每年供奉灵石', benefit: '雪线边境安宁', resourceEffect: { resourceId: 'spiritStones', amount: -6 }, securityEffect: 12 }],
        upfrontCost: [],
        durationMonths: 18,
        rationale: '向北岭寒刀门缴纳岁贡，换取雪线商道太平',
      },
      {
        id: `proposal:alliance:${regionId}`, powerId, regionId,
        terms: [{ id: 'protection', kind: 'protection', obligation: '每年出人协防', benefit: '寒刀门护持北境', resourceEffect: { resourceId: 'spiritStones', amount: -9 }, securityEffect: 18 }],
        upfrontCost: [{ resourceId: 'spiritStones', amount: 70 }],
        durationMonths: 24,
        rationale: '以灵石换取寒刀门护持北境，结为攻守之盟',
      },
    ];
  }
  if (powerId === 'tide-pavilion') {
    return [
      {
        id: `proposal:pavilion-intel:${regionId}`, powerId, regionId,
        terms: [{ id: 'intel', kind: 'intel', obligation: '共享渡口船只情报', benefit: '探索效率提升', explorationEffect: 1 }],
        upfrontCost: [{ resourceId: 'spiritStones', amount: 25 }],
        durationMonths: 18,
        rationale: '以香火钱换取听潮阁的船讯与秘境线索',
      },
      {
        id: `proposal:pavilion-berth:${regionId}`, powerId, regionId,
        terms: [{ id: 'access', kind: 'access', obligation: '开放渡口泊位', benefit: '行商往来带来灵石', resourceEffect: { resourceId: 'spiritStones', amount: 10 } }],
        upfrontCost: [{ resourceId: 'spiritStones', amount: 40 }],
        durationMonths: 18,
        rationale: '与听潮阁合开渡口泊位，坐收行商泊资',
      },
    ];
  }
  return [{
    id: `proposal:intel:${regionId}`, powerId, regionId,
    terms: [{ id: 'intel', kind: 'intel', obligation: '共享本宗一份裁断情报', benefit: '探索效率提升', explorationEffect: 1 }],
    upfrontCost: [{ resourceId: 'spiritStones', amount: 30 }],
    durationMonths: 18,
    rationale: '以情报交换秘境通行线索',
  }];
}

/** 情报层级披露：未确认时只给线索，不暴露真实数值。 */
export function disclose(level: 'unknown' | 'rumor' | 'observed' | 'verified', clue: string, value?: number): string {
  switch (level) {
    case 'verified': return value === undefined ? clue : `${clue}（已核实：${value}）`;
    case 'observed': return `${clue}（有目击，数值未核实）`;
    case 'rumor': return `传闻：${clue}`;
    case 'unknown': return '暂无相关情报';
  }
}

/** 用于测试的小工具：把履约效果折算为资源净额。 */
export function fulfillmentResourceNet(f: TreatyFulfillment): number {
  return f.effects.reduce((sum, e) => sum + (e.amount ?? 0), 0);
}
