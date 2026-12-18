import { describe, it, expect } from 'vitest';
import {
  ATLAS_HEIGHT, ATLAS_WIDTH, NODE_CLEARANCE, SECT_SLOTS, WORLD_POSITION,
  atlasPoint, sectMarkerPosition,
} from '@/components/worldAtlasLayout';

/**
 * 云外九州手绘地图的布局契约：
 * 1) 地名百分比坐标与 1000×430 背景画布严格对应；
 * 2) 六处地名各占一方，互不重叠；
 * 3) 八个宗门山门落在预设空地上，不压住地名、彼此留出间距、留在画布内。
 */
describe('worldAtlasLayout · 手绘世界地图布局', () => {
  it('地名百分比坐标换算到 1000×430 画布', () => {
    expect(ATLAS_WIDTH).toBe(1000);
    expect(ATLAS_HEIGHT).toBe(430);
    expect(atlasPoint('home').x).toBe(145);
    expect(atlasPoint('home').y).toBeCloseTo(240.8, 5);
    expect(atlasPoint('vein')).toEqual({ x: 430, y: 133.3 });
    expect(atlasPoint('forest').x).toBe(662);
    expect(atlasPoint('forest').y).toBeCloseTo(261.87, 2);
    expect(atlasPoint('ruins').x).toBe(826);
    expect(atlasPoint('unknown-id')).toEqual({ x: 500, y: 215 });
  });

  it('六处地名分布在画布内且彼此不重叠', () => {
    const anchors = Object.values(WORLD_POSITION);
    expect(anchors).toHaveLength(6);
    for (const anchor of anchors) {
      expect(anchor.x).toBeGreaterThan(5);
      expect(anchor.x).toBeLessThan(95);
      expect(anchor.y).toBeGreaterThan(10);
      expect(anchor.y).toBeLessThan(95);
    }
    for (let i = 0; i < anchors.length; i++) {
      for (let j = i + 1; j < anchors.length; j++) {
        const dx = Math.abs(anchors[i].x - anchors[j].x);
        const dy = Math.abs(anchors[i].y - anchors[j].y);
        expect(dx > 10 || dy > 14, `place ${i} and ${j} overlap`).toBe(true);
      }
    }
  });

  it('八个宗门山门落在预设空地上，不压地名也不互相挤占', () => {
    expect(SECT_SLOTS).toHaveLength(8);
    const anchors = Object.values(WORLD_POSITION);
    const positions = Array.from({ length: 8 }, (_, index) => sectMarkerPosition(index, 8, anchors));
    for (const pos of positions) {
      expect(pos.x).toBeGreaterThanOrEqual(5);
      expect(pos.x).toBeLessThanOrEqual(90);
      expect(pos.y).toBeGreaterThanOrEqual(12);
      expect(pos.y).toBeLessThanOrEqual(90);
      for (const anchor of anchors) {
        const clash = Math.abs(anchor.x - pos.x) < NODE_CLEARANCE.x && Math.abs(anchor.y - pos.y) < NODE_CLEARANCE.y;
        expect(clash, `anchor ${JSON.stringify(anchor)} vs slot ${JSON.stringify(pos)}`).toBe(false);
      }
    }
    for (let i = 0; i < positions.length; i++) {
      for (let j = i + 1; j < positions.length; j++) {
        const dx = Math.abs(positions[i].x - positions[j].x);
        const dy = Math.abs(positions[i].y - positions[j].y);
        expect(dx + dy, `sect slots ${i} and ${j} overlap`).toBeGreaterThan(14);
      }
    }
  });

  it('山门落位是确定性的：同一索引每次返回同一格', () => {
    const anchors = Object.values(WORLD_POSITION);
    expect(sectMarkerPosition(3, 8, anchors)).toEqual(sectMarkerPosition(3, 8, anchors));
    expect(sectMarkerPosition(0, 8, anchors)).toEqual(SECT_SLOTS[0]);
  });
});
