import { describe, it, expect } from 'vitest';
import type { WorldState } from '@/types/region';
import type { Disciple } from '@/types/disciple';
import {
  advanceObservatoryIntel,
  applyHerbCottageToBreakthrough,
  consumeHerbCottageHerbs,
  dampenPoliticalIncidents,
  enhanceFundedCandidate,
  herbCottageBreakthroughReduction,
  herbCottageLevel,
  herbCottageMonthlyHerbs,
  mechanismBuildingLevel,
  observatoryLevel,
  observatoryRiskMultiplier,
  observatoryWarningMonths,
  recruitHallCandidateCap,
  recruitHallConflictMultiplier,
  recruitHallFundCost,
  recruitHallLevel,
} from './specialBuildings';

// 默认按等级配齐驻守弟子（D4：驻 1/2/3 人 = 生效 1/2/3 级）
const b = (type: string, level: number, status = 'active', staff = level) => ({
  type, level, status,
  assignedDisciples: Array.from({ length: Math.max(0, staff) }, (_, i) => `d${i}`),
});
const date = { year: 2, month: 5 };

function intelWorld(levels: Array<[string, string, 'unknown' | 'rumor' | 'observed' | 'verified']>): WorldState {
  return {
    regions: levels.map(([id]) => ({ id, name: `地·${id}` })),
    powers: [],
    intel: levels.map(([subjectId, id, level]) => ({ id, subjectId, level, clue: '旧线索', updatedAt: { year: 1, month: 1 } })),
  } as unknown as WorldState;
}

describe('机制型建筑 · 等级与中性基线', () => {
  it('等级只认运转中的同类建筑并封顶 3 级；无建筑时各乘区为 1、费用为 0', () => {
    expect(mechanismBuildingLevel([], 'observatory')).toBe(0);
    expect(mechanismBuildingLevel([b('observatory', 2), b('observatory', 5)], 'observatory')).toBe(3);
    expect(mechanismBuildingLevel([b('observatory', 3, 'closed')], 'observatory')).toBe(0);
    expect(herbCottageLevel([b('observatory', 2)])).toBe(0);
    expect(observatoryLevel([b('herb_cottage', 2)])).toBe(0);
    expect(recruitHallLevel([b('recruit_hall', 2)])).toBe(2);
    expect(observatoryRiskMultiplier([])).toBe(1);
    expect(observatoryRiskMultiplier(undefined)).toBe(1);
    expect(herbCottageMonthlyHerbs([])).toBe(0);
    expect(recruitHallConflictMultiplier([])).toBe(1);
    expect(recruitHallFundCost([])).toBe(0);
  });

  it('D4：有效等级 = min(建筑等级, 在岗具名弟子数, 3)；0 人全机制归零', () => {
    expect(mechanismBuildingLevel([b('observatory', 3, 'active', 0)], 'observatory')).toBe(0);
    expect(mechanismBuildingLevel([b('observatory', 3, 'active', 1)], 'observatory')).toBe(1);
    expect(mechanismBuildingLevel([b('observatory', 3, 'active', 2)], 'observatory')).toBe(2);
    expect(mechanismBuildingLevel([b('observatory', 3, 'active', 5)], 'observatory')).toBe(3);
    expect(mechanismBuildingLevel([b('observatory', 2, 'active', 3)], 'observatory')).toBe(2);
    expect(observatoryRiskMultiplier([b('observatory', 3, 'active', 0)])).toBe(1);
    expect(observatoryWarningMonths(3, [b('observatory', 3, 'active', 0)])).toBe(3);
    expect(herbCottageMonthlyHerbs([b('herb_cottage', 3, 'active', 0)])).toBe(0);
    expect(herbCottageBreakthroughReduction([b('herb_cottage', 3, 'active', 0)], 100)).toMatchObject({ ratio: 0, required: 0 });
    expect(consumeHerbCottageHerbs([b('herb_cottage', 3, 'active', 0)], 9)).toMatchObject({ stock: 9, consumed: 0 });
    expect(recruitHallCandidateCap(4, [b('recruit_hall', 3, 'active', 0)])).toBe(4);
    expect(recruitHallFundCost([b('recruit_hall', 3, 'active', 0)])).toBe(0);
    expect(recruitHallConflictMultiplier([b('recruit_hall', 3, 'active', 0)])).toBe(1);
  });
});

