import { describe, it, expect } from 'vitest';
import { GAIT, WALKER_DIMENSIONS, blendPose, idlePose, walkPose, type WalkerPose } from './walkCycle';

const TAU = Math.PI * 2;

function expectSamePose(a: WalkerPose, b: WalkerPose) {
  for (const key of Object.keys(a) as (keyof WalkerPose)[]) {
    expect(a[key]).toBeCloseTo(b[key], 10);
  }
}

describe('walkCycle 步态周期', () => {
  it('周期为 2π：同相位姿态完全一致', () => {
    for (const p of [0, 0.4, 1.3, 2.7, 4.9]) {
      expectSamePose(walkPose(p), walkPose(p + TAU));
    }
  });

  it('左右腿反相摆动，且始终保持在髋摆幅以内', () => {
    for (let i = 0; i < 24; i++) {
      const p = walkPose((i / 24) * TAU);
      expect(p.thighL).toBeCloseTo(-p.thighR, 10);
      expect(Math.abs(p.thighL)).toBeLessThanOrEqual(GAIT.hipSwing + 1e-9);
    }
    // phase=π/2 左腿摆到最前（脚跟着地），phase=3π/2 甩到最后
    expect(walkPose(Math.PI / 2).thighL).toBeCloseTo(GAIT.hipSwing, 6);
    expect(walkPose(Math.PI * 1.5).thighL).toBeCloseTo(-GAIT.hipSwing, 6);
  });

  it('膝盖只向后弯：屈膝不为负，脚跟着地时伸直，摆到中间时最弯', () => {
    for (let i = 0; i < 48; i++) {
      const p = walkPose((i / 48) * TAU);
      expect(p.kneeL).toBeGreaterThanOrEqual(0);
      expect(p.kneeR).toBeGreaterThanOrEqual(0);
      expect(p.kneeL).toBeLessThanOrEqual(GAIT.kneeBend + 1e-9);
    }
    // 左腿摆到正中（phase=0，正在向前迈）时最弯；落地最前（phase=π/2）时伸直
    expect(walkPose(0).kneeL).toBeCloseTo(GAIT.kneeBend, 6);
    expect(walkPose(Math.PI / 2).kneeL).toBeCloseTo(0, 6);
    // 左右膝相差半周期
    expect(walkPose(0).kneeL).toBeCloseTo(walkPose(Math.PI).kneeR, 6);
  });

  it('髋高在双腿分最开时最低、并拢时最高，且只会下降', () => {
    const span = WALKER_DIMENSIONS.thigh + WALKER_DIMENSIONS.shin;
    expect(walkPose(Math.PI / 2).bob).toBeCloseTo(span * (Math.cos(GAIT.hipSwing) - 1), 10);
    expect(walkPose(0).bob).toBeCloseTo(0, 10);
    for (let i = 0; i < 48; i++) {
      const p = walkPose((i / 48) * TAU);
      expect(p.bob).toBeLessThanOrEqual(0);
      expect(p.bob).toBeGreaterThanOrEqual(span * (Math.cos(GAIT.hipSwing) - 1) - 1e-10);
    }
  });

  it('手臂与同侧腿反向摆动，前摆时肘部多弯', () => {
    for (let i = 0; i < 24; i++) {
      const p = walkPose((i / 24) * TAU);
      expect(p.armL * p.thighL).toBeLessThanOrEqual(1e-12);
      expect(p.armR).toBeCloseTo(-p.armL, 10);
      if (p.armL > 0.1) expect(p.elbowL).toBeGreaterThan(GAIT.elbowBase);
      if (p.armL < -0.1) expect(p.elbowL).toBeCloseTo(GAIT.elbowBase, 10);
    }
  });
});

describe('idlePose / blendPose', () => {
  it('驻足时双腿基本并拢、膝盖微屈、无大幅摆臂', () => {
    const p = idlePose(1.2);
    expect(Math.abs(p.thighL)).toBeLessThan(0.06);
    expect(Math.abs(p.thighR)).toBeLessThan(0.06);
    expect(p.kneeL).toBeGreaterThan(0);
    expect(p.kneeL).toBeLessThan(0.08);
    expect(Math.abs(p.armL)).toBeLessThan(0.08);
  });

  it('混合系数 0 取驻足、1 取行走，中间值介于两者之间', () => {
    const a = idlePose(0.3), b = walkPose(0.9);
    expectSamePose(blendPose(a, b, 0), a);
    expectSamePose(blendPose(a, b, 1), b);
    const mid = blendPose(a, b, 0.5);
    expect(mid.thighL).toBeCloseTo((a.thighL + b.thighL) / 2, 10);
    expect(mid.bob).toBeCloseTo((a.bob + b.bob) / 2, 10);
  });
});
