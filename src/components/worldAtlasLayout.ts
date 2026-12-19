/**
 * 世界地图（云外九州）的布局、席位与路网。
 *
 * 全部节点使用 1000×430 画布像素坐标，锚点 = 图标脚下着地处：
 * 背景山河图（WorldAtlasBackdrop）与 DOM 节点共享这一份坐标，
 * 挪地名、改路线只需要改这里，不必重新生成图片。
 */
export interface AtlasPoint {
  x: number;
  y: number;
}

export const ATLAS_WIDTH = 1000;
export const ATLAS_HEIGHT = 430;

/**
 * 十处山河重地的落点（像素）。
 * 西侧云岫山门是本宗地界，北岭横亘正北，万木妖林居中南，沉戟古原在东北高地，
 * 东溟是东海，天外秘境浮于海上 —— 每处图标都立在自己所属的地貌上。
 * 后补四地：北岭雪原（北岭高处）、黑水泽（灵脉与妖林之间的水网）、
 * 赤砂矿谷（古原南麓）、沧浪渡（大河南畔渡口）。
 */
export const ATLAS_NODES: Record<string, AtlasPoint> = {
  home: { x: 112, y: 258 },
  outer: { x: 152, y: 372 },
  vein: { x: 352, y: 122 },
  snow: { x: 560, y: 110 },
  marsh: { x: 372, y: 250 },
  port: { x: 380, y: 380 },
  forest: { x: 610, y: 318 },
  ruins: { x: 742, y: 104 },
  canyon: { x: 742, y: 200 },
  secret: { x: 925, y: 262 },
};

const BASE_LABELS: Record<string, string> = {
  home: '宗门山门',
  outer: '宗门周边',
  vein: '青冥灵脉谷',
  snow: '北岭雪原',
  marsh: '黑水泽',
  port: '沧浪渡',
  forest: '妖兽森林',
  ruins: '上古战场遗迹',
  canyon: '赤砂矿谷',
  secret: '天外秘境',
};

export interface SectSeat {
  id: string;
  /** 席位地名，例如「北岭西岭」 */
  name: string;
  /** 所属地域，例如「北岭」 */
  region: string;
  x: number;
  y: number;
}

/**
 * 八处宗门席位，严格按「自宗门山门出发的路程」由近到远排列：
 * 最近的在云岫西坡（出门即到），最远的在古原北陲（须翻北岭、穿古原）。
 * 运行时把其他宗门按 distance 升序依次落座，于是“图上看着远”与“数据里里数大”
 * 永远一致，玩家看一眼位置就知道远不远。
 */
export const SECT_SEATS: SectSeat[] = [
  { id: 'seat-west', name: '云岫西坡', region: '云岫山麓', x: 44, y: 336 },
  { id: 'seat-nw', name: '北岭西岭', region: '北岭', x: 232, y: 68 },
  { id: 'seat-east', name: '云岫东原', region: '云岫山麓', x: 252, y: 340 },
  { id: 'seat-forest-w', name: '妖林西缘', region: '万木妖林', x: 505, y: 362 },
  { id: 'seat-ne', name: '北岭东峰', region: '北岭', x: 470, y: 62 },
  { id: 'seat-forest-e', name: '妖林东麓', region: '万木妖林', x: 714, y: 288 },
  { id: 'seat-plain-s', name: '古原南界', region: '沉戟古原', x: 660, y: 192 },
  { id: 'seat-plain-ne', name: '古原北陲', region: '沉戟古原', x: 828, y: 66 },
];

export interface Road {
  id: string;
  from: string;
  to: string;
  /** 道名，用于行程说明（如「灵脉古道」） */
  name: string;
  /** 画在 1000×430 画布上的 SVG 路径 */
  d: string;
  /** 海路（虚线航路） */
  sea?: boolean;
}

/**
 * 九州古道：全部从宗门山门或山门近旁发端，沿地貌串联各席位与重地。
 * 坐标与 ATLAS_NODES / SECT_SEATS 一致，改动任一端点请同步路径。
 */
