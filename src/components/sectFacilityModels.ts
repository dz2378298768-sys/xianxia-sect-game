import * as THREE from 'three';
import type { FacilityPlacement } from '@/types/space';

/**
 * 宗门设施的专属三维造型：每一种建筑都有自己的轮廓与标志物，
 * 不再让山门、讲经堂、藏经阁、后勤署共用同一套殿宇模型。
 * 只负责"长什么样"；落位、停用变暗、点击拾取仍由 SectThreeScene 统一处理。
 */

export type ModelKey = 'temple' | 'disciple' | 'house';
export type Models = Partial<Record<ModelKey, THREE.Object3D>>;

export interface FacilityKit {
  /** 占地两格（横向拉长）时为 true */
  long: boolean;
  models: Models;
  instance: (source: THREE.Object3D, height: number, width: number, depth: number, tint?: number) => THREE.Group;
}

const C = {
  stone: 0xa8a088, stoneDark: 0x8b8571, stoneLight: 0xcbc4ad, cream: 0xe7d8b6, plaster: 0xf0e7d2,
  red: 0xb24631, redDark: 0x8a3526, wood: 0x7d5a3a, woodDark: 0x4e3524, woodLight: 0xb08c5c,
  gold: 0xd9a441, jade: 0x3f8f5a, jadeDark: 0x2c6e46, teal: 0x2f6f6a, tealDark: 0x235450,
  slate: 0x4a5560, brown: 0x8a5a3c, brownDark: 0x6b432c, thatch: 0x9c7a4a, ochre: 0xc9993f,
  bronze: 0x8a6a3c, iron: 0x4b4f55, paper: 0xf2e2a0, cloth: 0xc75a3a,
  glowWarm: 0xffc46b, glowCyan: 0x7fe9e0, glowGreen: 0x9cf2a8, glowOrange: 0xff8a3c, glowPurple: 0xd6a4ff,
} as const;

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
function cyl(parent: THREE.Object3D, color: number, rTop: number, rBottom: number, h: number, x: number, y: number, z: number, seg = 10) {
  return mesh(parent, new THREE.CylinderGeometry(rTop, rBottom, h, seg), color, x, y, z);
}
function glow(parent: THREE.Object3D, color: number, geometry: THREE.BufferGeometry, x: number, y: number, z: number) {
  const obj = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color }));
  obj.position.set(x, y, z);
  parent.add(obj);
  return obj;
}
function glowBox(parent: THREE.Object3D, color: number, w: number, h: number, d: number, x: number, y: number, z: number) {
  return glow(parent, color, new THREE.BoxGeometry(w, h, d), x, y, z);
}
function glowBall(parent: THREE.Object3D, color: number, r: number, x: number, y: number, z: number) {
  return glow(parent, color, new THREE.SphereGeometry(r, 10, 8), x, y, z);
}

/** 硬山式双坡屋顶：两片斜屋面 + 金脊 + 翘起的脊端 */
function gableRoof(g: THREE.Object3D, color: number, w: number, d: number, baseY: number, rise: number, x = 0, trim: number = C.gold) {
  const half = d / 2, len = Math.hypot(half, rise), ang = Math.atan2(rise, half);
  for (const side of [-1, 1]) {
    const slope = box(g, color, w, .09, len, x, baseY + rise / 2, side * half / 2);
    slope.rotation.x = side * ang;
  }
  box(g, trim, w + .1, .1, .14, x, baseY + rise + .02, 0);
  for (const side of [-1, 1]) {
    const horn = box(g, trim, .2, .08, .1, x + side * (w / 2 + .03), baseY + rise + .08, 0);
    horn.rotation.z = side * .55;
  }
}

/** 四坡攒尖顶（可长方）：四棱锥 + 檐口 + 宝顶。w/d 为檐口宽深，h 为坡高 */
function hipRoof(g: THREE.Object3D, color: number, w: number, d: number, baseY: number, h: number, x = 0, z = 0, trim: number = C.gold) {
  // thetaStart=π/4：四个角落在对角线上，棱锥底边与网格平行；再按 w/d 拉伸成长方檐
  const cone = mesh(g, new THREE.ConeGeometry(Math.SQRT1_2, h, 4, 1, false, Math.PI / 4), color, x, baseY + h / 2, z);
  cone.scale.set(w * 1.06, 1, d * 1.06);
  box(g, color, w * 1.12, .06, d * 1.12, x, baseY + .01, z);
  return mesh(g, new THREE.SphereGeometry(.08, 8, 6), trim, x, baseY + h + .07, z);
}

function plinth(g: THREE.Object3D, w: number, color: number = C.stone, depth = 1.66) {
  box(g, color, w, .08, depth, 0, .04, 0);
}
function steps(g: THREE.Object3D, w: number, z: number, topY: number, count = 2) {
  for (let i = 0; i < count; i++) box(g, C.stoneLight, w - i * .18, .06, .2, 0, topY - .03 - i * .06, z + .09 + i * .17);
}
function pillar(g: THREE.Object3D, color: number, x: number, z: number, h: number, y = .08, s = .1) {
  return box(g, color, s, h, s, x, y + h / 2, z);
}

/* ───────────────────────── 中枢 ───────────────────────── */

