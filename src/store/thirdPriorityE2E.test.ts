import { describe, expect, it, vi } from 'vitest';
import { useGameStore } from './gameStore';
import { createInitialDisciple } from '@/utils/gameLogic';
import type { Disciple } from '@/types/disciple';
import type { Building } from '@/types/building';

import { buildingCapacity } from '@/domain/buildingLookup';
function adult(id: string, name: string, patch: Partial<Disciple> = {}): Disciple {
  const base = createInitialDisciple('outer', 'qi', 'founding');
  return {
    ...base,
    id,
    name,
    age: 24,
    satisfaction: 80,
    personality: 'friendly',
    friendIds: [],
    rivalId: null,
    daoPartnerId: null,
    masterId: null,
    apprenticeIds: [],
    milestones: [],
    buffs: [],
    assignedBuilding: null,
    contributionPoints: 0,
    ...patch,
  };
}

function workBuilding(
  base: Building,
  id: string,
  name: string,
  patch: Partial<Building> = {},
): Building {
  return {
    ...base,
    id,
    name,
    type: 'spirit_farm',
    status: 'active',
    assignedDisciples: [],
    managerId: null,
    ...patch,
  };
}

describe('第三优先：关系动作 E2E', () => {
  it('撮合良缘：成功扣 80 灵石、互结道侣并写入宗门史与月结账本备注', () => {
    const store = useGameStore;
    store.getState().newGame('牵线测试宗');
    store.setState({
      disciples: [adult('a', '林青'), adult('b', '苏白')],
      spiritStones: 500,
      sectHistory: [],
      pendingLedgerNotes: [],
    });
    const roll = vi.spyOn(Math, 'random').mockReturnValue(0.01);
    try {
      const res = store.getState().matchmakeDisciples('a', 'b');
      expect(res.ok).toBe(true);
      expect(res.success).toBe(true);
      expect(res.chance).toBeGreaterThanOrEqual(10);
      const after = store.getState();
      expect(after.spiritStones).toBe(420);
      const na = after.disciples.find(d => d.id === 'a')!;
      const nb = after.disciples.find(d => d.id === 'b')!;
      expect(na.daoPartnerId).toBe('b');
      expect(nb.daoPartnerId).toBe('a');
      expect(na.friendIds).toContain('b');
      expect(na.milestones.some(m => m.title.includes('喜结道侣'))).toBe(true);
      expect(after.sectHistory[0].type).toBe('relation_action');
      expect(after.pendingLedgerNotes.some(n => n.includes('80 灵石'))).toBe(true);
      expect(after.notifications[0].title).toContain('喜结道侣');
    } finally {
      roll.mockRestore();
    }
  });

  it('撮合未成：只结好友不结道侣，进入 12 个月冷却，次年方可再撮合', () => {
    const store = useGameStore;
    store.getState().newGame('牵线测试宗');
    store.setState({
      disciples: [adult('a', '林青'), adult('b', '苏白')],
      spiritStones: 500,
      sectHistory: [],
      pendingLedgerNotes: [],
    });
    const roll = vi.spyOn(Math, 'random').mockReturnValue(0.99);
    try {
      const res = store.getState().matchmakeDisciples('a', 'b');
      expect(res.ok).toBe(true);
      expect(res.success).toBe(false);
      expect(store.getState().spiritStones).toBe(420);
      const na = store.getState().disciples.find(d => d.id === 'a')!;
      expect(na.daoPartnerId).toBeNull();
      expect(na.friendIds).toContain('b');
      expect(store.getState().pendingLedgerNotes.some(n => n.includes('撮合良缘'))).toBe(true);
      expect(store.getState().notifications[0].title).toContain('撮合未成');

      const again = store.getState().matchmakeDisciples('a', 'b');
      expect(again.ok).toBe(false);
      expect(again.reason).toContain('上次撮合未成');

      const { year } = store.getState();
      store.setState({ year: year + 1 });
      const later = store.getState().matchmakeDisciples('a', 'b');
      expect(later.reason ?? '').not.toContain('上次撮合未成');
    } finally {
      roll.mockRestore();
    }
  });

  it('调解宿怨：双向解怨、互加好友、扣 60 灵石涨 2 点 karma，不误伤指向第三人的宿怨', () => {
    const store = useGameStore;
    store.getState().newGame('调解测试宗');
    store.setState({
      disciples: [
        adult('a', '石烈', { rivalId: 'b' }),
        adult('b', '云舒', { rivalId: 'a' }),
        adult('c', '旁人', { rivalId: 'b' }),
      ],
      spiritStones: 500,
      karma: 0,
      sectHistory: [],
      pendingLedgerNotes: [],
    });
    const res = store.getState().mediateRivals('a', 'b');
    expect(res.ok).toBe(true);
    const after = store.getState();
    expect(after.spiritStones).toBe(440);
    expect(after.karma).toBe(2);
    const na = after.disciples.find(d => d.id === 'a')!;
    const nb = after.disciples.find(d => d.id === 'b')!;
    const nc = after.disciples.find(d => d.id === 'c')!;
    expect(na.rivalId).toBeNull();
    expect(nb.rivalId).toBeNull();
    expect(nc.rivalId).toBe('b');
    expect(na.friendIds).toContain('b');
    expect(nb.friendIds).toContain('a');
    expect(na.satisfaction).toBe(86);
    expect(na.milestones.some(m => m.title === '宿怨冰释')).toBe(true);
    expect(after.sectHistory[0].type).toBe('relation_action');
    expect(after.pendingLedgerNotes.some(n => n.includes('60 灵石'))).toBe(true);
    expect(after.notifications[0].title).toBe('调解宿怨');
  });

  it('托付照拂：立约后逐月推进，第 6 个月期满结为好友、贡献 +20 并留履历与宗门史', () => {
    const store = useGameStore;
    store.getState().newGame('托付测试宗');
    store.setState({
      disciples: [
        adult('h', '柳师', { status: 'inner', realm: 'foundation' }),
        adult('t', '小满', { satisfaction: 70 }),
      ],
      spiritStones: 500,
      sectHistory: [],
      pendingLedgerNotes: [],
      entrustments: [],
    });
    const res = store.getState().entrustDisciple('h', 't');
    expect(res.ok).toBe(true);
    expect(store.getState().entrustments).toHaveLength(1);
    expect(store.getState().entrustments![0].monthsLeft).toBe(6);
    expect(store.getState().sectHistory[0].type).toBe('relation_action');
    expect(store.getState().pendingLedgerNotes.some(n => n.includes('托付·照拂'))).toBe(true);

    const roll = vi.spyOn(Math, 'random').mockReturnValue(0.99);
    try {
      for (let i = 0; i < 5; i++) store.getState().nextMonth();
      const mid = store.getState();
      expect(mid.entrustments).toHaveLength(1);
      expect(mid.entrustments![0].monthsLeft).toBe(1);
      store.getState().nextMonth();
    } finally {
      roll.mockRestore();
    }

    const done = store.getState();
    expect(done.entrustments ?? []).toHaveLength(0);
    const h = done.disciples.find(d => d.id === 'h')!;
    const t = done.disciples.find(d => d.id === 't')!;
    expect(h.friendIds).toContain('t');
    expect(t.friendIds).toContain('h');
    expect(h.contributionPoints).toBeGreaterThanOrEqual(20);
    expect(h.milestones?.some(m => m.title === '托付·照拂期满')).toBe(true);
    expect(t.milestones?.some(m => m.title === '承蒙照拂')).toBe(true);
    expect(done.sectHistory.some(e => e.type === 'relation_action' && e.title.includes('托付·照拂期满'))).toBe(true);
    expect(done.notifications.some(n => n.title.includes('托付·照拂期满'))).toBe(true);
    const ledgers = [done.sectLedger.currentMonth, ...done.sectLedger.history].filter(Boolean);
    expect(ledgers.some(l => l!.entries.some(e => e.reason.includes('托付·照拂期满')))).toBe(true);
  });
});

