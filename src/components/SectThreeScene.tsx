import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { blueprintById, parseRoadCell, roadCellId, REGION_GRID, ROAD_SUBDIV } from '@/domain/spacePlanning';
import type { SectPlot, FacilityPlacement, RoadSegment, Decoration } from '@/types/space';
import { buildFacilityModel, type Models, type ModelKey } from './sectFacilityModels';
import { buildDecorationModel } from './sectDecorModels';
import { buildWalker } from './sectWalkerModel';
import { GAIT, blendPose, idlePose, walkPose } from '@/domain/walkCycle';

/** 一位归位英灵在山景中的投影：功绩档位决定光的大小与颜色 */
export interface SpiritProjection {
  id: string;
  name: string;
  /** 功绩档位 1/2/3，对应 enshrinement 的 getSpiritMeritTier */
  tier: 1 | 2 | 3;
}

interface SceneProps {
  plots: SectPlot[];
  placements: FacilityPlacement[];
  /** 全部区域的道路记录：道路铺在每格 3×3 的细分小格上（plotIds 是小格 id） */
  roads?: RoadSegment[];
  /** 小格装饰（灵松、石碑、石灯…）：同样落在 3×3 细分小格上 */
  decorations?: Decoration[];
  discipleCount: number;
  workingCount: number;
  spirits: SpiritProjection[];
  selected: string[];
  entrances: string[];
  planning: boolean;
  /** 道路选址：点击时拾取的是 3×3 细分小格（返回小格 id），而不是整块地块 */
  roadPlanning?: boolean;
  /** 装饰选址：点击时拾取的是 3×3 细分小格，且优先命中已摆装饰的本体 */
  decorPlanning?: boolean;
  onSelectPlot: (id: string) => void;
  onBuild?: (id: string) => void;
  /** 其他区域的建筑摘要（区域名 + 建筑名列表）。3D 场景一次只画一个区域，
   *  邻区建筑不在画面内，若不提示玩家会以为建筑凭空消失。 */
  neighborRegions?: { regionName: string; buildings: string[] }[];
}

// CC0: mint.gg/free-3d-models/{low-poly-chinese-temple}, Grab3D package LICENSE.txt.
// 弟子不再加载 mint-anime-wuxia-swordsman/model.glb：那是整块无骨骼网格，无法迈步；
// 改由 sectWalkerModel.ts 现场拼出带髋/膝/踝、肩/肘关节的分件人偶。
const paths: Record<ModelKey, string> = {
  temple: 'models/mint-low-poly-chinese-temple/model.glb',
  house: 'models/grab3d-tea-house/tea-house-front-light.glb',
};
type Model = ModelKey;
const step = 2;
/** 每格 2 世界单位；地块按当前网格居中，列/行数一变坐标自动跟着居中 */
const position = (p: SectPlot) => new THREE.Vector3((p.x - (REGION_GRID.cols - 1) / 2) * step, 0, (p.y - (REGION_GRID.rows - 1) / 2) * step);
/** 道路小格边长（世界单位）：建筑格的 1/3 */
const roadStep = step / ROAD_SUBDIV;
/** 道路小格 (sx,sy) 的世界坐标：整片区域以原点居中 */
const roadPosition = (sx: number, sy: number) => new THREE.Vector3(-REGION_GRID.cols + (sx + .5) * roadStep, 0, -REGION_GRID.rows + (sy + .5) * roadStep);
const shared = new WeakSet<THREE.BufferGeometry>();

// Instances own their tinted materials. Only the GLB root owns textures and shared buffers.
function disposeGeneratedGroup(root: THREE.Object3D, source = false) {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();
  root.traverse(obj => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry && (source || !shared.has(mesh.geometry))) geometries.add(mesh.geometry);
    if (mesh.material) (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).forEach(m => materials.add(m));
  });
  materials.forEach(m => {
    if (source) Object.values(m).forEach(t => { if (t instanceof THREE.Texture) textures.add(t); });
    m.dispose();
  });
  textures.forEach(t => t.dispose());
  geometries.forEach(g => g.dispose());
  root.removeFromParent();
}