/** 山门：三间四柱牌坊，中间高两侧低，可一眼认出是"门"而不是殿 */
function mountainGate(g: THREE.Group) {
  box(g, C.stone, 1.8, .1, 1.2, 0, .05, 0);
  steps(g, .9, .58, .1, 2);
  for (const x of [-.74, .74]) {
    pillar(g, C.red, x, 0, 1.28, .1, .12);
    box(g, C.stoneLight, .18, .14, .24, x, .16, .38); // 抱鼓石
  }
  for (const x of [-.28, .28]) pillar(g, C.red, x, 0, 1.72, .1, .12);
  box(g, C.redDark, 1.68, .1, .13, 0, 1.3, 0);
  box(g, C.gold, 1.74, .05, .15, 0, 1.38, 0);
  box(g, C.redDark, 1.06, .1, .13, 0, 1.66, 0);
  // 匾额
  box(g, C.woodDark, .56, .24, .06, 0, 1.5, .1);
  box(g, C.gold, .44, .15, .02, 0, 1.5, .14);
  gableRoof(g, C.jade, 1.16, .66, 1.74, .34);
  for (const x of [-.66, .66]) gableRoof(g, C.jade, .46, .58, 1.36, .24, x);
  // 檐下灯笼
  for (const x of [-.5, .5]) glowBall(g, C.glowWarm, .07, x, 1.18, .32);
}

/** 讲经堂：全宗最气派的绿瓦大殿（沿用精雕殿宇模型），前置香炉与幢幡 */
function lectureHall(g: THREE.Group, w: number, kit: FacilityKit) {
  plinth(g, w);
  steps(g, 1.5, .82, .08, 2);
  const hall = kit.models.temple
    ? kit.instance(kit.models.temple, 2.15, w - .12, 1.72)
    : fallbackHall(g, w);
  if (hall) { hall.position.y = .08; g.add(hall); }
  // 香炉
  for (const x of [-w / 2 + .32, w / 2 - .32]) {
    cyl(g, C.bronze, .12, .1, .2, x, .26, .56, 8);
    cyl(g, C.gold, .14, .14, .04, x, .38, .56, 8);
    glowBall(g, C.glowWarm, .045, x, .44, .56);
  }
  // 幢幡
  for (const x of [-w / 2 + .12, w / 2 - .12]) {
    cyl(g, C.woodDark, .025, .025, 1.5, x, .83, .64, 6);
    box(g, C.cloth, .03, .5, .18, x, 1.36, .54);
  }
}

function fallbackHall(g: THREE.Group, w: number) {
  const hall = new THREE.Group();
  box(hall, C.cream, w - .5, .95, 1.15, 0, .5, -.05);
  for (const x of [-w / 2 + .32, -w / 6, w / 6, w / 2 - .32]) pillar(hall, C.red, x, .5, .95, .05, .12);
  box(hall, C.woodDark, .56, .62, .06, 0, .42, .53);
  gableRoof(hall, C.jade, w - .1, 1.6, .98, .42);
  g.add(hall);
  return undefined;
}

/** 藏经阁：三层重檐楼阁，逐层收分，顶立宝顶 */
function secretLibrary(g: THREE.Group, w: number) {
  plinth(g, w);
  steps(g, 1.2, .82, .08, 2);
  // 一层
  box(g, C.plaster, 2.5, .86, 1.16, 0, .51, -.02);
  for (const x of [-1.2, -0.42, 0.42, 1.2]) pillar(g, C.red, x, .54, .86, .08, .11);
  box(g, C.woodDark, .58, .58, .06, 0, .42, .58);
  box(g, C.gold, .42, .16, .02, 0, .86, .58);
  hipRoof(g, C.teal, 2.95, 1.5, .95, .3);
  // 二层
  box(g, C.plaster, 1.86, .68, .92, 0, 1.44, -.02);
  for (const x of [-.86, 0, .86]) pillar(g, C.red, x, .44, .68, 1.1, .1);
  box(g, C.woodDark, .42, .4, .05, 0, 1.42, .45);
  hipRoof(g, C.teal, 2.3, 1.3, 1.8, .28);
  // 三层
  box(g, C.plaster, 1.24, .58, .74, 0, 2.25, -.02);
  for (const x of [-.54, .54]) pillar(g, C.red, x, .34, .58, 1.96, .09);
  hipRoof(g, C.teal, 1.66, 1.06, 2.56, .34);
  // 宝顶与相轮
  cyl(g, C.gold, .035, .055, .36, 0, 3.08, 0, 8);
  glowBall(g, C.gold, .09, 0, 3.28, 0);
  for (const x of [-1.05, 1.05]) glowBall(g, C.glowWarm, .06, x, .78, .56);
}

/** 通天塔：八角六级密檐高塔，全宗最高点 */
function skyscraperTower(g: THREE.Group) {
  box(g, C.stoneLight, 1.7, .1, 1.7, 0, .05, 0);
  for (let i = 0; i < 6; i++) {
    const r = .68 - i * .085;
    const base = .1 + i * .46;
    cyl(g, i % 2 ? C.teal : C.jadeDark, r, r * 1.06, .38, 0, base + .19, 0, 8);
    cyl(g, C.gold, r + .08, r + .08, .05, 0, base + .39, 0, 8);
    // 每层窗口灵光
    glowBox(g, C.glowCyan, .12, .14, .04, 0, base + .2, r + .01);
  }
  const top = .1 + 6 * .46;
  cyl(g, C.gold, .05, .22, .5, 0, top + .2, 0, 8);
  glowBall(g, C.glowCyan, .11, 0, top + .5, 0);
}

