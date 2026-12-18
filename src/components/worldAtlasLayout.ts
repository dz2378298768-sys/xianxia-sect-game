/**
 * 世界地图（云外九州）的布局锚点。
 * 节点以百分比定位在 .world-atlas 容器内；手绘地形 SVG 用 1000×430 的虚拟画布，
 * 两者共享这一份坐标，因此挪动地名时只需改这里，山水地标会自动跟着走，
 * 不需要重新生成任何图片。
 */
export interface AtlasPoint {
  x: number;
  y: number;
}

/** 关键地名在容器内的百分比坐标（x 向右、y 向下，取值 0-100）。 */
export const WORLD_POSITION: Record<string, AtlasPoint> = {
  home: { x: 14.5, y: 56 },
  outer: { x: 25.6, y: 80.9 },
  vein: { x: 43, y: 31 },
  forest: { x: 66.2, y: 60.9 },
  ruins: { x: 82.6, y: 25.1 },
  secret: { x: 92.5, y: 53 },
};

/** 手绘背景的虚拟画布尺寸，与 SVG viewBox 一致。 */
export const ATLAS_WIDTH = 1000;
export const ATLAS_HEIGHT = 430;

/**
 * 天下其他宗门的山门位置（固定 8 处），沿山河间的空地分布：
 * 不压住六处地名、彼此留出间距，且都落在陆地/山野上而不是海面。
 */
export const SECT_SLOTS: AtlasPoint[] = [
  { x: 21.5, y: 30.5 },
  { x: 33, y: 56 },
  { x: 55.5, y: 22 },
  { x: 55.5, y: 84 },
  { x: 77, y: 48.5 },
  { x: 85, y: 78 },
  { x: 69, y: 17 },
  { x: 9, y: 80 },
];

/** 把百分比节点换算为背景画布坐标。 */
export function atlasPoint(id: string): AtlasPoint {
  const point = WORLD_POSITION[id] ?? { x: 50, y: 50 };
  return {
    // 先乘后除，避免 56 / 100 * 430 这类浮点误差
    x: (point.x * ATLAS_WIDTH) / 100,
    y: (point.y * ATLAS_HEIGHT) / 100,
  };
}

/** 节点插图与宗徽各自约占的容器百分比，用于避让判定。 */
export const NODE_CLEARANCE = { x: 10.5, y: 12 };

/**
 * 各宗山门沿预设的空地落位；若该格与地名锚点相撞，就顺延到下一格。
 * 这样地图就不会出现“所有宗门围成一个圈漂浮”的假布局。
 */
export function sectMarkerPosition(index: number, total: number, anchors: AtlasPoint[]): AtlasPoint {
  const count = Math.max(0, Math.min(total, SECT_SLOTS.length));
  for (let step = 0; step < SECT_SLOTS.length; step++) {
    const slot = SECT_SLOTS[(index + step) % SECT_SLOTS.length];
    const clash = anchors.some(
      anchor => Math.abs(anchor.x - slot.x) < NODE_CLEARANCE.x && Math.abs(anchor.y - slot.y) < NODE_CLEARANCE.y,
    );
    if (!clash || count === 0) return { ...slot };
  }
  return { ...SECT_SLOTS[index % SECT_SLOTS.length] };
}
