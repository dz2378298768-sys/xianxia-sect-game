import * as THREE from 'three';
import type { DecorationType } from '@/types/space';

/**
 * 小格装饰的三维造型：灵松、赤枫、翠竹、花圃、石碑、石灯、假山、莲池。
 * 每件只占 1 个道路小格（边长 2/3 世界单位），脚下对齐小格中心、不越出小格；
 * 造型全部用基础几何体拼出，不依赖外部模型资源。
 */

const C = {
  bark: 0x6b4a33, barkDark: 0x543a2a,
  pine: [0x27604f, 0x2f6f5a, 0x3a7f66, 0x4a9377],
  maple: [0xb83a2a, 0xc9482e, 0xd9652f, 0xe07b38],
  bamboo: [0x5f9e4a, 0x6fae54, 0x7cc15e],
  stone: 0x9d988a, stoneLight: 0xb9b3a0, stoneDark: 0x7c7a70, stoneBase: 0x8a8474,
  soil: 0x6e5138, water: 0x4fa8a0, waterRim: 0xa9a493, pad: 0x5fa05a, lotus: 0xf3a6c0,
  moss: 0x6f8f55, warm: 0xffd98a,
} as const;

function mesh(parent: THREE.Object3D, geometry: THREE.BufferGeometry, color: number, x: number, y: number, z: number) {
  const obj = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color, roughness: 0.86, flatShading: true }));
  obj.position.set(x, y, z);
  obj.receiveShadow = obj.castShadow = true;
  parent.add(obj);
  return obj;
}
function box(parent: THREE.Object3D, color: number, w: number, h: number, d: number, x: number, y: number, z: number) {
  return mesh(parent, new THREE.BoxGeometry(w, h, d), color, x, y, z);
}
function cyl(parent: THREE.Object3D, color: number, rTop: number, rBottom: number, h: number, x: number, y: number, z: number, seg = 8) {
  return mesh(parent, new THREE.CylinderGeometry(rTop, rBottom, h, seg), color, x, y, z);
}
function ball(parent: THREE.Object3D, color: number, r: number, x: number, y: number, z: number, detail = 0) {
  return mesh(parent, new THREE.IcosahedronGeometry(r, detail), color, x, y, z);
}
function glow(parent: THREE.Object3D, color: number, geometry: THREE.BufferGeometry, x: number, y: number, z: number) {
  const obj = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color }));
  obj.position.set(x, y, z);
  parent.add(obj);
  return obj;
}

/** 灵松：层叠宝塔形松冠，常青偏冷绿，山门与神道两侧的迎客松 */
function spiritPine(g: THREE.Group) {
  cyl(g, C.bark, .042, .062, .44, 0, .22, 0);
  const tiers: [number, number, number][] = [[.25, .40, .46], [.21, .36, .74], [.16, .32, 1.0], [.1, .26, 1.24]];
  tiers.forEach(([r, h, y], i) => mesh(g, new THREE.ConeGeometry(r, h, 7), C.pine[i], 0, y, 0));
  ball(g, 0xa9d6a2, .045, 0, 1.42, 0); // 树梢一点嫩芽
}

/** 赤枫：团簇状红橙树冠，给青绿的山门点一抹暖色 */
function redMaple(g: THREE.Group) {
  cyl(g, C.barkDark, .046, .068, .46, 0, .23, 0);
  const blobs: [number, number, number, number, number][] = [
    [.21, 0, .62, 0, 0], [.16, -.15, .72, .06, 1], [.15, .15, .76, -.05, 2],
    [.14, .02, .9, .1, 3], [.13, -.04, .96, -.08, 2], [.12, .06, .58, -.13, 1],
  ];
  blobs.forEach(([r, x, y, z, c]) => ball(g, C.maple[c], r, x, y, z));
}

/** 翠竹：三五竿修竹，竹节与斜出的叶片 */
function bamboo(g: THREE.Group) {
  const stalks: [number, number, number, number, number][] = [
    [0, 0, 1.28, .02, 0], [-.11, .05, 1.02, -.05, .03], [.1, -.06, 1.12, .04, -.04], [.03, .12, .86, .07, .02],
  ];
  stalks.forEach(([x, z, h, tiltX, tiltZ], i) => {
    const stalk = cyl(g, C.bamboo[i % 3], .02, .028, h, x, h / 2, z, 6);
    stalk.rotation.x = tiltX;
    stalk.rotation.z = tiltZ;
    // 竹节：两圈略粗的环
    for (const f of [.38, .68]) {
      const node = cyl(g, 0x8fbf6a, .026, .026, .035, x + tiltZ * h * f * -1, h * f, z + tiltX * h * f, 6);
      node.rotation.x = tiltX; node.rotation.z = tiltZ;
    }
    // 竹叶：顶部三片斜出的扁椭球
    for (let j = 0; j < 3; j++) {
      const leaf = ball(g, C.bamboo[(i + j) % 3], .085, x + Math.cos(j * 2.1 + i) * .13, h * .82 + j * .07, z + Math.sin(j * 2.1 + i) * .13);
      leaf.scale.set(1.5, .42, .8);
      leaf.rotation.y = j * 2.1 + i;
      leaf.rotation.z = (j - 1) * .35;
    }
  });
}