function instance(source: THREE.Object3D, height: number, width: number, depth: number, tint = 0xffffff) {
  const root = new THREE.Group();
  const model = source.clone(true);
  model.traverse(obj => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    shared.add(mesh.geometry);
    const copy = (m: THREE.Material) => {
      const material = m.clone();
      if (material instanceof THREE.MeshStandardMaterial) material.color.multiply(new THREE.Color(tint));
      return material;
    };
    mesh.material = Array.isArray(mesh.material) ? mesh.material.map(copy) : copy(mesh.material);
    mesh.castShadow = mesh.receiveShadow = true;
  });
  const box = new THREE.Box3().setFromObject(model);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  model.position.sub(center.setY(box.min.y));
  root.add(model);
  root.scale.setScalar(Math.min(height / size.y, width / size.x, depth / size.z));
  return root;
}

function mesh(parent: THREE.Object3D, geometry: THREE.BufferGeometry, color: number, x: number, y: number, z: number) {
  const obj = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color, roughness: 0.87, flatShading: true }));
  obj.position.set(x, y, z);
  obj.receiveShadow = obj.castShadow = true;
  parent.add(obj);
  return obj;
}
function box(parent: THREE.Object3D, color: number, w: number, h: number, d: number, x: number, y: number, z: number) {
  return mesh(parent, new THREE.BoxGeometry(w, h, d), color, x, y, z);
}

function landscape(parent: THREE.Group, ridge: boolean) {
  let seed = ridge ? 402 : 123;
  const random = () => ((seed = (1664525 * seed + 1013904223) >>> 0) / 4294967296);
  // 台地按当前网格尺寸自适应：每格 2 单位，6×6 时半宽/半深为 6，平地外沿各留 0.6 余量
  const halfW = REGION_GRID.cols * step / 2, halfD = REGION_GRID.rows * step / 2, pad = .6;
  const ground = new THREE.PlaneGeometry(84, 84, 100, 100).rotateX(-Math.PI / 2);
  const points = ground.attributes.position;
  const shades = [];
  // 溪流贴着山门东侧山脚走，退到聚落画面之外，只在右缘露出一线水色。
  const streamX = halfW + 5.3;
  const stream = (z: number) => streamX + Math.sin(z * .42) * .72;
  const elevation = (x: number, z: number) => {
    const bank = Math.abs(x - stream(z));
    if (bank < 1) return -.5 * (1 - bank);
    const dist = Math.max(0, Math.abs(x) - (halfW + pad), Math.abs(z) - (halfD + pad));
    const peaks = 1.5 + Math.sin(x * 1.31 + z * .32) * .56 + Math.cos(z * .94 - x * .61) * .44;
    return Math.max(0, dist - 1.2) * Math.min(1, bank - 1) * peaks * (ridge ? .3 : .21);
  };
  for (let i = 0; i < points.count; i++) {
    const x = points.getX(i), z = points.getZ(i);
    const y = elevation(x, z);
    points.setY(i, y - .025);
    const c = new THREE.Color(y > 2 ? 0x496968 : ridge ? 0x80886e : 0x869659);
    c.multiplyScalar(.83 + random() * .24);
    shades.push(c.r, c.g, c.b);
  }
  ground.setAttribute('color', new THREE.Float32BufferAttribute(shades, 3));
  ground.computeVertexNormals();
  const land = mesh(parent, ground, 0xffffff, 0, 0, 0);
  land.material.vertexColors = true;
  land.castShadow = false;
  const water = mesh(parent, new THREE.PlaneGeometry(3.4, 72).rotateX(-Math.PI / 2), 0x55b3aa, streamX, -.06, 0);
  water.material.roughness = .3;
  water.castShadow = false;
  // 河心一道亮水光，让溪流是清透的青绿而不是发黑的一条暗带
  const ripple = mesh(parent, new THREE.PlaneGeometry(1.1, 72).rotateX(-Math.PI / 2), 0x93dcd0, streamX, -.05, 0);
  ripple.material.roughness = .2;
  ripple.castShadow = ripple.receiveShadow = false;
  // Batch tree crowns and trunks so the forest costs only two draw calls.
  const TREE_COUNT = 420;
  const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(.042, .08, 1, 6), new THREE.MeshStandardMaterial({ color: 0x604938 }), TREE_COUNT);
  const crowns = new THREE.InstancedMesh(new THREE.ConeGeometry(.45, 1.1, 7), new THREE.MeshStandardMaterial({ flatShading: true }), TREE_COUNT * 3);
  const dummy = new THREE.Object3D();
  let n = 0;
  for (let i = 0; i < TREE_COUNT; i++) {
    const x = random() * 44 - 22, z = random() * 44 - 22;
    if ((Math.abs(x) < halfW + pad + .1 && Math.abs(z) < halfD + pad + .1) || Math.abs(x - stream(z)) < 1.2) continue;
    const h = (.54 + random() * .78) * (z > halfD - 2 ? .66 : 1);
    const y = elevation(x, z) - .15;
    dummy.position.set(x, y + h * .5, z);
    dummy.scale.setScalar(h);
    dummy.updateMatrix();
    trunks.setMatrixAt(n, dummy.matrix);
    const tone = [0x244f45, 0x335f46, 0x476e49, 0x456553, 0x916648][i % 5];
    for (let j = 0; j < 3; j++) {
      dummy.position.y = y + h * (1 + .38 * j);
      dummy.scale.setScalar(h * (1.2 - j * .18));
      dummy.updateMatrix();
      crowns.setMatrixAt(n * 3 + j, dummy.matrix);
      crowns.setColorAt(n * 3 + j, new THREE.Color(tone).multiplyScalar(1 + j * .14));
    }
    n++;
  }
  trunks.count = n;
  crowns.count = n * 3;
  trunks.castShadow = crowns.castShadow = true;
  parent.add(trunks, crowns);
}