describe('观星台：探路降险 / 预警提前 / 月度推演情报', () => {
  it('风险乘区随等级递减：0.9 / 0.8 / 0.7', () => {
    expect(observatoryRiskMultiplier([b('observatory', 1)])).toBe(0.9);
    expect(observatoryRiskMultiplier([b('observatory', 2)])).toBe(0.8);
    expect(observatoryRiskMultiplier([b('observatory', 3)])).toBe(0.7);
  });

  it('天灾预警提前 1 月；即时天灾（无预警期）不受影响', () => {
    expect(observatoryWarningMonths(3, [b('observatory', 1)])).toBe(4);
    expect(observatoryWarningMonths(1, [b('observatory', 2)])).toBe(2);
    expect(observatoryWarningMonths(3, [])).toBe(3);
    expect(observatoryWarningMonths(0, [b('observatory', 3)])).toBe(0);
  });

  it('月度推演把情报最低的一条升一档，同级按 subjectId 稳定选择，并写回线索与时间', () => {
    const world = intelWorld([['r:verified', 'i3', 'verified'], ['r:observed', 'i2', 'observed'], ['r:rumor-b', 'i1b', 'rumor'], ['r:rumor-a', 'i1a', 'rumor']]);
    const first = advanceObservatoryIntel(world, date);
    expect(first.upgrade).toMatchObject({ subjectId: 'r:rumor-a', from: 'rumor', to: 'observed' });
    expect(first.upgrade!.text).toContain('观星台');
    const updated = first.world.intel.find(r => r.subjectId === 'r:rumor-a')!;
    expect(updated.level).toBe('observed');
    expect(updated.updatedAt).toEqual(date);
    // 原世界不被修改
    expect(world.intel.find(r => r.subjectId === 'r:rumor-a')!.level).toBe('rumor');
    // 再推一次：轮到 rumor-b
    const second = advanceObservatoryIntel(first.world, { year: 2, month: 6 });
    expect(second.upgrade).toMatchObject({ subjectId: 'r:rumor-b', from: 'rumor', to: 'observed' });
  });

  it('全部已证实时不再变化，返回原引用', () => {
    const world = intelWorld([['r:a', 'i1', 'verified'], ['r:b', 'i2', 'verified']]);
    const result = advanceObservatoryIntel(world, date);
    expect(result.upgrade).toBeNull();
    expect(result.world).toBe(world);
  });
});

describe('百草庐：月耗灵草与突破减伤', () => {
  it('月耗随等级 2/4/6；足额扣草并给出足额说明', () => {
    expect(herbCottageMonthlyHerbs([b('herb_cottage', 1)])).toBe(2);
    expect(herbCottageMonthlyHerbs([b('herb_cottage', 2)])).toBe(4);
    expect(herbCottageMonthlyHerbs([b('herb_cottage', 3)])).toBe(6);
    const outcome = consumeHerbCottageHerbs([b('herb_cottage', 1)], 12);
    expect(outcome).toMatchObject({ stock: 10, consumed: 2, required: 2, full: true, shortage: false });
    expect(outcome.note).toContain('月耗灵草 2');
    expect(consumeHerbCottageHerbs([b('herb_cottage', 3)], 3)).toMatchObject({ stock: 0, consumed: 3, required: 6, full: false, shortage: true });
    expect(consumeHerbCottageHerbs([b('herb_cottage', 3)], 3).note).toContain('不足');
    expect(consumeHerbCottageHerbs([], 9)).toMatchObject({ stock: 9, consumed: 0, note: null });
  });

  it('缺草半效：足额 20% 对缺草 10%', () => {
    expect(herbCottageBreakthroughReduction([b('herb_cottage', 2)], 10)).toMatchObject({ ratio: 0.2, full: true, required: 4 });
    expect(herbCottageBreakthroughReduction([b('herb_cottage', 2)], 1)).toMatchObject({ ratio: 0.1, full: false, required: 4 });
    expect(herbCottageBreakthroughReduction([], 100)).toMatchObject({ ratio: 0, full: true });
  });

  it('突破失败代价按比例缩减：Lv1 满草 18/2/10 → 16/2/9，Lv3 满草 → 13/1/7；成功结果原样返回', () => {
    const failed = { success: false, scarDelta: 18, lifespanCost: 2, hpCostPercent: 10, healedScar: 0 };
    expect(applyHerbCottageToBreakthrough(failed, [b('herb_cottage', 1)], 10)).toMatchObject({ scarDelta: 16, lifespanCost: 2, hpCostPercent: 9 });
    expect(applyHerbCottageToBreakthrough(failed, [b('herb_cottage', 3)], 10)).toMatchObject({ scarDelta: 13, lifespanCost: 1, hpCostPercent: 7 });
    const light = { success: false, scarDelta: 8, lifespanCost: 0, hpCostPercent: 4, healedScar: 0 };
    expect(applyHerbCottageToBreakthrough(light, [b('herb_cottage', 2)], 10)).toMatchObject({ scarDelta: 6, lifespanCost: 0, hpCostPercent: 3 });
    // 缺草半效（Lv2 应为 10%）→ 18 → 16
    expect(applyHerbCottageToBreakthrough(failed, [b('herb_cottage', 2)], 0)).toMatchObject({ scarDelta: 16, lifespanCost: 2, hpCostPercent: 9 });
    const ok = { success: true, scarDelta: 0, lifespanCost: 0, hpCostPercent: 0, healedScar: 12 };
    expect(applyHerbCottageToBreakthrough(ok, [b('herb_cottage', 3)], 100)).toBe(ok);
    // 无百草庐不改动
    expect(applyHerbCottageToBreakthrough(failed, [], 100)).toBe(failed);
  });
});

