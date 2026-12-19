import { describe, it, expect } from 'vitest';
import { computeBeastGardenYield, describeBeastGardenYield } from './beastEconomy';
import { createInitialDisciple } from '@/utils/gameLogic';
import type { Disciple } from '@/types/disciple';

function withBeast(type: Disciple['equippedBeast'], bond = 0): Disciple {
  const disciple = createInitialDisciple('outer', 'qi');
  disciple.equippedBeast = type;
  disciple.beastBonds = type ? { [type]: bond } : {};
  return disciple;
}

describe('灵兽经营产出', () => {
  it('没有装备灵兽时没有产出', () => {
    expect(computeBeastGardenYield([withBeast(null)])).toMatchObject({ herb: 0, spiritStones: 0 });
  });

  it('玉兔按灵契阶数产出灵草，阶数为 2 时是基础的 3 份', () => {
    const yieldResult = computeBeastGardenYield([withBeast('jade_rabbit', 2)]);
    expect(yieldResult.herb).toBe(12);
    expect(yieldResult.spiritStones).toBe(0);
    expect(yieldResult.byType.jade_rabbit).toBe(3);
  });

  it('金鹏按灵契阶数产出灵石，阶数为 1 时是基础的 2 份', () => {
    const yieldResult = computeBeastGardenYield([withBeast('golden_roc', 1)]);
    expect(yieldResult.spiritStones).toBe(50);
    expect(yieldResult.herb).toBe(0);
  });

  it('多名弟子的灵兽产出累加，并给出可读的月报说明', () => {
    const yieldResult = computeBeastGardenYield([
      withBeast('jade_rabbit', 1),
      withBeast('spirit_fox', 0),
    ]);
    expect(yieldResult.herb).toBe(8);
    expect(yieldResult.spiritStones).toBe(8);
    expect(describeBeastGardenYield(yieldResult)).toBe('灵草+8，灵石+8');
  });
});