function facility(p: FacilityPlacement, models: Models, long: boolean) {
  // 每种建筑有专属造型（牌坊山门、重檐藏经阁、货仓后勤署、丹炉丹房…），见 sectFacilityModels.ts
  const group = buildFacilityModel(p, { long, models, instance });
  group.traverse(obj => {
    obj.userData.plotId = p.plotIds[0];
    if (!p.operational && obj instanceof THREE.Mesh) {
      for (const m of Array.isArray(obj.material) ? obj.material : [obj.material]) m.color?.multiplyScalar(.48);
    }
  });
  return group;
}

/** 把相邻道路小格之间的碎线段接成长路线，弟子才能沿着神道多走几格再折返。 */
function chainRoutes(segments: THREE.Vector3[][]): THREE.Vector3[][] {
  const used = segments.map(() => false);
  const same = (a: THREE.Vector3, b: THREE.Vector3) => a.distanceToSquared(b) < 1e-6;
  const routes: THREE.Vector3[][] = [];
  for (let s = 0; s < segments.length; s++) {
    if (used[s]) continue;
    used[s] = true;
    const route = [...segments[s]];
    for (let grew = true; grew;) {
      grew = false;
      for (let k = 0; k < segments.length; k++) {
        if (used[k]) continue;
        const [p, q] = segments[k];
        if (same(p, route[route.length - 1])) { route.push(q); used[k] = true; grew = true; }
        else if (same(q, route[route.length - 1])) { route.push(p); used[k] = true; grew = true; }
        else if (same(q, route[0])) { route.unshift(p); used[k] = true; grew = true; }
        else if (same(p, route[0])) { route.unshift(q); used[k] = true; grew = true; }
      }
    }
    routes.push(route);
  }
  return routes;
}

/** 功绩档位 → 灵光色 / 核心半径，竹青→古铜金→亮金逐级升辉 */
const SPIRIT_TIER_COLOR = [0xbfe6cf, 0xf0cf7a, 0xffe09a];
const SPIRIT_TIER_RADIUS = [0.085, 0.12, 0.165];

