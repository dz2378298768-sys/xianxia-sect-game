import { describe, it, expect } from 'vitest';
import { normalizeSavedDiscipleRelations } from './discipleMigration';

/**
 * 阶段 3 读档规整层单测：
 * 旧档按名存的关系（master / friends / daoPartner / rival / parents）
 * → 新档按 ID 存（masterId / friendIds / daoPartnerId / rivalId / parentIds）。
 * 覆盖：正常映射、重名取首个、未解析丢弃、脏数据过滤、自指过滤、幂等。
 */

const row = (id: string, name: string, extra: Record<string, unknown> = {}) => ({ id, name, ...extra });

describe('normalizeSavedDiscipleRelations — 旧档按名 → 按 ID', () => {
  it('把姓名解析成 ID，旧键剥离，师傅/好友/道侣/宿敌/父母都换轨', () => {
    const res = normalizeSavedDiscipleRelations([
      row('d1', '沈砚舟'),
      row('d2', '苏清蘅', { master: '沈砚舟', friends: ['沈砚舟'], daoPartner: '沈砚舟', rival: null }),
      row('d3', '沈小舟', { parents: ['沈砚舟', '苏清蘅'] }),
    ]);
    const [a, b, c] = res.disciples as unknown as Array<Record<string, unknown>>;

    expect(a.masterId).toBeNull();
    expect(a.friendIds).toEqual([]);
    expect(a.daoPartnerId).toBeNull();
    expect(a.rivalId).toBeNull();
    expect(b.masterId).toBe('d1');
    expect(b.friendIds).toEqual(['d1']);
    expect(b.daoPartnerId).toBe('d1');
    expect(b.rivalId).toBeNull();
    expect(c.parentIds).toEqual(['d1', 'd2']);

    // 旧键读一次即弃，避免两套字段并存
    for (const legacy of ['master', 'friends', 'daoPartner', 'rival', 'parents']) {
      expect(legacy in b).toBe(false);
      expect(legacy in c).toBe(false);
    }
    expect(res.unresolvedNames).toEqual([]);
  });

  it('存档内重名时关系归第一个出现的弟子，并记入 duplicateNames', () => {
    const res = normalizeSavedDiscipleRelations([
      row('m1', '云长老'),
      row('m2', '云长老'),
      row('s1', '林小徒', { master: '云长老', rival: '云长老' }),
    ]);
    const student = res.disciples[2];
    expect(student.masterId).toBe('m1');
    expect(student.rivalId).toBe('m1');
    expect(res.duplicateNames).toEqual(['云长老']);
  });

  it('找不到的姓名丢弃并记入 unresolvedNames；非字符串/空值等脏数据静默过滤', () => {
    const res = normalizeSavedDiscipleRelations([
      row('d1', '甲'),
      row('d2', '乙'),
      row('d3', '丙', {
        master: '已故长老',
        friends: ['查无此人', 123, null, '', '乙', '乙'],
        daoPartner: 42,
        rival: '乙',
        parents: '不是数组',
      }),
    ]);
    const c = res.disciples[2];
    expect(c.masterId).toBeNull();
    expect(c.friendIds).toEqual(['d2']); // 脏项丢弃 + 去重
    expect(c.daoPartnerId).toBeNull();
    expect(c.rivalId).toBe('d2');
    expect(c.parentIds).toBeUndefined();
    expect(res.unresolvedNames).toEqual(['已故长老', '查无此人']);
  });

  it('自指关系一律清掉：自己不能是自己的师傅、好友、道侣、宿敌或父母', () => {
    const res = normalizeSavedDiscipleRelations([
      row('d1', '甲', { master: '甲', friends: ['甲', '乙'], daoPartner: '甲', rival: '甲', parents: ['甲'] }),
      row('d2', '乙'),
    ]);
    const a = res.disciples[0];
    expect(a.masterId).toBeNull();
    expect(a.friendIds).toEqual(['d2']);
    expect(a.daoPartnerId).toBeNull();
    expect(a.rivalId).toBeNull();
    expect(a.parentIds).toBeUndefined();
  });

  it('已是新格式时原样通过，重复执行结果稳定（幂等）', () => {
    const legacy = [
      row('d1', '沈砚舟', { friends: ['苏清蘅'] }),
      row('d2', '苏清蘅', { master: '沈砚舟' }),
    ];
    const once = normalizeSavedDiscipleRelations(legacy);
    const twice = normalizeSavedDiscipleRelations(once.disciples);
    expect(twice.disciples).toEqual(once.disciples);
    expect(twice.duplicateNames).toEqual([]);
    expect(twice.unresolvedNames).toEqual([]);
  });

  it('新旧字段并存的半迁移对象：新字段为空时回落旧字段，新字段有效时以新字段为准', () => {
    const res = normalizeSavedDiscipleRelations([
      row('d1', '甲'),
      row('d2', '乙'),
      row('d3', '丙', { masterId: null, master: '甲', friendIds: [], friends: ['乙'] }),
      row('d4', '丁', { masterId: '乙', master: '甲', friendIds: ['甲'], friends: ['乙'] }),
    ]);
    expect(res.disciples[2].masterId).toBe('d1');
    expect(res.disciples[2].friendIds).toEqual(['d2']);
    expect(res.disciples[3].masterId).toBe('d2');
    expect(res.disciples[3].friendIds).toEqual(['d1']);
  });

  it('关系值直接是已存在 ID 时也认（不再当姓名去查）', () => {
    const res = normalizeSavedDiscipleRelations([
      row('d1', '甲'),
      row('d2', '乙', { master: 'd1' }),
    ]);
    expect(res.disciples[1].masterId).toBe('d1');
    expect(res.unresolvedNames).toEqual([]);
  });
});
