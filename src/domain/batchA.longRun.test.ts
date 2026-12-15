import { describe, expect, it } from 'vitest';
import { makeMonthlySettlementId } from './settlementIdentity';
import { settleMonthlyFacts, aggregateAnnual } from './monthlySettlement';
import { checkResourceConsistency } from './ledger';
import { createEventLedger, enqueueEvent, eventFingerprint, expireEvents, validEventLedger } from './monthlyEvents';
import type { SectFactsSnapshot } from '@/types/ledger';

/** 确定性伪随机：固定种子驱动资源微扰，保证长局可复现。 */
function makeRng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

function factAt(year: number, month: number, seed: number, prev?: SectFactsSnapshot): SectFactsSnapshot {
  const rng = makeRng(year * 1000 + month + seed);
  const stones = prev ? Math.max(0, prev.resources.spiritStones + Math.round((rng() - 0.45) * 200)) : 1000;
  return {
    date: { year, month, day: 30 },
    resources: {
      spiritStones: stones,
      food: prev ? Math.max(0, prev.resources.food + Math.round((rng() - 0.5) * 60)) : 200,
      housingCapacity: 60,
    },
    population: prev ? Math.max(1, prev.population + (rng() > 0.7 ? 1 : rng() < 0.2 ? -1 : 0)) : 20,
    populationByStatus: {},
    facilityCount: 8,
    activeFacilityCount: 8,
    namedCharacterIds: [],
  };
}

function runYears(years: number, seed: number) {
  const rng = makeRng(seed);
  let facts = factAt(1, 1, seed);
  let eventLedger = createEventLedger();
  const ids = new Set<string>();
  const ledgers: ReturnType<typeof settleMonthlyFacts>['ledger'][] = [];

  for (let i = 0; i < years * 12; i++) {
    const year = Math.floor(i / 12) + 1;
    const month = (i % 12) + 1;
    const before = facts;
    const after = factAt(year, month, seed, before);
    const settlementId = makeMonthlySettlementId({ saveFormatVersion: 2, date: { year, month }, seed });
    if (ids.has(settlementId)) throw new Error(`重复结算 ID：${settlementId}`);
    ids.add(settlementId);
    const result = settleMonthlyFacts({ settlementId, date: after.date, before, after });
    if (!checkResourceConsistency(before, after, result.ledger).ok) {
      throw new Error(`月结账本余额不一致：${settlementId}`);
    }
    ledgers.push(result.ledger);

    // 每 6 月一次事件；同指纹重复入队应被去重。
    if (month % 6 === 0) {
      const input = {
        id: `evt-${year}-${month}`,
        templateId: 'periodic',
        date: after.date,
        targetIds: [],
        choices: [{ id: '0', label: '知晓' }],
      };
      const fp = eventFingerprint('periodic', after.date, []);
      eventLedger = enqueueEvent(eventLedger, { ...input, fingerprint: fp }).ledger;
      eventLedger = enqueueEvent(eventLedger, { ...input, id: `dup-${year}-${month}`, fingerprint: fp }).ledger;
    }
    eventLedger = expireEvents(eventLedger, after.date);
    facts = after;
    void rng;
  }
  return { ledgers, ids, eventLedger, facts };
}

describe('批次 A 长局：固定种子 10 年 / 30 年', () => {
  it('10 年账本：ID 唯一、余额一致、事件账本合法', () => {
    const { ledgers, ids, eventLedger } = runYears(10, 20261210);
    expect(ledgers).toHaveLength(120);
    expect(ids.size).toBe(120);
    expect(validEventLedger(eventLedger)).toBe(true);
    // 每 6 月一个事件，10 年 20 个（重复指纹已去重），过期后仍保留在历史中。
    expect(eventLedger.events.length).toBe(20);
    expect(eventLedger.seenIds.length).toBe(20);
  });

  it('30 年账本：结构稳定、年度汇总可聚合', () => {
    const { ledgers, facts } = runYears(30, 20261210);
    expect(ledgers).toHaveLength(360);
    const yearOne = ledgers.filter(l => l.date.year === 1);
    const annual = aggregateAnnual({
      year: 1,
      ledgers: yearOne,
      startPopulation: 20,
      endPopulation: facts.population,
      eventCount: 2,
    });
    expect(annual.months).toBe(12);
    expect(Number.isFinite(annual.netSpiritStones)).toBe(true);
    expect(ledgers.every(l => l.entries.every(e => Number.isFinite(e.amount)))).toBe(true);
  });
});