/** 后勤署：木构仓房，门前堆着货箱、木桶与麻袋 */
function logisticsHall(g: THREE.Group) {
  plinth(g, 1.8);
  box(g, C.woodLight, 1.46, .8, 1.04, -.02, .48, -.06);
  for (const x of [-.72, -.26, .26, .7]) box(g, C.woodDark, .08, .82, .08, x, .49, .48);
  // 双扇大门
  box(g, C.woodDark, .54, .58, .06, -.02, .44, .49);
  box(g, C.gold, .56, .05, .07, -.02, .62, .5);
  box(g, C.gold, .56, .05, .07, -.02, .28, .5);
  gableRoof(g, C.brown, 1.84, 1.34, .88, .36, -.02);
  // 货箱：下二上一
  box(g, C.ochre, .26, .24, .26, -.56, .2, .6);
  box(g, C.ochre, .24, .22, .24, -.3, .19, .62);
  box(g, C.ochre, .24, .22, .24, -.44, .43, .61);
  for (const [x, y] of [[-.56, .2], [-.3, .19], [-.44, .43]] as const) box(g, C.woodDark, .05, .25, .27, x, y, .6);
  // 木桶与麻袋
  cyl(g, C.wood, .11, .12, .24, .5, .2, .62, 8);
  cyl(g, C.iron, .12, .12, .03, .5, .28, .62, 8);
  const sack = mesh(g, new THREE.SphereGeometry(.13, 8, 6), 0xd9c79a, .68, .21, .56);
  sack.scale.set(1, .8, 1.1);
}

/* ───────────────────────── 居修 ───────────────────────── */

/** 演武场：没有屋顶的石砌演武台，兵器架、木人桩与旌旗 */
function trainingGround(g: THREE.Group) {
  box(g, C.stoneLight, 3.56, .08, 1.58, 0, .04, 0);
  box(g, C.stone, 3.1, .03, 1.16, 0, .095, 0);
  // 兵器架
  for (const side of [-1, 1]) {
    const x = side * 1.32;
    pillar(g, C.woodDark, x - .22, -.46, .72, .1, .06);
    pillar(g, C.woodDark, x + .22, -.46, .72, .1, .06);
    box(g, C.wood, .56, .06, .08, x, .74, -.46);
    for (let i = 0; i < 4; i++) {
      const px = x - .18 + i * .12;
      cyl(g, C.woodLight, .018, .018, .86, px, .56, -.42, 5);
      box(g, C.iron, .05, .12, .03, px, 1.04, -.42);
    }
  }
  // 木人桩
  for (const x of [-.38, .38]) {
    cyl(g, C.wood, .06, .07, .72, x, .46, .32, 8);
    box(g, C.woodLight, .54, .06, .07, x, .64, .32);
    mesh(g, new THREE.SphereGeometry(.1, 8, 6), C.thatch, x, .86, .32);
  }
  // 四角旌旗
  for (const x of [-1.62, 1.62]) for (const z of [-.58, .58]) {
    cyl(g, C.woodDark, .025, .03, 1.15, x, .65, z, 6);
    box(g, C.cloth, .03, .4, .22, x, .98, z + .12);
  }
}

/** 外门居所：两间并排的茅草顶小屋 */
function outerResidence(g: THREE.Group) {
  for (const x of [-.95, .95]) {
    box(g, C.stone, 1.6, .06, 1.4, x, .03, 0);
    box(g, C.cream, 1.24, .62, .94, x, .38, 0);
    box(g, C.woodDark, .28, .42, .05, x, .31, .48);
    box(g, C.woodDark, .3, .06, .06, x, .56, .48);
    box(g, C.wood, .2, .16, .04, x - .42, .44, .48);
    gableRoof(g, C.thatch, 1.56, 1.24, .7, .32, x, C.woodDark);
    // 屋旁柴垛
    cyl(g, C.woodLight, .05, .05, .34, x + .62, .16, .42, 6).rotation.x = Math.PI / 2;
    cyl(g, C.woodLight, .05, .05, .34, x + .62, .24, .42, 6).rotation.x = Math.PI / 2;
  }
}

/** 内门居所：青瓦二层小楼（沿用木构楼阁模型），门前立灯柱 */
function innerResidence(g: THREE.Group, w: number, kit: FacilityKit) {
  plinth(g, w);
  steps(g, 1.1, .82, .08, 2);
  if (kit.models.house) {
    const house = kit.instance(kit.models.house, 1.95, w - .16, 1.72);
    house.position.y = .08;
    g.add(house);
  } else {
    box(g, C.cream, 2.6, 1.15, 1.1, 0, .68, -.05);
    box(g, C.woodDark, .5, .6, .06, 0, .46, .52);
    gableRoof(g, C.slate, 3.1, 1.5, 1.25, .4);
  }
  for (const x of [-w / 2 + .14, w / 2 - .14]) {
    cyl(g, C.woodDark, .03, .035, .78, x, .47, .64, 6);
    glowBall(g, C.glowWarm, .075, x, .92, .64);
  }
}

/** 真传居所：重檐青瓦的华美楼阁，带朱栏回廊与暖灯 */
function coreResidence(g: THREE.Group, w: number) {
  plinth(g, w);
  steps(g, 1.3, .82, .08, 2);
  // 一层与回廊
  box(g, C.plaster, 2.5, .72, 1.06, 0, .46, 0);
  for (const x of [-1.18, -.6, 0, .6, 1.18]) pillar(g, C.red, x, .52, .74, .08, .09);
  box(g, C.red, 2.62, .06, .06, 0, .88, .56);
  box(g, C.red, 2.62, .05, .05, 0, .76, .56);
  box(g, C.woodDark, .56, .52, .05, 0, .42, .53);
  box(g, C.gold, .38, .12, .02, 0, .72, .54);
  // 下层腰檐
  hipRoof(g, C.teal, 2.9, 1.5, .86, .2);
  // 二层
  box(g, C.plaster, 1.78, .58, .88, 0, 1.36, -.04);
  for (const x of [-.78, 0, .78]) pillar(g, C.red, x, .4, .6, 1.1, .08);
  box(g, C.woodDark, .4, .34, .05, 0, 1.36, .42);
  // 上层大屋顶
  hipRoof(g, C.teal, 2.36, 1.3, 1.68, .44);
  cyl(g, C.gold, .03, .05, .2, 0, 2.18, 0, 8);
  glowBall(g, C.gold, .085, 0, 2.3, 0);
  // 檐下暖灯
  for (const x of [-1.05, 1.05]) glowBall(g, C.glowWarm, .07, x, .8, .6);
  // 院中灵泉小池
  cyl(g, C.stoneLight, .2, .22, .08, -w / 2 + .32, .12, .58, 10);
  cyl(g, 0x5fb7c9, .16, .16, .02, -w / 2 + .32, .165, .58, 10);
}

