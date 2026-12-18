import { describe, it, expect } from 'vitest';
import {
  ATLAS_HEIGHT, ATLAS_WIDTH, NODE_CLEARANCE, WORLD_POSITION,
  atlasPoint, sectMarkerPosition,
} from '@/components/worldAtlasLayout';

/**
 * 云外九州手绘地图的布局契约：
 * 1) 地名百分比坐标与 1000×400 背景画布严格对应；
 * 2) 各宗徽章沿轨道排布时自动避让地名卡片，且始终留在画布内。
 */
describe('worldAtlasLayout · 手绘世界地图布局', () => {
  it('地名百分比坐标换算到 1000×400 画布', () => {
    expect(ATLAS_WIDTH).toBe(1000);
    expect(ATLAS_HEIGHT).toBe(400);
    expect(atlasPoint('home')).toEqual({ x: 220, y: 232 });
    expect(atlasPoint('vein')).toEqual({ x: 460, y: 136 });
    expect(atlasPoint('forest')).toEqual({ x: 680, y: 248 });
    expect(atlasPoint('ruins')).toEqual({ x: 830, y: 112 });
    expect(atlasPoint('secret')).toEqual({ x: 900, y: 208 });
    expect(atlasPoint('unknown-id')).toEqual({ x: 500, y: 200 });
  });

  it('八个宗门徽章都不压住任何地名卡片，且不漂出画布', () => {
    const anchors = Object.values(WORLD_POSITION);
    const positions = Array.from({ length: 8 }, (_, index) => sectMarkerPosition(index, 8, anchors));
    for (const pos of positions) {
      expect(pos.x).toBeGreaterThanOrEqual(11.5);
      expect(pos.x).toBeLessThanOrEqual(90.5);
      expect(pos.y).toBeGreaterThanOrEqual(8);
      expect(pos.y).toBeLessThanOrEqual(92);
      for (const anchor of anchors) {
        const clash = Math.abs(anchor.x - pos.x) < NODE_CLEARANCE.x && Math.abs(anchor.y - pos.y) < NODE_CLEARANCE.y;
        expect(clash, `anchor ${JSON.stringify(anchor)} vs marker ${JSON.stringify(pos)}`).toBe(false);
      }
    }
  });

  it('轨道外推不会让两个宗门徽章挤在同一处', () => {
    const anchors = Object.values(WORLD_POSITION);
    const positions = Array.from({ length: 8 }, (_, index) => sectMarkerPosition(index, 8, anchors));
    for (let i = 0; i < positions.length; i++) {
      for (let j = i + 1; j < positions.length; j++) {
        const dx = Math.abs(positions[i].x - positions[j].x);
        const dy = Math.abs(positions[i].y - positions[j].y);
        expect(dx + dy, `markers ${i} and ${j} overlap`).toBeGreaterThan(14);
      }
    }
  });
});
