import { describe, it, expect } from 'vitest';
import { autoAssignResidence, monthlyReassign } from './gameLogic';
import type { Building } from '@/types/building';
import type { Disciple } from '@/types/disciple';

/**
 * 居所分配回归测试。
 * 背景：随机乱点测试发现「外门居所 14/10」超编 —— 满员的关闭居所在复活分支漏了容量校验，
 * 每次复活都会硬塞一个人进去，超编再也消化不掉。这里把两条路径都钉死。
 */

function makeResidence(overrides: Partial<Building> = {}): Building {
  return {
    id: 'res-1',
    type: 'outer_residence',
    name: '外门居所',
    level: 1,
    maxLevel: 5,
    status: 'active',
    baseOutput: {},
    baseMaintenanceCost: 0,
    upgradeCosts: [],
    elderBonus: 0,
    discipleCapacity: 10,
    assignedDisciples: [],
    managerId: null,
    description: '',
    category: 'residence',
    ...overrides,
  } as unknown as Building;
}

function makeDisciple(overrides: Partial<Disciple> = {}): Disciple {
  return {
    id: 'd-1',
    name: '张三',
    age: 24,
    maxAge: 80,
    status: 'outer',
    realm: 'qi',
    realmStage: 'early',
    realmProgress: 0,
    cultivationSpeed: 1,
    contributionPoints: 0,
    assignedBuilding: null,
    managingBuilding: null,
    joinDate: { year: 1, month: 1 },
    satisfaction: 70,
    attack: 10,
    defense: 10,
    dodge: 5,
    crit: 5,
    maxHp: 100,
    avatarSeed: 1,
    master: null,
    friends: [],
    daoPartner: null,
    rival: null,
    apprenticeIds: [],
    isBreakingThrough: false,
    isAttendingLecture: false,
    isLecturing: false,
    isLearningSecret: false,
    learnedSecrets: [],
    learnedTechnique: null,
    learnedBattles: [],
    learningBook: null,
    deducingBook: null,
    buffs: [],
    ...overrides,
  } as unknown as Disciple;
}

describe('居所分配：关闭居所的复活必须校验容量', () => {
  it('满员的关闭居所不会被复活来塞人（宁可无居所）', () => {
    const full = makeResidence({
      status: 'closed',
      assignedDisciples: Array.from({ length: 10 }, (_, i) => `t-${i}`),
    });
    const result = autoAssignResidence(makeDisciple({ id: 'newcomer' }), [full]);

    expect(result.buildingId).toBeNull();
    expect(result.newBuildings[0].status).toBe('closed');
    expect(result.newBuildings[0].assignedDisciples).toHaveLength(10);
  });

  it('有空床位的关闭居所会被复活并正常入住', () => {
    const partial = makeResidence({
      status: 'closed',
      assignedDisciples: ['t-0', 't-1'],
    });
    const result = autoAssignResidence(makeDisciple({ id: 'newcomer' }), [partial]);

    expect(result.buildingId).toBe('res-1');
    expect(result.newBuildings[0].status).toBe('active');
    expect(result.newBuildings[0].assignedDisciples).toContain('newcomer');
  });

  it('同一弟子不会被重复登记（重复分配不占双份床位）', () => {
    const res = makeResidence({ assignedDisciples: ['d-1'] });
    const result = autoAssignResidence(makeDisciple({ id: 'd-1' }), [res]);
    const assigned = result.newBuildings[0].assignedDisciples.filter(id => id === 'd-1');
    expect(assigned).toHaveLength(1);
  });
});

describe('monthlyReassign：存量超编自愈', () => {
  it('把超编居所裁回容量，多出来的人下一轮重新争床位', () => {
    const overfull = makeResidence({
      assignedDisciples: Array.from({ length: 14 }, (_, i) => `t-${i}`),
    });
    // 14 名外门弟子都在外门居所里，没有第二处居所可用
    const disciples = Array.from({ length: 14 }, (_, i) =>
      makeDisciple({ id: `t-${i}`, status: 'outer', assignedBuilding: null }),
    );

    const result = monthlyReassign(disciples, [overfull]);
    const res = result.buildings.find(b => b.id === 'res-1')!;

    expect(res.assignedDisciples.length).toBeLessThanOrEqual(res.discipleCapacity);
    expect(res.assignedDisciples).toHaveLength(10);
    // 被裁下来的人不应凭空消失
    expect(result.disciples).toHaveLength(14);
  });

  it('去重后不超编的居所保持原状', () => {
    const res = makeResidence({ assignedDisciples: ['a', 'b', 'b'] });
    const result = monthlyReassign(
      [makeDisciple({ id: 'a' }), makeDisciple({ id: 'b' })],
      [res],
    );
    const after = result.buildings.find(b => b.id === 'res-1')!;
    expect(after.assignedDisciples).toEqual(['a', 'b']);
  });
});
