import { describe, expect, it } from 'vitest';
import { useGameStore } from './gameStore';
import { useReformStore } from './reformStore';
import { deriveRecruitTraits } from '@/data/startingDisciples';

function freshHydratedGame() {
  useGameStore.getState().newGame('后续联动测试宗');
  const g = useGameStore.getState();
  useReformStore.getState().hydrateFromGame({
    year: g.year, month: g.month, spiritStones: g.spiritStones, disciples: g.disciples,
  });
  useGameStore.setState({ spiritStones: 50000 });
}

describe('后续招募弟子带差异化与派系联动', () => {
  it('招募确认后新弟子整条投影进政务账，天赋映射口径与开局一致', () => {
    freshHydratedGame();
    const before = Object.keys(useReformStore.getState().organization.characters).length;
    const { candidates } = useGameStore.getState().recruitDisciple({ refresh: true });
    expect(candidates.length).toBeGreaterThan(0);
    const candidate = candidates[0];
    const ok = useGameStore.getState().recruitConfirmDisciple(candidate, '后来者甲');
    expect(ok.ok).toBe(true);

    const g = useGameStore.getState();
    const disciple = g.disciples.find(d => d.name === '后来者甲');
    expect(disciple).toBeDefined();
    // 后来者也有脸：境界阶段/满意度已差异化，不再是清一色 early/100。
    expect(['early', 'mid', 'late']).toContain(disciple!.realmStage);
    expect(disciple!.satisfaction).toBeGreaterThan(60);
    expect(disciple!.satisfaction).toBeLessThan(100);

    const chars = useReformStore.getState().organization.characters;
    expect(Object.keys(chars).length).toBe(before + 1);
    const character = chars[disciple!.id];
    expect(character).toBeDefined();
    // 四项天赋映射口径：道缘→悟性、灵韵→工巧（不是旧路径的灵韵塞悟性）。
    expect(character.attributes.comprehension).toBe(disciple!.hiddenTalents.daoFate);
    expect(character.attributes.craft).toBe(disciple!.hiddenTalents.spiritRhythm);
    expect(character.realmStage).toBe(disciple!.realmStage);
    // 政治画像来自性格/志向/背景，带得过去。
    expect(character.politicalBias).toBeDefined();
    expect(Object.keys(character.politicalBias ?? {}).length).toBeGreaterThan(0);
  });

  it('新弟子的师承好友投进政务账，派系关系分能读到', () => {
    freshHydratedGame();
    const { candidates } = useGameStore.getState().recruitDisciple({ refresh: true });
    const candidate = candidates[0];
    useGameStore.getState().recruitConfirmDisciple(candidate, '后来者乙');
    const disciple = useGameStore.getState().disciples.find(d => d.name === '后来者乙')!;
    const character = useReformStore.getState().organization.characters[disciple.id];
    // 弟子账里设了 masterId/friendIds，政务账应同步成 mentorId/friendIds。
    if (disciple.masterId) expect(character.mentorId).toBeTruthy();
    expect(character.friendIds?.length ?? 0).toBeGreaterThan(0);
  });

  it('月结后政务账持续跟随弟子账成长（境界突破/新结好友不丢）', () => {
    freshHydratedGame();
    const g = useGameStore.getState();
    // 人为让一名弟子突破到筑基后期并结交新人，模拟「后续游戏过程」的变化。
    const target = g.disciples[0];
    const mutated = g.disciples.map(d => d.id === target.id
      ? { ...d, realm: 'foundation' as const, realmStage: 'late' as const, friendIds: [g.disciples[1].id] }
      : d);
    useGameStore.setState({ disciples: mutated });
    useReformStore.getState().syncFromDisciples(mutated, g.year);
    const char = useReformStore.getState().organization.characters[target.id];
    expect(char.realm).toBe('foundation');
    expect(char.realmStage).toBe('late');
    expect(char.friendIds).toContain(g.disciples[1].id);
  });
});

describe('deriveRecruitTraits：后来者差异化派生（纯函数不消耗随机）', () => {
  const talents = (main: number) => ({ rootBone: main, spiritRhythm: 20, constitution: 20, daoFate: 20 });

  it('高天赋苗子可到后期/中期，低天赋为前期，满意度分档且全过离宗线', () => {
    const high = deriveRecruitTraits({ realm: 'qi', talents: talents(90), potentialMax: 90 });
    const mid = deriveRecruitTraits({ realm: 'qi', talents: talents(60), potentialMax: 60 });
    const low = deriveRecruitTraits({ realm: 'qi', talents: talents(30), potentialMax: 30 });
    expect(high.realmStage).toBe('late');
    expect(mid.realmStage).toBe('mid');
    expect(low.realmStage).toBe('early');
    expect(high.satisfaction).toBeGreaterThan(low.satisfaction);
    for (const t of [high, mid, low]) {
      expect(t.satisfaction).toBeGreaterThan(60);
      expect(t.satisfaction).toBeLessThan(100);
    }
  });

  it('凡人没有境界阶段，仍锁 early', () => {
    const mortal = deriveRecruitTraits({ realm: 'mortal', talents: talents(95), potentialMax: 95 });
    expect(mortal.realmStage).toBe('early');
  });
});