export const ROADS: Road[] = [
  { id: 'road-west', from: 'home', to: 'seat-west', name: '西坡小径', d: 'M 112 258 Q 74 290 44 336' },
  { id: 'road-valley', from: 'home', to: 'outer', name: '山麓乡道', d: 'M 112 258 Q 126 316 152 372' },
  { id: 'road-east', from: 'outer', to: 'seat-east', name: '东原田道', d: 'M 152 372 Q 204 366 252 340' },
  { id: 'road-climb', from: 'home', to: 'seat-nw', name: '北麓樵径', d: 'M 112 258 Q 132 138 232 68' },
  { id: 'road-vein-up', from: 'seat-nw', to: 'vein', name: '灵脉古道', d: 'M 232 68 Q 290 86 352 122' },
  { id: 'road-vein-down', from: 'vein', to: 'seat-ne', name: '灵脉古道', d: 'M 352 122 Q 412 82 470 62' },
  { id: 'road-plain', from: 'seat-ne', to: 'ruins', name: '古原驿道', d: 'M 470 62 Q 600 46 742 104' },
  { id: 'road-plain-s', from: 'ruins', to: 'seat-plain-s', name: '古原南路', d: 'M 742 104 Q 692 132 660 192' },
  { id: 'road-plain-ne', from: 'ruins', to: 'seat-plain-ne', name: '古原北道', d: 'M 742 104 Q 788 76 828 66' },
  { id: 'road-sea', from: 'ruins', to: 'secret', name: '东溟航路', d: 'M 742 104 C 826 110 898 152 925 262', sea: true },
  { id: 'road-march', from: 'outer', to: 'seat-forest-w', name: '妖林西道', d: 'M 152 372 Q 310 408 505 362' },
  { id: 'road-wild', from: 'seat-forest-w', to: 'forest', name: '妖林小径', d: 'M 505 362 Q 558 352 610 318' },
  { id: 'road-wild-e', from: 'forest', to: 'seat-forest-e', name: '妖林东径', d: 'M 610 318 Q 664 314 714 288' },
  { id: 'road-ridge', from: 'seat-forest-e', to: 'seat-plain-s', name: '林原坡道', d: 'M 714 288 Q 678 250 660 192' },
  // —— 外地四境的古道：泽畔小径、雪岭古道、矿谷古道、沿河驿道 ——
  { id: 'road-marsh-up', from: 'vein', to: 'marsh', name: '泽畔小径', d: 'M 352 122 Q 378 182 372 250' },
  { id: 'road-marsh-east', from: 'marsh', to: 'forest', name: '泽林道', d: 'M 372 250 Q 486 286 610 318' },
  { id: 'road-snow-west', from: 'vein', to: 'snow', name: '雪岭古道', d: 'M 352 122 Q 456 156 560 110' },
  { id: 'road-snow-south', from: 'snow', to: 'canyon', name: '雪原南径', d: 'M 560 110 Q 660 130 742 200' },
  { id: 'road-canyon-north', from: 'canyon', to: 'ruins', name: '矿谷古道', d: 'M 742 200 Q 764 152 742 104' },
  { id: 'road-port-west', from: 'outer', to: 'port', name: '沿河驿道', d: 'M 152 372 Q 266 406 380 380' },
  { id: 'road-port-marsh', from: 'port', to: 'marsh', name: '泽南水路', d: 'M 380 380 Q 356 318 372 250' },
];

/** 地图上全部可落位节点（十处重地 + 八处席位）的像素坐标。 */
export function nodePoint(id: string): AtlasPoint {
  if (ATLAS_NODES[id]) return ATLAS_NODES[id];
  const seat = SECT_SEATS.find(item => item.id === id);
  return seat ? { x: seat.x, y: seat.y } : { x: ATLAS_WIDTH / 2, y: ATLAS_HEIGHT / 2 };
}

/** 节点题名：路线指引里使用地理名，而不是内部 id。 */
export function nodeLabel(id: string): string {
  if (BASE_LABELS[id]) return BASE_LABELS[id];
  return SECT_SEATS.find(item => item.id === id)?.name ?? id;
}

/**
 * 东溟西岸线控制点（x 随 y 变化，自上而下）。
 * 岸线以西是陆地，以东是海；背景图与“节点必须落在陆地上”的测试共用这条线。
 */
export const SHORE_POINTS: [number, number][] = [
  [878, 0], [888, 44], [868, 84], [880, 122], [858, 164], [852, 206],
  [880, 244], [886, 284], [862, 330], [872, 372], [862, 404], [866, 430],
];

/** 给定纵坐标，返回对应海岸线横坐标（分段线性插值）。 */
export function shoreX(y: number): number {
  const pts = SHORE_POINTS;
  if (y <= pts[0][1]) return pts[0][0];
  for (let i = 0; i < pts.length - 1; i++) {
    const [x1, y1] = pts[i];
    const [x2, y2] = pts[i + 1];
    if (y >= y1 && y <= y2) {
      const t = (y - y1) / (y2 - y1 || 1);
      return x1 + (x2 - x1) * t;
    }
  }
  return pts[pts.length - 1][0];
}

