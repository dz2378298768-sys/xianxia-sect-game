import { describe, it, expect } from 'vitest';
import type { Disciple } from '@/types/disciple';
import { createInitialDisciple } from '@/utils/gameLogic';
import {
  RELATION_ADULT_AGE, MATCHMAKE_COOLDOWN_MONTHS, MEDIATION_COST, MATCHMAKE_COST,
  ENTRUST_DURATION_MONTHS, ENTRUST_CULTIVATION_BONUS, MAX_ACTIVE_ENTRUSTMENTS,
  matchmakePairKey, matchCompatibility, matchmakeCooldownMonths, matchmakeEligibility,
  applyMatchmake, mediateEligibility, applyMediation,
  entrustEligibility, createEntrustment, entrustmentCultivationBonus,
  advanceEntrustments, entrustmentOf,
  type Entrustment,
} from './discipleRelations';

let seq = 0;
function disciple(over: Partial<Disciple> = {}): Disciple {
  const base = createInitialDisciple('outer', 'qi');
  seq += 1;
  return {
    ...base,
    id: over.id ?? `d${seq}`,
    name: over.name ?? `弟子${seq}`,
    age: 20,
    status: 'outer',
    realm: 'qi',
    satisfaction: 60,
    friendIds: [],
    rivalId: null,
    daoPartnerId: null,
    masterId: null,
    apprenticeIds: [],
    milestones: [],
    ...over,
  };
}

const DATE = { year: 1, month: 6 };

