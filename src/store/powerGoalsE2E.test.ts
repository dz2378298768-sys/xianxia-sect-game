import { beforeEach, describe, expect, it } from 'vitest';
import { useGameStore } from './gameStore';
import { useReformStore } from './reformStore';
import { useClockStore } from './clockStore';
import { normalizeWorldState } from './worldBridge';
import { powerGoalView } from '@/domain/powerGoals';
import { proposalCatalog } from '@/domain/treatySystem';

describe('势力长期目标端到端（真实 store）', () => {
  beforeEach(() => {
    useGameStore.getState().newGame('目标宗');
    useReformStore.getState().resetForNewGame(useGameStore.getState().disciples.length);
    useClockStore.getState().reset();
  });

  it('新局六家势力各有进行中的目标', () => {
    const world = normalizeWorldState(useGameStore.getState().worldState);
    const views = world.powers.map(power => powerGoalView(world, power.id));
    expect(views).toHaveLength(6);
    expect(views.every(view => view && view.status === 'active' && view.stage === 0)).toBe(true);
  });

  it('签约 + 兴修在月结后推进阶段，并写入通知、宗门历史与账本说明', () => {
    useGameStore.setState({ spiritStones: 3000 });
    const proposal = proposalCatalog('herb-guild', 'marsh')[0];
    expect(proposal.id).toContain('herb-buy');
    const signed = useGameStore.getState().signTreaty(proposal);
    expect(signed.ok).toBe(true);

    // 兴修黑水泽 1 处（区域兴修动作落地前的等价状态写入）
    useGameStore.setState(state => ({
      worldState: { ...state.worldState, regionDevelopments: { ...(state.worldState.regionDevelopments ?? {}), marsh: 1 } },
    }));

    const notificationsBefore = useGameStore.getState().notifications.length;
    const historyBefore = useGameStore.getState().sectHistory.length;
    useGameStore.getState().nextMonth();
    const after = useGameStore.getState();
    const world = normalizeWorldState(after.worldState);
    const view = powerGoalView(world, 'herb-guild')!;
    expect(view.stage).toBeGreaterThanOrEqual(2);
    expect(after.notifications.slice(0, after.notifications.length - notificationsBefore + 5).some(n => n.title.includes('灵草之约'))).toBe(true);
    expect(after.sectHistory.slice(0, after.sectHistory.length - historyBefore + 5).some(h => h.title.includes('灵草之约'))).toBe(true);
    // 月报把契约收益单列为「契约履约」，不把目标奖励混进去
    const income = after.monthlyReport?.spiritStoneIncome ?? [];
    expect(income.some(item => item.source === '契约履约' && item.amount >= 16)).toBe(true);
  });

  it('关系跌破底线：月结后目标破裂并推送警告通知', () => {
    useGameStore.setState(state => ({
      worldState: {
        ...state.worldState,
        powers: state.worldState.powers.map(p => p.id === 'merchant' ? { ...p, relation: -30 } : p),
      },
    }));
    useGameStore.getState().nextMonth();
    const after = useGameStore.getState();
    const world = normalizeWorldState(after.worldState);
    expect(powerGoalView(world, 'merchant')!.status).toBe('failed');
    expect(after.notifications.some(n => n.title.includes('商路臻境') && n.type === 'warning')).toBe(true);
    expect(world.relationLog.some(log => log.powerId === 'merchant' && log.reason.includes('商路臻境'))).toBe(true);
  });

  it('旧档世界状态缺少目标字段时月结仍安全补齐', () => {
    useGameStore.setState(state => {
      const { powerGoals: _goals, regionDevelopments: _dev, ...legacy } = state.worldState;
      return { worldState: legacy as typeof state.worldState };
    });
    expect(() => useGameStore.getState().nextMonth()).not.toThrow();
    const world = normalizeWorldState(useGameStore.getState().worldState);
    expect(world.powerGoals).toHaveLength(6);
  });
});
