import { describe, expect, it } from 'vitest';
import {
  CEREMONY_COOLDOWN_MONTHS, CEREMONY_TIERS, checkCeremony, rollCeremonyGift,
} from '@/domain/grandCeremony';
import {
  AUCTION_BID_TIERS, auctionBidAmount, auctionQuarterKey, createAuctionOffer, resolveAuctionBid,
} from '@/domain/auction';
import {
  MAX_REGION_DEV_LEVEL, MIN_REGION_DANGER, REGION_PROJECTS, investRegionDevelopment, nextRegionDevCost,
  regionDevLevel, regionProject, routeVolumeMultiplier,
} from '@/domain/regionDevelopment';
import { createEmptyWorld, defaultPowers, defaultRegions, normalizeWorld } from '@/types/region';
import type { WorldState } from '@/types/region';
import { advanceWorldMonth } from '@/store/worldBridge';

describe('山门大典：三档规格、冷却与回礼', () => {
  it('三档费用递增，声望与满意度递增', () => {
    expect(CEREMONY_TIERS).toHaveLength(3);
    expect(CEREMONY_TIERS.map(t => t.cost)).toEqual([300, 600, 1200]);
    expect(CEREMONY_TIERS.every((t, i) => i === 0 || t.reputation > CEREMONY_TIERS[i - 1].reputation)).toBe(true);
    expect(CEREMONY_TIERS.every((t, i) => i === 0 || t.satisfaction > CEREMONY_TIERS[i - 1].satisfaction)).toBe(true);
  });

  it('冷却 12 个月：首月可办，同月/次月被拒并提示剩余月数，满 12 月后恢复', () => {
    const now = { year: 2, month: 6 };
    expect(checkCeremony(null, now, 1000, 'small').ok).toBe(true);
    const sameMonth = checkCeremony({ year: 2, month: 6 }, now, 1000, 'small');
    expect(sameMonth.ok).toBe(false);
    expect(sameMonth.cooldownLeft).toBe(CEREMONY_COOLDOWN_MONTHS);
    const nextMonth = checkCeremony({ year: 2, month: 5 }, now, 1000, 'small');
    expect(nextMonth.ok).toBe(false);
    expect(nextMonth.cooldownLeft).toBe(CEREMONY_COOLDOWN_MONTHS - 1);
    expect(checkCeremony({ year: 1, month: 6 }, now, 1000, 'small').ok).toBe(true);
    expect(checkCeremony({ year: 1, month: 7 }, now, 1000, 'small').ok).toBe(false);
  });

  it('灵石不足或档位未知被拒绝', () => {
    expect(checkCeremony(null, { year: 1, month: 1 }, 299, 'small').ok).toBe(false);
    expect(checkCeremony(null, { year: 1, month: 1 }, 1200, 'jubilee').ok).toBe(true);
    expect(checkCeremony(null, { year: 1, month: 1 }, 9999, 'unknown').ok).toBe(false);
  });

  it('回礼按档位与概率触发：小典灵草、大典玄铁、盛典灵石+灵草', () => {
    expect(rollCeremonyGift('small', 0.14)).toMatchObject({ herbs: 10 });
    expect(rollCeremonyGift('small', 0.15)).toBeNull();
    expect(rollCeremonyGift('grand', 0.29)).toMatchObject({ iron: 15 });
    expect(rollCeremonyGift('grand', 0.30)).toBeNull();
    expect(rollCeremonyGift('jubilee', 0.49)).toMatchObject({ spiritStones: 200, herbs: 20 });
    expect(rollCeremonyGift('jubilee', 0.50)).toBeNull();
  });
});

describe('万宝拍卖会：按季确定性生成、三档出价与落槌', () => {
  it('同一季拍品固定，跨季换拍品并生成新会期键', () => {
    const a = createAuctionOffer({ year: 3, month: 4 });
    const b = createAuctionOffer({ year: 3, month: 4 });
    const c = createAuctionOffer({ year: 3, month: 6 });
    const d = createAuctionOffer({ year: 3, month: 7 });
    expect(a).toEqual(b);
    expect(auctionQuarterKey({ year: 3, month: 4 })).toBe('3-Q2');
    expect(auctionQuarterKey({ year: 3, month: 6 })).toBe('3-Q2');
    expect(auctionQuarterKey({ year: 3, month: 7 })).toBe('3-Q3');
    expect(a.id).toBe(c.id);
    expect(d.id).not.toBe(a.id);
    expect(a.rivalCeiling).toBeGreaterThanOrEqual(Math.round(a.basePrice * 0.85));
    expect(a.rivalCeiling).toBeLessThanOrEqual(Math.round(a.basePrice * 1.55));
    expect(a.rivalHint.length).toBeGreaterThan(0);
  });

  it('三档出价：保守=起拍价、跟价≈1.3 倍、志在必得≈1.75 倍', () => {
    const lot = { ...createAuctionOffer({ year: 4, month: 1 }), basePrice: 200, rivalCeiling: 260 };
    expect(AUCTION_BID_TIERS.map(t => t.id)).toEqual(['calm', 'follow', 'must']);
    expect(auctionBidAmount(lot, 'calm')).toBe(200);
    expect(auctionBidAmount(lot, 'follow')).toBe(260);
    expect(auctionBidAmount(lot, 'must')).toBe(350);
    expect(resolveAuctionBid(lot, 'calm').win).toBe(false);
    expect(resolveAuctionBid(lot, 'follow').win).toBe(true);
    expect(resolveAuctionBid(lot, 'must').win).toBe(true);
  });

  it('无人争抢时保守出价可成交；志在必得十年内全部成交', () => {
    let calmWins = 0;
    for (let year = 1; year <= 10; year++) {
      for (let month = 1; month <= 12; month += 3) {
        const lot = createAuctionOffer({ year, month });
        if (resolveAuctionBid(lot, 'calm').win) calmWins += 1;
        expect(resolveAuctionBid(lot, 'must').win).toBe(true);
      }
    }
    expect(calmWins).toBeGreaterThan(0);
    expect(calmWins).toBeLessThan(10);
  });

  it('落槌文案包含拍品名与奖励，流拍不扣灵石（paid 仅用于成交）', () => {
    const lot = { ...createAuctionOffer({ year: 5, month: 10 }), basePrice: 200, rivalCeiling: 300, name: '测试拍品', rewardText: '灵草 30 株' };
    const lost = resolveAuctionBid(lot, 'calm');
    expect(lost.win).toBe(false);
    expect(lost.text).toContain('流拍');
    const win = resolveAuctionBid(lot, 'must');
    expect(win.win).toBe(true);
    expect(win.bid).toBe(350);
    expect(win.text).toContain('测试拍品');
    expect(win.text).toContain('灵草 30 株');
  });
});

