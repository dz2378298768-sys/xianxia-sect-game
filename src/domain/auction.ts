import type { SpecialMaterialAmount } from '@/types/resource';
import type { GameDate } from '@/domain/reform/types';

/**
 * 万宝拍卖会（第二优先·第 2 步）：每季一件拍品，由年月确定性生成（同季同拍品，读档不刷新）。
 * 玩家在三档出价中选择一档：对手心理上限由种子隐藏，面板只给「场中冷清 / 有人打听 / 来者不善」的线索。
 * 纯规则模块：出价结果完全由拍品数据决定，不读 store、不掷骰。
 */

export type AuctionTierId = 'calm' | 'follow' | 'must';

export interface AuctionBidTier {
  id: AuctionTierId;
  label: string;
  multiplier: number;
  hint: string;
}

export const AUCTION_BID_TIERS: AuctionBidTier[] = [
  { id: 'calm', label: '保守出价', multiplier: 1.0, hint: '按起拍价举牌：无人争抢时成交' },
  { id: 'follow', label: '跟价', multiplier: 1.3, hint: '加价三成：多数对手会退让' },
  { id: 'must', label: '志在必得', multiplier: 1.75, hint: '加价七成半：基本稳拿，但容易当冤大头' },
];

export interface AuctionReward {
  spiritStones?: number;
  herbs?: number;
  iron?: number;
  paper?: number;
  food?: number;
  reputation?: number;
  specialMaterial?: SpecialMaterialAmount;
}

export interface AuctionLot {
  id: string;
  key: string;
  name: string;
  category: string;
  description: string;
  basePrice: number;
  /** 对手最高愿出的价（隐藏）；玩家不可见，只通过 rivalHint 给线索。 */
  rivalCeiling: number;
  rivalHint: string;
  reward: AuctionReward;
  rewardText: string;
}

interface LotTemplate {
  key: string;
  name: string;
  category: string;
  description: string;
  basePrice: number;
  reward: AuctionReward;
  rewardText: string;
}

const LOT_TEMPLATES: LotTemplate[] = [
  { key: 'tea', name: '云雾灵茶', category: '灵草', description: '黑水泽畔老茶树的头春嫩芽，丹堂与讲经堂都抢着收。', basePrice: 180, reward: { herbs: 30 }, rewardText: '灵草 30 株' },
  { key: 'iron', name: '玄铁精金', category: '玄铁', description: '矿谷深处采出的精金锭，炼器堂梦寐以求。', basePrice: 240, reward: { iron: 22 }, rewardText: '玄铁 22 块' },
  { key: 'ink', name: '灵砂墨锭', category: '灵纸', description: '以朱砂灵墨压制的符纸，落笔成符不晕不散。', basePrice: 200, reward: { paper: 24 }, rewardText: '灵纸 24 张' },
  { key: 'crystal', name: '灵晶秘匣', category: '灵材', description: '古修士封存的灵晶，可用于高阶丹药与法器。', basePrice: 260, reward: { specialMaterial: { resourceId: 'spirit_crystal', amount: 3 } }, rewardText: '灵晶 ×3' },
  { key: 'jade', name: '古修玉简', category: '声望', description: '刻有前辈论道心得的玉简，公开讲学可扬宗门之名。', basePrice: 220, reward: { reputation: 25, paper: 10 }, rewardText: '声望 +25、灵纸 10 张' },
  { key: 'wine', name: '陈年灵酿', category: '粮食', description: '窖藏百年的灵谷酒，开坛满城香；倒入粮仓可抵口粮。', basePrice: 200, reward: { food: 80 }, rewardText: '口粮 80 份' },
];

export function auctionQuarter(date: GameDate): number {
  const month = Math.max(1, Math.min(12, Math.floor(date.month) || 1));
  return Math.ceil(month / 3);
}

/** 拍卖会期键：同一年同一季唯一。 */
export function auctionQuarterKey(date: GameDate): string {
  return `${date.year}-Q${auctionQuarter(date)}`;
}

export function auctionQuarterLabel(date: GameDate): string {
  return `第 ${date.year} 年 · 第 ${auctionQuarter(date)} 季`;
}

