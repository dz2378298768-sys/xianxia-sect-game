import { describe, it, expect } from 'vitest';
import type { Disciple } from '@/types/disciple';
import {
  deriveIdentityFromStatus,
  deriveStatusFromIdentity,
  resolveIdentity,
  normalizeDiscipleIdentity,
  normalizeDiscipleIdentities,
  changeIdentity,
  composeCharacter,
  syncIdentityWithStatus,
  currentTenure,
  appointTenure,
  appointGuest,
  appointMaster,
  revokeSpecialIdentity,
  isSectIdentity,
  isTerminalIdentity,
} from './identityAuthority';

function makeDisciple(overrides: Partial<Disciple> = {}): Disciple {
  return {
    id: 'd1',
    name: '甲',
    status: 'outer',
    realm: 'qi',
    ...overrides,
  } as Disciple;
}

describe('身份权威层：玩法任命入口', () => {
  const date = { year: 5, month: 3 };

  it('礼聘客卿只改身份与任期，不动待遇与境界', () => {
    const d = makeDisciple({ status: 'inner', realm: 'foundation' });
    const guest = appointGuest(d, date);
    expect(resolveIdentity(guest)).toBe('guest');
    expect(guest.status).toBe('inner');
    expect(guest.realm).toBe('foundation');
    expect(currentTenure(guest, 'guest')?.positionType).toBe('guest');
    expect(guest.identityHistory?.at(-1)?.to).toBe('guest');
  });

  it('立掌门写入 sect_master 任期与历史', () => {
    const d = makeDisciple({ status: 'core', realm: 'golden' });
    const master = appointMaster(d, date);
    expect(resolveIdentity(master)).toBe('master');
    expect(master.status).toBe('core'); // 待遇不变
    expect(currentTenure(master, 'sect_master')?.positionType).toBe('sect_master');
  });

  it('撤销特殊身份回落到待遇阶位派生身份，并关闭任期', () => {
    const guest = appointGuest(makeDisciple({ status: 'inner' }), date);
    const restored = revokeSpecialIdentity(guest, { year: 6, month: 1 });
    expect(resolveIdentity(restored)).toBe('inner');
    expect(currentTenure(restored, 'guest')).toBeUndefined();
    expect(restored.identityHistory?.length ?? 0).toBeGreaterThanOrEqual(2);
  });

  it('普通弟子不受撤销操作影响', () => {
    const d = makeDisciple({ status: 'outer' });
    expect(revokeSpecialIdentity(d, date)).toBe(d);
  });
});

describe('身份权威层：派生与兼容', () => {
  it('six 待遇阶位能派生出对应社会身份', () => {
    expect(deriveIdentityFromStatus('mortal')).toBe('mortal');
    expect(deriveIdentityFromStatus('servant')).toBe('servant');
    expect(deriveIdentityFromStatus('outer')).toBe('outer');
    expect(deriveIdentityFromStatus('inner')).toBe('inner');
    expect(deriveIdentityFromStatus('core')).toBe('core');
    expect(deriveIdentityFromStatus('elder')).toBe('elder');
  });

  it('十档身份均可被识别，含掌门/客卿/离宗/已故', () => {
    for (const id of ['mortal', 'servant', 'outer', 'inner', 'core', 'elder', 'master', 'guest', 'departed', 'deceased']) {
      expect(isSectIdentity(id)).toBe(true);
    }
    expect(isSectIdentity('unknown')).toBe(false);
    expect(isTerminalIdentity('departed')).toBe(true);
    expect(isTerminalIdentity('deceased')).toBe(true);
    expect(isTerminalIdentity('core')).toBe(false);
  });

  it('老档缺字段时从 status 派生，且不误判为自定义身份', () => {
    const old = makeDisciple({ status: 'inner' });
    expect(resolveIdentity(old)).toBe('inner');
    const normalized = normalizeDiscipleIdentity(old);
    expect(normalized.identity).toBe('inner');
    expect(normalized.identityHistory).toEqual([]);
    expect(normalized.tenures).toEqual([]);
  });

  it('补全幂等：已带身份与历史的弟子不被重复派生或增殖', () => {
    const existing = makeDisciple({
      status: 'outer',
      identity: 'guest',
      identityHistory: [{ from: 'outer', to: 'guest', date: { year: 2, month: 3 }, reason: '聘为客卿' }],
      tenures: [{ positionType: 'guest', startedAt: { year: 2, month: 3 }, authority: 0, performance: 0 }],
    });
    const once = normalizeDiscipleIdentity(existing);
    expect(once).toBe(existing); // 无字段变化，原样返回
    const twice = normalizeDiscipleIdentities([once]);
    expect(twice[0].identity).toBe('guest');
    expect(twice[0].identityHistory).toHaveLength(1);
    expect(twice[0].tenures).toHaveLength(1);
  });

  it('非法身份值一律回退到 status 派生', () => {
    const bad = makeDisciple({ status: 'core', identity: 'corrupted' as unknown as Disciple['identity'] });
    expect(resolveIdentity(bad)).toBe('core');
    expect(normalizeDiscipleIdentity(bad).identity).toBe('core');
  });
});

