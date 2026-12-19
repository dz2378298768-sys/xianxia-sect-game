import { describe, it, expect } from 'vitest';
import {
  ATLAS_HEIGHT, ATLAS_NODES, ATLAS_WIDTH, ROADS, SECT_SEATS,
  assignSectSeats, atlasPoint, distanceBand, nodeBox, nodeLabel, nodePoint, pctOf,
  shoreX, travelRoute,
} from '@/components/worldAtlasLayout';
import { defaultPowers, defaultRegions } from '@/types/region';
import { REGION_PLACE_KIND } from '@/components/WorldPlaceIcon';
import { REGION_TAG_LABEL } from '@/domain/regionTags';

/**
 * 云外九州舆图布局契约：
 * 1) 十处重地都落在陆地上（秘境孤悬海上除外），且不越出画布；
 * 2) 十处重地与八处宗门席位的图标+题字占位盒两两不重叠；
 * 3) 路网连通，八个席位自山门出发的路程严格由近到远，与席位排列顺序一致；
 * 4) 其他宗门按里数升序落座：里数越小离山门越近；
 * 5) 世界默认的八区六势力与舆图节点、图标、标签一一对应。
 */
describe('worldAtlasLayout · 九州舆图布局', () => {
  it('画布与节点坐标换算一致', () => {
    expect(ATLAS_WIDTH).toBe(1000);
    expect(ATLAS_HEIGHT).toBe(430);
    expect(nodePoint('home')).toEqual({ x: 112, y: 258 });
    expect(pctOf(nodePoint('home')).x).toBeCloseTo(11.2, 6);
    expect(pctOf(nodePoint('home')).y).toBeCloseTo(60, 6);
    expect(atlasPoint('vein').x).toBeCloseTo(35.2, 6);
    expect(atlasPoint('vein').y).toBeCloseTo((122 * 100) / 430, 6);
    expect(nodePoint('seat-nw')).toEqual({ x: 232, y: 68 });
    // 未知 id 落到画布中心，不至于把节点丢出画面
    expect(nodePoint('unknown')).toEqual({ x: 500, y: 215 });
  });

  it('十处重地都在陆地上且留在画布内，只有天外秘境孤悬东溟', () => {
    for (const [id, point] of Object.entries(ATLAS_NODES)) {
      expect(point.x).toBeGreaterThan(40);
      expect(point.x).toBeLessThan(ATLAS_WIDTH - 40);
      expect(point.y).toBeGreaterThan(40);
      expect(point.y).toBeLessThan(ATLAS_HEIGHT - 30);
      if (id === 'secret') {
        // 秘境是海上浮岛：必须真的在海里（岸线以东）
        expect(point.x - 30).toBeGreaterThan(shoreX(point.y) + 6);
      } else {
        // 其余重地连同题字都必须在岸线以西，不能“漂到海里”
        expect(point.x + 46, `${id} 应在岸线以西`).toBeLessThan(shoreX(point.y) - 4);
      }
    }
  });

  it('八处宗门席位全部落在陆地、留在画布内，不压住任何重地', () => {
    expect(SECT_SEATS).toHaveLength(8);
    for (const seat of SECT_SEATS) {
      expect(seat.x - 28, `${seat.name} 左侧越界`).toBeGreaterThan(0);
      expect(seat.x + 28, `${seat.name} 右侧越界`).toBeLessThan(ATLAS_WIDTH);
      expect(seat.y - 34, `${seat.name} 顶部越界`).toBeGreaterThan(0);
      expect(seat.y + 38, `${seat.name} 底部越界`).toBeLessThan(ATLAS_HEIGHT);
      expect(seat.x + 28, `${seat.name} 不应漂到海上`).toBeLessThan(shoreX(seat.y) - 2);
    }
  });

  it('十八个节点的图标与题字占位盒两两不重叠', () => {
    expect(Object.keys(ATLAS_NODES)).toHaveLength(10);
    const boxes = [
      ...Object.keys(ATLAS_NODES).map(id => ({ id, box: nodeBox(id, nodeLabel(id)) })),
      ...SECT_SEATS.map(seat => ({ id: seat.id, box: nodeBox(seat.id, '万法宗', seat.region) })),
    ];
    for (const { box } of boxes) {
      expect(box.x1).toBeGreaterThanOrEqual(0);
      expect(box.y1).toBeGreaterThanOrEqual(0);
      expect(box.x2).toBeLessThanOrEqual(ATLAS_WIDTH);
      expect(box.y2).toBeLessThanOrEqual(ATLAS_HEIGHT);
    }
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i].box;
        const b = boxes[j].box;
        const overlap = a.x1 < b.x2 && a.x2 > b.x1 && a.y1 < b.y2 && a.y2 > b.y1;
        expect(overlap, `${boxes[i].id} 与 ${boxes[j].id} 重叠`).toBe(false);
      }
    }
  });

  it('路网连通：每条路的端点都存在，所有节点都能从山门走到', () => {
    const known = new Set([...Object.keys(ATLAS_NODES), ...SECT_SEATS.map(seat => seat.id)]);
    for (const road of ROADS) {
      expect(known.has(road.from), `${road.id} 起点未知`).toBe(true);
      expect(known.has(road.to), `${road.id} 终点未知`).toBe(true);
      expect(road.d.startsWith('M ')).toBe(true);
    }
    for (const id of known) {
      const route = travelRoute(id);
      expect(route, `${id} 不可达`).not.toBeNull();
      expect(route!.nodeIds[0]).toBe('home');
      expect(route!.nodeIds[route!.nodeIds.length - 1]).toBe(id);
      expect(route!.roadIds).toHaveLength(route!.nodeIds.length - 1);
    }
    expect(travelRoute('not-a-node')).toBeNull();
  });

  it('八个席位自山门出发的路程严格由近到远（地图远近 = 真实路程）', () => {
    const lengths = SECT_SEATS.map(seat => travelRoute(seat.id)!.length);
    for (let i = 1; i < lengths.length; i++) {
      expect(lengths[i], `${SECT_SEATS[i].name} 应比 ${SECT_SEATS[i - 1].name} 更远`).toBeGreaterThan(lengths[i - 1]);
    }
  });

  it('去程路线经过合理的古道与驿站（示例：秘境须经古原渡海，妖林东麓走南路）', () => {
    const secret = travelRoute('secret')!;
    expect(secret.nodeIds).toEqual(['home', 'seat-nw', 'vein', 'seat-ne', 'ruins', 'secret']);
    expect(secret.roadNames[secret.roadNames.length - 1]).toBe('东溟航路');

    const forestEast = travelRoute('seat-forest-e')!;
    expect(forestEast.nodeIds).toEqual(['home', 'outer', 'seat-forest-w', 'forest', 'seat-forest-e']);

    const farNorthEast = travelRoute('seat-plain-ne')!;
    expect(farNorthEast.nodeIds).toEqual(['home', 'seat-nw', 'vein', 'seat-ne', 'ruins', 'seat-plain-ne']);

    // 去程里程单调：近邻席位比远端席位短一截
    expect(travelRoute('seat-west')!.length).toBeLessThan(travelRoute('seat-plain-ne')!.length * 0.25);
  });

  it('其他宗门按里数升序落座：最近的住云岫西坡，最远的住古原北陲', () => {
    const sects = [
      { id: 'c', distance: 3200 }, { id: 'a', distance: 180 }, { id: 'h', distance: 4800 },
      { id: 'b', distance: 700 }, { id: 'd', distance: 1200 }, { id: 'e', distance: 1800 },
      { id: 'f', distance: 2400 }, { id: 'g', distance: 3900 },
    ];
    const seated = assignSectSeats(sects);
    expect(seated).toHaveLength(8);
    expect(seated[0].sect.id).toBe('a');
    expect(seated[0].seat.id).toBe('seat-west');
    expect(seated[7].sect.id).toBe('h');
    expect(seated[7].seat.id).toBe('seat-plain-ne');
    // 不修改入参，结果确定
    expect(sects[0].id).toBe('c');
    expect(assignSectSeats(sects).map(item => item.sect.id)).toEqual(seated.map(item => item.sect.id));
    // 座位里的里数单调递增
    for (let i = 1; i < seated.length; i++) {
      expect(seated[i].sect.distance).toBeGreaterThanOrEqual(seated[i - 1].sect.distance);
    }
    // 多于八位时只取最近的八位，席位不重复
    const extra = assignSectSeats([...sects, { id: 'z', distance: 99999 }]);
    expect(extra).toHaveLength(8);
    expect(new Set(extra.map(item => item.seat.id)).size).toBe(8);
    // 不足八位时按序补齐前几个席位
    expect(assignSectSeats(sects.slice(0, 3)).map(item => item.seat.id)).toEqual(['seat-west', 'seat-nw', 'seat-east']);
  });

  it('题名与远近档位', () => {
    expect(nodeLabel('home')).toBe('宗门山门');
    expect(nodeLabel('secret')).toBe('天外秘境');
    expect(nodeLabel('seat-plain-ne')).toBe('古原北陲');
    expect(nodeLabel('marsh')).toBe('黑水泽');
    expect(nodeLabel('snow')).toBe('北岭雪原');
    expect(nodeLabel('canyon')).toBe('赤砂矿谷');
    expect(nodeLabel('port')).toBe('沧浪渡');
    expect(distanceBand(300)).toBe('近邻');
    expect(distanceBand(900)).toBe('邻域');
    expect(distanceBand(2600)).toBe('远途');
    expect(distanceBand(4200)).toBe('天涯');
  });

  it('世界默认八区六势力与舆图节点、图标、区域标签一一对应', () => {
    const regions = defaultRegions();
    expect(regions).toHaveLength(8);
    for (const region of regions) {
      expect(ATLAS_NODES[region.id], `${region.id} 未在地图上落点`).toBeDefined();
      expect(REGION_PLACE_KIND[region.id], `${region.id} 缺少地图图标`).toBeDefined();
      for (const tag of region.tags) expect(REGION_TAG_LABEL[tag], `未知区域标签 ${tag}`).toBeDefined();
      for (const linked of region.connectedRegionIds) {
        const target = regions.find(item => item.id === linked);
        expect(target, `${region.id} 连向未知区域 ${linked}`).toBeDefined();
        expect(target!.connectedRegionIds, `${region.id} 与 ${linked} 连线应双向`).toContain(region.id);
      }
    }
    const powers = defaultPowers();
    expect(powers).toHaveLength(6);
    expect(new Set(powers.map(p => p.id)).size).toBe(6);
    for (const power of powers) {
      expect(power.regionIds.length).toBeGreaterThan(0);
      for (const regionId of power.regionIds) {
        expect(regions.some(region => region.id === regionId), `${power.name} 的活动区域 ${regionId} 不存在`).toBe(true);
      }
    }
    // 三类势力各两家，且每家都有守地势力覆盖：八区每处至少有一家势力活动。
    for (const region of regions) {
      expect(powers.some(power => power.regionIds.includes(region.id)), `${region.name} 无势力活动`).toBe(true);
    }
  });
});
