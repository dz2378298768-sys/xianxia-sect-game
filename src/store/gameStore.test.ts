import { describe, it, expect, beforeEach } from 'vitest';
import { useGameStore } from './gameStore';
import type { Building } from '@/types/building';

// 构造一座可升级的非居所建筑（丹堂 L1→L2）
function makePillHall(overrides: Partial<Building> = {}): Building {
  return {
    id: 'pill-1',
    type: 'pill_hall',
    name: '丹堂',
    level: 1,
    maxLevel: 3,
    status: 'active',
    baseOutput: { spiritStones: 5 },
    upgradeCosts: [
      { spiritStones: 600 },
      { spiritStones: 1500 },
    ],
    elderBonus: 0,
    discipleCapacity: 10,
    assignedDisciples: [],
    managerId: null,
    description: '',
    category: 'production',
    primaryOutput: 'pills',
    ...overrides,
  } as Building;
}

describe('upgradeBuilding / downgradeBuilding — 两类资源对称扣返', () => {
  beforeEach(() => {
    // 重置 store 到初始状态
    useGameStore.setState({
      spiritStones: 10000,
      reputation: 1000,
      buildings: [makePillHall()],
    });
  });

  it('升级扣除灵石（按配置 spiritStones）', () => {
    const store = useGameStore.getState();
    const ok = store.upgradeBuilding('pill-1');
    expect(ok).toBe(true);
    const after = useGameStore.getState();
    // L1→L2 费用：spiritStones 600
    expect(after.spiritStones).toBe(10000 - 600);
    expect(after.buildings[0].level).toBe(2);
  });

  it('灵石不足时拒绝升级', () => {
    useGameStore.setState({ spiritStones: 100 }); // 不足 600
    const store = useGameStore.getState();
    const ok = store.upgradeBuilding('pill-1');
    expect(ok).toBe(false);
    const after = useGameStore.getState();
    expect(after.spiritStones).toBe(100); // 未扣
    expect(after.buildings[0].level).toBe(1);
  });

  it('降级返还升级时消耗的灵石', () => {
    // 先升到 L2
    useGameStore.getState().upgradeBuilding('pill-1');
    const before = useGameStore.getState();
    const result = before.downgradeBuilding('pill-1');
    expect(result.success).toBe(true);
    expect(result.refundSpiritStones).toBe(600);
    const after = useGameStore.getState();
    // 返还后应回到升级前的资源水平
    expect(after.spiritStones).toBe(10000);
    expect(after.buildings[0].level).toBe(1);
  });

  it('旧存档中“首次免费”的升级档位不再生效，扣费与返还按配置对称', () => {
    // 旧存档建筑自带 [{ spiritStones: 0 }]，升级应以配置价 600 收取
    useGameStore.setState({
      spiritStones: 10000,
      buildings: [makePillHall({ id: 'legacy-1', upgradeCosts: [{ spiritStones: 0 }] })],
    });
    expect(useGameStore.getState().upgradeBuilding('legacy-1')).toBe(true);
    expect(useGameStore.getState().spiritStones).toBe(10000 - 600);

    // 升级时同步了配置费用，降级返还与支出对称
    const r = useGameStore.getState().downgradeBuilding('legacy-1');
    expect(r.success).toBe(true);
    expect(r.refundSpiritStones).toBe(600);
    expect(useGameStore.getState().spiritStones).toBe(10000);
  });
});

describe('关闭建筑 — 在岗弟子不再视为有工作', () => {
  it('关闭杂役堂后，驻守弟子开始累计“无工作”满意度损失', () => {
    useGameStore.getState().newGame('关闭建筑测试宗');
    const hall = useGameStore.getState().buildings.find(b => b.type === 'servant_hall')!;
    const discipleId = useGameStore.getState().disciples[0].id;
    useGameStore.getState().assignDiscipleToBuilding(discipleId, hall.id);
    expect(useGameStore.getState().buildings.find(b => b.id === hall.id)!.assignedDisciples).toContain(discipleId);

    useGameStore.getState().toggleBuilding(hall.id);
    useGameStore.getState().nextMonth();

    const after = useGameStore.getState().disciples.find(d => d.id === discipleId)!;
    expect(after.maxSatisfactionLossWork).toBeGreaterThanOrEqual(1);
  });
});

