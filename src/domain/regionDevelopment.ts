import type { WorldState } from '@/types/region';

/**
 * 区域兴修（第二优先·第 2 步）：把灵石花在云外九州的地图上。
 * 八处重地各有一项工程，每处可兴修 3 级（400 / 800(或更高) / 1400+(或更高) 灵石）：
 *   · 每级：该地危险度下降（有下限）、经由此地起止的商路月运量 +10%；
 *   · 满 3 级：一次性「名产」回礼（灵石 / 灵草 / 玄铁 / 灵纸）。
 * 状态写入 world.regionDevelopments（regionId → 等级），由 normalizeWorld 规整。
 * 纯函数：不读写 store，扣灵石与发货由调用方（gameStore）完成。
 */

export type RegionDevResource = 'spiritStones' | 'herbs' | 'iron' | 'paper';

export interface RegionProject {
  regionId: string;
  name: string;
  theme: string;
  /** 升至 1 / 2 / 3 级的费用。 */
  costs: [number, number, number];
  /** 每级降低的危险度。 */
  dangerDrop: number;
  /** 每级给经此区商路的月运量加成（0.1 = +10%）。 */
  routeBonusPerLevel: number;
  /** 满级名产回礼。 */
  gift: { text: string; resource: Partial<Record<RegionDevResource, number>> };
}

export const MAX_REGION_DEV_LEVEL = 3;

/** 与 regionNode.danger 的底线保持一致：兴修不会把危险度压到 5 以下。 */
export const MIN_REGION_DANGER = 5;

export const REGION_PROJECTS: Record<string, RegionProject> = {
  home: {
    regionId: 'home', name: '山麓驿道', theme: '拓宽上下山的石阶驿道，香客与行商往来更顺',
    costs: [400, 800, 1400], dangerDrop: 3, routeBonusPerLevel: 0.1,
    gift: { text: '香火鼎盛：灵石 180', resource: { spiritStones: 180 } },
  },
  vein: {
    regionId: 'vein', name: '灵脉疏导', theme: '疏通青冥灵脉的淤塞，矿洞与药圃同受其益',
    costs: [400, 800, 1400], dangerDrop: 6, routeBonusPerLevel: 0.1,
    gift: { text: '灵脉返哺：灵石 200', resource: { spiritStones: 200 } },
  },
  forest: {
    regionId: 'forest', name: '林间栈道', theme: '沿妖林边缘架木栈道、立驱兽灯，采药人敢往深处走',
    costs: [400, 800, 1400], dangerDrop: 8, routeBonusPerLevel: 0.1,
    gift: { text: '药林馈赠：灵草 25 株', resource: { herbs: 25 } },
  },
  ruins: {
    regionId: 'ruins', name: '古原祭坛', theme: '重修古原驿站与镇灵碑，收殓遗骨、安抚残阵',
    costs: [500, 1000, 1600], dangerDrop: 10, routeBonusPerLevel: 0.1,
    gift: { text: '古阵余泽：玄铁 20 块、灵纸 10 张', resource: { iron: 20, paper: 10 } },
  },
  marsh: {
    regionId: 'marsh', name: '泽畔药圃', theme: '在黑水泽垫土筑圩、引水成圃，种贝母灵草',
    costs: [400, 800, 1400], dangerDrop: 6, routeBonusPerLevel: 0.1,
    gift: { text: '药圃初成：灵草 25 株', resource: { herbs: 25 } },
  },
  snow: {
    regionId: 'snow', name: '雪线石堡', theme: '沿雪线砌石堡、置炭火，护住采药与运矿的队商',
    costs: [500, 1000, 1600], dangerDrop: 8, routeBonusPerLevel: 0.1,
    gift: { text: '雪线矿脉：玄铁 25 块', resource: { iron: 25 } },
  },
  canyon: {
    regionId: 'canyon', name: '矿谷栈桥', theme: '在赤砂矿谷搭悬空栈桥，矿车直通谷口',
    costs: [500, 1000, 1600], dangerDrop: 6, routeBonusPerLevel: 0.1,
    gift: { text: '精金出谷：玄铁 30 块', resource: { iron: 30 } },
  },
  port: {
    regionId: 'port', name: '沧浪码头', theme: '扩建渡口木栈桥与货栈，泊大船、卸大宗',
    costs: [400, 800, 1400], dangerDrop: 4, routeBonusPerLevel: 0.1,
    gift: { text: '泊资丰厚：灵石 220', resource: { spiritStones: 220 } },
  },
};