/** 花圃：矮石围边的一方花畦，九朵不同颜色的花 */
function flowerBed(g: THREE.Group) {
  box(g, C.soil, .5, .06, .5, 0, .03, 0);
  for (const [w, d, x, z] of [[.56, .05, 0, .265], [.56, .05, 0, -.265], [.05, .46, .265, 0], [.05, .46, -.265, 0]]) {
    box(g, C.stoneLight, w, .09, d, x, .045, z);
  }
  const petals = [0xf08fa8, 0xf6d06b, 0xe8e3f2, 0xc98be0, 0xf29a5b];
  let i = 0;
  for (const z of [-.15, 0, .15]) for (const x of [-.15, 0, .15]) {
    cyl(g, 0x6fa057, .012, .014, .1, x, .11, z, 5);
    ball(g, petals[i % petals.length], .048, x, .18, z).scale.y = .72;
    i++;
  }
}

/** 石碑：龟趺方座 + 碑身 + 碑额，正面刻着深色碑文 */
function stele(g: THREE.Group) {
  box(g, C.stoneBase, .44, .08, .3, 0, .04, 0);
  box(g, C.stoneLight, .3, .5, .09, 0, .33, 0);
  box(g, 0x8d8877, .2, .34, .02, 0, .34, .052); // 碑文阴刻
  for (const y of [.26, .33, .4]) box(g, C.warm, .14, .016, .022, 0, y, .056);
  box(g, C.stoneDark, .38, .07, .15, 0, .615, 0);
  box(g, C.stone, .3, .05, .12, 0, .675, 0);
}

/** 石灯：石座 + 灯柱 + 暖光灯笼 + 四角石檐 */
function stoneLantern(g: THREE.Group) {
  cyl(g, C.stone, .11, .14, .07, 0, .035, 0, 8);
  cyl(g, C.stoneLight, .035, .05, .24, 0, .19, 0, 8);
  box(g, C.stoneDark, .24, .045, .24, 0, .335, 0);
  glow(g, C.warm, new THREE.BoxGeometry(.14, .15, .14), 0, .435, 0);
  for (const x of [-.085, .085]) for (const z of [-.085, .085]) box(g, C.stoneDark, .03, .17, .03, x, .435, z);
  const roof = mesh(g, new THREE.ConeGeometry(.22, .17, 4), C.stoneDark, 0, .595, 0);
  roof.rotation.y = Math.PI / 4;
  ball(g, C.stoneLight, .035, 0, .69, 0);
}

/** 假山：三块叠石成峰，顶上一抹青苔 */
function rockery(g: THREE.Group) {
  const big = ball(g, 0x8d8a82, .2, .02, .24, 0, 1);
  big.scale.set(1, 1.3, .9);
  big.rotation.y = .5;
  const mid = ball(g, 0x9c9890, .14, -.13, .13, .08, 1);
  mid.rotation.y = 1.1;
  const small = ball(g, 0x7f7c75, .11, .14, .11, -.07, 0);
  small.scale.set(1.1, .9, 1);
  const moss = ball(g, C.moss, .1, .02, .47, .0);
  moss.scale.set(1.2, .35, 1.1);
  ball(g, C.moss, .055, -.1, .25, .12).scale.y = .5;
}

/** 莲池：一汪碧水 + 石砌池沿 + 睡莲与花苞 */
function lotusPond(g: THREE.Group) {
  const rim = mesh(g, new THREE.RingGeometry(.25, .31, 16).rotateX(-Math.PI / 2), C.waterRim, 0, .025, 0);
  rim.receiveShadow = true;
  const water = cyl(g, C.water, .26, .26, .035, 0, .02, 0, 16);
  water.material.roughness = .22;
  for (const [x, z, r] of [[-.1, .06, .075], [.08, -.08, .062], [.05, .12, .05], [-.13, -.1, .045]]) {
    const pad = cyl(g, C.pad, r, r, .012, x, .045, z, 7);
    pad.receiveShadow = true;
  }
  ball(g, C.lotus, .045, .06, .085, -.05).scale.y = .8;
  ball(g, 0xf7e08a, .018, .06, .105, -.05);
  ball(g, C.lotus, .032, -.11, .075, .08).scale.y = .8;
}

const builders: Record<DecorationType, (g: THREE.Group) => void> = {
  spirit_pine: spiritPine,
  red_maple: redMaple,
  bamboo,
  flower_bed: flowerBed,
  stele,
  stone_lantern: stoneLantern,
  rockery,
  lotus_pond: lotusPond,
};

/** 兜底：未知装饰类型给一块小石，避免出现空对象 */
function pebble(g: THREE.Group) {
  ball(g, C.stone, .12, 0, .1, 0);
}

export function buildDecorationModel(type: DecorationType): THREE.Group {
  const g = new THREE.Group();
  (builders[type] ?? pebble)(g);
  return g;
}