describe('nextMonth — 灭宗后冻结', () => {
  it('宗门已灭亡时推进月份直接返回：日期、财库、账本全部不变', () => {
    useGameStore.setState({
      gameStarted: true,
      sectCollapsed: true,
      sectCollapseReason: '测试：道统断绝。',
      year: 12,
      month: 6,
      spiritStones: -11456,
      reputation: -600,
      monthlyReport: null,
      reportView: null,
    });
    const before = useGameStore.getState();
    before.nextMonth();
    const after = useGameStore.getState();
    expect(after.year).toBe(12);
    expect(after.month).toBe(6);
    // 旧版本会继续按上月的收支漂移，负债越滚越大
    expect(after.spiritStones).toBe(-11456);
    expect(after.reputation).toBe(-600);
    expect(after.monthlyReport).toBeNull();
    expect(after.reportView).toBeNull();
  });

  it('重复调用同样幂等，且不消耗结算守卫额度', () => {
    useGameStore.setState({
      gameStarted: true,
      sectCollapsed: true,
      year: 3,
      month: 11,
      spiritStones: -3000,
    });
    const guardBefore = useGameStore.getState().settlementGuard;
    useGameStore.getState().nextMonth();
    useGameStore.getState().nextMonth();
    const after = useGameStore.getState();
    expect(after.year).toBe(3);
    expect(after.month).toBe(11);
    expect(after.spiritStones).toBe(-3000);
    // 提前返回不得改写守卫，否则玩家回退到正常局面后会被判为「本月已结算」
    expect(after.settlementGuard).toEqual(guardBefore);
  });

  it('重开山门后守卫解除，月份可正常推进（防止新局被永久冻结）', () => {
    useGameStore.setState({ gameStarted: true, sectCollapsed: true, year: 12, month: 6 });
    useGameStore.getState().newGame('测试宗');
    expect(useGameStore.getState().sectCollapsed).toBe(false);

    const { year, month } = useGameStore.getState();
    useGameStore.getState().nextMonth();
    const after = useGameStore.getState();
    // 新局的月份必须真的走了一步，否则守卫会变成玩家永远卡在开局的墓碑
    expect(after.year > year || after.month !== month).toBe(true);
  });
});

describe('openReport — 未读去重', () => {
  beforeEach(() => {
    useGameStore.setState({
      activeEventId: null,
      reportView: null,
      unreadReports: { monthly: true, quarterly: true, annual: true },
    });
  });

  it('打开季报时清除月报未读，年报仍保留', () => {
    useGameStore.getState().openReport('quarterly');
    expect(useGameStore.getState().unreadReports).toEqual({
      monthly: false,
      quarterly: false,
      annual: true,
    });
  });

  it('打开年报时清除季报与月报未读', () => {
    useGameStore.getState().openReport('annual');
    expect(useGameStore.getState().unreadReports).toEqual({
      monthly: false,
      quarterly: false,
      annual: false,
    });
  });
});

describe('assignDiscipleToBuilding — 换房不丢岗位', () => {
  const residence = {
    id: 'res-1',
    type: 'outer_residence',
    name: '外门居所',
    level: 1,
    maxLevel: 999,
    status: 'active',
    baseOutput: {},
    baseMaintenanceCost: 10,
    upgradeCosts: [],
    elderBonus: 0,
    discipleCapacity: 10,
    assignedDisciples: [],
    managerId: null,
    description: '',
    category: 'service',
    minDiscipleStatus: 'outer',
  } as unknown as Building;

  const worker = {
    id: 'd-1',
    name: '李四',
    age: 24,
    maxAge: 80,
    status: 'outer',
    realm: 'qi',
    realmStage: 'early',
    satisfaction: 70,
    assignedBuilding: 'pill-1',
    managingBuilding: null,
    contributionPoints: 0,
    avatarSeed: 3,
    attack: 10,
    defense: 10,
    dodge: 5,
    crit: 5,
    maxHp: 100,
    learnedSecrets: [],
    learnedBattles: [],
    buffs: [],
    masterId: null,
    friendIds: [],
    daoPartnerId: null,
    rivalId: null,
    apprenticeIds: [],
  } as unknown as never;

  it('分配到居所只改床位，不动工作岗位', () => {
    useGameStore.setState({
      spiritStones: 10000,
      buildings: [makePillHall({ assignedDisciples: ['d-1'] }), residence],
      disciples: [worker],
    });

    useGameStore.getState().assignDiscipleToBuilding('d-1', 'res-1');
    const after = useGameStore.getState();
    const hall = after.buildings.find(b => b.id === 'pill-1')!;
    const res = after.buildings.find(b => b.id === 'res-1')!;

    expect(hall.assignedDisciples).toContain('d-1');   // 差事还在
    expect(res.assignedDisciples).toContain('d-1');    // 床位也拿到了
    expect(after.disciples[0].assignedBuilding).toBe('pill-1'); // 「在哪干活」不被居所覆盖
  });

  it('换到另一处居所时不会同时占两张床', () => {
    const innerRes = { ...residence, id: 'res-2', type: 'inner_residence', name: '内门居所' } as unknown as Building;
    useGameStore.setState({
      buildings: [makePillHall({ assignedDisciples: ['d-1'] }), residence, innerRes],
      disciples: [Object.assign({}, worker, { status: 'inner' })], // inner_residence 配置门槛为 inner
    });

    useGameStore.getState().assignDiscipleToBuilding('d-1', 'res-2');
    const after = useGameStore.getState();
    expect(after.buildings.find(b => b.id === 'res-1')!.assignedDisciples).not.toContain('d-1');
    expect(after.buildings.find(b => b.id === 'res-2')!.assignedDisciples).toContain('d-1');
  });
});
