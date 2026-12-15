import { describe, expect, it } from 'vitest';
import { appointMentor, clearMentor, setCharacterAttention } from './mentorship';
import { processMonthlyCultivation } from '@/utils/gameLogic';
import { createInitialDisciple } from '@/utils/gameLogic';
import type { ReformOrganizationState } from './types';

const character = (id: string, teaching = 10, realm: 'mortal' | 'qi' = 'qi') => ({
  id, name: id, birthYear: -20, age: 20, status: 'active' as const, identity: 'outer' as const, realm, realmStage: 'early' as const,
  roleIds: [], positionIds: [], parentCharacterIds: [], knownTalents: [], attributes: { cultivation: 40, physique: 30, comprehension: 30, craft: 20, management: 20, teaching, loyalty: 60, prestige: 20, ambition: 30 },
  health: 'healthy' as const, attention: 'roster' as const, history: [],
});

const state = (): ReformOrganizationState => ({ characters: { mentor: character('mentor', 80), apprentice: character('apprentice') }, positions: {}, leadership: { successionCandidateIds: [] } });

describe('第三阶段师承与重点培养', () => {
  it('核心培养受名额限制并可降回普通关注', () => {
    let current = state();
    for (let i = 0; i < 6; i += 1) current = { ...current, characters: { ...current.characters, [`core-${i}`]: { ...character(`core-${i}`), attention: 'core' } } };
    expect(() => setCharacterAttention(current, 'apprentice', 'core')).toThrow('核心培养名额已满');
    current = setCharacterAttention(current, 'apprentice', 'focused');
    expect(current.characters.apprentice.attention).toBe('focused');
  });

  it('培养关注与师承可形成月度修炼加成', () => {
    const base = createInitialDisciple('outer', 'qi');
    const ready = { ...base, age: 30, realmProgress: 0, cultivationSpeed: 20, hiddenTalents: { ...base.hiddenTalents, rootBone: 100 }, buffs: [] };
    const plain = processMonthlyCultivation(ready).realmProgress;
    const mentored = processMonthlyCultivation({ ...ready, buffs: [{ id: 'reform_cultivation', name: '识人培养', description: '重点 + 师承', type: 'cultivation', value: 25, duration: 1, remainingMonths: 1 }] }).realmProgress;
    expect(mentored).toBeGreaterThan(plain);
  });

  it('指定师父会写入师承关系与履历，解除时保留解除记录', () => {
    const date = { year: 3, month: 4 };
    const appointed = appointMentor(state(), 'apprentice', 'mentor', date);
    expect(appointed.characters.apprentice.mentorId).toBe('mentor');
    expect(appointed.characters.apprentice.history.at(-1)).toMatchObject({ type: 'mentorship', date });
    const cleared = clearMentor(appointed, 'apprentice');
    expect(cleared.characters.apprentice.mentorId).toBeUndefined();
  });

  it('转修动作由状态层保持人口守恒并记录来源', async () => {
    const { useReformStore } = await import('@/store/reformStore');
    useReformStore.setState({ population: [{ id: 'commoners', locationId: 'sect', identity: 'mortal', ageBands: { child: 0, youth: 0, adult: 2, elder: 0 }, realmBands: { mortal: 2, qi: 0, foundation: 0, goldenPlus: 0 }, householdCount: 1, morale: 70, health: 80, growthProfile: { birthRate: 0, migrationInRate: 0, migrationOutRate: 0, mortalityModifier: 1, cultivationRate: 0 } }] } as never);
    const before = useReformStore.getState().population[0].ageBands.adult;
    const result = useReformStore.getState().convertMortalToCultivator('commoners', '试修者', { year: 2, month: 3 });
    expect(result.ok).toBe(true);
    expect(useReformStore.getState().population[0].ageBands.adult).toBe(before - 1);
    expect(useReformStore.getState().organization.characters[result.characterId!].originGroupId).toBe('commoners');
  });

  it('没有可用年龄人数时拒绝转修且不改变人口', async () => {
    const { useReformStore } = await import('@/store/reformStore');
    const group = { id: 'broken', locationId: 'sect', identity: 'mortal', ageBands: { child: 0, youth: 0, adult: 0, elder: 0 }, realmBands: { mortal: 1, qi: 0, foundation: 0, goldenPlus: 0 }, householdCount: 1, morale: 70, health: 80, growthProfile: { birthRate: 0, migrationInRate: 0, migrationOutRate: 0, mortalityModifier: 1, cultivationRate: 0 } };
    useReformStore.setState({ population: [group] } as never);
    const result = useReformStore.getState().convertMortalToCultivator('broken', '无年龄人口', { year: 2, month: 3 });
    expect(result.ok).toBe(false);
    expect(useReformStore.getState().population[0].realmBands.mortal).toBe(1);
  });

  it('凡人不能直接担任师父', () => {
    const mortal = { ...character('mortal', 90, 'mortal') };
    const invalid = { ...state(), characters: { ...state().characters, mortal } };
    expect(() => appointMentor(invalid, 'apprentice', 'mortal', { year: 1, month: 1 })).toThrow('师父至少需要具备修行或传道能力');
  });
});