describe('身份权威层：三分独立', () => {
  it('身份变化不自动改 status 与 realm', () => {
    const d = makeDisciple({ status: 'outer', realm: 'qi', identity: 'outer' });
    const changed = changeIdentity(d, 'guest', { year: 3, month: 1 }, '聘为客卿');
    expect(changed.identity).toBe('guest');
    expect(changed.status).toBe('outer'); // 待遇档没动
    expect(changed.realm).toBe('qi');     // 境界没动
  });

  it('身份变化写入可追溯历史，不覆盖', () => {
    const d = makeDisciple({ identity: 'outer' });
    const a = changeIdentity(d, 'inner', { year: 2, month: 1 }, '晋升内门');
    const b = changeIdentity(a, 'guest', { year: 4, month: 6 }, '聘为客卿');
    expect(b.identityHistory).toHaveLength(2);
    expect(b.identityHistory![0]).toMatchObject({ from: 'outer', to: 'inner' });
    expect(b.identityHistory![1]).toMatchObject({ from: 'inner', to: 'guest' });
  });

  it('相同身份不产生多余历史记录', () => {
    const d = makeDisciple({ identity: 'outer' });
    expect(changeIdentity(d, 'outer', { year: 2, month: 1 }, '无变化')).toBe(d);
  });

  it('可构造非标准组合：炼气境外门弟子 + 客卿身份 + 外门待遇', () => {
    const base = makeDisciple({ status: 'outer', realm: 'qi', identity: 'outer' });
    const composed = composeCharacter({
      base,
      identity: 'guest',
      status: 'outer',
      reason: '外门弟子兼客卿',
      date: { year: 5, month: 2 },
    });
    expect(composed.identity).toBe('guest');
    expect(composed.status).toBe('outer');
    expect(composed.realm).toBe('qi');
  });

  it('身份可反向派生待遇档（新建角色定月俸用）', () => {
    expect(deriveStatusFromIdentity('master')).toBe('elder');
    expect(deriveStatusFromIdentity('guest')).toBe('core');
    expect(deriveStatusFromIdentity('deceased')).toBe('outer');
  });
});

describe('身份权威层：月度同步（数值零风险红线）', () => {
  it('普通弟子晋升后身份跟随待遇阶位同步，并写入历史', () => {
    const d = makeDisciple({ status: 'inner', identity: 'outer' }); // status 已晋升但身份还是旧的
    const synced = syncIdentityWithStatus(d, { year: 6, month: 1 });
    expect(synced.identity).toBe('inner');
    expect(synced.status).toBe('inner'); // status 不动
    expect(synced.identityHistory).toHaveLength(1);
  });

  it('被手动设为客卿的弟子，身份不被自动晋升覆盖', () => {
    const guest = changeIdentity(
      makeDisciple({ status: 'outer', identity: 'outer' }),
      'guest', { year: 2, month: 1 }, '聘为客卿',
    );
    const withNewStatus: Disciple = { ...guest, status: 'inner' }; // 待遇升到内门
    const synced = syncIdentityWithStatus(withNewStatus, { year: 7, month: 1 });
    expect(synced.identity).toBe('guest'); // 客卿身份保留
    expect(synced.status).toBe('inner');   // 待遇照常晋升
  });

  it('掌门/离宗/已故身份永不被自动同步覆盖', () => {
    for (const special of ['master', 'departed', 'deceased'] as const) {
      const d = makeDisciple({ status: 'outer', identity: special });
      const synced = syncIdentityWithStatus(d, { year: 8, month: 1 });
      expect(synced.identity).toBe(special);
    }
  });

  it('身份已与待遇一致时不产生多余历史', () => {
    const d = makeDisciple({ status: 'core', identity: 'core', identityHistory: [], tenures: [] });
    const synced = syncIdentityWithStatus(d, { year: 8, month: 1 });
    expect(synced).toBe(d); // 字段齐全且无需变更时原样返回
    expect(synced.identityHistory).toHaveLength(0);
  });
});

describe('身份权威层：职位任期', () => {
  it('关键职位只能有一名现任：新任命关闭旧任期', () => {
    const d = makeDisciple({
      tenures: [{ positionType: 'hall_master', facilityId: 'pill_hall', startedAt: { year: 1, month: 1 }, authority: 5, performance: 60 }],
    });
    const appointed = appointTenure(d, {
      positionType: 'hall_master', facilityId: 'forge_hall', startedAt: { year: 3, month: 4 }, authority: 6, performance: 70,
    });
    expect(appointed.tenures).toHaveLength(2);
    expect(appointed.tenures![0].endedAt).toEqual({ year: 3, month: 4 });
    expect(currentTenure(appointed, 'hall_master')?.facilityId).toBe('forge_hall');
  });

  it('已结束的任期不被视为现任', () => {
    const d = makeDisciple({
      tenures: [{ positionType: 'elder', startedAt: { year: 1, month: 1 }, endedAt: { year: 2, month: 1 }, authority: 8, performance: 80 }],
    });
    expect(currentTenure(d, 'elder')).toBeUndefined();
  });
});