/** 洞府：山石洞开的秘府，石阶、木门与灵光石灯 */
function caveMansion(g: THREE.Group) {
  box(g, C.stone, 1.7, .08, 1.5, 0, .04, 0);
  const rock1 = mesh(g, new THREE.DodecahedronGeometry(.64, 0), 0x7d8578, 0, .44, -.08);
  rock1.scale.set(1.05, 1, .95);
  const rock2 = mesh(g, new THREE.DodecahedronGeometry(.42, 0), 0x8b9384, -.48, .3, .16);
  rock2.scale.set(1, 1.1, .9);
  const rock3 = mesh(g, new THREE.DodecahedronGeometry(.36, 0), 0x747c70, .48, .26, .1);
  // 洞口石框与木门
  box(g, 0x161412, .4, .5, .08, 0, .32, .52);
  box(g, C.woodDark, .32, .42, .05, 0, .3, .56);
  for (const x of [-.24, .24]) box(g, C.stoneLight, .08, .56, .12, x, .34, .56);
  box(g, C.stoneLight, .58, .08, .14, 0, .64, .56);
  steps(g, .7, .66, .08, 2);
  // 灵光石灯
  cyl(g, C.stoneDark, .04, .05, .3, .56, .23, .56, 6);
  glowBall(g, C.glowCyan, .075, .56, .42, .56);
  glowBall(g, C.glowCyan, .05, -.56, .24, .58);
}

/* ───────────────────────── 生产 ───────────────────────── */

/** 杂役堂：长排灰瓦杂役房，带偏厦、水井与晾晒架 */
function servantHall(g: THREE.Group, w: number) {
  plinth(g, w);
  box(g, C.plaster, 2.46, .72, 1.02, -.46, .45, -.08);
  for (const x of [-1.64, -1.2, -.76, -.32, .12, .56]) pillar(g, C.woodDark, x, .46, .72, .08, .08);
  box(g, C.woodDark, .5, .5, .06, -.46, .4, .46);
  box(g, C.wood, .16, .18, .04, -.06, .5, .46);
  box(g, C.wood, .16, .18, .04, -.86, .5, .46);
  gableRoof(g, C.slate, 2.9, 1.42, .82, .34, -.46, C.woodDark);
  // 偏厦
  box(g, C.plaster, .9, .52, .88, 1.36, .36, -.12);
  gableRoof(g, C.slate, 1.08, 1.16, .62, .24, 1.36, C.woodDark);
  // 水井
  cyl(g, C.stoneLight, .2, .22, .2, -1.42, .18, .56, 10);
  cyl(g, 0x2f5a66, .14, .14, .02, -1.42, .285, .56, 10);
  for (const x of [-1.58, -1.26]) cyl(g, C.woodDark, .03, .03, .56, x, .56, .56, 6);
  gableRoof(g, C.thatch, .5, .36, .84, .14, -1.42, C.woodDark);
}

/** 灵田：垄沟整齐的灵谷田，前有引水渠，田中立着稻草人 */
function spiritFarm(g: THREE.Group, w: number) {
  box(g, 0x77583e, w, .07, 1.66, 0, .04, 0);
  for (let i = 0; i < 6; i++) {
    box(g, i % 2 ? 0x709644 : 0x9ca74d, w - .24, .13, .16, 0, .13, -.64 + i * .25);
  }
  for (const z of [-.78, .78]) box(g, 0xbaa274, w, .08, .08, 0, .18, z);
  box(g, 0x5fb7c9, w - .2, .03, .07, 0, .085, .69); // 引水渠
  // 稻草人
  cyl(g, C.woodDark, .025, .03, .86, -w / 2 + .34, .47, .58, 6);
  box(g, C.woodDark, .46, .05, .05, -w / 2 + .34, .72, .58);
  box(g, C.cloth, .2, .26, .12, -w / 2 + .34, .62, .58);
  mesh(g, new THREE.SphereGeometry(.09, 8, 6), C.thatch, -w / 2 + .34, .88, .58);
}

/** 药园：木栅围起的药圃，成畦的圆丛灵草与紫花 */
function herbGarden(g: THREE.Group, w: number) {
  box(g, 0x6b4f38, w, .07, 1.6, 0, .04, 0);
  const tones = [0x4f9a5a, 0x7fbf6a, 0x5aa86a, 0xb06fb0];
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 8; col++) {
      const x = -1.48 + col * .42, z = -.5 + row * .34;
      const bush = mesh(g, new THREE.SphereGeometry(.105 + ((row + col) % 2) * .02, 8, 6), tones[(row * 2 + col) % tones.length], x, .16, z);
      bush.scale.y = .8;
    }
  }
  // 木栅
  for (const z of [-.8, .8]) {
    box(g, C.wood, w, .05, .05, 0, .2, z);
    box(g, C.wood, w, .04, .04, 0, .1, z);
  }
  for (let i = 0; i <= 8; i++) {
    const x = -w / 2 + .06 + i * (w - .12) / 8;
    box(g, C.woodDark, .06, .3, .06, x, .18, -.8);
    box(g, C.woodDark, .06, .3, .06, x, .18, .8);
  }
  for (const x of [-w / 2 + .06, w / 2 - .06]) for (const z of [-.4, 0, .4]) box(g, C.woodDark, .06, .3, .06, x, .18, z);
  // 晾药架
  for (const x of [-.2, .2]) cyl(g, C.woodDark, .025, .03, .62, x, .39, -.56, 6);
  box(g, C.wood, .5, .04, .04, 0, .68, -.56);
  for (const x of [-.12, 0, .12]) box(g, 0xd9b45a, .07, .2, .03, x, .56, -.56);
}

