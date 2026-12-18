import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { areAdjacent, blueprintById } from '@/domain/spacePlanning';
import type { SectPlot, FacilityPlacement } from '@/types/space';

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
  discipleCount: number;
  workingCount: number;
  spirits: SpiritProjection[];
  selected: string[];
  entrances: string[];
  planning: boolean;
  onSelectPlot: (id: string) => void;
  onBuild?: (id: string) => void;
  /** 其他区域的建筑摘要（区域名 + 建筑名列表）。3D 场景一次只画一个区域，
   *  邻区建筑不在画面内，若不提示玩家会以为建筑凭空消失。 */
  neighborRegions?: { regionName: string; buildings: string[] }[];
}

// CC0: mint.gg/free-3d-models/{low-poly-chinese-temple,anime-wuxia-swordsman}, Grab3D package LICENSE.txt.
const paths = {
  temple: 'models/mint-low-poly-chinese-temple/model.glb',
  disciple: 'models/mint-anime-wuxia-swordsman/model.glb',
  house: 'models/grab3d-tea-house/tea-house-front-light.glb',
};
type Model = keyof typeof paths;
type Models = Partial<Record<Model, THREE.Object3D>>;
const step = 2;
const position = (p: SectPlot) => new THREE.Vector3((p.x - 1.5) * step, 0, (p.y - 2) * step);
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
  const ground = new THREE.PlaneGeometry(72, 72, 100, 100).rotateX(-Math.PI / 2);
  const points = ground.attributes.position;
  const shades = [];
  // 溪流贴着山门东侧山脚走（x≈9.3），退到聚落画面之外，只在右缘露出一线水色，
  // 不再斜切进右下角把地块画面压成一块“黑边”。
  const stream = (z: number) => 9.3 + Math.sin(z * .42) * .72;
  const elevation = (x: number, z: number) => {
    const bank = Math.abs(x - stream(z));
    if (bank < 1) return -.5 * (1 - bank);
    const dist = Math.max(0, Math.abs(x) - 4.6, Math.abs(z) - 5.6);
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
  const water = mesh(parent, new THREE.PlaneGeometry(3.4, 64).rotateX(-Math.PI / 2), 0x55b3aa, 9.3, -.06, 0);
  water.material.roughness = .3;
  water.castShadow = false;
  // 河心一道亮水光，让溪流是清透的青绿而不是发黑的一条暗带
  const ripple = mesh(parent, new THREE.PlaneGeometry(1.1, 64).rotateX(-Math.PI / 2), 0x93dcd0, 9.3, -.05, 0);
  ripple.material.roughness = .2;
  ripple.castShadow = ripple.receiveShadow = false;
  // Batch tree crowns and trunks so the forest costs only two draw calls.
  const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(.042, .08, 1, 6), new THREE.MeshStandardMaterial({ color: 0x604938 }), 250);
  const crowns = new THREE.InstancedMesh(new THREE.ConeGeometry(.45, 1.1, 7), new THREE.MeshStandardMaterial({ flatShading: true }), 750);
  const dummy = new THREE.Object3D();
  let n = 0;
  for (let i = 0; i < 250; i++) {
    const x = random() * 30 - 15, z = random() * 30 - 15;
    if ((Math.abs(x) < 4.7 && Math.abs(z) < 5.8) || Math.abs(x - stream(z)) < 1.2) continue;
    const h = (.54 + random() * .78) * (z > 4 ? .66 : 1);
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
  const group = new THREE.Group();
  const type = p.blueprintId;
  const category = blueprintById(type)?.category;
  const width = long ? 3.65 : 1.8;
  const farm = type === 'spirit_farm' || type === 'herb_garden';
  const tower = type === 'skyscraper_tower' || type === 'secret_library';
  box(group, farm ? 0x77583e : 0xa8a088, width, .07, 1.66, 0, .04, 0);
  if (farm) {
    for (let i = 0; i < 6; i++) {
      box(group, i % 2 ? 0x709644 : 0x9ca74d, width - .24, .13, .16, 0, .13, -.64 + i * .25);
    }
    for (const z of [-.78, .78]) box(group, 0xbaa274, width, .08, .08, 0, .18, z);
  } else if (type === 'spirit_mine') {
    for (let i = 0; i < 7; i++) {
      const ore = mesh(group, new THREE.DodecahedronGeometry(.27 + i * .036), i % 2 ? 0x496667 : 0x788684, Math.cos(i) * .46, .29, Math.sin(i) * .44);
      ore.scale.y = 1.5;
    }
    box(group, 0x483c32, .84, .7, .2, 0, .4, .64);
    box(group, 0x998061, 1.1, .12, .34, 0, .78, .64);
  } else {
    const source = category === 'organization_hub' ? models.temple : category === 'residence_cultivation' ? models.house : undefined;
    if (source) {
      const house = instance(source, tower ? 2.6 : 1.95, width - .04, 1.8);
      house.position.y = .08;
      group.add(house);
    } else {
      const roof = category === 'specialized_production' ? 0x49445d : category === 'basic_production' ? 0x805236 : 0x2c5454;
      const floors = tower ? 3 : Math.min(2, Math.ceil(p.level / 3));
      for (let f = 0; f < floors; f++) {
        const base = .08 + f * .69, w = width * (.74 - .07 * f);
        box(group, 0xe0c69a, w, .56, 1.04, 0, base + .28, 0);
        for (const x of [-w * .46, -.2, .2, w * .46]) box(group, 0x824737, .064, .59, 1.15, x, base + .29, 0);
        box(group, 0x644437, .35, .49, .06, 0, base + .24, .52);
        for (const side of [-1, 1]) {
          const slope = box(group, roof, w + .35, .11, .91, 0, base + .72, side * .36);
          slope.rotation.x = side * .41;
          box(group, 0xc59858, w + .4, .048, .065, 0, base + .54, side * .77);
        }
        box(group, roof, w + .46, .12, .13, 0, base + .91, 0);
      }
      if (type === 'forge_hall' || type === 'pill_hall') mesh(group, new THREE.CylinderGeometry(.12, .21, 1.4, 8), 0x665748, -.88, .78, -.21);
    }
  }
  group.traverse(obj => {
    obj.userData.plotId = p.plotIds[0];
    if (!p.operational && obj instanceof THREE.Mesh) {
      for (const m of Array.isArray(obj.material) ? obj.material : [obj.material]) m.color?.multiplyScalar(.48);
    }
  });
  return group;
}

