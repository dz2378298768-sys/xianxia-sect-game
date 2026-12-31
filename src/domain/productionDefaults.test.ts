import { describe, it, expect } from 'vitest';
import { getDefaultProductionTargets, pickDefaultProductionTarget } from './productionDefaults';

describe('默认生产目标：只从已解锁配方里挑', () => {
  const initial = {
    pills: ['recovery_pill'] as const,
    artifacts: ['flying_sword'] as const,
    talismans: ['fire_talisman'] as const,
  };

  it('开局解锁状态下，丹堂默认回气丹而非未解锁的筑基丹', () => {
    expect(pickDefaultProductionTarget('pill_hall', initial)).toEqual({ pillType: 'recovery_pill' });
  });

  it('开局解锁状态下，炼器堂默认飞剑、符堂默认火符', () => {
    expect(pickDefaultProductionTarget('forge_hall', initial)).toEqual({ artifactType: 'flying_sword' });
    expect(pickDefaultProductionTarget('talisman_hall', initial)).toEqual({ talismanType: 'fire_talisman' });
  });

  it('没有任何已解锁配方时不塞不可产的目标', () => {
    const none = { pills: [], artifacts: [], talismans: [] };
    expect(pickDefaultProductionTarget('pill_hall', none)).toBeNull();
    expect(pickDefaultProductionTarget('forge_hall', none)).toBeNull();
    expect(pickDefaultProductionTarget('talisman_hall', none)).toBeNull();
    expect(getDefaultProductionTargets('pill_hall', none)).toEqual([]);
  });

  it('新建筑只填第一个槽位，其余留空', () => {
    const targets = getDefaultProductionTargets('pill_hall', initial);
    expect(targets.length).toBeGreaterThanOrEqual(1);
    expect(targets[0]).toEqual({ pillType: 'recovery_pill' });
    for (const slot of targets.slice(1)) expect(slot).toEqual({});
  });

  it('非加工生产建筑不生成生产目标', () => {
    expect(getDefaultProductionTargets('servant_hall', initial)).toEqual([]);
  });

  it('解锁筑基丹后，新建丹堂优先默认筑基丹', () => {
    const unlocked = { ...initial, pills: ['recovery_pill', 'foundation_pill'] as const };
    expect(pickDefaultProductionTarget('pill_hall', unlocked)).toEqual({ pillType: 'foundation_pill' });
  });
});
