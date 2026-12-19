import type { GameDate } from '@/domain/reform/types';

/**
 * 山门大典（第二优先·第 2 步）：中期的声望与人心出口。
 * 三档典礼花费 300 / 600 / 1200 灵石，换取声望与全体弟子满意度，
 * 并有概率引来「回礼」（灵草 / 玄铁 / 灵石）；同一宗门 12 个月只能办一次。
 * 纯规则模块：不读写 store，不掷骰（随机数由调用方传入，便于测试）。
 */

export type CeremonyTierId = 'small' | 'grand' | 'jubilee';

export interface CeremonyTier {
  id: CeremonyTierId;
  name: string;
  cost: number;
  reputation: number;
  satisfaction: number;
  /** 回礼触发概率 0~1。 */
  giftOdds: number;
  /** 回礼预告文案（面板展示）。 */
  giftHint: string;
}

export const CEREMONY_COOLDOWN_MONTHS = 12;

export const CEREMONY_TIERS: CeremonyTier[] = [
  {
    id: 'small', name: '小典·焚香告祖', cost: 300, reputation: 12, satisfaction: 3,
    giftOdds: 0.15, giftHint: '15% 概率有散修闻讯投帖，赠灵草 10 株',
  },
  {
    id: 'grand', name: '大典·开坛讲法', cost: 600, reputation: 24, satisfaction: 6,
    giftOdds: 0.30, giftHint: '30% 概率有同道携礼来贺，赠玄铁 15 块',
  },
  {
    id: 'jubilee', name: '盛典·万宗来贺', cost: 1200, reputation: 45, satisfaction: 10,
    giftOdds: 0.50, giftHint: '50% 概率四方来贺，得灵石 200、灵草 20 株',
  },
];

export function ceremonyTier(id: string): CeremonyTier | undefined {
  return CEREMONY_TIERS.find(tier => tier.id === id);
}

/** 距上次大典过去了多少个月；没有办过或日期异常返回 null。 */
export function monthsSinceCeremony(last: { year: number; month: number } | null | undefined, now: GameDate): number | null {
  if (!last || !Number.isFinite(last.year) || !Number.isFinite(last.month)) return null;
  const delta = (now.year * 12 + now.month) - (last.year * 12 + last.month);
  return Number.isFinite(delta) ? delta : null;
}

export interface CeremonyCheck {
  ok: boolean;
  reason?: string;
  /** 冷却中时还需等待的月数。 */
  cooldownLeft?: number;
}

/** 校验能否举办某档大典：档位有效、灵石足够、不在冷却期。 */
export function checkCeremony(
  last: { year: number; month: number } | null | undefined,
  now: GameDate,
  spiritStones: number,
  tierId: string,
): CeremonyCheck {
  const tier = ceremonyTier(tierId);
  if (!tier) return { ok: false, reason: '未知的典礼规格' };
  const since = monthsSinceCeremony(last, now);
  if (since !== null && since < CEREMONY_COOLDOWN_MONTHS) {
    const left = CEREMONY_COOLDOWN_MONTHS - Math.max(0, since);
    return { ok: false, reason: `去岁大典余韵未散，还需 ${left} 个月才能再办`, cooldownLeft: left };
  }
  if (spiritStones < tier.cost) return { ok: false, reason: `灵石不足（${tier.name}需 ${tier.cost} 灵石）` };
  return { ok: true };
}

export interface CeremonyGift {
  spiritStones?: number;
  herbs?: number;
  iron?: number;
  paper?: number;
  text: string;
}

/** 按档位与随机数（0~1）决定回礼；未触发返回 null。 */
export function rollCeremonyGift(tierId: CeremonyTierId, roll: number): CeremonyGift | null {
  const tier = ceremonyTier(tierId);
  if (!tier || !(roll >= 0 && roll < tier.giftOdds)) return null;
  switch (tierId) {
    case 'small': return { herbs: 10, text: '有散修闻讯投帖，赠灵草 10 株' };
    case 'grand': return { iron: 15, text: '有同道携礼来贺，赠玄铁 15 块' };
    case 'jubilee': return { spiritStones: 200, herbs: 20, text: '四方来贺，贺礼折灵石 200、灵草 20 株' };
    default: return null;
  }
}
