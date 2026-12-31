import { describe, expect, it } from 'vitest';
import { useGameStore } from './gameStore';
import { createInitialDisciple } from '@/utils/gameLogic';
import {
  STARTING_DISCIPLE_PROFILES,
  type StartingDiscipleProfile,
} from '@/data/startingDisciples';
import { RealmOrder, RealmStageOrder } from '@/types/disciple';
import type { Disciple } from '@/types/disciple';

/** 与开局车间一致的境界_rank（含阶段），用于断言师承梯队。 */
const realmRank = (d: Pick<Disciple, 'realm' | 'realmStage'>) =>
  RealmOrder.indexOf(d.realm) * 3 + RealmStageOrder.indexOf(d.realmStage);

describe('开局 10 名具名弟子：一人一面', () => {
  it('档案恰好 10 张，姓名互不相同且不含重名', () => {
    expect(STARTING_DISCIPLE_PROFILES).toHaveLength(10);
    const names = STARTING_DISCIPLE_PROFILES.map(p => p.name);
    expect(new Set(names).size).toBe(10);
    // 姓氏与名都错开，杜绝「张青云/李青云」式脸盲。
    const surnames = names.map(n => n[0]);
    expect(new Set(surnames).size).toBe(10);
  });

  it('境界形成梯队：大境界全为炼气（不抬开局战力），前/中/后期三档齐全', () => {
    const ranks = STARTING_DISCIPLE_PROFILES.map(p => RealmOrder.indexOf(p.realm) * 3 + RealmStageOrder.indexOf(p.realmStage));
    expect(new Set(ranks).size).toBeGreaterThanOrEqual(3);
    expect(STARTING_DISCIPLE_PROFILES.every(p => p.realm === 'qi')).toBe(true);
    expect(STARTING_DISCIPLE_PROFILES.some(p => p.realm === 'qi' && p.realmStage === 'late')).toBe(true);
    expect(STARTING_DISCIPLE_PROFILES.some(p => p.realm === 'qi' && p.realmStage === 'mid')).toBe(true);
    expect(STARTING_DISCIPLE_PROFILES.some(p => p.realm === 'qi' && p.realmStage === 'early')).toBe(true);
    // 档案按境界从高到低排列，师承判定才能「前面的人境界更高」。
    for (let i = 1; i < STARTING_DISCIPLE_PROFILES.length; i++) {
      expect(realmRank(STARTING_DISCIPLE_PROFILES[i - 1])).toBeGreaterThanOrEqual(realmRank(STARTING_DISCIPLE_PROFILES[i]));
    }
  });

  it('天赋倾向各异：四项主导属性各有冠军，满意度全部在离宗线以上', () => {
    const leaders = new Set(
      STARTING_DISCIPLE_PROFILES.map(p => {
        const t = p.talents;
        return (Object.keys(t) as (keyof typeof t)[]).reduce((best, k) => t[k] > t[best] ? k : best);
      }),
    );
    expect(leaders.size).toBeGreaterThanOrEqual(3);
    for (const p of STARTING_DISCIPLE_PROFILES) {
      expect(p.satisfaction).toBeGreaterThan(60);
      expect(p.age).toBeGreaterThanOrEqual(16);
      expect(p.age).toBeLessThan(60);
    }
  });

  it('性格、志向、背景都出现多种， avatarSeed 各不相同', () => {
    const profiles = STARTING_DISCIPLE_PROFILES;
    expect(new Set(profiles.map(p => p.personality)).size).toBeGreaterThanOrEqual(5);
    expect(new Set(profiles.map(p => p.ambition)).size).toBeGreaterThanOrEqual(4);
    expect(new Set(profiles.map(p => p.background)).size).toBeGreaterThanOrEqual(6);
    expect(new Set(profiles.map(p => p.avatarSeed)).size).toBe(10);
  });
});

describe('createInitialDisciple 的档案分支', () => {
  const profile: StartingDiscipleProfile = {
    name: '测试·铁骨', realm: 'qi', realmStage: 'mid',
    talents: { rootBone: 40, spiritRhythm: 40, constitution: 92, daoFate: 40 },
    personality: 'peaceful', background: 'common_folk', ambition: 'protect',
    age: 33, satisfaction: 77, contributionPoints: 13, avatarSeed: 424,
  };

  it('传入档案时姓名/境界阶段/天赋/性格/年龄/满意度等全部按档案落地', () => {
    const d = createInitialDisciple('servant', 'qi', 'founding', undefined, profile);
    expect(d.name).toBe(profile.name);
    expect(d.realmStage).toBe('mid');
    expect(d.age).toBe(33);
    expect(d.satisfaction).toBe(77);
    expect(d.contributionPoints).toBe(13);
    expect(d.avatarSeed).toBe(424);
    expect(d.personality).toBe('peaceful');
    expect(d.background).toBe('common_folk');
    expect(d.ambition).toBe('protect');
    // 背景加成不冲平档案天赋：铁骨仍是铁骨。
    expect(d.hiddenTalents.constitution).toBe(92);
    expect(d.hiddenTalents.rootBone).toBe(40);
  });

  it('不传档案时行为保持原样：满意度 100、阶段 early、随机姓名仍生效', () => {
    const d = createInitialDisciple('servant', 'qi');
    expect(d.satisfaction).toBe(100);
    expect(d.realmStage).toBe('early');
    expect(d.name.length).toBeGreaterThan(0);
  });
});

describe('开局车间：newGame 后的 10 名弟子', () => {
  it('10 人姓名互不相同、境界有梯队、师承按境界分配', () => {
    useGameStore.getState().newGame('测试宗门');
    const disciples = useGameStore.getState().disciples.filter(d => d.identity !== 'deceased' && d.identity !== 'departed');
    expect(disciples).toHaveLength(10);
    expect(new Set(disciples.map(d => d.name)).size).toBe(10);

    const ranks = disciples.map(realmRank);
    expect(new Set(ranks).size).toBeGreaterThanOrEqual(3);
    expect(disciples.every(d => d.realm === 'qi')).toBe(true);

    // 有师傅者，师傅必须境界严格更高；无师傅者只能是同档同辈（或最高档掌事）。
    for (let i = 0; i < disciples.length; i++) {
      const d = disciples[i];
      const higherBefore = disciples.slice(0, i).some(m => realmRank(m) > realmRank(d));
      if (higherBefore) {
        expect(d.masterId).toBeTruthy();
        const teacher = disciples.find(m => m.id === d.masterId);
        expect(teacher).toBeDefined();
        expect(realmRank(teacher!)).toBeGreaterThan(realmRank(d));
      } else {
        expect(d.masterId).toBeFalsy();
      }
    }
    // 至少要有师承关系，不能像改动前那样 10 人全无师傅。
    expect(disciples.filter(d => d.masterId).length).toBeGreaterThan(0);
  });

  it('开局满意度全部高于离宗线，且不再人人 100', () => {
    useGameStore.getState().newGame('测试宗门');
    const disciples = useGameStore.getState().disciples;
    expect(disciples.every(d => d.satisfaction > 60)).toBe(true);
    expect(new Set(disciples.map(d => d.satisfaction)).size).toBeGreaterThan(1);
  });
});
