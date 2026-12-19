import { describe, it, expect } from 'vitest';
import {
  getTalismanTactic,
  getArtifactEncounterEffect,
  getBeastEncounterEffect,
  mergeEncounterEffects,
} from './craftingEffects';
import { TALISMAN_CONFIGS } from '@/data/talismans';
import { ARTIFACT_CONFIGS } from '@/data/artifacts';
import { BEAST_CONFIGS } from '@/data/beasts';

describe('炼制与御兽专属效果', () => {
  it('九种符箓都有可结算的战术效果', () => {
    for (const type of Object.keys(TALISMAN_CONFIGS) as (keyof typeof TALISMAN_CONFIGS)[]) {
      const effect = getTalismanTactic(type);
      expect(effect.label).toBeTruthy();
      const hasEffect =
        (effect.successChance ?? 0) > 0 ||
        (effect.injuryReduction ?? 0) > 0 ||
        (effect.herbBonus ?? 0) > 0 ||
        (effect.spiritStoneBonus ?? 0) > 0 ||
        (effect.satisfactionRestore ?? 0) > 0;
      expect(hasEffect).toBe(true);
    }
  });

  it('八种法器与七种灵兽都有探索专属加成', () => {
    for (const type of Object.keys(ARTIFACT_CONFIGS) as (keyof typeof ARTIFACT_CONFIGS)[]) {
      expect(getArtifactEncounterEffect(type).label).toBeTruthy();
    }
    for (const type of Object.keys(BEAST_CONFIGS) as (keyof typeof BEAST_CONFIGS)[]) {
      expect(getBeastEncounterEffect(type).label).toBeTruthy();
    }
  });

  it('隐身符与神行符保持原有的 10% 成功率加成', () => {
    expect(getTalismanTactic('stealth_talisman').successChance).toBe(0.1);
    expect(getTalismanTactic('divine_talisman').successChance).toBe(0.1);
  });

  it('回春符提供免伤与满意度补偿，雷霆符提供高成功率', () => {
    expect(getTalismanTactic('heal_talisman').injuryReduction).toBe(0.5);
    expect(getTalismanTactic('heal_talisman').satisfactionRestore).toBe(10);
    expect(getTalismanTactic('thunder_talisman').successChance).toBe(0.15);
  });

  it('合并效果时各项加成累加', () => {
    const merged = mergeEncounterEffects(
      getArtifactEncounterEffect('demon_pagoda'),
      getBeastEncounterEffect('golden_roc'),
      getTalismanTactic('thunder_talisman'),
    );
    expect(merged.successChance).toBeCloseTo(0.37);
    expect(merged.injuryReduction).toBeCloseTo(0.2);
    expect(merged.label).toContain('镇妖塔');
    expect(merged.label).toContain('金鹏');
  });
});
