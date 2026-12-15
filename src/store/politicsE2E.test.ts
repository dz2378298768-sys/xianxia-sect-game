import { beforeEach, describe, expect, it } from 'vitest';
import { useGameStore } from './gameStore';
import { useReformStore } from './reformStore';
import { useClockStore } from './clockStore';
import { saveToSlot, loadFromSlot } from '@/utils/saveSlots';
import { normalizeFactionState, normalizePolitical } from './politicsBridge';

function makeStorage(): Storage {
  const storage = new Map<string, string>();
  return {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => { storage.set(key, value); },
    removeItem: (key: string) => { storage.delete(key); },
  } as Storage;
}

describe('批次 C：派系政治端到端', () => {
  beforeEach(() => {
    useGameStore.getState().newGame('政治宗');
    useReformStore.getState().resetForNewGame();
    useClockStore.getState().reset();
  });

  it('新档有两部默认法令，月结政治推进不崩', () => {
    expect(useGameStore.getState().politicalState.decrees.length).toBeGreaterThanOrEqual(2);
    expect(useGameStore.getState().factionState.factions).toEqual([]);
    useGameStore.getState().nextMonth();
    expect(useGameStore.getState().sectLedger.currentMonth).not.toBeNull();
    expect(useGameStore.getState().politicalState.councilSeats).toBeDefined();
  });

  it('提案-议程-表决流程：表决后法案状态更新', () => {
    useGameStore.getState().proposeDecree({
      title: '开库纳资', kind: 'private_tribute',
      clause: { kind: 'private_tribute', mode: 'open_treasury', items: [], issuanceCap: 100 } as never,
      rationale: '筹备资金',
    });
    const proposals = useGameStore.getState().politicalState.proposals;
    expect(proposals).toHaveLength(1);
    const pid = proposals[0].id;
    useGameStore.getState().setProposalAgenda(pid);
    expect(useGameStore.getState().politicalState.agendaProposalId).toBe(pid);
    const seats = useGameStore.getState().politicalState.councilSeats;
    const positions: Record<string, 'for' | 'against' | 'absent'> = {};
    seats.forEach(s => { positions[s.characterId] = 'for'; });
    const result = useGameStore.getState().voteOnProposal(pid, positions);
    expect(result.ok).toBe(true);
    const updated = useGameStore.getState().politicalState.proposals[0];
    expect(['passed', 'rejected']).toContain(updated.status);
  });

  it('治理政策可提出、通过写入历史，且治理议案可独立暂缓', () => {
    const result = useGameStore.getState().proposeGovernancePolicy('production_growth');
    expect(result.ok).toBe(true);
    const pending = useGameStore.getState().politicalState.governanceProposal;
    expect(pending?.target).toBe('production_growth');
    useGameStore.setState({ politicalState: { ...useGameStore.getState().politicalState, governanceProposal: { ...pending!, progress: pending!.requiredProgress - 1, supportScore: 100, blockerScore: 0, leaderAffinity: 20 } } });
    useGameStore.getState().nextMonth();
    expect(useGameStore.getState().politicalState.governancePolicies?.production).toBe('production_growth');
    expect(useGameStore.getState().politicalState.governanceProposal).toBeUndefined();
    expect(useGameStore.getState().sectHistory.some(item => item.title.includes('产业方针改为产业扩张'))).toBe(true);

    const welfare = useGameStore.getState().proposeGovernancePolicy('welfare_austerity');
    expect(welfare.ok).toBe(true);
    useGameStore.getState().cancelGovernancePolicyProposal();
    expect(useGameStore.getState().politicalState.governanceProposal?.status).toBe('stalled');
    expect(useGameStore.getState().politicalState.diplomacyProposal).toBeUndefined();
  });

  it('存档往返保留派系与政治状态，缺字段兜底', () => {
    useGameStore.getState().nextMonth();
    const storage = makeStorage();
    saveToSlot(0, useGameStore.getState() as never, storage, useClockStore.getState().getSnapshot());
    const loaded = loadFromSlot(0, storage);
    expect(loaded.ok).toBe(true);
    if (!loaded.ok) return;
    const f = normalizeFactionState(loaded.snapshot.factionState);
    const p = normalizePolitical(loaded.snapshot.politicalState, { year: 1, month: 1 });
    expect(f.incidents).toEqual(useGameStore.getState().factionState.incidents);
    expect(p.decrees.length).toBeGreaterThanOrEqual(2);
    expect(normalizeFactionState(null).factions).toEqual([]);
  });
});