/** 灵脉矿洞：矿石堆旁的矿洞口，木撑、矿车与铁轨俱全 */
function spiritMine(g: THREE.Group) {
  plinth(g, 1.8, C.stoneDark);
  for (let i = 0; i < 7; i++) {
    const ore = mesh(g, new THREE.DodecahedronGeometry(.25 + i * .03, 0), i % 2 ? 0x496667 : 0x788684, Math.cos(i) * .44, .3, Math.sin(i) * .42 - .12);
    ore.scale.y = 1.45;
  }
  // 矿洞口木撑
  for (const x of [-.4, .4]) box(g, C.woodDark, .12, .66, .14, x, .41, .5);
  box(g, C.woodDark, .98, .12, .16, 0, .8, .5);
  box(g, C.wood, .84, .08, .12, 0, .86, .5);
  box(g, 0x141312, .62, .56, .06, 0, .38, .49);
  // 铁轨与矿车
  for (const x of [-.14, .14]) box(g, C.iron, .04, .03, .62, x, .105, .54);
  box(g, 0x3d4a4f, .34, .18, .26, 0, .25, .72);
  box(g, C.iron, .38, .04, .3, 0, .35, .72);
  for (const x of [-.14, .14]) for (const z of [.64, .8]) cyl(g, 0x2a2a2a, .055, .055, .04, x, .16, z, 8).rotation.z = Math.PI / 2;
  box(g, 0x8fd6c8, .1, .07, .1, 0, .38, .72);
}

/** 灵材作坊：敞棚木作场，堆着原木、木板与工作台 */
function materialWorkshop(g: THREE.Group, w: number) {
  plinth(g, w, C.stone);
  for (const x of [-1.55, -.45, .35]) for (const z of [-.56, .56]) pillar(g, C.woodDark, x, z, 1.02, .08, .1);
  box(g, C.woodLight, 2.2, .56, .08, -.6, .38, -.6);
  gableRoof(g, C.brown, 2.7, 1.4, 1.1, .32, -.55, C.woodDark);
  // 工作台
  box(g, C.wood, 1.1, .1, .5, -.6, .54, .12);
  for (const x of [-1.08, -.12]) for (const z of [-.08, .32]) box(g, C.woodDark, .07, .46, .07, x, .31, z);
  box(g, C.iron, .34, .05, .1, -.8, .62, .12); // 刨子/锯
  // 原木堆
  const log = (x: number, y: number, z: number) => {
    const l = cyl(g, C.wood, .105, .105, .86, x, y, z, 8);
    l.rotation.z = Math.PI / 2;
    return l;
  };
  log(1.02, .2, .18); log(1.02, .2, .42); log(1.02, .2, .66);
  log(1.02, .38, .3); log(1.02, .38, .54);
  // 木料架
  box(g, C.woodLight, .7, .06, .2, 1.1, .62, -.4);
  box(g, C.woodLight, .66, .06, .18, 1.12, .69, -.4);
}

/* ───────────────────────── 工坊 ───────────────────────── */

/** 丹房：八角丹阁旁立着三足丹炉，炉顶灵火与丹烟袅袅 */
function pillHall(g: THREE.Group, w: number) {
  plinth(g, w);
  // 丹阁
  cyl(g, C.cream, .8, .86, .8, -.62, .48, -.05, 8);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    pillar(g, C.red, -.62 + Math.cos(a) * .84, -.05 + Math.sin(a) * .84, .8, .08, .08);
  }
  box(g, C.woodDark, .44, .52, .06, -.62, .42, .8);
  box(g, C.gold, .3, .12, .02, -.62, .74, .84);
  const roof = mesh(g, new THREE.ConeGeometry(1.28, .6, 8), C.slate, -.62, 1.16, -.05);
  roof.rotation.y = Math.PI / 8;
  glowBall(g, C.gold, .09, -.62, 1.5, -.05);
  // 丹炉
  const fx = .86;
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + Math.PI / 2;
    cyl(g, C.bronze, .055, .07, .22, fx + Math.cos(a) * .22, .17, .06 + Math.sin(a) * .22, 6);
  }
  cyl(g, C.bronze, .3, .34, .34, fx, .43, .06, 12);
  cyl(g, C.gold, .36, .36, .05, fx, .61, .06, 12);
  mesh(g, new THREE.ConeGeometry(.24, .2, 10), C.bronze, fx, .72, .06);
  glowBall(g, C.glowGreen, .1, fx, .84, .06);
  const smoke1 = glow(g, C.glowGreen, new THREE.SphereGeometry(.07, 8, 6), fx, .98, .06);
  (smoke1.material as THREE.MeshBasicMaterial).transparent = true;
  (smoke1.material as THREE.MeshBasicMaterial).opacity = .55;
  const smoke2 = glow(g, C.glowGreen, new THREE.SphereGeometry(.05, 8, 6), fx + .05, 1.1, .04);
  (smoke2.material as THREE.MeshBasicMaterial).transparent = true;
  (smoke2.material as THREE.MeshBasicMaterial).opacity = .38;
  // 丹瓶架
  box(g, C.wood, .5, .05, .22, 1.44, .42, .52);
  for (const x of [1.26, 1.4, 1.54]) cyl(g, iColor(x), .045, .055, .14, x, .52, .52, 8);
}
function iColor(x: number) { return x < 1.33 ? 0x6fb8c9 : x < 1.47 ? 0xd98b4a : 0xb06fb0; }

