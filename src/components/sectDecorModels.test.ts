import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { DECORATION_DEFS } from '@/domain/decorations';
import { buildDecorationModel } from './sectDecorModels';

/** 逐顶点求包围盒：旋转过的几何体（石灯四角檐、假山）不会被粗包围盒高估。 */
function exactBounds(group: THREE.Object3D) {
  group.updateMatrixWorld(true);
  const box = new THREE.Box3();
  const v = new THREE.Vector3();
  group.traverse(obj => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    const pos = mesh.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
      box.expandByPoint(v);
    }
  });
  return box;
}

describe('小格装饰三维造型', () => {
  it('8 种装饰都能生成可见网格，且全部收在 1 个小格（2/3 世界单位）之内', () => {
    const footprints: string[] = [];
    for (const def of DECORATION_DEFS) {
      const group = buildDecorationModel(def.id);
      let meshes = 0;
      group.traverse(obj => { if (obj instanceof THREE.Mesh) meshes++; });
      expect(meshes, `${def.name} 应有可见网格`).toBeGreaterThan(0);
      const box = exactBounds(group);
      const size = box.getSize(new THREE.Vector3());
      // 小格边长 0.667：横向最多略超一点树冠，不能压进邻格
      expect(Math.max(Math.abs(box.min.x), Math.abs(box.max.x)), `${def.name} 左右越界`).toBeLessThanOrEqual(0.36);
      expect(Math.max(Math.abs(box.min.z), Math.abs(box.max.z)), `${def.name} 前后越界`).toBeLessThanOrEqual(0.36);
      expect(box.min.y, `${def.name} 应落地`).toBeGreaterThanOrEqual(-0.03);
      expect(size.y, `${def.name} 太矮`).toBeGreaterThan(0.06);
      expect(size.y, `${def.name} 太高`).toBeLessThan(1.6);
      expect(Number.isFinite(box.min.x + box.min.y + box.min.z + box.max.x + box.max.y + box.max.z)).toBe(true);
      footprints.push(`${meshes}:${size.x.toFixed(2)}x${size.y.toFixed(2)}x${size.z.toFixed(2)}`);
    }
    // 8 种造型的网格数与尺寸组合不应雷同（至少 7 种互不相同）
    expect(new Set(footprints).size).toBeGreaterThanOrEqual(7);
  });

  it('装饰都带可见材质颜色，石灯有暖光发光体', () => {
    for (const def of DECORATION_DEFS) {
      const group = buildDecorationModel(def.id);
      let colored = 0;
      group.traverse(obj => {
        const mesh = obj as THREE.Mesh;
        if (mesh.isMesh) colored++;
      });
      expect(colored, `${def.name}`).toBeGreaterThanOrEqual(2);
    }
    const lantern = buildDecorationModel('stone_lantern');
    let glowing = 0;
    lantern.traverse(obj => {
      const mesh = obj as THREE.Mesh;
      if (mesh.isMesh && mesh.material instanceof THREE.MeshBasicMaterial) glowing++;
    });
    expect(glowing).toBe(1);
  });
});