describe('区域兴修：八处重地各有工程，三级效果与满级名产', () => {
  function baseWorld(): WorldState {
    return { ...createEmptyWorld(), regions: defaultRegions(), powers: defaultPowers() };
  }

  it('八处重地各有一项工程，费用为三级递增', () => {
    expect(Object.keys(REGION_PROJECTS).sort()).toEqual(defaultRegions().map(r => r.id).sort());
    for (const region of defaultRegions()) {
      const project = regionProject(region.id)!;
      expect(project.costs).toHaveLength(3);
      expect(project.costs[0]).toBeLessThan(project.costs[1]);
      expect(project.costs[1]).toBeLessThan(project.costs[2]);
      expect(project.gift.text.length).toBeGreaterThan(0);
      expect(Object.keys(project.gift.resource).length).toBeGreaterThan(0);
    }
  });

  it('三级递进：危险度逐级下降、满级发一次名产、四级被拒', () => {
    let world = baseWorld();
    expect(regionDevLevel(world, 'port')).toBe(0);
    expect(nextRegionDevCost(world, 'port')).toBe(400);
    const danger0 = world.regions.find(r => r.id === 'port')!.danger;

    const lv1 = investRegionDevelopment(world, 'port');
    expect(lv1.ok).toBe(true);
    expect(lv1.level).toBe(1);
    expect(lv1.gift).toBeUndefined();
    world = lv1.world;
    expect(world.regions.find(r => r.id === 'port')!.danger).toBe(danger0 - 4);
    expect(nextRegionDevCost(world, 'port')).toBe(800);

    const lv2 = investRegionDevelopment(world, 'port');
    expect(lv2.level).toBe(2);
    expect(lv2.gift).toBeUndefined();
    world = lv2.world;

    const lv3 = investRegionDevelopment(world, 'port');
    expect(lv3.level).toBe(3);
    expect(lv3.gift).toEqual({ spiritStones: 220 });
    expect(lv3.text).toContain('泊资丰厚');
    world = lv3.world;
    expect(nextRegionDevCost(world, 'port')).toBeNull();

    const lv4 = investRegionDevelopment(world, 'port');
    expect(lv4.ok).toBe(false);
    expect(lv4.level).toBe(MAX_REGION_DEV_LEVEL);
    expect(investRegionDevelopment(world, 'nowhere').ok).toBe(false);
  });

  it('危险度不会低于底线 5', () => {
    let world = baseWorld();
    world = { ...world, regions: world.regions.map(r => r.id === 'ruins' ? { ...r, danger: 12 } : r) };
    for (let i = 0; i < 3; i++) world = investRegionDevelopment(world, 'ruins').world;
    expect(world.regions.find(r => r.id === 'ruins')!.danger).toBe(MIN_REGION_DANGER);
  });

  it('商路月运量：任一终点兴修每级 +10%，并真实进入世界月结资源变化', () => {
    const world = baseWorld();
    expect(routeVolumeMultiplier(world, 'home', 'port')).toBe(1);
    const developed = { ...world, regionDevelopments: { port: 2 } };
    expect(routeVolumeMultiplier(developed, 'home', 'port')).toBe(1.2);
    expect(routeVolumeMultiplier(developed, 'vein', 'forest')).toBe(1);

    const withRoute: WorldState = {
      ...developed,
      tradeRoutes: [{
        id: 'route:home:port:herbs', fromRegionId: 'home', toRegionId: 'port', resourceId: 'herbs',
        monthlyAmount: 10, status: 'active', createdAt: { year: 1, month: 1 },
      }],
    };
    const result = advanceWorldMonth({ date: { year: 2, month: 3 }, world: withRoute, roll: 0.5, sectWealth: 0, sectStrength: 0 });
    // 基础 10 × 1.2 = 12
    expect(result.resourceDelta.herbs).toBe(12);
  });

  it('normalizeWorld 规整兴修等级：越界截断、非法区域剔除', () => {
    const normalized = normalizeWorld({ ...baseWorld(), regionDevelopments: { port: 7, forest: 1.9, marsh: -1, unknown: 2 } });
    expect(normalized.regionDevelopments).toEqual({ port: 3, forest: 1 });
  });
});
