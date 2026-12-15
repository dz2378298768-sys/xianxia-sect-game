import type { RegionNode, WorldState } from '@/types/region';

/** 区域是否可达（含间接通路，无向）。 */
export function connected(world: WorldState, fromId: string, toId: string): boolean {
  return shortestPath(world, fromId, toId).length > 0;
}

/** 资源节点的可读产出清单；危险与控制惩罚由实际控制权决定。 */
export function regionResourceSummary(world: WorldState, regionId: string): Record<string, number> {
  const region = world.regions.find(node => node.id === regionId);
  if (!region) return {};
  return Object.fromEntries(Object.keys(region.resourceProfile).map(resourceId => [
    resourceId,
    resourceYield(world, regionId, resourceId),
  ]));
}

/** 可由宗门选择的安全重建节点：山门之外、尚未被势力控制。 */
export function availableRefugeRegions(world: WorldState): RegionNode[] {
  return world.regions.filter(region => region.id !== (world.sectRegionId ?? 'home') && !region.controlledBy && region.danger < 70);
}

/** 区域是否直接相邻（单条连线）。 */
export function adjacent(world: WorldState, fromId: string, toId: string): boolean {
  if (fromId === toId) return true;
  const from = world.regions.find(r => r.id === fromId);
  return from?.connectedRegionIds.includes(toId) ?? false;
}

/** 从起点到目标的最短通路（BFS）；无通路返回 []。 */
export function shortestPath(world: WorldState, fromId: string, toId: string): string[] {
  if (!world.regions.some(r => r.id === fromId) || !world.regions.some(r => r.id === toId)) return [];
  if (fromId === toId) return [fromId];
  const queue: string[][] = [[fromId]];
  const seen = new Set<string>([fromId]);
  while (queue.length) {
    const path = queue.shift()!;
    const tail = path[path.length - 1];
    const node = world.regions.find(r => r.id === tail);
    for (const next of node?.connectedRegionIds ?? []) {
      if (seen.has(next)) continue;
      const candidate = [...path, next];
      if (next === toId) return candidate;
      seen.add(next);
      queue.push(candidate);
    }
  }
  return [];
}

/** 探索/采药的风险系数：target 区域危险度决定，沿路风险叠加但递减。 */
export function explorationRisk(world: WorldState, regionId: string): number {
  const node = world.regions.find(r => r.id === regionId);
  if (!node) return 1;
  const fromHome = shortestPath(world, world.sectRegionId ?? 'home', regionId);
  const pathRisk = fromHome.slice(1).reduce((sum, id) => {
    const r = world.regions.find(x => x.id === id);
    return sum + (r ? r.danger / 100 : 0);
  }, 0);
  // 目的地区域权重最高，沿途风险按距离衰减。
  return clamp01(node.danger / 100 * 0.7 + pathRisk * 0.3);
}

/** 某区域的资源产出倍率：被势力控制时打折，危险区域产出更高但风险更大。 */
export function resourceYield(world: WorldState, regionId: string, resourceId: string): number {
  const node = world.regions.find(r => r.id === regionId);
  if (!node) return 0;
  const base = node.resourceProfile[resourceId] ?? 0;
  const controlPenalty = node.controlledBy ? 0.7 : 1;
  return Math.round(base * controlPenalty * 10) / 10;
}

/** 设置区域控制权；仅当区域存在时生效。 */
export function setControl(world: WorldState, regionId: string, powerId?: string): WorldState {
  return {
    ...world,
    regions: world.regions.map(r => r.id === regionId ? { ...r, controlledBy: powerId } : r),
  };
}

/** 区域标签筛选，供外部势力按利益选区域。 */
export function regionsByTag(world: WorldState, tag: string): RegionNode[] {
  return world.regions.filter(r => r.tags.includes(tag));
}

function clamp01(n: number): number {
  return Math.max(0, Math.min(1, n));
}