/** 炼器阁：石砌锻坊，高烟囱冒着火光，炉口透出橙红，门前置铁砧 */
function forgeHall(g: THREE.Group, w: number) {
  plinth(g, w, C.stoneDark);
  box(g, C.stone, 2.1, .82, 1.08, -.6, .49, -.06);
  for (const x of [-1.62, -1.08, -.54, 0, .36]) box(g, C.woodDark, .1, .84, .1, x, .5, .47);
  gableRoof(g, C.brownDark, 2.56, 1.36, .9, .32, -.58, C.gold);
  // 高烟囱
  cyl(g, C.stoneDark, .16, .2, 1.5, -1.05, 1.62, -.36, 8);
  cyl(g, C.iron, .2, .2, .08, -1.05, 2.38, -.36, 8);
  glowBall(g, C.glowOrange, .07, -1.05, 2.46, -.36);
  // 锻炉
  box(g, C.stoneDark, .74, .66, .62, .92, .41, .08);
  box(g, C.stone, .84, .1, .72, .92, .77, .08);
  glowBox(g, C.glowOrange, .32, .24, .04, .92, .36, .4);
  glowBox(g, C.glowWarm, .16, .12, .03, .92, .34, .42);
  // 铁砧
  box(g, C.woodDark, .22, .26, .22, 1.5, .21, .52);
  box(g, C.iron, .36, .1, .16, 1.5, .39, .52);
  box(g, C.iron, .16, .06, .1, 1.5, .47, .52);
}

/** 符箓堂：檐下与晾符架上挂满明黄符纸的朱柱小堂 */
function talismanHall(g: THREE.Group, w: number) {
  plinth(g, w);
  box(g, C.plaster, 1.72, .86, 1.12, -.78, .51, -.06);
  for (const x of [-1.6, -1.16, -.72, -.28, .06]) pillar(g, C.red, x, .5, .86, .08, .1);
  box(g, C.woodDark, .46, .56, .06, -.78, .44, .52);
  gableRoof(g, C.teal, 2.14, 1.46, .94, .36, -.78);
  // 檐下符幡
  for (const x of [-1.42, -1.0, -.56, -.14]) {
    box(g, C.paper, .11, .44, .03, x, .68, .66);
    box(g, C.cloth, .07, .07, .02, x, .74, .68);
    box(g, C.woodDark, .14, .04, .05, x, .92, .66);
  }
  // 晾符架
  for (const x of [.5, 1.58]) {
    cyl(g, C.woodDark, .03, .035, .84, x, .5, .3, 6);
    cyl(g, C.woodDark, .03, .035, .84, x, .5, -.34, 6);
  }
  box(g, C.wood, 1.22, .05, .05, 1.04, .92, .3);
  box(g, C.wood, 1.22, .05, .05, 1.04, .92, -.34);
  for (let i = 0; i < 6; i++) {
    const x = .56 + i * .19;
    box(g, C.paper, .1, .4, .025, x, .7, .3);
    box(g, C.cloth, .06, .07, .02, x, .76, .32);
  }
}

/** 灵兽苑：木栏围起的灵兽圈，内有兽棚、水池与两只灵兽 */
function spiritBeastGarden(g: THREE.Group, w: number) {
  box(g, 0xa9b878, w, .06, 1.56, 0, .03, 0);
  // 围栏
  for (const z of [-.72, .72]) {
    box(g, C.wood, w, .05, .05, 0, .3, z);
    box(g, C.wood, w, .05, .05, 0, .18, z);
    for (let i = 0; i <= 10; i++) box(g, C.woodDark, .07, .36, .07, -w / 2 + .05 + i * (w - .1) / 10, .18, z);
  }
  for (const x of [-w / 2 + .05, w / 2 - .05]) {
    box(g, C.wood, .05, .05, 1.44, x, .3, 0);
    box(g, C.wood, .05, .05, 1.44, x, .18, 0);
    for (const z of [-.36, 0, .36]) box(g, C.woodDark, .07, .36, .07, x, .18, z);
  }
  // 水池
  cyl(g, C.stoneLight, .4, .42, .06, -1.12, .075, .02, 12);
  cyl(g, 0x5fb7c9, .34, .34, .02, -1.12, .11, .02, 12);
  // 兽棚
  const sx = 1.05;
  for (const x of [sx - .46, sx + .46]) for (const z of [-.42, .38]) pillar(g, C.woodDark, x, z, .58, .06, .07);
  box(g, C.thatch, 1.2, .1, .9, sx, .64, -.02);
  gableRoof(g, C.thatch, 1.3, .98, .68, .24, sx, C.woodDark);
  // 灵兽：一白一赤
  const beast = (x: number, z: number, color: number, s = 1) => {
    const body = mesh(g, new THREE.SphereGeometry(.16 * s, 10, 8), color, x, .21 * s + .04, z);
    body.scale.set(1.35, .9, .95);
    mesh(g, new THREE.SphereGeometry(.11 * s, 8, 6), color, x + .19 * s, .3 * s + .04, z);
    for (const side of [-1, 1]) {
      const ear = mesh(g, new THREE.ConeGeometry(.04 * s, .11 * s, 5), color, x + .18 * s, .41 * s + .04, z + side * .06 * s);
      ear.rotation.x = side * .3;
    }
    for (const dx of [-.1, .1]) for (const dz of [-.06, .06]) cyl(g, C.woodDark, .03 * s, .03 * s, .1 * s, x + dx * s, .05, z + dz * s, 5);
  };
  beast(-.42, .26, 0xf2ead8);
  beast(.12, -.24, 0xd98b4a, .85);
}