export function regionProject(regionId: string): RegionProject | undefined {
  return REGION_PROJECTS[regionId];
}

/** 区域兴修等级 0~3（旧档缺省 / 脏数据一律回落到安全值）。 */
export function regionDevLevel(world: WorldState, regionId: string): number {
  const raw = world.regionDevelopments?.[regionId] ?? 0;
  return Math.max(0, Math.min(MAX_REGION_DEV_LEVEL, Math.floor(Number(raw) || 0)));
}

/** 下一级所需灵石；已满级或未知区域返回 null。 */
export function nextRegionDevCost(world: WorldState, regionId: string): number | null {
  const project = regionProject(regionId);
  if (!project) return null;
  const level = regionDevLevel(world, regionId);
  if (level >= MAX_REGION_DEV_LEVEL) return null;
  return project.costs[level];
}

/** 商路月运量乘数：起止任一方兴修等级取高者，每级 +10%。 */
export function routeVolumeMultiplier(world: WorldState, fromRegionId: string, toRegionId: string): number {
  const level = Math.max(regionDevLevel(world, fromRegionId), regionDevLevel(world, toRegionId));
  return 1 + level * 0.1;
}

/** 面板用说明：本级与满级效果。 */
export function regionDevEffectText(project: RegionProject, level: number): string {
  const bonus = Math.round(project.routeBonusPerLevel * 100);
  const base = `每级：危险度 −${project.dangerDrop}、经此区商路月运量 +${bonus}%`;
  return level >= MAX_REGION_DEV_LEVEL ? `${base}；已达满级` : `${base}；满级名产：${project.gift.text}`;
}

export interface RegionInvestResult {
  ok: boolean;
  reason?: string;
  world: WorldState;
  cost: number;
  level: number;
  /** 升至满级时的一次性名产回礼。 */
  gift?: Partial<Record<RegionDevResource, number>>;
  giftText?: string;
  text: string;
}

/**
 * 拨款兴修：不校验也不扣除灵石（由调用方扣），只推进等级、降低危险度、满级发回礼。
 */
export function investRegionDevelopment(world: WorldState, regionId: string): RegionInvestResult {
  const project = regionProject(regionId);
  const region = world.regions.find(item => item.id === regionId);
  if (!project || !region) {
    return { ok: false, reason: '此地无可兴修项目', world, cost: 0, level: 0, text: '此地无可兴修项目' };
  }
  const level = regionDevLevel(world, regionId);
  if (level >= MAX_REGION_DEV_LEVEL) {
    return { ok: false, reason: `${project.name}已至满级`, world, cost: 0, level, text: `${project.name}已至满级` };
  }
  const cost = project.costs[level];
  const nextLevel = level + 1;
  const regions = world.regions.map(item => item.id === regionId
    ? { ...item, danger: Math.max(MIN_REGION_DANGER, item.danger - project.dangerDrop) }
    : item);
  const nextWorld: WorldState = {
    ...world,
    regions,
    regionDevelopments: { ...(world.regionDevelopments ?? {}), [regionId]: nextLevel },
  };
  const reachedMax = nextLevel >= MAX_REGION_DEV_LEVEL;
  const text = `${region.name}·${project.name}兴修至 ${nextLevel} 级（危险度 ${region.danger} → ${Math.max(MIN_REGION_DANGER, region.danger - project.dangerDrop)}）${reachedMax ? `；${project.gift.text}` : ''}`;
  return {
    ok: true,
    world: nextWorld,
    cost,
    level: nextLevel,
    gift: reachedMax ? { ...project.gift.resource } : undefined,
    giftText: reachedMax ? project.gift.text : undefined,
    text,
  };
}
