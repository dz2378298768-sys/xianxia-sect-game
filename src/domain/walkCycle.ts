/**
 * 弟子步态数学：一个完整步态周期 = 左右各迈一步。
 * 纯函数、无 three 依赖，便于单测；3D 绑定层（sectWalkerModel.ts）只负责把角度挂到关节上。
 *
 * 角度约定：前摆为正（弧度）。绑定层里旋转轴 x 会让下垂的肢体向后摆，所以取负号。
 */
export const WALKER_DIMENSIONS = {
  thigh: 0.135,
  shin: 0.125,
  foot: 0.04,
} as const;

/** 站立时髋关节离地高度（大腿 + 小腿 + 脚高） */
export const WALKER_HIP_HEIGHT = WALKER_DIMENSIONS.thigh + WALKER_DIMENSIONS.shin + WALKER_DIMENSIONS.foot;

export const GAIT = {
  /** 一个完整步态周期（左右各一步）的秒数 */
  cycleSeconds: 1.06,
  /** 髋关节前后摆幅（约 24°） */
  hipSwing: 0.42,
  /** 摆动腿屈膝峰值（约 52°） */
  kneeBend: 0.9,
  /** 手臂前后摆幅 */
  armSwing: 0.34,
  /** 肘部常驻屈曲与随前摆的增量 */
  elbowBase: 0.28,
  elbowSwing: 0.18,
  /** 躯干前倾 */
  lean: 0.05,
  /** 骨盆随步扭转 */
  pelvisTwist: 0.085,
  /** 重心左右转移的侧倾 */
  weightShift: 0.028,
} as const;

export interface WalkerPose {
  /** 前摆为正（弧度） */
  thighL: number;
  thighR: number;
  /** 屈膝为正（弧度） */
  kneeL: number;
  kneeR: number;
  /** 手臂前摆为正（弧度） */
  armL: number;
  armR: number;
  /** 肘部屈曲（弧度） */
  elbowL: number;
  elbowR: number;
  /** 躯干竖直位移（相对站立高度，向下为负） */
  bob: number;
  /** 骨盆绕竖轴扭转（弧度） */
  pelvisYaw: number;
  /** 躯干左右侧倾（弧度） */
  roll: number;
  /** 躯干前倾（弧度） */
  lean: number;
  /** 头部补偿俯仰（弧度） */
  headPitch: number;
}

/**
 * 行走姿态。phase=0 时左腿摆到最前（脚跟着地），π 时右腿摆到最前。
 * - 两条腿反相；摆动腿（正向前迈的那条）屈膝抬脚，落地前伸直。
 * - 髋高随两腿分开角度下降：支撑脚不悬空也不打滑。
 * - 手臂与同侧腿反向摆动，前摆时肘部多弯一点。
 */
export function walkPose(phase: number): WalkerPose {
  const s = Math.sin(phase);
  const c = Math.cos(phase);
  const thighL = GAIT.hipSwing * s;
  const thighR = -thighL;
  const kneeL = GAIT.kneeBend * Math.pow(Math.max(0, c), 1.25);
  const kneeR = GAIT.kneeBend * Math.pow(Math.max(0, -c), 1.25);
  const legSpan = WALKER_DIMENSIONS.thigh + WALKER_DIMENSIONS.shin;
  const bob = legSpan * (Math.cos(thighL) - 1);
  return {
    thighL,
    thighR,
    kneeL,
    kneeR,
    armL: -GAIT.armSwing * s,
    armR: GAIT.armSwing * s,
    elbowL: GAIT.elbowBase + GAIT.elbowSwing * Math.max(0, -s),
    elbowR: GAIT.elbowBase + GAIT.elbowSwing * Math.max(0, s),
    bob,
    pelvisYaw: GAIT.pelvisTwist * s,
    roll: GAIT.weightShift * c,
    lean: GAIT.lean,
    headPitch: 0,
  };
}

/** 驻足姿态：腿并拢微屈膝，手臂自然下垂，带极轻的呼吸起伏。 */
export function idlePose(time: number): WalkerPose {
  const breath = Math.sin(time * 1.5);
  return {
    thighL: 0.02,
    thighR: -0.02,
    kneeL: 0.03,
    kneeR: 0.03,
    armL: 0.03 + breath * 0.01,
    armR: -0.03 - breath * 0.01,
    elbowL: GAIT.elbowBase - 0.06,
    elbowR: GAIT.elbowBase - 0.06,
    bob: 0.004 * breath,
    pelvisYaw: 0.02 * Math.sin(time * 0.55),
    roll: 0.008 * Math.sin(time * 0.8),
    lean: 0.02,
    headPitch: 0.015 * Math.sin(time * 0.6 + 1),
  };
}

/** 按 t∈[0,1] 在两个姿态间线性混合（t=0 取 a，t=1 取 b）。 */
export function blendPose(a: WalkerPose, b: WalkerPose, t: number): WalkerPose {
  const k = Math.min(1, Math.max(0, t));
  const mix = (x: number, y: number) => x + (y - x) * k;
  return {
    thighL: mix(a.thighL, b.thighL),
    thighR: mix(a.thighR, b.thighR),
    kneeL: mix(a.kneeL, b.kneeL),
    kneeR: mix(a.kneeR, b.kneeR),
    armL: mix(a.armL, b.armL),
    armR: mix(a.armR, b.armR),
    elbowL: mix(a.elbowL, b.elbowL),
    elbowR: mix(a.elbowR, b.elbowR),
    bob: mix(a.bob, b.bob),
    pelvisYaw: mix(a.pelvisYaw, b.pelvisYaw),
    roll: mix(a.roll, b.roll),
    lean: mix(a.lean, b.lean),
    headPitch: mix(a.headPitch, b.headPitch),
  };
}
