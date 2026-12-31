import { describe, it, expect, beforeEach } from 'vitest';
import { useGameStore, mergeSavedGame } from './gameStore';
import { useClockStore } from './clockStore';
import { CURRENT_SAVE_FORMAT_VERSION } from '@/utils/saveSlots';
import { getMasterDiscipleCultivationBonus } from '@/utils/gameLogic';
import type { Disciple } from '@/types/disciple';

/**
 * 阶段 3 读档回归：旧存档里人物关系存的是姓名（master / friends / daoPartner / rival / parents），
 * 经 mergeSavedGame 规整后必须落成 ID（masterId / friendIds / daoPartnerId / rivalId / parentIds）、
 * 数量一致、重名不串、不升版本不拒档、幂等。
 */
describe('阶段 3 人物关系读档规整（旧姓名 → ID）', () => {
  beforeEach(() => {
    useGameStore.getState().newGame('认人宗');
    useClockStore.getState().reset();
  });

  /** 取当前存档里的弟子当底子，剥掉新字段后再按旧档形状（存姓名）的字段覆盖。 */
  function legacyRow(base: Disciple, id: string, name: string, legacy: Record<string, unknown>) {
    const row: Record<string, unknown> = { ...base, id, name, ...legacy };
    delete row.masterId;
    delete row.friendIds;
    delete row.daoPartnerId;
    delete row.rivalId;
    delete row.parentIds;
    return row;
  }

  function buildLegacySnapshot() {
    const state = useGameStore.getState();
    const b = state.disciples;
    const oldDisciples = [
      legacyRow(b[0], 'old-a', '云长老', { master: null, friends: ['苏清蘅', '苏清蘅', '已故长老'], daoPartner: null, rival: null }),
      legacyRow(b[1], 'old-b', '苏清蘅', { master: '云长老', friends: ['云长老'], daoPartner: null, rival: null }),
      legacyRow(b[2], 'old-c', '重名弟子', { master: '云长老', friends: [], daoPartner: null, rival: '林小徒' }),
      legacyRow(b[3], 'old-d', '重名弟子', { master: null, friends: [], daoPartner: null, rival: null }),
      legacyRow(b[4], 'old-e', '林小徒', {
        master: '重名弟子', friends: ['已故长老', '云长老'], daoPartner: null, rival: '重名弟子',
        parents: ['云长老', '苏清蘅'],
      }),
    ];
    return {
      ...state,
      saveFormatVersion: CURRENT_SAVE_FORMAT_VERSION,
      disciples: oldDisciples,
    } as unknown as ReturnType<typeof useGameStore.getState>;
  }

  it('旧档姓名映射为 ID，旧字段剥离；查无此人者丢弃；重名归第一个出现者', () => {
    const restored = mergeSavedGame(buildLegacySnapshot(), useGameStore.getState());
    expect(restored.unsupportedSaveNotice).toBeFalsy();
    const byId = new Map(restored.disciples.map(d => [d.id, d]));
    const a = byId.get('old-a')!;
    const b = byId.get('old-b')!;
    const c = byId.get('old-c')!;
    const e = byId.get('old-e')!;

    expect(a.masterId).toBeNull();
    expect(a.friendIds).toEqual(['old-b']); // 重复项与查无此人（已故长老）被清洗
    expect(b.masterId).toBe('old-a');
    expect(b.friendIds).toEqual(['old-a']);
    // 重名「重名弟子」两人：关系归第一个出现的 old-c
    expect(e.masterId).toBe('old-c');
    expect(e.rivalId).toBe('old-c');
    expect(e.friendIds).toEqual(['old-a']);
    expect(e.parentIds).toEqual(['old-a', 'old-b']);
    expect(c.rivalId).toBe('old-e');

    // 旧字段一律剥离
    for (const d of restored.disciples) {
      const raw = d as unknown as Record<string, unknown>;
      for (const legacy of ['master', 'friends', 'daoPartner', 'rival', 'parents']) {
        expect(raw[legacy]).toBeUndefined();
      }
    }
  });

  it('规整是幂等的：把规整后的状态再读一遍，关系不再变化', () => {
    const state = useGameStore.getState();
    const once = mergeSavedGame(buildLegacySnapshot(), state);
    const twice = mergeSavedGame(
      { ...once, saveFormatVersion: CURRENT_SAVE_FORMAT_VERSION },
      state,
    );
    const pick = (list: Disciple[]) => list.map(d => ({
      id: d.id, masterId: d.masterId, friendIds: d.friendIds,
      daoPartnerId: d.daoPartnerId, rivalId: d.rivalId, parentIds: d.parentIds,
    }));
    expect(pick(twice.disciples)).toEqual(pick(once.disciples));
  });

  it('重名之后按 ID 认人：同名的两位师傅，徒弟只认自己师傅那一份修炼加成', () => {
    // 重名「云长老」：一位金丹（+15%），一位炼气（+5%）；徒弟 IDs 指向炼气那位
    const golden: Disciple = { ...useGameStore.getState().disciples[0], id: 'm-golden', name: '云长老', realm: 'golden', realmStage: 'early' };
    const qi: Disciple = { ...useGameStore.getState().disciples[1], id: 'm-qi', name: '云长老', realm: 'qi', realmStage: 'early' };
    const student: Disciple = { ...useGameStore.getState().disciples[2], id: 's1', name: '林小徒', masterId: 'm-qi' };

    // 旧实现按姓名查第一个同名的（金丹）会错拿 15%；按 ID 认人应拿炼气师傅的 5%
    expect(getMasterDiscipleCultivationBonus(student, [golden, qi, student])).toBeCloseTo(0.05);
  });
});