describe('撮合良缘 · 规则', () => {
  it('成本常量：谢媒礼 80 灵石、冷却 12 个月', () => {
    expect(MATCHMAKE_COST).toBe(80);
    expect(MATCHMAKE_COOLDOWN_MONTHS).toBe(12);
    expect(MEDIATION_COST).toBe(60);
  });

  it('基本资格：成年未婚同门可撮合，给得出 10~95 的成功率', () => {
    const a = disciple({ name: '林清', satisfaction: 70 });
    const b = disciple({ name: '苏晚', satisfaction: 70 });
    const r = matchmakeEligibility(a, b, DATE);
    expect(r.ok).toBe(true);
    expect(r.chance).toBeGreaterThanOrEqual(10);
    expect(r.chance).toBeLessThanOrEqual(95);
  });

  it('拒绝：凡人 / 未成年 / 已有道侣 / 师徒 / 境界差超过两阶 / 自己 / 不在宗门', () => {
    const ok = disciple({ name: '甲' });
    expect(matchmakeEligibility(disciple({ status: 'mortal' }), ok, DATE).reason).toContain('凡俗');
    expect(matchmakeEligibility(disciple({ age: RELATION_ADULT_AGE - 1 }), ok, DATE).reason).toContain('年岁尚幼');
    expect(matchmakeEligibility(disciple({ daoPartnerId: '旧人' }), ok, DATE).reason).toContain('道侣');
    expect(matchmakeEligibility(disciple({ masterId: ok.id }), ok, DATE).reason).toContain('师徒');
    expect(matchmakeEligibility(disciple({ realm: 'nascent' }), ok, DATE).reason).toContain('境界相差太远');
    expect(matchmakeEligibility(ok, ok, DATE).reason).toContain('自己');
    expect(matchmakeEligibility(undefined, ok, DATE).reason).toContain('不在宗门');
  });

  it('成功率：性情亲和 / 已有交情 / 同门学艺 / 满意度高更易成，孤僻组合最低', () => {
    const friendlyA = disciple({ personality: 'friendly', satisfaction: 80 });
    const friendlyB = disciple({ personality: 'friendly', satisfaction: 80 });
    const lonerA = disciple({ personality: 'loner', satisfaction: 40 });
    const lonerB = disciple({ personality: 'loner', satisfaction: 40 });
    expect(matchCompatibility(friendlyA, friendlyB)).toBeGreaterThan(matchCompatibility(lonerA, lonerB));
    const friendsA = disciple({ personality: 'friendly', satisfaction: 80, friendIds: [friendlyB.id] });
    expect(matchCompatibility(friendsA, friendlyB)).toBeGreaterThan(matchCompatibility(friendlyA, friendlyB));
    const siblings = [
      disciple({ personality: 'friendly', satisfaction: 80, masterId: '掌门' }),
      disciple({ personality: 'friendly', satisfaction: 80, masterId: '掌门' }),
    ];
    expect(matchCompatibility(siblings[0], siblings[1])).toBeGreaterThan(matchCompatibility(friendlyA, friendlyB));
    const farGap = disciple({ realm: 'nascent', satisfaction: 80 });
    expect(matchCompatibility(friendlyA, farGap)).toBeLessThan(matchCompatibility(friendlyA, friendlyB));
    expect(matchCompatibility(friendlyA, friendlyB)).toBeLessThanOrEqual(95);
  });

  it('冷却：撮合未成后同对 12 个月内不可再提，满期解除', () => {
    const a = disciple();
    const b = disciple();
    const key = matchmakePairKey(a.id, b.id);
    expect(key).toBe(matchmakePairKey(b.id, a.id));
    const cooldowns = { [key]: { year: 1, month: 1 } };
    expect(matchmakeCooldownMonths(key, cooldowns, { year: 1, month: 1 })).toBe(MATCHMAKE_COOLDOWN_MONTHS);
    expect(matchmakeCooldownMonths(key, cooldowns, { year: 1, month: 7 })).toBe(6);
    expect(matchmakeCooldownMonths(key, cooldowns, { year: 2, month: 1 })).toBe(0);
    const blocked = matchmakeEligibility(a, b, { year: 1, month: 6 }, cooldowns);
    expect(blocked.ok).toBe(false);
    expect(blocked.reason).toContain('个月后再试');
    expect(matchmakeEligibility(a, b, { year: 2, month: 1 }, cooldowns).ok).toBe(true);
  });

  it('撮合成功：双方互为道侣与好友、清掉彼此宿怨、满意度 +8、留履历；不改原数组', () => {
    const a = disciple({ id: 'lin', name: '林清', satisfaction: 60, rivalId: 'su' });
    const b = disciple({ id: 'su', name: '苏晚', satisfaction: 55, rivalId: 'lin' });
    const before = [a, b];
    const out = applyMatchmake(before, a.id, b.id, true, DATE);
    expect(before[0].daoPartnerId).toBeNull();
    expect(out.changed).toBe(true);
    const na = out.disciples.find(d => d.id === a.id)!;
    const nb = out.disciples.find(d => d.id === b.id)!;
    expect(na.daoPartnerId).toBe('su');
    expect(nb.daoPartnerId).toBe('lin');
    expect(na.friendIds).toContain('su');
    expect(nb.friendIds).toContain('lin');
    expect(na.rivalId).toBeNull();
    expect(nb.rivalId).toBeNull();
    expect(na.satisfaction).toBe(68);
    expect(nb.satisfaction).toBe(63);
    expect(na.milestones?.[0].title).toBe('喜结道侣');
    expect(nb.milestones?.[0].title).toBe('喜结道侣');
  });

  it('撮合未成：不结道侣，先成好友、满意度 +2、不写喜结履历', () => {
    const a = disciple({ name: '甲', satisfaction: 50 });
    const b = disciple({ name: '乙', satisfaction: 50 });
    const out = applyMatchmake([a, b], a.id, b.id, false, DATE);
    const na = out.disciples.find(d => d.id === a.id)!;
    const nb = out.disciples.find(d => d.id === b.id)!;
    expect(na.daoPartnerId).toBeNull();
    expect(nb.daoPartnerId).toBeNull();
    expect(na.friendIds).toContain(b.id);
    expect(na.satisfaction).toBe(52);
    expect(na.milestones?.some(m => m.title === '喜结道侣')).toBe(false);
  });
});

