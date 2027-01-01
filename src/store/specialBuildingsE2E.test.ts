import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { useGameStore } from './gameStore';
import { useReformStore } from './reformStore';
import { useClockStore } from './clockStore';
import { normalizeWorldState } from './worldBridge';
import { advancePoliticalMonth, createEmptyFactionState } from './politicsBridge';
import { BUILDING_CONFIGS } from '@/data/buildings';
import { getBaseMaintenanceCost } from '@/utils/gameLogic';
import { buildRequirementReason } from '@/domain/buildRequirements';
import { getBuildingImage } from '@/data/buildingImages';
import { generateAnnualCandidates, createEmptyCandidateRoster } from '@/domain/reform/candidates';
import { createEmptyPoliticalState } from '@/domain/legislation';
import { recruitHallCandidateCap } from '@/domain/specialBuildings';
import type { Building, BuildingType } from '@/types/building';
import type { Character, ReformOrganizationState } from '@/domain/reform/types';

const originalRandom = Math.random;

/** 为 outer 门槛的机制建筑准备真实在册外门弟子（开局全为杂役，需先晋升） */
function ensureOuterStaff(n: number): string[] {
  if (n <= 0) return [];
  const s = useGameStore.getState();
  const outers = s.disciples.filter(d => d.status === 'outer');
  if (outers.length < n) {
    const need = n - outers.length;
    const promoted = new Set(s.disciples.filter(d => d.status === 'servant').slice(0, need).map(d => d.id));
    useGameStore.setState({
      disciples: s.disciples.map(d => promoted.has(d.id) ? { ...d, status: 'outer' as const, age: Math.max(d.age, 25) } : d),
    });
  }
  return useGameStore.getState().disciples.filter(d => d.status === 'outer').slice(0, n).map(d => d.id);
}

function makeBuilding(type: BuildingType, level = 1, staff = level): Building {
  // 用真实在册弟子 id：月末会按 activeIdSet 与身份门槛清理驻守 id（D4 真实驻守门槛）
  const ids = type === 'herb_cottage'
    ? useGameStore.getState().disciples.slice(0, Math.max(0, staff)).map(d => d.id)
    : ensureOuterStaff(staff);
  return {
    id: `test-${type}`, type, level, status: 'active', elderBonus: 0,
    assignedDisciples: ids, laborSlots: 0, assignedLabor: 0, managerId: null,
  };
}

function org(n: number): ReformOrganizationState {
  const characters: Record<string, Character> = {};
  const positions: ReformOrganizationState['positions'] = {};
  const d = { year: 1, month: 6 };
  for (let i = 0; i < n; i++) {
    const id = `c${i}`;
    characters[id] = {
      id, name: id, birthYear: 0, age: 40, status: 'active', identity: 'elder', realm: 'foundation', realmStage: 'early',
      roleIds: [], positionIds: [], parentCharacterIds: [], knownTalents: [],
      attributes: { cultivation: 50, physique: 50 + (i % 3) * 20, comprehension: 50, craft: 50, management: 60, teaching: 50, loyalty: 50 + (i % 2) * 30, prestige: 60, ambition: 50 },
      health: 'healthy', attention: 'core', history: [],
    };
    if (i < 3) positions[`p${i}`] = { id: `p${i}`, characterId: id, positionType: i === 0 ? 'sect_master' : 'elder', startedAt: d, authority: 50, performance: 0 };
  }
  return { characters, positions, leadership: { successionCandidateIds: [] } };
}

