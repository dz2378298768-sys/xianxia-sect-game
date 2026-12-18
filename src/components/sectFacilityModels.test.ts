import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { FACILITY_BLUEPRINTS } from '@/domain/spacePlanning';
import { buildFacilityModel, type FacilityKit } from './sectFacilityModels';
import type { FacilityPlacement } from '@/types/space';

const kit: FacilityKit = { long: true, models: {}, instance: () => new THREE.Group() };

function placement(blueprintId: string, plotCount: number): FacilityPlacement {
  return {
    facilityId: `f-${blueprintId}`,
    blueprintId,
    plotIds: Array.from({ length: plotCount }, (_, i) => `valley:${i},0`),
    level: 1,
    operational: true,
    capacity: 10,
    inputLinks: [],
    outputLinks: [],
    placedAt: { year: 1, month: 1 },
  };
}

/** 精确包围盒：逐顶点变换，避免旋转后的几何用粗包围盒被高估 */
function exactBounds(root: THREE.Object3D) {
  const box = new THREE.Box3();
  const v = new THREE.Vector3();
  root.updateMatrixWorld(true);
  root.traverse(obj => {
    if (!(obj instanceof THREE.Mesh)) return;
    const pos = obj.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) box.expandByPoint(v.fromBufferAttribute(pos, i).applyMatrix4(obj.matrixWorld));
  });
  return box;
}

describe('宗门设施专属造型', () => {
  it('每种建筑都能生成有实体网格的模型，且都落在自己的地块范围内', () => {
    for (const bp of FACILITY_BLUEPRINTS) {
      const long = bp.plotCount > 1;
      const group = buildFacilityModel(placement(bp.id, bp.plotCount), { ...kit, long });
      let meshes = 0;
      group.traverse(obj => { if (obj instanceof THREE.Mesh) meshes++; });
      expect(meshes, `${bp.name} 应有可见网格`).toBeGreaterThan(0);
      const box = exactBounds(group);
      const size = box.getSize(new THREE.Vector3());
      const halfW = long ? 3.65 / 2 + .3 : 1.8 / 2 + .3;
      // 屋檐最多比地块宽出一点，不能越界压到隔壁地块上
      expect(size.x, `${bp.name} 宽度越界`).toBeLessThanOrEqual(halfW * 2);
      expect(size.z, `${bp.name} 深度越界`).toBeLessThanOrEqual(2.5);
      expect(size.y, `${bp.name} 高度异常`).toBeGreaterThan(.3);
      expect(size.y, `${bp.name} 过高`).toBeLessThan(4.4);
      expect(Number.isFinite(box.min.x + box.min.y + box.min.z + box.max.x + box.max.y + box.max.z)).toBe(true);
    }
  });

  it('山门、讲经堂、后勤署、藏经阁不再是同一套模型', () => {
    const signature = (id: string, long: boolean) => {
      const group = buildFacilityModel(placement(id, long ? 2 : 1), { ...kit, long });
      let meshes = 0;
      const colors = new Set<number>();
      group.traverse(obj => {
        if (!(obj instanceof THREE.Mesh)) return;
        meshes++;
        const m = obj.material as THREE.MeshStandardMaterial;
        if (m?.color) colors.add(m.color.getHex());
      });
      return `${meshes}:${[...colors].sort().join(',')}`;
    };
    const gate = signature('mountain_gate', false);
    const lecture = signature('lecture_hall', true);
    const logistics = signature('logistics_hall', false);
    const library = signature('secret_library', true);
    expect(new Set([gate, lecture, logistics, library]).size).toBe(4);
  });
});
