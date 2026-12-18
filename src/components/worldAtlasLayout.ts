/**
 * 世界地图（云外九州）的布局锚点。
 * 节点以百分比定位在 .world-atlas 容器内；手绘地形 SVG 用 1000×400 的虚拟画布，
 * 两者共享这一份坐标，因此挪动地名时只需改这里，山水地标会自动跟着走，
 * 不需要重新生成任何图片。
 */
export interface AtlasPoint {
  x: number;
  y: number;
}

/** 关键地名在容器内的百分比坐标（x 向右、y 向下，取值 0-100）。 */
export const WORLD_POSITION: Record<string, AtlasPoint> = {
  home: { x: 22, y: 58 },
  outer: { x: 31, y: 71 },
  vein: { x: 46, y: 34 },
  forest: { x: 68, y: 62 },
  ruins: { x: 83, y: 28 },
  secret: { x: 90, y: 52 },
};

/** 手绘背景的虚拟画布尺寸，与 SVG viewBox 一致。 */
export const ATLAS_WIDTH = 1000;
export const ATLAS_HEIGHT = 400;

/** 把百分比节点换算为背景画布坐标。 */
export function atlasPoint(id: string): AtlasPoint {
  const point = WORLD_POSITION[id] ?? { x: 50, y: 50 };
  return {
    // 先乘后除，避免 58 / 100 * 400 这类浮点误差（应为 232，却得 231.999…）
    x: (point.x * ATLAS_WIDTH) / 100,
    y: (point.y * ATLAS_HEIGHT) / 100,
  };
}

/** 节点卡片与各宗徽章各自约占的容器百分比，用于避让判定。 */
export const NODE_CLEARANCE = { x: 10.5, y: 10.8 };

/**
 * 各宗徽章沿椭圆轨道环绕地图中心。若与某个地名卡片相撞，
 * 就沿原方向把轨道推远一点，避免徽章盖住地名（如太虚会压住宗门周边）。
 */
export function sectMarkerPosition(index: number, total: number, anchors: AtlasPoint[]) {
  const angle = (index / Math.max(total, 1)) * Math.PI * 2 - Math.PI / 2;
  let rx = 28;
  let ry = 27;
  for (let attempt = 0; attempt < 4; attempt++) {
    const x = 50 + Math.cos(angle) * rx;
    const y = 50 + Math.sin(angle) * ry;
    const clash = anchors.some(anchor => Math.abs(anchor.x - x) < NODE_CLEARANCE.x && Math.abs(anchor.y - y) < NODE_CLEARANCE.y);
    if (!clash) break;
    rx *= 1.16;
    ry *= 1.16;
  }
  return {
    // 西侧夹到海岸线以内，避免徽章漂到西荒海中央
    x: Math.max(11.5, Math.min(90.5, 50 + Math.cos(angle) * rx)),
    y: Math.max(8, Math.min(92, 50 + Math.sin(angle) * ry)),
  };
}