function settlement(parent: THREE.Group, { plots, placements, roads = [], decorations = [], discipleCount, workingCount, spirits }: SceneProps, models: Models) {
  const regionId = plots[0]?.regionId;
  const paths: THREE.Vector3[][] = [];
  for (const plot of plots) {
    const at = position(plot);
    // 地块底纹：浅浅的草色棋盘格，让整片可用地块像沙盘上的格子一样一眼可数
    const tile = box(parent, (plot.x + plot.y) % 2 ? 0xa4b378 : 0x96a66c, step, .02, step, at.x, -.02, at.z);
    tile.material.transparent = true;
    tile.material.opacity = .34;
    tile.material.depthWrite = false;
    tile.castShadow = false;
    tile.userData.plotId = plot.id;
  }
  // 小格装饰：每件落在 1 个细分小格中心（与道路小格同一坐标系），脚下对齐格心、不越出小格
  const decoratedPlots = new Set<string>();
  for (const d of decorations) {
    const cell = parseRoadCell(d.cellId);
    if (!cell || cell.regionId !== regionId) continue;
    const at = roadPosition(cell.sx, cell.sy);
    const hostId = `${regionId}:${Math.floor(cell.sx / ROAD_SUBDIV)},${Math.floor(cell.sy / ROAD_SUBDIV)}`;
    decoratedPlots.add(hostId);
    const item = buildDecorationModel(d.type);
    item.position.set(at.x, .015, at.z);
    item.traverse(obj => {
      obj.userData.plotId = hostId;
      obj.userData.decorCellId = d.cellId;
    });
    parent.add(item);
  }
  // 道路：铺在每格 3×3 的细分小格上，一小格一块石板，只占建筑格的 1/9，不再一整块地都拿来走路
  const roadCells = new Map<string, { x: number; y: number }>();
  for (const road of roads) {
    for (const id of road.plotIds) {
      const cell = parseRoadCell(id);
      if (!cell || cell.regionId !== regionId) continue;
      roadCells.set(`${cell.sx},${cell.sy}`, { x: cell.sx, y: cell.sy });
    }
  }
  const roadAnchors: THREE.Vector3[] = [];
  for (const cell of roadCells.values()) {
    const at = roadPosition(cell.x, cell.y);
    roadAnchors.push(at);
    const slab = box(parent, (cell.x + cell.y) % 2 ? 0xcab793 : 0xc2ad87, roadStep * .94, .045, roadStep * .94, at.x, .018, at.z);
    slab.userData.plotId = `${regionId}:${Math.floor(cell.x / ROAD_SUBDIV)},${Math.floor(cell.y / ROAD_SUBDIV)}`;
    slab.castShadow = false;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cell.x + dx, ny = cell.y + dy;
      if (roadCells.has(`${nx},${ny}`)) {
        if (dx === 1 || dy === 1) paths.push([at, roadPosition(nx, ny)]);
        continue;
      }
      // 路边紧贴已建建筑时，向屋前多铺半块石阶，像路通到了门口
      const host = plots.find(p => p.x === Math.floor(nx / ROAD_SUBDIV) && p.y === Math.floor(ny / ROAD_SUBDIV));
      if (!host?.occupiedBy) continue;
      const apron = box(parent, 0xc6b18c,
        dx ? roadStep * .5 : roadStep * .94, .045, dy ? roadStep * .5 : roadStep * .94,
        at.x + dx * roadStep * .72, .015, at.z + dy * roadStep * .72);
      apron.userData.plotId = host.id;
      apron.castShadow = false;
    }
  }
  for (const p of placements) {
    const cells = plots.filter(plot => p.plotIds.includes(plot.id));
    if (!cells.length) continue;
    const building = facility(p, models, cells.length > 1);
    cells.forEach(cell => building.position.add(position(cell)));
    building.position.divideScalar(cells.length);
    if (cells.length > 1 && cells[0].x === cells[1].x) building.rotation.y = -Math.PI / 2;
    parent.add(building);
  }
  // 闲逛弟子只落在道路小格与没有装饰的空地上，不站进花木石碑里
  const anchors: THREE.Vector3[] = [...roadAnchors, ...plots.filter(p => !p.occupiedBy && !p.roadId && !decoratedPlots.has(p.id)).map(position)];
  const routes = chainRoutes(paths);
  const count = Math.min(12, discipleCount, Math.ceil(Math.sqrt(discipleCount) * 1.6));
  const walkers: ((time: number) => void)[] = [];
  for (let i = 0; i < count; i++) {
    const working = i < count * workingCount / Math.max(1, discipleCount);
    const rig = buildWalker(working);
    // 脚下软影：贴地椭圆，随朝向转动；步态里的屈膝与落脚由人偶关节完成
    const shadow = new THREE.Mesh(
      new THREE.CircleGeometry(.135, 16).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0x1a2a1e, transparent: true, opacity: .24, depthWrite: false }),
    );
    shadow.position.y = .011;
    shadow.scale.set(.95, 1, .62);
    shadow.renderOrder = 1;
    parent.add(shadow);
    parent.add(rig.root);
    const route = routes[i % routes.length];
    if (route) {
      // 沿路线往返：匀速走 → 到端点停半步转身 → 原路返回
      const cum = [0];
      for (let k = 1; k < route.length; k++) cum.push(cum[k - 1] + route[k].distanceTo(route[k - 1]));
      const total = cum[cum.length - 1] || 1;
      const speed = .34 + (i % 4) * .022;
      const sample = (d: number, forward: boolean) => {
        let k = 0;
        while (k < cum.length - 2 && d > cum[k + 1]) k++;
        const len = cum[k + 1] - cum[k] || 1;
        const t = Math.min(1, Math.max(0, (d - cum[k]) / len));
        const a = route[k], b = route[k + 1];
        return {
          x: a.x + (b.x - a.x) * t,
          z: a.z + (b.z - a.z) * t,
          heading: Math.atan2(b.x - a.x, b.z - a.z) + (forward ? 0 : Math.PI),
        };
      };
      let dist = ((i * .37) % 1) * total;
      let dir = i % 2 ? -1 : 1;
      let yaw = sample(dist, dir > 0).heading;
      let blend = 0, phase = i * 1.9, wait = 0, last = -1;
      const move = (time: number) => {
        const dt = last < 0 ? 0 : Math.min(.05, Math.max(0, time - last));
        last = time;
        if (wait > 0) wait = Math.max(0, wait - dt);
        else {
          dist += dir * speed * dt;
          if (dist >= total) { dist = total; dir = -1; wait = .42; }
          else if (dist <= 0) { dist = 0; dir = 1; wait = .42; }
        }
        const at = sample(dist, dir > 0);
        // 最短角差缓动转身，掉头时先原地转过来再迈步
        let turn = at.heading - yaw;
        turn = ((turn + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
        yaw += turn * Math.min(1, dt * 8);
        const target = wait > 0 ? 0 : 1;
        blend += (target - blend) * Math.min(1, dt * 7);
        // 步频跟速度走：起步/停下时步幅从驻足姿态平滑过渡
        phase += dt * (Math.PI * 2 / GAIT.cycleSeconds) * blend;
        rig.apply(blendPose(idlePose(time), walkPose(phase), blend));
        rig.root.position.set(at.x, 0, at.z);
        rig.root.rotation.y = yaw;
        shadow.position.set(at.x, .011, at.z);
        shadow.rotation.y = yaw;
      };
      move(0);
      walkers.push(move);
    } else {
      const anchor = anchors[i % anchors.length];
      const x = anchor ? anchor.x + .6 * Math.cos(i * 2.4) : -4.25;
      const z = anchor ? anchor.z + .55 * Math.sin(i * 2.4) : i * .72 - 4;
      const yaw = i * 2.4;
      rig.root.position.set(x, 0, z);
      rig.root.rotation.y = yaw;
      shadow.position.set(x, .011, z);
      shadow.rotation.y = yaw;
      const move = (time: number) => rig.apply(idlePose(time + i));
      move(0);
      walkers.push(move);
    }
  }

  // 英灵归位：已供奉的英灵在英灵祠上空化作环绕灵光，功绩档位决定大小与亮度。
  const shrine = placements.find(p => p.blueprintId === 'enshrinement_hall' && p.operational);
  const shrineCell = shrine && plots.find(plot => shrine.plotIds.includes(plot.id));
  if (shrineCell && spirits.length) {
    const center = position(shrineCell);
    const halo = new THREE.PointLight(0xffd98a, 0.9, 3.4, 2);
    halo.position.copy(center).setY(2.15);
    parent.add(halo);
    spirits.forEach((spirit, i) => {
      const tier = Math.max(1, Math.min(3, spirit.tier)) - 1;
      const color = SPIRIT_TIER_COLOR[tier];
      const radius = SPIRIT_TIER_RADIUS[tier];
      const orb = new THREE.Group();
      const core = new THREE.Mesh(new THREE.SphereGeometry(radius, 12, 10),
        new THREE.MeshBasicMaterial({ color }));
      const glow = new THREE.Mesh(new THREE.SphereGeometry(radius * 2.1, 10, 8),
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.22, depthWrite: false }));
      orb.add(core, glow);
      orb.userData.plotId = shrineCell.id;
      parent.add(orb);
      const phase = (i / spirits.length) * Math.PI * 2;
      const orbit = 0.34 + tier * 0.09 + (i % 2) * 0.05;
      const move = (time: number) => {
        const a = phase + time * (0.34 - tier * 0.05);
        const hover = 2.1 + tier * 0.16 + Math.sin(time * 1.15 + i) * 0.11;
        orb.position.set(center.x + Math.cos(a) * orbit, hover, center.z + Math.sin(a) * orbit);
        glow.scale.setScalar(0.86 + 0.2 * Math.sin(time * 2 + i * 1.7));
      };
      move(0);
      walkers.push(move);
    });
  }
  return walkers;
}

