import { describe, expect, it } from 'vitest';
import { createEmptyWorld, defaultPowers, defaultRegions, normalizeWorld } from '@/types/region';
import type { TradeRoute, WorldState } from '@/types/region';
import { signTreaty, proposalCatalog } from '@/domain/treatySystem';
import {
  POWER_GOALS, evaluatePowerGoals, fulfilledMonthsWith, normalizePowerGoals, powerGoalView,
  activeGoalsInRegion, regionDevLevel,
} from '@/domain/powerGoals';
import { advanceWorldMonth } from '@/store/worldBridge';

const DATE = { year: 3, month: 6 };

function baseWorld(): WorldState {
  return { ...createEmptyWorld(), regions: defaultRegions(), powers: defaultPowers() };
}

function withRelation(world: WorldState, powerId: string, relation: number): WorldState {
  return { ...world, powers: world.powers.map(p => p.id === powerId ? { ...p, relation } : p) };
}

function withTreaty(world: WorldState, powerId: string, fulfilledMonths = 0): WorldState {
  const proposal = proposalCatalog(powerId, world.powers.find(p => p.id === powerId)?.regionIds[0] ?? 'home')[0];
  const treaty = { ...signTreaty(proposal, DATE), fulfilledMonths, endDate: { year: 9, month: 12 } };
  return { ...world, treaties: [...world.treaties, treaty] };
}

function withRoute(world: WorldState, patch: Partial<TradeRoute>): WorldState {
  const route: TradeRoute = {
    id: 'route:home:port:herbs:1-1', fromRegionId: 'home', toRegionId: 'port', resourceId: 'herbs',
    monthlyAmount: 4, status: 'active', createdAt: { year: 1, month: 1 }, ...patch,
  };
  return { ...world, tradeRoutes: [...world.tradeRoutes, route] };
}

describe('势力长期目标：六条目标与默认状态', () => {
  it('六家势力一一对应一条三阶段目标，新世界全部进行中', () => {
    expect(POWER_GOALS).toHaveLength(6);
    const world = baseWorld();
    const powers = new Set(world.powers.map(p => p.id));
    expect(new Set(POWER_GOALS.map(g => g.powerId))).toEqual(powers);
    for (const goal of POWER_GOALS) {
      expect(goal.stages).toHaveLength(3);
      expect(goal.title.length).toBeGreaterThan(0);
      const view = powerGoalView(world, goal.powerId)!;
      expect(view.status).toBe('active');
      expect(view.stage).toBe(0);
      expect(view.currentStage?.label).toBe(goal.stages[0].label);
      expect(view.percent).toBe(0);
    }
  });

  it('旧档缺失或损坏的目标进度会被规整回安全默认值', () => {
    const legacy = { regions: defaultRegions(), powers: defaultPowers(), treaties: [], intel: [], actions: [], relationLog: [], tradeRoutes: [] };
    const normalized = normalizeWorld(legacy);
    expect(normalized.powerGoals).toEqual([]);
    expect(normalized.regionDevelopments).toEqual({});
    expect(normalizePowerGoals(normalized)).toHaveLength(6);

    const corrupted = normalizeWorld({
      ...legacy,
      powerGoals: [{ id: 'goal:merchant', stage: 99, status: 'weird' }, { id: 'unknown', stage: 1, status: 'completed' }, null],
      regionDevelopments: { port: 9, marsh: -2, nowhere: 3, snow: 2.7, canyon: 'x' },
    });
    const merchant = corrupted.powerGoals!.find(p => p.id === 'goal:merchant')!;
    expect(merchant.stage).toBe(3);
    expect(merchant.status).toBe('active');
    expect(corrupted.powerGoals!.filter(p => p.id === 'goal:merchant')).toHaveLength(1);
    expect(normalizePowerGoals(corrupted)).toHaveLength(6);
    expect(normalizePowerGoals(corrupted).some(p => p.id === 'unknown')).toBe(false);
    expect(corrupted.regionDevelopments).toEqual({ port: 3, snow: 2 });
    expect(regionDevLevel(corrupted, 'marsh')).toBe(0);
    expect(regionDevLevel(corrupted, 'missing')).toBe(0);
  });
});