describe('调解宿怨 · 规则', () => {
  it('只有存在宿怨（任一方向）时才可调解，无关或自己都不行', () => {
    const a = disciple({ id: 'a', name: '甲', rivalId: 'b' });
    const b = disciple({ id: 'b', name: '乙' });
    const c = disciple({ name: '丙' });
    expect(mediateEligibility(a, b).ok).toBe(true);
    expect(mediateEligibility(b, a).ok).toBe(true);
    expect(mediateEligibility(a, c).reason).toContain('并无宿怨');
    expect(mediateEligibility(a, a).reason).toContain('自己');
    expect(mediateEligibility(a, undefined).reason).toContain('不在宗门');
  });

  it('调解成功：双向解开彼此宿怨（不误伤第三方宿敌）、互为好友、满意度 +6、留履历', () => {
    const a = disciple({ id: 'a', name: '甲', rivalId: 'b', satisfaction: 40 });
    const b = disciple({ id: 'b', name: '乙', rivalId: 'c', satisfaction: 45 }); // 乙的宿敌其实是丙，只是被甲单方面记恨
    const c = disciple({ id: 'c', name: '丙', rivalId: 'b' });
    const out = applyMediation([a, b, c], a.id, b.id, DATE);
    const na = out.disciples.find(d => d.id === a.id)!;
    const nb = out.disciples.find(d => d.id === b.id)!;
    const nc = out.disciples.find(d => d.id === c.id)!;
    expect(na.rivalId).toBeNull();
    expect(nb.rivalId).toBe('c'); // 不误清乙对丙的宿怨
    expect(nc.rivalId).toBe('b');
    expect(na.friendIds).toContain('b');
    expect(nb.friendIds).toContain('a');
    expect(na.satisfaction).toBe(46);
    expect(nb.satisfaction).toBe(51);
    expect(na.milestones?.[0].title).toBe('宿怨冰释');
  });
});

