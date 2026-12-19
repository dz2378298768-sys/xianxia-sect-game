import { describe, it, expect } from 'vitest';
import type { GameDate } from '@/domain/reform/types';
import {
  createEmptyWorld, normalizeWorld, defaultRegions, defaultPowers,
} from '@/types/region';
import {
  connected, shortestPath, explorationRisk, resourceYield, setControl, availableRefugeRegions,
} from './regionGraph';
import {
  actionTendency, shouldAct, resolveAction, applyRelationDelta,
} from './externalForces';
import {
  validProposal, signTreaty, fulfillTreaty, renewTreaty, expiringSoon,
  proposalCatalog, fulfillmentResourceNet,
} from './treatySystem';
import { recordIntel, verifyIntel, intelText, raiseLevel, isKnown } from './intelligence';
import { advanceWorldMonth, seedRoll } from '@/store/worldBridge';

const date: GameDate = { year: 1, month: 6 };

function world() {
  return { ...createEmptyWorld(), regions: defaultRegions(), powers: defaultPowers() };
}

describe('批次 D：区域与外部势力', () => {
  it('至少三个功能差异明显的外部势力（archetype/能力/利益都不同）', () => {
    const powers = defaultPowers();
    expect(powers.length).toBeGreaterThanOrEqual(3);
    const archetypes = new Set(powers.map(p => p.archetype));
    expect(archetypes).toEqual(new Set(['merchant', 'martial', 'arcane']));
    // 三类势力的能力不重叠，行动模式不同。
    const caps = new Set(powers.flatMap(p => p.capabilities));
    expect(caps.size).toBeGreaterThanOrEqual(5);
    expect(powers.find(p => p.archetype === 'merchant')!.capabilities).toContain('trade');
    expect(powers.find(p => p.archetype === 'martial')!.capabilities).toContain('force');
    expect(powers.find(p => p.archetype === 'arcane')!.capabilities).toContain('espionage');
  });

  it('区域连接与风险：连通、最短路径、危险度与沿途风险', () => {
    const w = world();
    expect(connected(w, 'home', 'ruins')).toBe(true);
    expect(connected(w, 'ruins', 'home')).toBe(true);
    expect(shortestPath(w, 'home', 'ruins')).toEqual(['home', 'vein', 'ruins']);
    expect(explorationRisk(w, 'ruins')).toBeGreaterThan(explorationRisk(w, 'home'));
    // 控制使产出下降。
    const before = resourceYield(w, 'vein', 'spiritStones');
    const controlled = setControl(w, 'vein', 'merchant');
    expect(resourceYield(controlled, 'vein', 'spiritStones')).toBeLessThan(before);
  });

  it('每种契约都有收益/成本/期限或风险，且结果影响真实系统', () => {
    for (const p of defaultPowers()) {
      const [proposal] = proposalCatalog(p.id, p.regionIds[0]);
      expect(validProposal(proposal).ok).toBe(true);
      expect(proposal.durationMonths).toBeGreaterThan(0);
      expect(proposal.terms.length).toBeGreaterThan(0);
      const hasEffect = proposal.terms.some(t => t.resourceEffect || t.securityEffect || t.explorationEffect);
      expect(hasEffect).toBe(true);
    }
    const proposal = proposalCatalog('martial', 'forest')[0];
    const treaty = signTreaty(proposal, date);
    const result = fulfillTreaty(treaty, date, 20);
    // 护商条约影响安全与资源两个真实系统。
    expect(result.effects.some(e => e.security !== undefined)).toBe(true);
    expect(result.effects.some(e => e.resourceId === 'spiritStones')).toBe(true);
    expect(fulfillmentResourceNet(result)).toBeLessThan(0);
  });

  it('契约可续签、到期/破裂停止履约、 strained 减半', () => {
    const proposal = proposalCatalog('merchant', 'vein')[0];
    const treaty = signTreaty(proposal, date);
    expect(expiringSoon({ ...treaty, endDate: { year: 1, month: 8 } }, date)).toBe(true);
    const renewed = renewTreaty(treaty, { year: 1, month: 8 });
    expect(renewed.breachState).toBe('valid');
    expect(renewed.fulfilledMonths).toBe(0);
    const broken = { ...treaty, breachState: 'breached' as const };
    expect(fulfillTreaty(broken, date, 20).effects).toHaveLength(0);
    const strained = fulfillTreaty(treaty, date, -50);
    expect(strained.state).toBe('strained');
  });

  it('势力依自身利益行动，且玩家从情报提前得到线索', () => {
    const w = world();
    // 武修在本宗弱、关系差时倾向冲突；本宗强时收敛。
    const martial = w.powers.find(p => p.archetype === 'martial')!;
    const weak = actionTendency({ ...martial, relation: -60 }, w, { date, sectWealth: 100, sectStrength: 20, roll: 0.5 });
    const strong = actionTendency({ ...martial, relation: -60 }, w, { date, sectWealth: 100, sectStrength: 200, roll: 0.5 });
    expect(['conflict', 'pressure']).toContain(weak.kind);
    expect(strong.score).toBeLessThan(weak.score);
    expect(weak.kind).not.toBe('aid');
    expect(shouldAct({ score: 0.9 }, 0.5)).toBe(true);
    expect(shouldAct({ score: 0.2 }, 0.9)).toBe(false);
    const action = resolveAction({ ...martial, relation: -60 }, w, { date, sectWealth: 100, sectStrength: 20, roll: 0.5 });
    expect(action.clue).toBeTruthy();
    expect(action.basis).toContain('关注');
    const withIntel = recordIntel(w, action);
    expect(isKnown(withIntel, martial.id)).toBe(true);
    // 未核实只给线索，不暴露数值。
    expect(intelText(withIntel.intel[0])).not.toContain('已核实');
    const verified = verifyIntel(withIntel, withIntel.intel[0].id, 75, date);
    expect(intelText(verified.intel[0])).toContain('已核实');
    expect(raiseLevel('rumor', 'unknown')).toBe('rumor');
  });

  it('关系变化可解释（有 relationLog 记录原因与增减）', () => {
    const w = world();
    const updated = applyRelationDelta(w, 'merchant', 12, '按期履约', date);
    expect(updated.powers.find(p => p.id === 'merchant')!.relation).toBe(22);
    expect(updated.relationLog.at(-1)).toMatchObject({ delta: 12, reason: '按期履约' });
  });

  it('商路按月运输资源并形成账本事实，遭遇占领后中断', () => {
    const w = world();
    w.tradeRoutes = [{ id: 'route:home:vein:herbs:1-1', fromRegionId: 'home', toRegionId: 'vein', resourceId: 'herbs', monthlyAmount: 4, status: 'active', createdAt: { year: 1, month: 1 } }];
    const result = advanceWorldMonth({ date: { year: 1, month: 7 }, world: w, roll: 0, sectWealth: 100, sectStrength: 30 });
    expect(result.resourceDelta.herbs).toBe(4);
    expect(result.drafts.some(draft => draft.source === 'trade' && draft.amount === 4)).toBe(true);
    const occupied = { ...w, regions: w.regions.map(region => region.id === 'vein' ? { ...region, controlledBy: 'martial' } : region) };
    const interrupted = advanceWorldMonth({ date: { year: 1, month: 7 }, world: occupied, roll: 0, sectWealth: 100, sectStrength: 30 });
    expect(interrupted.resourceDelta.herbs).toBe(0);
    expect(interrupted.world.tradeRoutes[0]).toMatchObject({ status: 'disrupted', disruptedReason: '路线被外部势力控制' });
    expect(interrupted.warnings.some(warning => warning.includes('商路中断'))).toBe(true);
  });

  it('流亡重建只推荐未被占领的安全节点', () => {
    const w = world();
    expect(availableRefugeRegions(w).map(region => region.id)).toContain('vein');
    w.regions = w.regions.map(region => region.id === 'vein' || region.id === 'forest' ? { ...region, controlledBy: 'martial' } : region);
    expect(availableRefugeRegions(w).map(region => region.id)).not.toContain('vein');
    expect(availableRefugeRegions(w).map(region => region.id)).not.toContain('forest');
  });

  it('山门冲突只在首次易手时标记流亡', () => {
    const w = world();
    w.powers = [{ ...w.powers.find(p => p.id === 'martial')!, relation: -100, regionIds: ['home'], strength: 100, capabilities: ['force'], interests: ['safe'] }];
    const date = Array.from({ length: 2400 }, (_, i) => ({ year: Math.floor(i / 12) + 1, month: i % 12 + 1 })).find(d => seedRoll(d, 0) < 0.01);
    expect(date).toBeDefined();
    const result = advanceWorldMonth({ date: date!, world: w, roll: 0.01, sectWealth: 0, sectStrength: 0 });
    expect(result.world.regions.find(region => region.id === 'home')?.controlledBy).toBe('martial');
    expect(result.world.sectExiled).toBe(true);
    const later = advanceWorldMonth({ date: { year: date!.year + 1, month: date!.month }, world: result.world, roll: 0.01, sectWealth: 0, sectStrength: 0 });
    expect(later.world.sectExiled).toBe(true);
  });

  it('旧档没有区域字段时有稳定默认值', () => {
    expect(normalizeWorld(null).regions).toHaveLength(8);
    expect(normalizeWorld({ regions: [], powers: [] }).powers).toHaveLength(6);
    const partial = normalizeWorld({ regions: defaultRegions(), powers: defaultPowers() });
    expect(partial.regions).toHaveLength(8);
    // 损坏条目被过滤。
    const damaged = normalizeWorld({ regions: [{ id: 'x' }], powers: [{ id: 'y' }] });
    expect(damaged.regions).toHaveLength(8);
    expect(damaged.powers).toHaveLength(6);
  });
});
