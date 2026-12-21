import { describe, it, expect } from 'vitest';
import {
  adaptDiscipleToCharacter, buildDiscipleNameIndex, derivePoliticalBias,
  personalityPoliticalBias, ambitionPoliticalBias, backgroundPoliticalBias, createCharacter,
} from './characters';
import { relationTotalFromMembers } from '../factionPolitics';
import { resolveStance } from '../../store/politicsBridge';
import type { Disciple } from '@/types/disciple';
import type { Character } from './types';

function makeDisciple(overrides: Partial<Disciple> = {}): Disciple {
  return {
    id: 'd1', name: '沈砚舟', age: 20, status: 'servant', realm: 'qi', realmStage: 'late',
    master: null, friends: [], assignedBuilding: null, milestones: [],
    hiddenTalents: {
      rootBone: 60, spiritRhythm: 40, constitution: 50, daoFate: 80,
      spiritRoots: [],
    },
    personality: 'diligent', ambition: 'dao', background: 'ancient_heritage',
    ...overrides,
  } as Disciple;
}

describe('弟子 → 政务角色：天赋与政治画像映射', () => {
  it('道缘映射悟性、灵韵映射工巧，体质与根骨口径不变', () => {
    const c = adaptDiscipleToCharacter(makeDisciple(), 1);
    expect(c.attributes.comprehension).toBe(80); // 道缘
    expect(c.attributes.craft).toBe(40);          // 灵韵
    expect(c.attributes.physique).toBe(50);       // 体质保持既有口径
    expect(c.attributes.cultivation).toBe(60);    // 根骨
  });

  it('性格/志向/背景派生立场倾向：好斗近武、贪婪近商、求道近丹学', () => {
    expect(personalityPoliticalBias('aggressive').martial).toBeGreaterThan(0);
    expect(personalityPoliticalBias('greedy').mercantile).toBeGreaterThan(0);
    expect(ambitionPoliticalBias('dao').scholarly).toBeGreaterThan(0);
    expect(ambitionPoliticalBias('protect').traditional).toBeGreaterThan(0);
    expect(backgroundPoliticalBias('artifact_artisan').mercantile).toBeGreaterThan(0);

    const bias = derivePoliticalBias(makeDisciple());
    expect(bias.scholarly).toBeGreaterThan(0); // 勤勉+求道+远古传承
  });
});

describe('师承与好友：姓名解析为角色 ID', () => {
  it('师傅/好友姓名解析成角色 ID，写进政务角色', () => {
    const disciples = [
      makeDisciple({ id: 'd1', name: '沈砚舟', master: null, friends: ['苏清蘅'] }),
      makeDisciple({ id: 'd2', name: '苏清蘅', master: '沈砚舟', friends: ['沈砚舟'] }),
    ];
    const index = buildDiscipleNameIndex(disciples);
    const chars = disciples.map(d => adaptDiscipleToCharacter(d, 1, index));
    expect(chars[0].friendIds).toEqual(['d2']);
    expect(chars[1].mentorId).toBe('d1');
    expect(chars[1].friendIds).toEqual(['d1']);
  });

  it('老档姓名无法解析时不挂关系，不产生自环', () => {
    const c = adaptDiscipleToCharacter(makeDisciple({ master: '沈砚舟', friends: ['沈砚舟'] }), 1);
    expect(c.mentorId).toBeUndefined();
    expect(c.friendIds ?? []).toHaveLength(0);
  });
});

describe('立场判定：属性硬倾向 > 软倾向 > 哈希', () => {
  const charWith = (overrides: Partial<Character>) => ({
    ...createCharacter({ id: 'x', name: 'x', birthYear: 0, currentYear: 1, identity: 'outer', realm: 'qi' }),
    ...overrides,
  });

  it('高道缘弟子进丹学派，好斗且体魄高者进武修派', () => {
    const daoist = charWith({
      politicalBias: derivePoliticalBias(makeDisciple({ personality: 'diligent', ambition: 'dao', background: 'ancient_heritage' })),
      attributes: { ...createCharacter({ id: 'a', name: 'a', birthYear: 0, currentYear: 1, identity: 'outer', realm: 'qi' }).attributes, comprehension: 86 },
    });
    expect(resolveStance(daoist)).toBe('scholarly');

    const fighter = charWith({
      politicalBias: derivePoliticalBias(makeDisciple({ personality: 'aggressive', ambition: 'revenge', background: 'beast_tamer' })),
      attributes: { ...createCharacter({ id: 'b', name: 'b', birthYear: 0, currentYear: 1, identity: 'outer', realm: 'qi' }).attributes, physique: 76 },
    });
    expect(resolveStance(fighter)).toBe('martial');
  });

  it('无 bias 老档同时命中多硬倾向时，沿用原优先级 martial 优先', () => {
    const legacy = charWith({
      attributes: { ...createCharacter({ id: 'c', name: 'c', birthYear: 0, currentYear: 1, identity: 'outer', realm: 'qi' }).attributes, physique: 80, comprehension: 80, craft: 80 },
    });
    expect(resolveStance(legacy)).toBe('martial');
  });

  it('无硬倾向无 bias 时按稳定哈希，可重复', () => {
    const plain = charWith({});
    expect(resolveStance(plain)).toBe(resolveStance(plain));
  });
});

describe('影响力：师承与好友计入关系分', () => {
  it('同派系师承/好友使关系分高于纯散人，且只认本派系内的关系', () => {
    const base = createCharacter({ id: 'a', name: 'a', birthYear: 0, currentYear: 1, identity: 'outer', realm: 'qi' });
    const loyalty = { ...base.attributes, loyalty: 50 };
    const mentor = { ...base, id: 'm', name: 'm', attributes: loyalty };
    const apprentice = { ...base, id: 'a', name: 'a', mentorId: 'm', friendIds: ['m'], attributes: loyalty };
    const stray1 = { ...base, id: 'x', name: 'x', attributes: loyalty };
    const stray2 = { ...base, id: 'y', name: 'y', attributes: loyalty };

    const tied = relationTotalFromMembers([mentor, apprentice], ['m', 'a']);
    const loose = relationTotalFromMembers([stray1, stray2], ['x', 'y']);
    expect(tied).toBeGreaterThan(loose); // 100 → 137（师承 25 + 好友 12）
    // 关系指向派系外的人不计分
    const outsiderTie = relationTotalFromMembers([stray1, { ...stray2, mentorId: 'outside' }], ['x', 'y']);
    expect(outsiderTie).toBe(loose);
  });
});
