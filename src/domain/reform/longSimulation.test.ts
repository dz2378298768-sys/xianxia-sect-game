import { describe, expect, it } from 'vitest';
import { generateAnnualCandidates, createEmptyCandidateRoster } from './candidates';
import { populationTotal } from './population';
import { createStandardPopulation, settlePopulationYear } from './settlement';

describe('重构长局验收', () => {
  it('固定种子在 5/30/100 年节点保持人口、死亡和候选闭环', () => {
    let groups = createStandardPopulation();
    let roster = createEmptyCandidateRoster();
    let seed = 20261209;
    let totalDeaths = 0;
    const checkpoints: Record<number, { population: number; deaths: number; candidates: number }> = {};

    for (let year = 1; year <= 100; year += 1) {
      const annual = settlePopulationYear({ year, groups, seed });
      groups = annual.groups;
      seed = annual.seed;
      totalDeaths += annual.report.deaths;
      if (year % 5 === 0 || year === 30 || year === 100) {
        const candidates = generateAnnualCandidates({ date: { year, month: 12 }, groups, roster, seed });
        roster = candidates.roster;
        seed = candidates.seed;
      }
      if (year === 5 || year === 30 || year === 100) {
        checkpoints[year] = {
          population: groups.reduce((sum, group) => sum + populationTotal(group), 0),
          deaths: totalDeaths,
          candidates: Object.values(roster.candidates).filter(candidate => ['observing', 'focused'].includes(candidate.status)).length,
        };
      }
    }

    expect(checkpoints[5].population).toBeGreaterThan(0);
    expect(checkpoints[30].population).toBeGreaterThan(0);
    expect(checkpoints[100].population).toBeGreaterThan(0);
    expect(checkpoints[5].deaths).toBeGreaterThan(0);
    expect(checkpoints[30].deaths).toBeGreaterThanOrEqual(checkpoints[5].deaths);
    expect(checkpoints[100].deaths).toBeGreaterThanOrEqual(checkpoints[30].deaths);
    expect(checkpoints[5].candidates).toBeGreaterThan(0);
    expect(checkpoints[100].candidates).toBeLessThanOrEqual(24);
  });
});