describe('托付·照拂 · 规则', () => {
  it('资格：高境界/同境界师兄姐可托付；同辈、凡人、年幼、已有托付、嫌隙、师徒、上限均拒绝', () => {
    const senior = disciple({ name: '师兄', realm: 'foundation' });
    const junior = disciple({ name: '师弟', realm: 'qi' });
    expect(entrustEligibility(senior, junior, []).ok).toBe(true);
    expect(entrustEligibility(junior, senior, []).reason).toContain('不低于');
    expect(entrustEligibility( disciple({ realm: 'qi' }), disciple({ realm: 'foundation' }), []).reason).toContain('不低于');
    expect(entrustEligibility(disciple({ status: 'mortal' }), junior, []).reason).toContain('凡俗');
    expect(entrustEligibility(disciple({ age: 12 }), junior, []).reason).toContain('尚幼');
    expect(entrustEligibility(senior, senior, []).reason).toContain('自己');
    expect(entrustEligibility(senior, disciple({ rivalId: senior.id }), []).reason).toContain('嫌隙');
    expect(entrustEligibility(senior, disciple({ masterId: senior.id }), []).reason).toContain('师徒');

    const e1: Entrustment = {
      id: 'e1', holderId: 'x', holderName: '某甲', targetId: 'y', targetName: '某乙',
      startedAt: DATE, monthsTotal: 6, monthsLeft: 3,
    };
    expect(entrustEligibility(senior, junior, [e1]).ok).toBe(true); // 只有 1 桩、且与二人无关
    expect(entrustEligibility(disciple({ id: 'x', name: '某甲', realm: 'foundation' }), junior, [e1]).reason).toContain('托付未了');
    expect(entrustEligibility(senior, disciple({ id: 'y', name: '某乙', realm: 'qi' }), [e1]).reason).toContain('托付未了');

    const many: Entrustment[] = Array.from({ length: MAX_ACTIVE_ENTRUSTMENTS }, (_, i) => ({
      id: `m${i}`, holderId: `h${i}`, holderName: `师兄${i}`, targetId: `t${i}`, targetName: `师弟${i}`,
      startedAt: DATE, monthsTotal: 6, monthsLeft: 2,
    }));
    expect(entrustEligibility(senior, junior, many).reason).toContain(`最多托付 ${MAX_ACTIVE_ENTRUSTMENTS}`);
  });

  it('创建托付：6 个月期，被照拂者修炼加成 15，照拂者本人无加成', () => {
    const holder = disciple({ name: '师兄', realm: 'foundation' });
    const target = disciple({ name: '师弟', realm: 'qi' });
    const e = createEntrustment(holder, target, DATE);
    expect(e.monthsTotal).toBe(ENTRUST_DURATION_MONTHS);
    expect(e.monthsLeft).toBe(ENTRUST_DURATION_MONTHS);
    expect(e.holderId).toBe(holder.id);
    expect(e.targetId).toBe(target.id);
    expect(entrustmentCultivationBonus(target.id, [e])).toBe(ENTRUST_CULTIVATION_BONUS);
    expect(entrustmentCultivationBonus(holder.id, [e])).toBe(0);
    expect(entrustmentCultivationBonus('other', [e])).toBe(0);
    expect(entrustmentOf(target.id, [e])?.id).toBe(e.id);
  });

  it('月结推进：每月双方满意度 +1、剩余月数递减；第 6 个月期满结为好友、照拂者贡献 +20、双方留履历', () => {
    const holder = disciple({ name: '师兄', realm: 'foundation', satisfaction: 50, contributionPoints: 10, friendIds: [] });
    const target = disciple({ name: '师弟', realm: 'qi', satisfaction: 50, friendIds: [] });
    let list = [holder, target];
    let entrustments: Entrustment[] = [createEntrustment(holder, target, DATE)];

    for (let month = 1; month <= 5; month++) {
      const res = advanceEntrustments(entrustments, list, { year: 1, month: 6 + month });
      expect(res.completed).toHaveLength(0);
      expect(res.entrustments[0].monthsLeft).toBe(ENTRUST_DURATION_MONTHS - month);
      expect(res.notes).toHaveLength(0);
      list = res.disciples;
      entrustments = res.entrustments;
    }
    const after5 = { holder: list.find(d => d.id === holder.id)!, target: list.find(d => d.id === target.id)! };
    expect(after5.holder.satisfaction).toBe(55);
    expect(after5.target.satisfaction).toBe(55);
    expect(after5.holder.friendIds).not.toContain(target.id);

    const final = advanceEntrustments(entrustments, list, { year: 1, month: 12 });
    expect(final.completed).toHaveLength(1);
    expect(final.entrustments).toHaveLength(0);
    expect(final.disciples).not.toBe(list);
    const fh = final.disciples.find(d => d.id === holder.id)!;
    const ft = final.disciples.find(d => d.id === target.id)!;
    expect(fh.satisfaction).toBe(60);
    expect(ft.satisfaction).toBe(62);
    expect(fh.contributionPoints).toBe(30);
    expect(fh.friendIds).toContain(target.id);
    expect(ft.friendIds).toContain(holder.id);
    expect(fh.milestones?.some(m => m.title === '托付·照拂期满')).toBe(true);
    expect(ft.milestones?.some(m => m.title === '承蒙照拂')).toBe(true);
    expect(final.notes[0]).toContain('托付·照拂期满');
    expect(final.notes[0]).toContain('贡献 +20');
  });

  it('一方离宗：托付落空、写入账本说明并从进行列表移除；无托付时返回原引用', () => {
    const holder = disciple({ name: '师兄', realm: 'foundation' });
    const target = disciple({ name: '师弟', realm: 'qi' });
    const e = createEntrustment(holder, target, DATE);
    const gone = advanceEntrustments([e], [holder], { year: 2, month: 1 });
    expect(gone.broken).toHaveLength(1);
    expect(gone.entrustments).toHaveLength(0);
    expect(gone.notes[0]).toContain('落空');
    expect(gone.notes[0]).toContain('师弟');

    const empty = advanceEntrustments([], [holder, target], DATE);
    expect(empty.changed).toBe(false);
    expect(empty.disciples).toBeInstanceOf(Array);
    expect(empty.entrustments).toEqual([]);
  });
});