/** 平滑海岸线（过控制点的二次贝塞尔）。 */
export function shorePath(): string {
  const pts = SHORE_POINTS;
  let d = `M ${pts[0][0]} ${pts[0][1]}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const [cx, cy] = pts[i];
    const [nx, ny] = pts[i + 1];
    d += ` Q ${cx} ${cy} ${((cx + nx) / 2).toFixed(1)} ${((cy + ny) / 2).toFixed(1)}`;
  }
  const last = pts[pts.length - 1];
  return `${d} L ${last[0]} ${last[1]}`;
}

/** 像素坐标 → 容器百分比（DOM 节点 left/top 用）。 */
export function pctOf(point: AtlasPoint): AtlasPoint {
  return {
    x: (point.x * 100) / ATLAS_WIDTH,
    y: (point.y * 100) / ATLAS_HEIGHT,
  };
}

/** 兼容旧调用：按 id 取百分比坐标。 */
export function atlasPoint(id: string): AtlasPoint {
  return pctOf(nodePoint(id));
}

/** 兼容旧调用：按 id 取像素坐标。 */
export function pixelPoint(id: string): AtlasPoint {
  return nodePoint(id);
}

export interface TravelRoute {
  from: string;
  to: string;
  /** 依次经过的节点，首项为宗门山门，末项为目的地 */
  nodeIds: string[];
  /** 依次经过的道路 id */
  roadIds: string[];
  /** 依次经过的道路名（去重前的原始顺序） */
  roadNames: string[];
  /** 各段直线里程（画布像素）之和，仅用于比较远近 */
  length: number;
}

function segmentLength(a: AtlasPoint, b: AtlasPoint): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/**
 * 从宗门山门到目的地的推荐去程（图上最短路径，Dijkstra）。
 * 路网很小（18 节点 21 条路），用朴素实现即可，结果完全确定。
 */
export function travelRoute(to: string, from = 'home'): TravelRoute | null {
  const ids = [...Object.keys(ATLAS_NODES), ...SECT_SEATS.map(seat => seat.id)];
  if (!ids.includes(from) || !ids.includes(to)) return null;
  const dist = new Map<string, number>(ids.map(id => [id, Infinity]));
  const prev = new Map<string, { node: string; road: Road }>();
  const visited = new Set<string>();
  dist.set(from, 0);
  while (true) {
    let current: string | null = null;
    let best = Infinity;
    for (const id of ids) {
      if (visited.has(id)) continue;
      const d = dist.get(id) ?? Infinity;
      if (d < best - 1e-9) {
        best = d;
        current = id;
      }
    }
    if (!current) break;
    visited.add(current);
    if (current === to) break;
    for (const road of ROADS) {
      const next = road.from === current ? road.to : road.to === current ? road.from : null;
      if (!next || visited.has(next)) continue;
      const candidate = best + segmentLength(nodePoint(road.from), nodePoint(road.to));
      if (candidate < (dist.get(next) ?? Infinity) - 1e-9) {
        dist.set(next, candidate);
        prev.set(next, { node: current, road });
      }
    }
  }
  if (!prev.has(to) && to !== from) return null;
  const nodeIds: string[] = [to];
  const roadIds: string[] = [];
  const roadNames: string[] = [];
  let cursor = to;
  while (cursor !== from) {
    const step = prev.get(cursor);
    if (!step) return null;
    roadIds.unshift(step.road.id);
    roadNames.unshift(step.road.name);
    cursor = step.node;
    nodeIds.unshift(cursor);
  }
  return { from, to, nodeIds, roadIds, roadNames, length: dist.get(to) ?? 0 };
}

export interface SeatedSect<T> {
  sect: T;
  seat: SectSeat;
}

/**
 * 按里数升序让其他宗门依次落座：里数最小的住进离山门最近的云岫西坡，
 * 里数最大的落在最远的古原北陲。多于八位时只取最近的八位上图。
 */
export function assignSectSeats<T extends { distance: number }>(sects: T[]): SeatedSect<T>[] {
  const sorted = [...sects].sort((a, b) => a.distance - b.distance);
  return sorted.slice(0, SECT_SEATS.length).map((sect, index) => ({ sect, seat: SECT_SEATS[index] }));
}

/** 宗门里数 → 远近档位（与席位由近及远的排布方向一致）。 */
export function distanceBand(distance: number): string {
  if (distance <= 600) return '近邻';
  if (distance <= 1500) return '邻域';
  if (distance <= 3000) return '远途';
  return '天涯';
}

/* ------------------------------------------------------------------ */
/* 布局契约：图标与题字占位盒，供测试与背景避让共用                   */
/* ------------------------------------------------------------------ */

/** 图标绘制区：锚点以上为图标身高，锚点以下只留一点基座/投影。 */
export const ICON_FOOTPRINT = {
  region: { halfWidth: 30, top: 46, bottom: 8 },
  sect: { halfWidth: 26, top: 34, bottom: 8 },
} as const;

/**
 * 节点（图标 + 题字）在画布上的近似占位盒，用于验证彼此不重叠。
 * 题字宽按字数估算（汉字每字约 12px，两侧各留 6px 底光）。
 */
export function nodeBox(id: string, label: string, regionTag?: string): { x1: number; y1: number; x2: number; y2: number } {
  const p = nodePoint(id);
  const isSect = id.startsWith('seat-');
  const labelWidth = Array.from(label).length * 12 + 12;
  const tagWidth = regionTag ? Array.from(regionTag).length * 9 + 10 : 0;
  const width = isSect ? Math.max(ICON_FOOTPRINT.sect.halfWidth * 2, labelWidth, tagWidth) : Math.max(ICON_FOOTPRINT.region.halfWidth * 2, labelWidth);
  const top = p.y - (isSect ? ICON_FOOTPRINT.sect.top : ICON_FOOTPRINT.region.top);
  const bottom = p.y + (isSect ? 8 + 16 + 13 : 8 + 18 + 14);
  return { x1: p.x - width / 2, y1: top, x2: p.x + width / 2, y2: bottom };
}