describe('势力长期目标：阶段推进、达成与破裂', () => {
  it('万宝灵商会「商路臻境」：商路 → 履约 6 月 → 履约 12 月且商路运行，达成后不重复发奖', () => {
    let world = withRoute(baseWorld(), { partnerPowerId: 'merchant' });
    let result = evaluatePowerGoals(world, DATE);
    world = result.world;
    expect(result.events.filter(e => e.goalId === 'goal:merchant').map(e => e.kind)).toEqual(['stage']);
    expect(powerGoalView(world, 'merchant')!.stage).toBe(1);

    world = withTreaty(world, 'merchant', 6);
    result = evaluatePowerGoals(world, DATE);
    world = result.world;
    expect(powerGoalView(world, 'merchant')!.stage).toBe(2);

    world = { ...world, treaties: world.treaties.map(t => ({ ...t, fulfilledMonths: 12 })) };
    const relationBefore = world.powers.find(p => p.id === 'merchant')!.relation;
    result = evaluatePowerGoals(world, DATE);
    world = result.world;
    expect(powerGoalView(world, 'merchant')!.status).toBe('completed');
    expect(result.events.find(e => e.goalId === 'goal:merchant')!.kind).toBe('completed');
    expect(result.resourceDelta.spiritStones).toBe(300);
    expect(world.powers.find(p => p.id === 'merchant')!.relation).toBe(relationBefore + 12);
    expect(powerGoalView(world, 'merchant')!.percent).toBe(100);

    const again = evaluatePowerGoals(world, DATE);
    expect(again.events).toEqual([]);
    expect(again.resourceDelta.spiritStones).toBe(0);
    expect(again.world.powers.find(p => p.id === 'merchant')!.relation).toBe(relationBefore + 12);
  });

  it('阶段锁存：已达成阶段不因商路中断回退', () => {
    let world = withRoute(baseWorld(), { partnerPowerId: 'merchant' });
    world = evaluatePowerGoals(world, DATE).world;
    expect(powerGoalView(world, 'merchant')!.stage).toBe(1);
    world = { ...world, tradeRoutes: world.tradeRoutes.map(r => ({ ...r, status: 'disrupted' as const })) };
    const result = evaluatePowerGoals(world, DATE);
    expect(powerGoalView(result.world, 'merchant')!.stage).toBe(1);
    expect(result.events).toEqual([]);
  });

  it('破裂：关系跌破底线目标作废并追加关系惩罚，之后不再推进', () => {
    let world = withRelation(baseWorld(), 'merchant', -26);
    const result = evaluatePowerGoals(world, DATE);
    world = result.world;
    const view = powerGoalView(world, 'merchant')!;
    expect(view.status).toBe('failed');
    expect(view.currentStage).toBeNull();
    expect(result.events[0].kind).toBe('failed');
    expect(world.powers.find(p => p.id === 'merchant')!.relation).toBe(-36);
    expect(world.relationLog[world.relationLog.length - 1].reason).toContain('商路臻境');

    // 破裂后即便补齐条件也不再完成
    world = withRelation(withTreaty(world, 'merchant', 12), 'merchant', 50);
    expect(evaluatePowerGoals(world, DATE).events).toEqual([]);
  });

  it('天机阁「观星问天」：情报 → 核实 → 履约，奖励灵纸与灵石', () => {
    let world = baseWorld();
    world = { ...world, intel: [{ id: 'intel:arcane', subjectId: 'arcane', level: 'rumor', clue: '星象有异', updatedAt: DATE }] };
    world = evaluatePowerGoals(world, DATE).world;
    expect(powerGoalView(world, 'arcane')!.stage).toBe(1);

    world = { ...world, intel: world.intel.map(i => ({ ...i, level: 'verified' as const, confirmedValue: 60 })) };
    world = evaluatePowerGoals(world, DATE).world;
    expect(powerGoalView(world, 'arcane')!.stage).toBe(2);

    world = withTreaty(world, 'arcane', 6);
    const result = evaluatePowerGoals(world, DATE);
    world = result.world;
    expect(powerGoalView(world, 'arcane')!.status).toBe('completed');
    expect(result.resourceDelta).toMatchObject({ paper: 20, spiritStones: 150 });
  });

  it('百草丹盟「灵草之约」：签约 → 兴修黑水泽 → 履约 10 月', () => {
    let world = withTreaty(baseWorld(), 'herb-guild', 0);
    world = evaluatePowerGoals(world, DATE).world;
    expect(powerGoalView(world, 'herb-guild')!.stage).toBe(1);
    world = { ...world, regionDevelopments: { marsh: 1 } };
    world = evaluatePowerGoals(world, DATE).world;
    expect(powerGoalView(world, 'herb-guild')!.stage).toBe(2);
    world = { ...world, treaties: world.treaties.map(t => ({ ...t, fulfilledMonths: 10 })) };
    const result = evaluatePowerGoals(world, DATE);
    expect(powerGoalView(result.world, 'herb-guild')!.status).toBe('completed');
    expect(result.resourceDelta.herbs).toBe(30);
  });

  it('听潮阁「渡口风云」：沧浪渡商路可与兴修、履约同时结算', () => {
    let world = withRoute(withTreaty(baseWorld(), 'tide-pavilion', 8), { partnerPowerId: undefined, fromRegionId: 'home', toRegionId: 'port' });
    world = { ...world, regionDevelopments: { port: 1 } };
    const result = evaluatePowerGoals(world, DATE);
    expect(powerGoalView(result.world, 'tide-pavilion')!.status).toBe('completed');
    expect(result.resourceDelta.spiritStones).toBe(240);
  });

  it('地图诉求：区域里存在进行中的势力目标时返回对应目标', () => {
    const world = baseWorld();
    expect(activeGoalsInRegion(world, 'port').map(g => g.powerId)).toEqual(expect.arrayContaining(['tide-pavilion']));
    expect(activeGoalsInRegion(world, 'snow').map(g => g.powerId)).toContain('frost-blade');
    const failed = { ...withRelation(world, 'tide-pavilion', -40), powerGoals: [] };
    const after = evaluatePowerGoals(failed, DATE).world;
    expect(activeGoalsInRegion(after, 'port').map(g => g.powerId)).not.toContain('tide-pavilion');
  });
});

