import * as THREE from 'three';
import { WALKER_DIMENSIONS, WALKER_HIP_HEIGHT, type WalkerPose } from '@/domain/walkCycle';

/**
 * 沙盘上闲逛弟子的分件人偶（高约 0.64 世界单位，与旧静态 GLB 同高）。
 * 原 GLB 是整块无骨骼网格，做不出迈步；这里换成髋-膝-踝、肩-肘都能转的小人，
 * 步态角度由 domain/walkCycle.ts 给出，本文件只把角度挂到关节上。
 * 朝向 +Z（脚尖与脸的朝向一致），与场景里的 yaw 约定一致。
 */
export interface WalkerRig {
  root: THREE.Group;
  apply(pose: WalkerPose): void;
}

type Part = THREE.Mesh;

function make(parent: THREE.Object3D, geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number): Part {
  const part = new THREE.Mesh(geometry, material);
  part.position.set(x, y, z);
  part.castShadow = true;
  part.receiveShadow = true;
  parent.add(part);
  return part;
}

function joint(parent: THREE.Object3D, x: number, y: number, z: number): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  parent.add(g);
  return g;
}

export function buildWalker(working: boolean): WalkerRig {
  const D = WALKER_DIMENSIONS;
  const robe = new THREE.MeshStandardMaterial({ color: working ? 0xf2e2b8 : 0xcbdcea, roughness: 0.86, flatShading: true });
  const robeShade = new THREE.MeshStandardMaterial({ color: working ? 0xcdb98b : 0xa7bccd, roughness: 0.86, flatShading: true });
  const trim = new THREE.MeshStandardMaterial({ color: working ? 0x9a5b39 : 0x4f6d88, roughness: 0.82, flatShading: true });
  const skin = new THREE.MeshStandardMaterial({ color: 0xe7bb8e, roughness: 0.8, flatShading: true });
  const hair = new THREE.MeshStandardMaterial({ color: 0x2c2622, roughness: 0.9, flatShading: true });
  const trousers = new THREE.MeshStandardMaterial({ color: 0x3c4756, roughness: 0.88, flatShading: true });
  const boots = new THREE.MeshStandardMaterial({ color: 0x342b24, roughness: 0.88, flatShading: true });

  const root = new THREE.Group();
  const body = joint(root, 0, WALKER_HIP_HEIGHT, 0);

  // 躯干：上窄下宽的道袍下摆 + 腰带
  make(body, new THREE.CylinderGeometry(0.064, 0.09, 0.2, 10), robe, 0, 0.1, 0);
  make(body, new THREE.CylinderGeometry(0.094, 0.096, 0.028, 10), trim, 0, 0.012, 0);
  // 交领：一道斜贴在胸前的浅色条
  const collar = make(body, new THREE.BoxGeometry(0.016, 0.11, 0.03), robeShade, -0.012, 0.145, 0.052);
  collar.rotation.z = -0.42;
  // 颈与头
  make(body, new THREE.CylinderGeometry(0.02, 0.024, 0.035, 8), skin, 0, 0.212, 0);
  const head = joint(body, 0, 0.232, 0);
  make(head, new THREE.SphereGeometry(0.058, 10, 8), skin, 0, 0.04, 0);
  // 发冠：后脑发片 + 头顶发髻
  const hairCap = make(head, new THREE.SphereGeometry(0.061, 10, 8), hair, 0, 0.052, -0.012);
  hairCap.scale.set(1, 0.86, 1);
  make(head, new THREE.SphereGeometry(0.026, 8, 6), hair, 0, 0.098, -0.032);
  make(head, new THREE.CylinderGeometry(0.03, 0.03, 0.008, 8), trim, 0, 0.082, -0.03);

  // 手臂：肩 → 宽袖上臂 → 肘 → 喇叭袖 + 手
  const buildArm = (side: -1 | 1) => {
    const shoulder = joint(body, side * 0.078, 0.168, 0);
    make(shoulder, new THREE.CylinderGeometry(0.026, 0.034, 0.095, 8), robe, 0, -0.0475, 0);
    const elbow = joint(shoulder, 0, -0.095, 0);
    make(elbow, new THREE.CylinderGeometry(0.034, 0.05, 0.082, 8), robe, 0, -0.041, 0);
    make(elbow, new THREE.SphereGeometry(0.021, 8, 6), skin, 0, -0.092, 0);
    return { shoulder, elbow };
  };
  const armL = buildArm(-1);
  const armR = buildArm(1);

  // 腿：髋 → 大腿 → 膝 → 小腿 → 踝 → 靴
  const buildLeg = (side: -1 | 1) => {
    const hip = joint(body, side * 0.038, 0, 0);
    make(hip, new THREE.CylinderGeometry(0.04, 0.031, D.thigh, 8), trousers, 0, -D.thigh / 2, 0);
    const knee = joint(hip, 0, -D.thigh, 0);
    make(knee, new THREE.CylinderGeometry(0.03, 0.026, D.shin, 8), trousers, 0, -D.shin / 2, 0);
    const ankle = joint(knee, 0, -D.shin, 0);
    make(ankle, new THREE.BoxGeometry(0.052, D.foot, 0.094), boots, 0, -D.foot / 2, 0.02);
    return { hip, knee, ankle };
  };
  const legL = buildLeg(-1);
  const legR = buildLeg(1);

  const apply = (pose: WalkerPose) => {
    body.position.y = WALKER_HIP_HEIGHT + pose.bob;
    body.rotation.set(pose.lean, pose.pelvisYaw, pose.roll);
    // 头尽量保持水平：抵消躯干前倾与扭转
    head.rotation.set(pose.headPitch - pose.lean * 0.6, -pose.pelvisYaw * 0.7, 0);
    armL.shoulder.rotation.set(-pose.armL, 0, -0.07);
    armR.shoulder.rotation.set(-pose.armR, 0, 0.07);
    armL.elbow.rotation.x = -pose.elbowL;
    armR.elbow.rotation.x = -pose.elbowR;
    legL.hip.rotation.x = -pose.thighL;
    legR.hip.rotation.x = -pose.thighR;
    legL.knee.rotation.x = pose.kneeL;
    legR.knee.rotation.x = pose.kneeR;
    // 脚掌尽量贴平地面：踝关节抵消髋 + 膝的世界转角
    legL.ankle.rotation.x = pose.thighL - pose.kneeL;
    legR.ankle.rotation.x = pose.thighR - pose.kneeR;
  };

  return { root, apply };
}
