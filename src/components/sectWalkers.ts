/**
 * 阶段 14 · 弟子小人流（纯展示层美术常量，契约 10「画位属美术」）：
 *
 * 四条步道全部挑终版底图上的空地/道路带（避开 24 座建筑底座 16 点禁区），
 * 小人按宗门人口映射 2–10 名，确定性分配路线与衣色，不随机、不落库、不进 store。
 * 画面只是一枚 SVG 道袍剪影沿关键点缓行，靠 CSS 关键帧与错峰 delay 形成烟火气。
 */

export type WalkerGarb = 'servant' | 'outer' | 'core';
export type WalkerRouteId = 'gate' | 'scholar' | 'craft' | 'brook';

export interface WalkerRoute {
  id: WalkerRouteId;
  label: string;
  /** 三个路径关键点（底图百分比 x,y），单程缓行后淡出重来 */
  points: readonly [readonly [number, number], readonly [number, number], readonly [number, number]];
  durationSec: number;
  /** 该路线最多同时行走的小人数 */
  capacity: number;
}

export const WALKER_ROUTES: readonly WalkerRoute[] = [
  { id: 'gate', label: '山门迎宾道', points: [[40, 88], [50, 85], [60, 87]], durationSec: 28, capacity: 3 },
  { id: 'scholar', label: '文教石阶', points: [[19, 57], [28, 55], [36, 54]], durationSec: 34, capacity: 3 },
  { id: 'craft', label: '工坊山道', points: [[12, 89], [24, 87], [34, 86]], durationSec: 32, capacity: 2 },
  { id: 'brook', label: '溪畔田埂', points: [[58, 83], [66, 86], [74, 87]], durationSec: 36, capacity: 2 },
];

export const WALKER_COUNT_MIN = 2;
export const WALKER_COUNT_MAX = 10;

/** 人口 → 同屏小人数：开局约 100 人 = 6 名，每增 24 人 +1，封顶 10 名，单调不降。 */
export function walkerCountForPopulation(population: number): number {
  const p = Math.max(0, Math.floor(Number.isFinite(population) ? population : 0));
  return Math.max(WALKER_COUNT_MIN, Math.min(WALKER_COUNT_MAX, 2 + Math.floor(p / 24)));
}

export interface WalkerAppearance {
  key: string;
  route: WalkerRoute;
  /** 路线内错峰序号 */
  slot: number;
  /** 静态降级（prefers-reduced-motion）时定格在本路线的第几个关键点 */
  stillPoint: 0 | 1 | 2;
  durationSec: number;
  /** 负值 delay 让小人一进画就散布在路线上，不排队出发 */
  delaySec: number;
  garb: WalkerGarb;
}

const GARBS: readonly WalkerGarb[] = ['servant', 'outer', 'core'];

/**
 * 确定性生成小人：按 capacity 轮转铺满各路线，衣色随宗门等级序位（0~4）与序号错开，
 * 高阶宗门青衫/素白比例更高，低阶宗门布衣灰褐更多。
 */
export function walkersForPopulation(population: number, sectLevelRank = 0): WalkerAppearance[] {
  const count = walkerCountForPopulation(population);
  const rank = Math.max(0, Math.min(4, Math.floor(Number.isFinite(sectLevelRank) ? sectLevelRank : 0)));
  const out: WalkerAppearance[] = [];
  let i = 0;
  while (out.length < count) {
    let placed = false;
    for (const route of WALKER_ROUTES) {
      if (out.length >= count) break;
      const slot = Math.floor(i / WALKER_ROUTES.length);
      if (slot >= route.capacity) continue;
      const steps = Math.max(1, route.capacity);
      out.push({
        key: `${route.id}-${slot}`,
        route,
        slot,
        stillPoint: (slot % 3) as 0 | 1 | 2,
        durationSec: route.durationSec + slot * 2,
        delaySec: -Math.round((route.durationSec / steps) * slot + (i % 3) * 2.4),
        garb: GARBS[(i + rank) % GARBS.length],
      });
      placed = true;
      i += 1;
    }
    if (!placed) break;
  }
  return out;
}
