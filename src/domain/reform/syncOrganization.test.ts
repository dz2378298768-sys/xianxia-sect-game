import { describe, expect, it } from 'vitest';
import type { Disciple } from '@/types/disciple';
import type { Character, ReformOrganizationState } from './types';
import { syncOrganizationFromDisciples, talentToAttributes } from './characters';

const YEAR = 5;

function makeDisciple(over: Partial<Disciple> = {}): Disciple {
  return {
    id: 'd1', name: '甲', age: 20, realm: 'qi', realmStage: 'early',
    hiddenTalents: {
      rootBone: 40, spiritRhythm: 82, constitution: 55, daoFate: 76,
      spiritRoots: [],
    },
    personality: 'aggressive', ambition: 'revenge', background: 'beast_tamer',
    masterId: 'd2', friendIds: ['d2', 'd3'],
    milestones: [], joinedDate: { year: 1, month: 1 },
    ...over,
  } as unknown as Disciple;
}

function makeCharacter(over: Partial<Character> = {}): Character {
  return {
    id: 'd1', name: '甲', birthYear: YEAR - 20, age: 20, status: 'active', identity: 'outer',
    realm: 'qi', realmStage: 'early', roleIds: ['pill_hall'], positionIds: ['pos-1'],
    parentCharacterIds: [], knownTalents: [], mentorId: 'd2', friendIds: [],
    attributes: {
      cultivation: 0, physique: 0, comprehension: 0, craft: 0,
      management: 66, teaching: 44, loyalty: 77, prestige: 33, ambition: 22,
    },
    health: 'healthy', attention: 'core', history: [{ id: 'h1', date: { year: 1, month: 1 }, type: 'joined', summary: 'x', importance: 'major' }],
    ...over,
  };
}

function makeOrg(chars: Character[]): ReformOrganizationState {
  return {
    characters: Object.fromEntries(chars.map(c => [c.id, c])),
    positions: {}, leadership: { successionCandidateIds: [] },
  } as ReformOrganizationState;
}

describe('天赋映射唯一口径', () => {
  it('道缘→悟性、灵韵→工巧，不与开局投影漂移', () => {
    const attrs = talentToAttributes({
      rootBone: 40, spiritRhythm: 82, constitution: 55, daoFate: 76, spiritRoots: [],
    });
    expect(attrs).toMatchObject({ cultivation: 40, physique: 55, comprehension: 76, craft: 82 });
  });
});

describe('增量同步：政务账持续跟随弟子账', () => {
  it('四项天赋/政治画像/境界阶段/好友/师承按弟子账刷新', () => {
    const org = makeOrg([makeCharacter(), makeCharacter({ id: 'd2', name: '乙' }), makeCharacter({ id: 'd3', name: '丙' })]);
    const d = makeDisciple({ realm: 'qi', realmStage: 'late', age: 26 });
    const next = syncOrganizationFromDisciples(org, [d, makeDisciple({ id: 'd2', name: '乙', masterId: null }), makeDisciple({ id: 'd3', name: '丙', masterId: null })], YEAR);
    const c = next.characters.d1;
    expect(c.attributes).toMatchObject({ cultivation: 40, physique: 55, comprehension: 76, craft: 82 });
    expect(c.realmStage).toBe('late');
    expect(c.age).toBe(26);
    expect(c.friendIds).toEqual(['d2', 'd3']);
    expect(c.mentorId).toBe('d2');
    // 政治画像：好斗→武修、复仇→武修、驯兽→武修
    expect((c.politicalBias?.martial ?? 0)).toBeGreaterThan(0);
  });

  it('政务账自治字段原样保留：岗位/身份/忠诚/威望/管理/传道/履历/关注度', () => {
    const before = makeCharacter();
    const org = makeOrg([before]);
    const next = syncOrganizationFromDisciples(org, [makeDisciple({ masterId: null, friendIds: [] })], YEAR);
    const c = next.characters.d1;
    expect(c.roleIds).toEqual(['pill_hall']);
    expect(c.positionIds).toEqual(['pos-1']);
    expect(c.identity).toBe('outer');
    expect(c.attention).toBe('core');
    expect(c.attributes.loyalty).toBe(77);
    expect(c.attributes.prestige).toBe(33);
    expect(c.attributes.management).toBe(66);
    expect(c.attributes.teaching).toBe(44);
    expect(c.history).toEqual(before.history);
  });

  it('玩家手动钉住的师承不被弟子账 masterId 覆盖', () => {
    const pinned = makeCharacter({ mentorId: 'd9', mentorPinned: true });
    const org = makeOrg([pinned, makeCharacter({ id: 'd2', name: '乙' })]);
    const next = syncOrganizationFromDisciples(org, [makeDisciple(), makeDisciple({ id: 'd2', name: '乙', masterId: null })], YEAR);
    expect(next.characters.d1.mentorId).toBe('d9');
  });

  it('后续新弟子整条投影进政务账（此前根本不在账里）', () => {
    const org = makeOrg([makeCharacter({ id: 'd2', name: '乙' })]);
    const newcomer = makeDisciple({ id: 'new', name: '后来者', masterId: 'd2', friendIds: ['d2'] });
    const next = syncOrganizationFromDisciples(org, [newcomer, makeDisciple({ id: 'd2', name: '乙', masterId: null })], YEAR);
    expect(next.characters.new).toBeDefined();
    expect(next.characters.new.attributes).toMatchObject({ comprehension: 76, craft: 82 });
    expect(next.characters.new.mentorId).toBe('d2');
    expect(next.characters.new.friendIds).toEqual(['d2']);
  });

  it('已离宗角色留在政务账（履历与政治连续性不丢）', () => {
    const departed = makeCharacter({ id: 'gone', name: '去者' });
    const org = makeOrg([departed]);
    const next = syncOrganizationFromDisciples(org, [makeDisciple()], YEAR);
    expect(next.characters.gone).toBeDefined();
  });
});