/** 功绩档位 → 灵光色 / 核心半径，竹青→古铜金→亮金逐级升辉 */
const SPIRIT_TIER_COLOR = [0xbfe6cf, 0xf0cf7a, 0xffe09a];
const SPIRIT_TIER_RADIUS = [0.085, 0.12, 0.165];

function settlement(parent: THREE.Group, { plots, placements, discipleCount, workingCount, spirits }: SceneProps, models: Models) {
  const roads = plots.filter(p => p.roadId);
  const paths: THREE.Vector3[][] = [];
  for (const plot of plots) {
    const at = position(plot);
    // 地块底纹：浅浅的草色棋盘格，让 4×5 可用地块像沙盘上的格子一样一眼可数
    const tile = box(parent, (plot.x + plot.y) % 2 ? 0xa4b378 : 0x96a66c, 2, .02, 2, at.x, -.02, at.z);
    tile.material.transparent = true;
    tile.material.opacity = .34;
    tile.material.depthWrite = false;
    tile.castShadow = false;
    tile.userData.plotId = plot.id;
    if (!plot.roadId) continue;
    const pave = (x: number, z: number, w: number, d: number) => {
      const slab = box(parent, 0xc6b18c, w, .045, d, x, .015, z);
      slab.userData.plotId = plot.id;
      slab.castShadow = false;
    };
    pave(at.x, at.z, .62, .62);
    for (const b of plots.filter(p => (p.roadId || p.occupiedBy) && areAdjacent(plot, p))) {
      const dx = b.x - plot.x, dz = b.y - plot.y;
      if (b.roadId && (dx > 0 || dz > 0)) paths.push([at, position(b)]);
      const length = b.roadId ? .69 : .92;
      pave(at.x + dx * (.31 + length / 2), at.z + dz * (.31 + length / 2), dx ? length : .62, dz ? length : .62);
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
  const free = [...roads, ...plots.filter(p => !p.occupiedBy && !p.roadId)];
  const count = Math.min(12, discipleCount, Math.ceil(Math.sqrt(discipleCount) * 1.6));
  const walkers: ((time: number) => void)[] = [];
  for (let i = 0; i < count; i++) {
    const tone = i < count * workingCount / discipleCount ? 0xffdfae : 0xb6d8ec;
    const person = models.disciple ? instance(models.disciple, .64, .42, .42, tone) : new THREE.Group();
    if (!models.disciple) {
      mesh(person, new THREE.CylinderGeometry(.07, .15, .42, 8), 0x355565, 0, .22, 0);
      mesh(person, new THREE.SphereGeometry(.09, 8, 6), 0xe5b888, 0, .52, 0);
      mesh(person, new THREE.SphereGeometry(.087, 8, 6), 0x302b27, 0, .58, -.015);
    }
    parent.add(person);
    const path = paths[i % paths.length];
    if (path && i < paths.length * 2) {
      const [a, b] = path;
      const move = (time: number) => {
        const phase = time * .57 + i * 2.4;
        person.position.lerpVectors(a, b, .5 + .46 * Math.sin(phase));
        person.position.y = .042 + .014 * Math.abs(Math.sin(time * 6));
        person.rotation.y = Math.atan2(b.x - a.x, b.z - a.z) + (Math.cos(phase) < 0 ? Math.PI : 0);
      };
      move(0);
      walkers.push(move);
    } else {
      const anchor = free[i % free.length];
      if (anchor) person.position.copy(position(anchor)).add(new THREE.Vector3(.6 * Math.cos(i * 2.4), .04, .55 * Math.sin(i * 2.4)));
      else person.position.set(-4.25, 0, i * .72 - 4);
      person.rotation.y = i * 2.4;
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
  scene.fog = new THREE.Fog(0xc1d4c9, 25, 60);
  const camera = new THREE.PerspectiveCamera(39, 1, .1, 105);
  const controls = new OrbitControls(camera, canvas);
  controls.minDistance = 5;
  controls.maxDistance = 32;
  controls.maxPolarAngle = Math.PI * .36;
  controls.maxTargetRadius = 5;
  controls.screenSpacePanning = false;
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.6));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.02;
  const sun = new THREE.DirectionalLight(0xffe1b0, 2.45);
  sun.position.set(-9, 14, 7);
  sun.castShadow = true;
  Object.assign(sun.shadow.camera, { left: -10, right: 10, top: 10, bottom: -10 });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.mapSize.set(1024, 1024);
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
    // 窄屏时整体后退一点，保证四列地块完整入画、不被裁掉。
    const k = Math.min(1.85, Math.max(1, 1.28 / (camera.aspect || 1.4)));
    controls.target.set(0, .1, -1);
    camera.position.set(0, 12.6, 13.4).multiplyScalar(k);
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
  const pick = (e: MouseEvent) => {
    const r = canvas.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2((e.clientX - r.left) * 2 / r.width - 1, 1 - (e.clientY - r.top) * 2 / r.height), camera);
    return ray.intersectObjects(contents.children, true).find(hit => hit.object.userData.plotId)?.object.userData.plotId as string | undefined;
  };
  const up = (e: PointerEvent) => {
    if (press?.pointerId !== e.pointerId) return;
    press = null;
    const id = pick(e);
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
  const { plots, placements, discipleCount, workingCount, spirits, selected, entrances, planning, neighborRegions = [] } = props;
  const spiritKey = spirits.map(s => `${s.id}:${s.tier}`).join('|');
  useEffect(() => {
    if (!canvas.current) return;
    let renderer: THREE.WebGLRenderer;
    try { renderer = new THREE.WebGLRenderer({ canvas: canvas.current, antialias: true }); }
    catch { setFallback(true); return; }
    const scene = mountScene(canvas.current, renderer, latest);
    runtime.current = scene;
    return () => { scene.dispose(); runtime.current = null; };
  }, []);
  useEffect(() => runtime.current?.update(), [plots, placements, discipleCount, workingCount, spiritKey]);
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
