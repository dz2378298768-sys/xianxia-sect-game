import { describe, it, expect } from 'vitest';
import { deriveRelation, refreshSectRelations } from '@/utils/worldGenerator';
import type { OtherSect } from '@/types/game';

function sect(over: Partial<OtherSect> = {}): OtherSect {
  return {
    id: 's1', name: '青云宗', level: 'known', alignment: 'righteous',
    relation: 'neutral', combatPower: 500, discipleCount: 40, distance: 300,
    specialty: '剑修', description: '',
    favorability: 50, baseFavorability: 50, karmaFavorApplied: 0,
    diplomaticStatus: 'neutral', tradeActive: false, tradeFavorBonus: 0,
    tradeInvestment: 0, combatPowerAtTradeStart: 0,
    truceUntilYear: null, lastInteractionYear: null,
    ...over,
  };
}

describe('天下宗门关系 · 由正邪度派生', () => {
  it('正道宗门：本宗越偏魔越敌对，越偏正越友好', () => {
    expect(deriveRelation('righteous', 0, 'neutral')).toBe('neutral');
    expect(deriveRelation('righteous', -25, 'neutral')).toBe('wary');
    expect(deriveRelation('righteous', -80, 'neutral')).toBe('hostile');
    expect(deriveRelation('righteous', 40, 'neutral')).toBe('friendly');
  });

  it('魔道宗门相反：本宗偏正时它敌对', () => {
    expect(deriveRelation('demonic', 80, 'neutral')).toBe('hostile');
    expect(deriveRelation('demonic', -40, 'neutral')).toBe('friendly');
  });

  it('同盟不会被月结擅自解除，只能由外交契约处理', () => {
    expect(deriveRelation('righteous', -100, 'ally')).toBe('ally');
  });

  it('关系稳定：同一份正邪度反复刷新不会抖动', () => {
    const once = refreshSectRelations([sect()], -70);
    const twice = refreshSectRelations(once, -70);
    expect(once[0].relation).toBe('hostile');
    expect(twice[0].relation).toBe('hostile');
    expect(twice[0]).toBe(once[0]); // 无变化时返回原对象，不制造无意义的新引用
  });

  it('好感度仍按基础值 + 正邪修正 + 交易加成显示，且钳制在 0-100', () => {
    const [s] = refreshSectRelations([sect({ baseFavorability: 90, karmaFavorApplied: -30, tradeFavorBonus: 20 })], 0);
    expect(s.favorability).toBe(80);
  });
});