/* ───────────────────────── 守山 ───────────────────────── */

/** 护山阵坛：八角石坛上立着阵碑，四角阵柱与地面阵纹泛着青辉 */
function arrayHall(g: THREE.Group) {
  cyl(g, C.stone, .84, .88, .12, 0, .06, 0, 8);
  cyl(g, C.stoneLight, .58, .62, .12, 0, .18, 0, 8);
  steps(g, .7, .82, .12, 2);
  // 阵碑
  box(g, C.stoneDark, .24, .86, .16, 0, .67, 0);
  box(g, C.stoneLight, .3, .1, .22, 0, 1.13, 0);
  glowBox(g, C.glowCyan, .08, .48, .02, 0, .68, .09);
  // 四角阵柱
  for (const x of [-.56, .56]) for (const z of [-.56, .56]) {
    cyl(g, C.stone, .06, .08, .46, x, .41, z, 6);
    glowBall(g, C.glowCyan, .075, x, .7, z);
  }
  // 地面阵纹
  const ring = glow(g, C.glowCyan, new THREE.TorusGeometry(.64, .022, 6, 28), 0, .13, 0);
  ring.rotation.x = -Math.PI / 2;
  const inner = glow(g, C.glowCyan, new THREE.TorusGeometry(.34, .016, 6, 24), 0, .245, 0);
  inner.rotation.x = -Math.PI / 2;
}

/** 英灵祠：素白小祠配青瓦、朱门与两盏长明灯，英灵在祠顶盘旋 */
function enshrinementHall(g: THREE.Group) {
  plinth(g, 1.8, C.stone, 1.5);
  steps(g, .8, .74, .08, 2);
  box(g, C.plaster, 1.08, .8, .86, 0, .5, -.12);
  for (const x of [-.54, .54]) pillar(g, C.red, x, .3, .8, .08, .09);
  box(g, C.redDark, .44, .58, .06, 0, .43, .32);
  box(g, C.gold, .48, .05, .07, 0, .68, .33);
  box(g, C.gold, .05, .58, .07, 0, .43, .33);
  gableRoof(g, C.tealDark, 1.56, 1.16, .9, .34);
  box(g, C.gold, .42, .16, .04, 0, .84, .46);
  // 长明灯
  for (const x of [-.74, .74]) {
    cyl(g, C.woodDark, .035, .04, .8, x, .48, .54, 6);
    glowBox(g, C.glowWarm, .13, .15, .13, x, .92, .54);
    box(g, C.woodDark, .19, .04, .19, x, 1.01, .54);
  }
  // 香炉
  cyl(g, C.bronze, .12, .09, .16, 0, .16, .62, 8);
  glowBall(g, C.glowWarm, .04, 0, .26, .62);
}

/** 兜底造型：未知类型时给一座小殿，避免出现空白地块 */
function genericHall(g: THREE.Group, w: number, color: number) {
  plinth(g, w);
  box(g, C.cream, w - .5, .86, 1.05, 0, .5, -.05);
  box(g, C.woodDark, .46, .56, .06, 0, .42, .48);
  gableRoof(g, color, w - .2, 1.4, .94, .36);
}

/* ───────────────────────── 机制型建筑（观星台 / 百草庐 / 招贤馆）───────────────────────── */

/** 观星台：青石高台四角立星灯，中央浑天仪三层铜环托一颗灵光星核 */
function observatory(g: THREE.Group) {
  box(g, C.stone, 1.72, .12, 1.72, 0, .06, 0);
  box(g, C.stoneLight, 1.34, .12, 1.34, 0, .17, 0);
  steps(g, .9, .78, .12, 2);
  // 四象星灯
  for (const [x, z] of [[-.56, -.52], [.56, -.52], [-.56, .52], [.56, .52]] as const) {
    cyl(g, C.teal, .065, .09, .78, x, .62, z, 8);
    cyl(g, C.gold, .09, .09, .04, x, 1.02, z, 8);
    glowBall(g, C.glowCyan, .055, x, 1.08, z);
  }
  // 浑天仪底座与轴
  cyl(g, C.bronze, .28, .4, .18, 0, .32, 0, 12);
  cyl(g, C.gold, .05, .075, .5, 0, .66, 0, 8);
  // 三层铜环：子午环 / 赤道环 / 黄道环
  const meridian = mesh(g, new THREE.TorusGeometry(.46, .034, 8, 30), C.gold, 0, 1.2, 0);
  meridian.rotation.x = Math.PI / 2.6;
  const equator = mesh(g, new THREE.TorusGeometry(.38, .03, 8, 26), C.bronze, 0, 1.2, 0);
  equator.rotation.x = 0.35;
  equator.rotation.y = Math.PI / 2.2;
  const ecliptic = mesh(g, new THREE.TorusGeometry(.3, .026, 8, 22), C.teal, 0, 1.2, 0);
  ecliptic.rotation.x = Math.PI / 2;
  // 星核
  glowBall(g, C.glowCyan, .11, 0, 1.24, 0);
  glowBall(g, C.glowWarm, .04, .38, 1.52, .1);
}