describe('招贤馆：访才上限 / 悬赏费用 / 冲突压制', () => {
  it('候选上限 +1/+2/+3，悬赏费用 200/400/800，冲突乘区 0.9/0.8/0.7', () => {
    expect(recruitHallCandidateCap(4, [b('recruit_hall', 1)])).toBe(5);
    expect(recruitHallCandidateCap(4, [b('recruit_hall', 2)])).toBe(6);
    expect(recruitHallCandidateCap(4, [b('recruit_hall', 3)])).toBe(7);
    expect(recruitHallCandidateCap(4, [])).toBe(4);
    expect(recruitHallFundCost([b('recruit_hall', 1)])).toBe(200);
    expect(recruitHallFundCost([b('recruit_hall', 3)])).toBe(800);
    expect(recruitHallConflictMultiplier([b('recruit_hall', 1)])).toBe(0.9);
    expect(recruitHallConflictMultiplier([b('recruit_hall', 3)])).toBe(0.7);
  });

  it('冲突压制：乘区 1 原样保留、0 全压制、0.7 确定性筛掉约三成', () => {
    const incidents = Array.from({ length: 200 }, (_, i) => ({ id: `incident:${i}` }));
    expect(dampenPoliticalIncidents(incidents, 1)).toEqual(incidents);
    expect(dampenPoliticalIncidents(incidents, 0)).toEqual([]);
    const dampened = dampenPoliticalIncidents(incidents, 0.7);
    expect(dampened.length).toBeLessThan(incidents.length);
    expect(dampened.length).toBeGreaterThan(incidents.length * 0.5);
    // 同一输入两次结果一致（确定性）
    expect(dampenPoliticalIncidents(incidents, 0.7).map(i => i.id)).toEqual(dampened.map(i => i.id));
    // 保留项都是原来的项
    const original = new Set(incidents.map(i => i.id));
    expect(dampened.every(i => original.has(i.id))).toBe(true);
  });

  it('悬赏保底：最高一项天赋抬到 82/86/90，原本更高则不动', () => {
    const candidate = { hiddenTalents: { rootBone: 60, spiritRhythm: 70, constitution: 55, daoFate: 65, spiritRoots: [] } } as unknown as Disciple;
    const lv2 = enhanceFundedCandidate(candidate, [b('recruit_hall', 2)]);
    expect(Math.max(lv2.hiddenTalents.rootBone, lv2.hiddenTalents.spiritRhythm, lv2.hiddenTalents.constitution, lv2.hiddenTalents.daoFate)).toBe(86);
    expect(lv2.hiddenTalents.spiritRhythm).toBe(86);
    const prodigy = { hiddenTalents: { ...candidate.hiddenTalents, daoFate: 97 } } as unknown as Disciple;
    expect(enhanceFundedCandidate(prodigy, [b('recruit_hall', 3)]).hiddenTalents.daoFate).toBe(97);
    expect(enhanceFundedCandidate(candidate, [])).toBe(candidate);
  });
});