function mountScene(canvas: HTMLCanvasElement, renderer: THREE.WebGLRenderer, latest: React.MutableRefObject<SceneProps>) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xc1d4c9);
  // 8×8 大沙盘相机更远：雾与远裁面跟着后移，免得远排建筑被雾糊住
  scene.fog = new THREE.Fog(0xc1d4c9, 46, 104);
  const camera = new THREE.PerspectiveCamera(39, 1, .1, 180);
  const controls = new OrbitControls(camera, canvas);
  controls.minDistance = 5;
  controls.maxDistance = 64;
  controls.maxPolarAngle = Math.PI * .36;
  controls.maxTargetRadius = 12;
  controls.screenSpacePanning = false;
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.6));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.02;
  const sun = new THREE.DirectionalLight(0xffe1b0, 2.45);
  sun.position.set(-12, 19, 10);
  sun.castShadow = true;
  Object.assign(sun.shadow.camera, { left: -15, right: 15, top: 15, bottom: -15 });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.normalBias = .012;
  scene.add(sun, new THREE.HemisphereLight(0xe2f0ff, 0xc3b299, 1.8));
  let frame = 0, stopped = false;
  let walkers: ReturnType<typeof settlement> = [];
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const draw = () => { if (!stopped) renderer.render(scene, camera); };
  let last = 0;
  const tick = (now: number) => {
    if (stopped || reduced.matches || !walkers.length) return;
    if (now - last >= 33) {
      last = now;
      walkers.forEach(move => move(now / 1000));
      draw();
    }
    frame = requestAnimationFrame(tick);
  };
  const animate = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(tick); };
  reduced.addEventListener('change', animate);
  const reset = () => {
    // 正对山门由南向北看：地块与建筑横平竖直，像展开一张宗门沙盘，不再斜着构图。
    // 取景按当前地块范围自动计算：6×6 大沙盘会让相机自动后退到整片地块都入画，
    // 窄屏（竖屏/小窗）时同样以"四角都在画面内"为准继续后退，不会裁掉边缘地块。
    const plots = latest.current.plots;
    const xs = plots.map(p => (p.x - (REGION_GRID.cols - 1) / 2) * step);
    const zs = plots.map(p => (p.y - (REGION_GRID.rows - 1) / 2) * step);
    const minX = (xs.length ? Math.min(...xs) : -step) - step / 2, maxX = (xs.length ? Math.max(...xs) : step) + step / 2;
    const minZ = (zs.length ? Math.min(...zs) : -step) - step / 2, maxZ = (zs.length ? Math.max(...zs) : step) + step / 2;
    const target = new THREE.Vector3((minX + maxX) / 2, .1, (minZ + maxZ) / 2);
    const dir = new THREE.Vector3(0, 12.5, 14.4).normalize();
    const corners: THREE.Vector3[] = [];
    for (const x of [minX, maxX]) for (const z of [minZ, maxZ]) for (const y of [0, 3.5]) corners.push(new THREE.Vector3(x, y, z));
    const fits = (distance: number) => {
      camera.position.copy(target).addScaledVector(dir, distance);
      camera.lookAt(target);
      camera.updateMatrixWorld();
      return corners.every(c => {
        const v = c.clone().project(camera);
        return Math.abs(v.x) <= .92 && v.y <= .86 && v.y >= -.88;
      });
    };
    let lo = 5, hi = 140;
    for (let i = 0; i < 28; i++) {
      const mid = (lo + hi) / 2;
      if (fits(mid)) hi = mid; else lo = mid;
    }
    controls.target.copy(target);
    camera.position.copy(target).addScaledVector(dir, hi);
    controls.update();
    draw();
  };
  const resize = () => {
    if (!canvas.clientWidth || !canvas.clientHeight) return;
    renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
    camera.aspect = canvas.clientWidth / canvas.clientHeight;
    camera.updateProjectionMatrix();
    draw();
  };
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  resize();
  reset();
  controls.addEventListener('change', draw);
  const models: Models = {};
  let decor = new THREE.Group(), contents = new THREE.Group(), markers = new THREE.Group();
  let region: string | undefined;
  const update = () => {
    const props = latest.current;
    const id = props.plots[0]?.regionId;
    if (region !== id) {
      decor.traverse(obj => { if (obj instanceof THREE.InstancedMesh) obj.dispose(); });
      disposeGeneratedGroup(decor);
      region = id;
      decor = new THREE.Group();
      landscape(decor, id === 'north_ridge');
      scene.add(decor);
      reset();
    }
    disposeGeneratedGroup(contents);
    contents = new THREE.Group();
    walkers = settlement(contents, props, models);
    scene.add(contents);
    draw();
    animate();
  };
  const highlight = () => {
    disposeGeneratedGroup(markers);
    markers = new THREE.Group();
    const { selected, entrances, planning, plots } = latest.current;
    for (const p of plots) {
      const active = selected.includes(p.id), entry = entrances.includes(p.id);
      if (!active && (!planning || p.occupiedBy)) continue;
      const at = position(p);
      // 描边必须正好框住 2×2 的草格：四边与地块网格平行、外沿贴齐格线。
      // RingGeometry 取 thetaSegments=4、thetaStart=π/4 得到正放的方框（不再是转了 45° 的菱形），
      // 半边长 = 半径 / √2，故半径 = 半边长 × √2。选中格贴满整格，可建/接驳格略内收。
      const half = active ? 1 : .94;
      const thickness = active ? .13 : .11;
      const k = Math.SQRT2;
      const border = new THREE.Mesh(new THREE.RingGeometry((half - thickness) * k, half * k, 4, 1, Math.PI / 4),
        new THREE.MeshBasicMaterial({ color: active ? 0xffdc75 : entry ? 0x70ffdc : 0xfff3c6, transparent: true, opacity: active || entry ? 1 : .46, side: THREE.DoubleSide }));
      border.rotation.x = -Math.PI / 2;
      border.position.copy(at).setY(.095);
      markers.add(border);
    }
    // 道路选址：选中的是 1/3 格宽的小格，用金色小方块标在对应的细分小格上
    const regionId = plots[0]?.regionId;
    for (const id of selected) {
      const cell = parseRoadCell(id);
      if (!cell || cell.regionId !== regionId) continue;
      const at = roadPosition(cell.sx, cell.sy);
      const chip = new THREE.Mesh(new THREE.PlaneGeometry(roadStep * .92, roadStep * .92),
        new THREE.MeshBasicMaterial({ color: 0xffdc75, transparent: true, opacity: .88, side: THREE.DoubleSide }));
      chip.rotation.x = -Math.PI / 2;
      chip.position.set(at.x, .105, at.z);
      markers.add(chip);
    }
    scene.add(markers);
    draw();
  };
  const loader = new GLTFLoader();
  for (const key of Object.keys(paths) as Model[]) {
    loader.load(import.meta.env.BASE_URL + paths[key], gltf => {
      if (stopped) return disposeGeneratedGroup(gltf.scene, true);
      models[key] = gltf.scene;
      update();
    }, undefined, () => { /* Keep the procedural model if the local asset is unavailable. */ });
  }
  const ray = new THREE.Raycaster();
  let press: PointerEvent | null = null;
  const down = (e: PointerEvent) => { press = e.isPrimary && e.button === 0 ? e : null; };
  const move = (e: PointerEvent) => {
    if (press && Math.hypot(e.clientX - press.clientX, e.clientY - press.clientY) > 5) press = null;
  };
  const aim = (e: MouseEvent) => {
    const r = canvas.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2((e.clientX - r.left) * 2 / r.width - 1, 1 - (e.clientY - r.top) * 2 / r.height), camera);
  };
  const pick = (e: MouseEvent) => {
    aim(e);
    return ray.intersectObjects(contents.children, true).find(hit => hit.object.userData.plotId)?.object.userData.plotId as string | undefined;
  };
  // 道路/装饰选址拾取细分小格：把点击射线打到地面，按 1/3 格宽换算成小格坐标。
  // 装饰模式下先看是否点中了装饰本体（树冠、石碑比小格略高，按命中的那件装饰算更跟手）。
  const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const pickRoadCell = (e: MouseEvent) => {
    const regionId = latest.current.plots[0]?.regionId;
    if (!regionId) return undefined;
    aim(e);
    if (latest.current.decorPlanning) {
      const hitDecor = ray.intersectObjects(contents.children, true).find(hit => hit.object.userData.decorCellId);
      if (hitDecor) return hitDecor.object.userData.decorCellId as string;
    }
    const hit = new THREE.Vector3();
    if (!ray.ray.intersectPlane(groundPlane, hit)) return undefined;
    const sx = Math.floor((hit.x + REGION_GRID.cols) / roadStep);
    const sy = Math.floor((hit.z + REGION_GRID.rows) / roadStep);
    if (sx < 0 || sy < 0 || sx >= REGION_GRID.cols * ROAD_SUBDIV || sy >= REGION_GRID.rows * ROAD_SUBDIV) return undefined;
    return roadCellId(regionId, sx, sy);
  };
  const up = (e: PointerEvent) => {
    if (press?.pointerId !== e.pointerId) return;
    press = null;
    const cellMode = latest.current.roadPlanning || latest.current.decorPlanning;
    const id = cellMode ? pickRoadCell(e) : pick(e);
    if (id) latest.current.onSelectPlot(id);
  };
  const double = (e: MouseEvent) => {
    const id = pick(e);
    const plot = latest.current.plots.find(p => p.id === id);
    if (plot && !plot.occupiedBy && !plot.roadId) latest.current.onBuild?.(plot.id);
  };
  canvas.addEventListener('pointerdown', down);
  canvas.addEventListener('pointermove', move);
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('dblclick', double);
  return { update, highlight, reset, dispose() {
    stopped = true;
    cancelAnimationFrame(frame);
    reduced.removeEventListener('change', animate);
    observer.disconnect();
    canvas.removeEventListener('pointerdown', down);
    canvas.removeEventListener('pointermove', move);
    canvas.removeEventListener('pointerup', up);
    canvas.removeEventListener('dblclick', double);
    controls.removeEventListener('change', draw);
    controls.dispose();
    scene.traverse(obj => { if (obj instanceof THREE.InstancedMesh) obj.dispose(); });
    disposeGeneratedGroup(scene);
    Object.values(models).forEach(model => disposeGeneratedGroup(model, true));
    sun.shadow.dispose();
    renderer.dispose();
  } };
}

