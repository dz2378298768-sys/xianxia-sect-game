import { describe, expect, it } from 'vitest';
import { regionTagText, regionTagsText } from './regionTags';
import { factionTargetText, localizeFactionText } from '@/types/faction';
import { generatePoliticalIncidents } from './politicalIncidents';
import type { Faction } from '@/types/faction';
import type { ReformOrganizationState } from './reform/types';

describe('区域与政治文案', () => {
  it('区域标签全部转中文，未知标签不外露', () => {
    expect(regionTagsText(['safe', 'spirit_vein', 'herb'])).toBe('安全、灵脉、灵草');
    expect(regionTagText('unknown_tag')).toBe('未知地缘');
  });

  it('全部岗位类型与诉求目标都能转中文', () => {
    expect(factionTargetText('sect_master')).toBe('掌门');
    expect(factionTargetText('any_seat')).toBe('任意席位');
    expect(factionTargetText('mystery_key')).toBe('未命名事务');
    expect(localizeFactionText('丹学派 不满岗位诉求「any_seat」未获满足'))
      .toBe('丹学派 不满岗位诉求「任意席位」未获满足');
  });

  it('政治冲突原因不泄漏岗位内部标识', () => {
    const characters = {
      a: { id: 'a', name: '甲', status: 'active' },
      b: { id: 'b', name: '乙', status: 'active' },
    } as unknown as ReformOrganizationState['characters'];
    const faction = {
      id: 'faction:martial', name: '武修派', stance: 'martial',
      memberIds: ['a'], demands: [{ id: 'd1', kind: 'position', targetId: 'any_seat', weight: 9, satisfactionBonus: 10 }],
    } as unknown as Faction;
    const otherFaction = { ...faction, id: 'faction:scholarly', name: '丹学派', memberIds: ['b'] };
    const incidents = generatePoliticalIncidents({
      state: { characters } as ReformOrganizationState,
      factions: [faction, otherFaction],
      standings: { 'faction:martial': { satisfaction: 20, influence: 20, heldPositions: [] } },
      date: { year: 1, month: 4 }, // 避开开局 3 个月宽限期
    });
    expect(incidents).toHaveLength(1);
    expect(incidents[0].cause).toContain('任意席位');
    expect(incidents[0].cause).not.toContain('any_seat');
  });
});