describe('机制型建筑端到端（真实 store）', () => {
  beforeEach(() => {
    useGameStore.getState().newGame('观澜宗');
    useReformStore.getState().resetForNewGame(useGameStore.getState().disciples.length);
    useClockStore.getState().reset();
    Math.random = () => 0.99;
  });
  afterEach(() => { Math.random = originalRandom; });

  it('三座机制建筑：配置/解锁/配图齐备，未达条件时禁止解锁', () => {
    for (const type of ['observatory', 'herb_cottage', 'recruit_hall'] as BuildingType[]) {
      const config = BUILDING_CONFIGS[type];
      expect(config.maxLevel).toBe(3);
      expect(config.buildCost?.spiritStones).toBeGreaterThan(0);
      expect(getBaseMaintenanceCost(type)).toBeGreaterThan(0);
      expect(config.upgradeCosts).toHaveLength(2);
      expect(BUILDING_CONFIGS[type]).toBeDefined();
      expect(getBuildingImage(type)).toContain('/buildings/');
    }
    // 草创期无法解锁观星台 / 招贤馆；补齐前置后可解锁
    expect(buildRequirementReason(BUILDING_CONFIGS.observatory.unlockRequirement, { sectLevel: 'founding', reputation: 0, buildings: [] })).toBeTruthy();
    expect(buildRequirementReason(BUILDING_CONFIGS.observatory.unlockRequirement, {
      sectLevel: 'known', reputation: 0, buildings: [{ type: 'secret_library', level: 1 }],
    })).toBeTruthy();
    expect(buildRequirementReason(BUILDING_CONFIGS.observatory.unlockRequirement, {
      sectLevel: 'known', reputation: 0, buildings: [{ type: 'secret_library', level: 2 }],
    })).toBeNull();
    expect(buildRequirementReason(BUILDING_CONFIGS.recruit_hall.unlockRequirement, {
      sectLevel: 'known', reputation: 0, buildings: [{ type: 'lecture_hall', level: 2 }],
    })).toBeNull();
    expect(buildRequirementReason(BUILDING_CONFIGS.herb_cottage.unlockRequirement, {
      sectLevel: 'founding', reputation: 0, buildings: [{ type: 'herb_garden', level: 2 }],
    })).toBeNull();
  });

  it('招贤馆·悬赏招贤：每年一次、按等级扣灵石、保底高天赋候选、入账本说明', () => {
    // 未建招贤馆被拒
    const noHall = useGameStore.getState().fundRecruitment();
    expect(noHall.ok).toBe(false);
    expect(noHall.reason).toContain('招贤馆');

    const base = useGameStore.getState();
    useGameStore.setState({ spiritStones: 20000, buildings: [...base.buildings, makeBuilding('recruit_hall', 2)], recruitCandidates: [], lastFundedRecruitYear: null });
    const result = useGameStore.getState().fundRecruitment();
    expect(result.ok).toBe(true);
    const after = useGameStore.getState();
    expect(after.spiritStones).toBe(20000 - 400);
    expect(after.lastFundedRecruitYear).toBe(after.year);
    expect(after.recruitCandidates).toHaveLength(1);
    const funded = after.recruitCandidates[0];
    expect(funded.id.startsWith('recruit:funded:')).toBe(true);
    const top = Math.max(funded.hiddenTalents.rootBone, funded.hiddenTalents.spiritRhythm, funded.hiddenTalents.constitution, funded.hiddenTalents.daoFate);
    expect(top).toBeGreaterThanOrEqual(86);
    expect(after.notifications[0].title).toContain('悬赏招贤');
    expect(after.pendingLedgerNotes?.some(note => note.includes('悬赏招贤'))).toBe(true);
    // 候选可正常招入
    const hired = useGameStore.getState().recruitConfirmDisciple(funded);
    expect(hired.ok).toBe(true);
    // 同一年再次悬赏被拒
    const again = useGameStore.getState().fundRecruitment();
    expect(again.ok).toBe(false);
    expect(again.reason).toContain('今年');
    // 次年可再悬赏，灵石不足被拒
    useGameStore.setState({ year: after.year + 1, spiritStones: 100 });
    const poor = useGameStore.getState().fundRecruitment();
    expect(poor.ok).toBe(false);
    expect(poor.reason).toContain('灵石不足');

    // 过月账本写入悬赏说明
    useGameStore.getState().nextMonth();
    const ledger = useGameStore.getState().sectLedger;
    const last = ledger.history[ledger.history.length - 1] ?? ledger.currentMonth;
    expect(last?.entries.some(entry => entry.reason.includes('悬赏招贤'))).toBe(true);
  });

  it('招贤馆·访才上限：同一随机种子下 Lv3 招贤馆能突破 4 人上限', () => {
    // 找一个常规访才会超过 4 人的种子，证明上限确实由招贤馆抬高
    const reform = useReformStore.getState();
    const date = { year: 2, month: 3 };
    let seed = 1;
    for (; seed < 5000; seed++) {
      const probe = generateAnnualCandidates({ date, groups: reform.population, roster: createEmptyCandidateRoster(), seed, maxCandidates: 8, recruitment: true });
      if (probe.candidates.length > 4) break;
    }
    expect(seed).toBeLessThan(5000);
    const baseline = generateAnnualCandidates({ date, groups: reform.population, roster: createEmptyCandidateRoster(), seed, maxCandidates: 4, recruitment: true });
    expect(baseline.candidates.length).toBe(4);

    useReformStore.setState({ randomSeed: seed, roster: createEmptyCandidateRoster() });
    useGameStore.setState({
      spiritStones: 20000,
      buildings: [...useGameStore.getState().buildings, makeBuilding('recruit_hall', 3)],
      recruitCandidates: [],
      taskCounters: { ...useGameStore.getState().taskCounters, recruitBatchMonth: 0 },
    });
    expect(recruitHallCandidateCap(4, [makeBuilding('recruit_hall', 3)])).toBe(7);
    const { candidates } = useGameStore.getState().recruitDisciple();
    expect(candidates.length).toBeGreaterThan(4);
    expect(candidates.length).toBeLessThanOrEqual(7);
  });

  it('观星台：月结自动把最低情报升一档、写入世界状态与账本，升至已证实时通知', () => {
    const state = useGameStore.getState();
    const world = normalizeWorldState(state.worldState);
    const powers = world.powers;
    expect(powers.length).toBeGreaterThan(0);
    // 把幂次方情报全部置为已证实，只留第一家势力为“传闻”，使其成为唯一最低项
    const probePower = powers[0];
    useGameStore.setState({
      buildings: [...state.buildings, makeBuilding('observatory', 1)],
      worldState: {
        ...world,
        intel: powers.map((power, i) => ({
          id: `intel:${power.id}`, subjectId: power.id,
          level: i === 0 ? 'rumor' as const : 'verified' as const,
          clue: '旧线索', updatedAt: { year: 1, month: 1 },
        })),
      },
    });
    useGameStore.getState().nextMonth();
    const after = normalizeWorldState(useGameStore.getState().worldState);
    const upgraded = after.intel.find(record => record.subjectId === probePower.id)!;
    expect(upgraded.level).toBe('observed');
    expect(upgraded.clue).toContain('观星台');
    const ledger = useGameStore.getState().sectLedger;
    const last = ledger.history[ledger.history.length - 1] ?? ledger.currentMonth;
    expect(last?.entries.some(entry => entry.reason.includes('观星台'))).toBe(true);
  });

  it('百草庐：月结从灵草里扣 4（Lv2）并写入账本说明', () => {
    const state = useGameStore.getState();
    useGameStore.setState({
      buildings: [...state.buildings, makeBuilding('herb_cottage', 2)],
      herbInventory: 200,
    });
    useGameStore.getState().nextMonth();
    const ledger = useGameStore.getState().sectLedger;
    const last = ledger.history[ledger.history.length - 1] ?? ledger.currentMonth;
    expect(last?.entries.some(entry => entry.reason.includes('百草庐·药圃月耗灵草 4'))).toBe(true);
  });

  it('百草庐：突破失败时按比例减轻根基伤与气血代价（Lv1 满草：18→16、10%→9%）', () => {
    const state = useGameStore.getState();
    const target = state.disciples[0];
    useGameStore.setState({
      herbInventory: 100,
      buildings: [...state.buildings, makeBuilding('herb_cottage', 1)],
      disciples: state.disciples.map(d => d.id === target.id ? {
        ...d, age: 30, maxAge: 300, realm: 'qi', realmStage: 'late', realmProgress: 99999,
        isBreakingThrough: false, holdBreakthrough: false, rootScar: 0, maxHp: 100,
      } : d),
    });
    useGameStore.getState().nextMonth();
    const after = useGameStore.getState().disciples.find(d => d.id === target.id)!;
    // 0.99 必失败；无百草庐时 scarDelta=18、hpCostPercent=10
    expect(after.rootScar).toBe(16);
    expect(after.maxHp).toBe(91);
  });

  it('招贤馆·派系冲突压制：乘区 0 时月结不再产出派系冲突事件', () => {
    const state = org(8);
    const baseInput = {
      date: { year: 1, month: 6 }, organization: state, diplomacyPolicy: 'isolation' as const,
      factionState: createEmptyFactionState(), political: createEmptyPoliticalState({ year: 1, month: 6 }),
    };
    const raw = advancePoliticalMonth(baseInput);
    const dampened = advancePoliticalMonth({ ...baseInput, conflictDampen: 0 });
    expect(dampened.incidents).toHaveLength(0);
    expect(dampened.ledgerEvents).toHaveLength(0);
    const partial = advancePoliticalMonth({ ...baseInput, conflictDampen: 0.8 });
    const rawIds = new Set(raw.incidents.map(i => i.id));
    expect(partial.incidents.every(i => rawIds.has(i.id))).toBe(true);
    expect(partial.incidents.length).toBeLessThanOrEqual(raw.incidents.length);
  });

  it('D4 E2E：机制建筑无人驻守时悬赏被拒、观星台不推演情报、百草庐不耗草', () => {
    const state = useGameStore.getState();
    const world = normalizeWorldState(state.worldState);
    const powers = world.powers;
    useGameStore.setState({
      spiritStones: 20000,
      herbInventory: 200,
      lastFundedRecruitYear: null,
      buildings: [
        ...state.buildings,
        makeBuilding('recruit_hall', 3, 0),
        makeBuilding('observatory', 3, 0),
        makeBuilding('herb_cottage', 3, 0),
      ],
      worldState: {
        ...world,
        intel: powers.map((power, i) => ({
          id: `intel:${power.id}`, subjectId: power.id,
          level: i === 0 ? 'rumor' as const : 'verified' as const,
          clue: '旧线索', updatedAt: { year: 1, month: 1 },
        })),
      },
    });
    const rejected = useGameStore.getState().fundRecruitment();
    expect(rejected.ok).toBe(false);
    expect(rejected.reason).toContain('至少 1 名弟子驻守');
    useGameStore.getState().nextMonth();
    const afterWorld = normalizeWorldState(useGameStore.getState().worldState);
    expect(afterWorld.intel.find(r => r.subjectId === powers[0].id)!.level).toBe('rumor');
    const ledger = useGameStore.getState().sectLedger;
    const last = ledger.history[ledger.history.length - 1] ?? ledger.currentMonth;
    expect(last?.entries.some(entry => entry.reason.includes('观星台'))).toBe(false);
    expect(last?.entries.some(entry => entry.reason.includes('百草庐'))).toBe(false);
  });
});