/** 确定性伪随机 0~1（只依赖年月与季，不依赖 Math.random）。 */
function quarterSeed(year: number, quarter: number): number {
  let s = (Math.floor(year) * 1103515245 + quarter * 12345 + 7) >>> 0;
  s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
  s = (Math.imul(s, 22695477) + 1) >>> 0;
  return (s % 100000) / 100000;
}

/** 本季拍品由年月确定；交割品可按当前库存调整，出价和竞争对手不变。 */
export function createAuctionOffer(date: GameDate, stock?: { iron: number; paper: number }): AuctionLot {
  const quarter = auctionQuarter(date);
  const year = Math.floor(date.year) || 1;
  const seed = quarterSeed(year, quarter);
  const scheduled = LOT_TEMPLATES[Math.abs(year * 3 + quarter - 1) % LOT_TEMPLATES.length];
  // 四箱标准拍品以上，商会改送加工稀材，避免常年只把同一种原料堆进库房。
  const template: LotTemplate = scheduled.key === 'iron' && (stock?.iron ?? 0) >= (scheduled.reward.iron ?? 0) * 4
    ? { ...scheduled, name: '矿谷灵玉', category: '灵材', description: '玄铁库存充足，商会改呈可用于开光的灵玉。', reward: { specialMaterial: { resourceId: 'spirit_jade', amount: 2 } }, rewardText: '灵玉 ×2' }
    : scheduled.reward.paper && (stock?.paper ?? 0) >= (LOT_TEMPLATES[2].reward.paper ?? 0) * 4
      ? { ...scheduled, name: scheduled.key === 'jade' ? scheduled.name : '七宝朱砂', category: scheduled.key === 'jade' ? scheduled.category : '灵材', description: '灵纸库存充足，商会改以七宝砂随拍品交割。', reward: { reputation: scheduled.reward.reputation, specialMaterial: { resourceId: 'seven_treasure_sand', amount: 2 } }, rewardText: scheduled.key === 'jade' ? '声望 +25、七宝砂 ×2' : '七宝砂 ×2' }
      : scheduled;
  const ceilingFactor = 0.85 + seed * 0.7; // 0.85 ~ 1.55
  const rivalCeiling = Math.round(template.basePrice * ceilingFactor);
  const rivalHint = ceilingFactor <= 1.0
    ? '场中冷清，似乎无人争抢'
    : ceilingFactor <= 1.3
      ? '有两三家散修在打听，估计愿意跟一跟'
      : '邻宗管事频频举牌，来者不善';
  return {
    id: `auction:${auctionQuarterKey(date)}:${template.key}`,
    ...template,
    rivalCeiling,
    rivalHint,
  };
}

/** 某档出价的实际金额（取整到 10 灵石）。 */
export function auctionBidAmount(lot: AuctionLot, tierId: AuctionTierId): number {
  const tier = AUCTION_BID_TIERS.find(item => item.id === tierId);
  if (!tier) return lot.basePrice;
  return Math.round((lot.basePrice * tier.multiplier) / 10) * 10;
}

export interface AuctionBidResult {
  win: boolean;
  bid: number;
  tierId: AuctionTierId;
  text: string;
}

/** 落槌：出价 ≥ 对手心理上限则成交，否则被压过。 */
export function resolveAuctionBid(lot: AuctionLot, tierId: AuctionTierId): AuctionBidResult {
  const tier = AUCTION_BID_TIERS.find(item => item.id === tierId);
  if (!tier) return { win: false, bid: lot.basePrice, tierId, text: '出价无效，拍卖师没有理会。' };
  const bid = auctionBidAmount(lot, tierId);
  const win = bid >= lot.rivalCeiling;
  return {
    win,
    bid,
    tierId,
    text: win
      ? `落槌！以 ${bid} 灵石拍下「${lot.name}」（${lot.rewardText}）。`
      : `「${lot.name}」被旁人以更高价压过，流拍。你分文未出，下一季再来。`,
  };
}

/** 拍品奖励文本（月结/通知复用）。 */
export function auctionRewardSummary(lot: AuctionLot): string {
  return lot.rewardText;
}