/** 百草庐：茅屋一间，右侧晾药架、檐下药罐、门前药圃三垄 */
function herbCottage(g: THREE.Group, w: number) {
  plinth(g, w);
  steps(g, 1.1, .78, .08, 2);
  // 茅屋主体（居中偏左后）
  box(g, C.cream, 1.86, .78, 1.0, -.42, .47, -.14);
  for (const x of [-1.26, -.42, .42]) box(g, C.woodDark, .1, .8, .1, x, .48, .37);
  box(g, C.woodDark, .46, .56, .06, -.42, .42, .4);
  box(g, C.gold, .5, .05, .07, -.42, .68, .41);
  gableRoof(g, C.thatch, 2.24, 1.46, .9, .46, -.42, C.woodLight);
  // 右侧晾药架：双排木杆 + 摊开的药匾
  for (const x of [1.02, 1.62]) {
    cyl(g, C.woodDark, .04, .05, 1.02, x, .55, -.32, 6);
    cyl(g, C.woodDark, .04, .05, 1.02, x, .54, .32, 6);
  }
  box(g, C.woodLight, .74, .05, .08, 1.32, .96, -.32);
  box(g, C.woodLight, .74, .05, .08, 1.32, .96, .32);
  for (const [x, z, c] of [[1.14, -.18, C.ochre], [1.32, -.18, C.jade], [1.5, -.18, C.ochre], [1.22, .18, C.jade], [1.44, .18, C.ochre]] as const) {
    cyl(g, C.brown, .085, .095, .09, x, .87, z, 7);
    glowBall(g, c === C.jade ? C.glowGreen : C.glowWarm, .035, x, .93, z);
  }
  // 檐下药罐
  cyl(g, C.bronze, .13, .16, .3, .42, .23, .58, 9);
  glowBall(g, C.glowGreen, .05, .42, .44, .58);
  // 门前药圃三垄
  for (const x of [.44, .78, 1.12]) {
    box(g, C.brown, .28, .07, .34, x, .1, .78);
    for (const dz of [-.09, .09]) cyl(g, C.jade, .05, .07, .16, x, .21, .78 + dz, 6);
  }
  // 葫芦挂饰
  cyl(g, C.ochre, .07, .09, .07, 0, .22, .86, 8);
  glowBall(g, C.glowWarm, .055, 0, .32, .86);
}

/** 招贤馆：门前立榜文木牌，两侧招贤幡高挑，檐下悬灯、门前设案几 */
function recruitHall(g: THREE.Group) {
  plinth(g, 1.8);
  steps(g, 1.2, .8, .08, 2);
  box(g, C.plaster, 1.34, .82, .96, 0, .49, -.12);
  for (const x of [-.6, -.2, .2, .6]) pillar(g, C.red, x, .34, .82, .08, .09);
  // 榜文木牌
  box(g, C.woodDark, .58, .56, .05, 0, .46, .4);
  box(g, C.paper, .5, .46, .02, 0, .46, .43);
  for (let i = 0; i < 3; i++) box(g, C.woodLight, .3 - i * .06, .025, .01, 0, .62 - i * .12, .45);
  box(g, C.red, .1, .1, .02, 0, .68, .45);
  hipRoof(g, C.teal, 1.56, 1.24, .92, .32);
  // 招贤幡与檐灯
  for (const x of [-.72, .72]) {
    cyl(g, C.woodDark, .03, .035, 1.5, x, .8, .4, 6);
    box(g, C.cloth, .16, .44, .03, x, 1.22, .45);
    box(g, C.gold, .18, .04, .04, x, 1.46, .45);
    glowBall(g, C.glowWarm, .06, x, 1.6, .4);
  }
  // 门前案几与卷轴
  box(g, C.wood, .52, .06, .22, 0, .4, .68);
  box(g, C.woodDark, .06, .36, .06, -.2, .22, .68);
  box(g, C.woodDark, .06, .36, .06, .2, .22, .68);
  cyl(g, C.paper, .045, .045, .26, -.08, .47, .68, 8);
  cyl(g, C.red, .045, .045, .05, .08, .45, .68, 8);
}

export function buildFacilityModel(p: FacilityPlacement, kit: FacilityKit): THREE.Group {
  const g = new THREE.Group();
  const w = kit.long ? 3.65 : 1.8;
  switch (p.blueprintId) {
    case 'mountain_gate': mountainGate(g); break;
    case 'lecture_hall': lectureHall(g, w, kit); break;
    case 'secret_library': secretLibrary(g, w); break;
    case 'skyscraper_tower': skyscraperTower(g); break;
    case 'logistics_hall': logisticsHall(g); break;
    case 'training_ground': trainingGround(g); break;
    case 'outer_residence': outerResidence(g); break;
    case 'inner_residence': innerResidence(g, w, kit); break;
    case 'core_residence': coreResidence(g, w); break;
    case 'cave_mansion': caveMansion(g); break;
    case 'servant_hall': servantHall(g, w); break;
    case 'spirit_farm': spiritFarm(g, w); break;
    case 'herb_garden': herbGarden(g, w); break;
    case 'spirit_mine': spiritMine(g); break;
    case 'material_workshop': materialWorkshop(g, w); break;
    case 'pill_hall': pillHall(g, w); break;
    case 'forge_hall': forgeHall(g, w); break;
    case 'talisman_hall': talismanHall(g, w); break;
    case 'spirit_beast_garden': spiritBeastGarden(g, w); break;
    case 'array_hall': arrayHall(g); break;
    case 'enshrinement_hall': enshrinementHall(g); break;
    case 'observatory': observatory(g); break;
    case 'herb_cottage': herbCottage(g, w); break;
    case 'recruit_hall': recruitHall(g); break;
    default: genericHall(g, w, C.jade); break;
  }
  return g;
}
