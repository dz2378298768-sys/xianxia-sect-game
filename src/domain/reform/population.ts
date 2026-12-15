import type { AgeBand, PopulationGroup, RealmBand } from './types';

export const AGE_BANDS: AgeBand[] = ['child', 'youth', 'adult', 'elder'];
export const REALM_BANDS: RealmBand[] = ['mortal', 'qi', 'foundation', 'goldenPlus'];

export function populationTotal(group: PopulationGroup): number {
  return Object.values(group.ageBands).reduce((sum, value) => sum + value, 0);
}

export function createPopulationGroup(input: Omit<PopulationGroup, 'householdCount' | 'morale' | 'health'> &
  Partial<Pick<PopulationGroup, 'householdCount' | 'morale' | 'health'>>): PopulationGroup {
  const group: PopulationGroup = {
    ...input,
    householdCount: input.householdCount ?? Math.max(1, Math.ceil(Object.values(input.ageBands).reduce((sum, value) => sum + value, 0) / 4)),
    morale: input.morale ?? 70,
    health: input.health ?? 85,
  };
  validatePopulationGroup(group);
  return group;
}

export function validatePopulationGroup(group: PopulationGroup): void {
  const values = [...Object.values(group.ageBands), ...Object.values(group.realmBands), group.householdCount];
  if (values.some(value => !Number.isInteger(value) || value < 0)) throw new Error(`人口组数据无效: ${group.id}`);
  if (group.morale < 0 || group.morale > 100 || group.health < 0 || group.health > 100) {
    throw new Error(`人口组状态超出范围: ${group.id}`);
  }
  if (populationTotal(group) !== Object.values(group.realmBands).reduce((sum, value) => sum + value, 0)) {
    throw new Error(`年龄段与境界段人数不一致: ${group.id}`);
  }
}

export function populationTotals(groups: PopulationGroup[]) {
  return groups.reduce((totals, group) => {
    AGE_BANDS.forEach(band => { totals.ageBandTotals[band] += group.ageBands[band]; });
    REALM_BANDS.forEach(band => { totals.realmBandTotals[band] += group.realmBands[band]; });
    totals.identityTotals[group.identity] += populationTotal(group);
    return totals;
  }, {
    ageBandTotals: { child: 0, youth: 0, adult: 0, elder: 0 },
    realmBandTotals: { mortal: 0, qi: 0, foundation: 0, goldenPlus: 0 },
    identityTotals: { mortal: 0, servant: 0, outer: 0, migrant: 0 },
  });
}