describe('势力长期目标：接入世界月结', () => {
  it('advanceWorldMonth 产出目标事件、奖励并入 resourceDelta、关系写入世界状态', () => {
    let world = baseWorld();
    world = { ...world, intel: [{ id: 'intel:arcane', subjectId: 'arcane', level: 'verified', clue: '星象已核', confirmedValue: 60, updatedAt: DATE }] };
    world = withTreaty(world, 'arcane', 6);
    // 把契约到期时间挪远，确保本月仍在履约
    world = { ...world, treaties: world.treaties.map(t => ({ ...t, endDate: { year: 12, month: 12 }, fulfilledMonths: 6 })) };
    const relationBefore = world.powers.find(p => p.id === 'arcane')!.relation;
    const result = advanceWorldMonth({ date: DATE, world, roll: 0.5, sectWealth: 100, sectStrength: 100 });
    const completed = result.goalEvents.find(e => e.kind === 'completed' && e.goalId === 'goal:arcane');
    expect(completed).toBeTruthy();
    expect(completed!.text).toContain('观星问天');
    expect(result.resourceDelta.paper).toBeGreaterThanOrEqual(20);
    expect(result.resourceDelta.spiritStones).toBeGreaterThanOrEqual(150);
    expect(result.world.powers.find(p => p.id === 'arcane')!.relation).toBe(relationBefore + 10);
    expect(fulfilledMonthsWith(result.world, 'arcane')).toBeGreaterThanOrEqual(7);
    expect(result.drafts.some(d => d.reason.includes('势力目标·观星问天'))).toBe(true);
  });

  it('事件链因果标签：既有贸易/冲突链路不受目标字段影响', () => {
    const world = baseWorld();
    const result = advanceWorldMonth({ date: DATE, world, roll: 0.5, sectWealth: 100, sectStrength: 100 });
    expect(Array.isArray(result.goalEvents)).toBe(true);
    expect(Number.isFinite(result.resourceDelta.spiritStones)).toBe(true);
  });
});
