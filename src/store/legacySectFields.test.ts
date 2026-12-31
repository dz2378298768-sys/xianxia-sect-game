import { describe, expect, it } from 'vitest';
import { normalizeWorldState } from '@/store/worldBridge';
import { generateWorldSects } from '@/domain/worldSects';

/**
 * 阶段 5 守卫：OtherSect 九个停用外交字段的移除期限已到（阶段 4c 登记 → 阶段 5 执行）。
 * 旧档里仍带着这些字段（含旧档顶层 otherSects 迁移、以及 worldState.sects 内残余），
 * 读档规整后必须全部消失，且好感/关系仍按 favorability 派生，不抛错、不拒档。
 */
const RETIRED_FIELDS = [
  'baseFavorability', 'karmaFavorApplied', 'diplomaticStatus', 'tradeActive',
  'tradeFavorBonus', 'tradeInvestment', 'combatPowerAtTradeStart',
  'truceUntilYear', 'lastInteractionYear',
] as const;

function legacySect(index: number, overrides: Record<string, unknown> = {}): Record<string, unknown> {
  const sect = generateWorldSects(1, 'founding')[0];
  return {
    ...sect,
    favorability: index % 2 === 0 ? 12 : 88,
    baseFavorability: 50,
    karmaFavorApplied: -8,
    diplomaticStatus: index % 2 === 0 ? 'rival' : 'ally',
    tradeActive: true,
    tradeFavorBonus: 15,
    tradeInvestment: 999,
    combatPowerAtTradeStart: 1234,
    truceUntilYear: 40,
    lastInteractionYear: 39,
    ...overrides,
  };
}

describe('阶段 5：OtherSect 旧外交字段读档剥离', () => {
  it('顶层 otherSects 旧档迁移后，九个停用字段一个不留', () => {
    const legacy = [legacySect(0), legacySect(1)];
    const world = normalizeWorldState(undefined, legacy);
    expect(world.sects).toHaveLength(2);
    for (const sect of world.sects ?? []) {
      const record = sect as unknown as Record<string, unknown>;
      for (const field of RETIRED_FIELDS) {
        expect(field in record, `${field} 应被剥离`).toBe(false);
      }
      expect(sect.treatyIds).toEqual([]);
    }
    // 关系由好感派生：12 → 敌对，88 → 盟友
    expect(world.sects!.map(s => s.relation)).toEqual(['hostile', 'ally']);
  });

  it('worldState.sects 内残余的旧字段同样被剥离（不要求玩家换档）', () => {
    const dirty = [legacySect(2), legacySect(3)];
    const world = normalizeWorldState({ sects: dirty }, undefined);
    expect(world.sects).toHaveLength(2);
    for (const sect of world.sects ?? []) {
      const record = sect as unknown as Record<string, unknown>;
      for (const field of RETIRED_FIELDS) {
        expect(field in record, `${field} 应被剥离`).toBe(false);
      }
    }
  });
});