describe('第三优先：批量分配与一键补位 E2E', () => {
  it('批量上岗受容量限制，一键补位填满空岗且不拆已有岗位，批量撤回保留居所', () => {
    const store = useGameStore;
    store.getState().newGame('派工测试宗');
    const base = store.getState().buildings[0];
    const farm = workBuilding(base, 'farm', '灵田');
    const farmCap = buildingCapacity(farm);
    const mine = workBuilding(base, 'mine', '灵矿', { type: 'spirit_mine' });
    const res = workBuilding(base, 'res', '外门居所', { type: 'outer_residence' });
    const elderly = adult('old', '长老', { status: 'elder' });
    // 多 1 名弟子抢灵田：满 farmCap 席，最后一名溢出
    const extraIds = Array.from({ length: farmCap - 2 }, (_, i) => `f${i}`);
    const extraDs = extraIds.map((id, i) => adult(id, `灵田常驻${i}`));
    store.setState({
      disciples: [adult('a', '阿甲'), adult('b', '阿乙'), adult('c', '阿丙'), ...extraDs, elderly],
      buildings: [farm, mine, res],
    });
    store.getState().batchAssignDisciples(extraIds, 'farm');

    const r1 = store.getState().batchAssignDisciples(['a', 'b', 'c'], 'farm');
    expect(r1.ok).toBe(true);
    expect(r1.assigned).toBe(2);
    expect(r1.skipped).toBe(1);
    expect(store.getState().buildings.find(x => x.id === 'farm')!.assignedDisciples).toHaveLength(farmCap);
    expect(store.getState().disciples.find(d => d.id === 'c')!.assignedBuilding).toBeNull();

    const r2 = store.getState().fillVacantPosts();
    expect(r2.ok).toBe(true);
    expect(r2.assigned).toBe(1);
    expect(store.getState().disciples.find(d => d.id === 'c')!.assignedBuilding).toBe('mine');
    expect(store.getState().disciples.find(d => d.id === 'old')!.assignedBuilding).toBeNull();
    expect(store.getState().fillVacantPosts().ok).toBe(false);

    // 让阿甲住进居所：只换房，不动灵田岗位
    store.getState().assignDiscipleToBuilding('a', 'res');
    expect(store.getState().disciples.find(d => d.id === 'a')!.assignedBuilding).toBe('farm');
    expect(store.getState().buildings.find(x => x.id === 'res')!.assignedDisciples).toContain('a');

    const r3 = store.getState().batchAssignDisciples(['a', 'b'], null);
    expect(r3.ok).toBe(true);
    expect(r3.assigned).toBe(2);
    const after = store.getState();
    expect(after.disciples.find(d => d.id === 'a')!.assignedBuilding).toBeNull();
    expect(after.disciples.find(d => d.id === 'b')!.assignedBuilding).toBeNull();
    const farmIds = after.buildings.find(x => x.id === 'farm')!.assignedDisciples;
    expect(farmIds).not.toContain('a');
    expect(farmIds).not.toContain('b');
    expect(farmIds).toEqual(expect.arrayContaining(extraIds));
    expect(after.buildings.find(x => x.id === 'res')!.assignedDisciples).toContain('a');
  });

  it('批量分配遇身份门槛时逐人跳过并给出原因汇总', () => {
    const store = useGameStore;
    store.getState().newGame('门槛测试宗');
    const base = store.getState().buildings[0];
    // 真实配置门槛：丹堂要求 outer，servant 弟子被门槛拦下
    const coreHall = workBuilding(base, 'core-hall', '丹堂', {
      type: 'pill_hall',
    });
    store.setState({
      disciples: [
        adult('low', '杂役弟子', { status: 'servant' }),
        adult('high', '外门弟子', { status: 'outer' }),
      ],
      buildings: [coreHall],
    });
    const res = store.getState().batchAssignDisciples(['low', 'high'], 'core-hall');
    expect(res.ok).toBe(true);
    expect(res.assigned).toBe(1);
    expect(res.skipped).toBe(1);
    expect(res.reason).toContain('身份不足');
    expect(store.getState().disciples.find(d => d.id === 'low')!.assignedBuilding).toBeNull();
    expect(store.getState().disciples.find(d => d.id === 'high')!.assignedBuilding).toBe('core-hall');
    expect(store.getState().batchAssignDisciples([], 'core-hall').ok).toBe(false);
  });
});