export function SectThreeScene(props: SceneProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const runtime = useRef<ReturnType<typeof mountScene> | null>(null);
  const latest = useRef(props);
  latest.current = props;
  const [fallback, setFallback] = useState(false);
  const [grid, setGrid] = useState(false);
  const { plots, placements, roads = [], decorations, discipleCount, workingCount, spirits, selected, entrances, planning, neighborRegions = [] } = props;
  const spiritKey = spirits.map(s => `${s.id}:${s.tier}`).join('|');
  const decorKey = (decorations ?? []).map(d => `${d.id}:${d.cellId}`).join('|');
  useEffect(() => {
    if (!canvas.current) return;
    let renderer: THREE.WebGLRenderer;
    try { renderer = new THREE.WebGLRenderer({ canvas: canvas.current, antialias: true }); }
    catch { setFallback(true); return; }
    const scene = mountScene(canvas.current, renderer, latest);
    runtime.current = scene;
    return () => { scene.dispose(); runtime.current = null; };
  }, []);
  useEffect(() => runtime.current?.update(), [plots, placements, roads, decorKey, discipleCount, workingCount, spiritKey]);
  useEffect(() => runtime.current?.highlight(), [plots, selected, entrances, planning]);
  const names = useMemo(() => new Map(placements.map(p => [p.facilityId, blueprintById(p.blueprintId)?.name])), [placements]);
  return <div className="sect-three-scene">
    <canvas ref={canvas} aria-label="宗门山景，拖动旋转，滚轮缩放。可切换至地块图用键盘选址。" />
    <div className="sect-camera">
      {fallback ? <span>当前设备无法显示三维场景，已切换地块图</span> : <>
        <button type="button" onClick={() => setGrid(!grid)}>{grid ? '返回山景' : '地块图'}</button>
        {!grid && <button type="button" onClick={() => runtime.current?.reset()}>复位</button>}
      </>}
    </div>
    {(grid || fallback) && <div className="sect-plot-grid" role="group" aria-label="地块图">
      {plots.map(plot => <button key={plot.id} type="button" aria-pressed={selected.includes(plot.id)}
        onClick={() => props.onSelectPlot(plot.id)}>
        {plot.x + 1},{plot.y + 1} · {plot.occupiedBy ? names.get(plot.occupiedBy) : plot.roadId ? '道路' : entrances.includes(plot.id) ? '接驳' : '空地'}
      </button>)}
    </div>}
    {neighborRegions.length > 0 && <div className="sect-neighbor-note" role="status">
      {neighborRegions.map(n => <span key={n.regionName}>
        {n.regionName}另有 {n.buildings.length} 座建筑：{n.buildings.join('、')}
      </span>)}
    </div>}
  </div>;
}
