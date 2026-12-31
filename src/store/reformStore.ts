import { generateDiscipleName } from '@/utils/random';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Disciple } from '@/types/disciple';
import type { Building } from '@/types/building';
import type { AnnualMigrationInflow, AnnualPopulationReport, Candidate, CandidateRoster, Character, GameDate, MonthlyPopulationReport, PopulationGroup, ReformOrganizationState } from '@/domain/reform/types';
import { populationTotal, populationTotals, validatePopulationGroup } from '@/domain/reform/population';
import { applyAnnualMigration, createStandardPopulation, normalizePopulationGroups, STARTING_POPULATION_BASELINE } from '@/domain/reform/settlement';
import { canDemoteCharacter, createEmptyCandidateRoster, demoteCharacterToCandidate, focusCandidate, generateAnnualCandidates, nameCandidate, returnCandidate } from '@/domain/reform/candidates';
import { adaptDiscipleToCharacter, buildDiscipleNameIndex, createCharacter, syncOrganizationFromDisciples } from '@/domain/reform/characters';
import { appointSuccessor, confirmLeadershipTransition, createGovernanceProfile, adoptMasterFromGame as adoptMasterFromGameDomain, clearMasterFromGame as clearMasterFromGameDomain, issueGovernanceCommand, executeGovernanceCommand, type GovernanceProfile, type GovernanceOutcome, type CommandPriority } from '@/domain/reform/governance';
import { archiveCharacter, foundOrganization } from '@/domain/reform/organization';
import { appointPosition, endPosition } from '@/domain/reform/positions';
import { createStandardFacilities, facilitiesFromBuildings } from '@/domain/reform/facilities';
import { settleEconomyMonth, normalizeEconomySettlement, type EconomySettlement } from '@/domain/reform/economy';
import { settlePopulationMonth } from '@/domain/reform/settlement';
import { defaultFacilityIdForJob, farmSlotsForLevel, farmCarryingCapacity, movePopulationJob } from '@/domain/reform/laborRules';
import { appointMentor, clearMentor, setCharacterAttention } from '@/domain/reform/mentorship';

interface ReformState {
  population: PopulationGroup[];
  roster: CandidateRoster;
  organization: ReformOrganizationState;
  governance: GovernanceProfile | null;
  /** 最近一次治理指令的执行结果（specs/03 §6）：玩家可见掌门是否偏离了宗门意志。 */
  lastGovernanceOutcome: GovernanceOutcome | null;
  randomSeed: number;
  lastCandidateYear: number;
  lastEconomy: EconomySettlement | null;
  lastPopulationReport: MonthlyPopulationReport | null;
  yearToDate: MonthlyPopulationReport | null;
  lastAnnualPopulationReport: AnnualPopulationReport | null;
  slotSnapshots: Record<number, ReformSnapshot>;
  hydrated: boolean;
  hydrateFromGame: (input: { year: number; month: number; spiritStones: number; disciples: Disciple[] }) => void;
  /**
   * 增量投影：让政务角色账持续跟随弟子账（新招弟子、境界成长、师承好友变化），
   * 只覆盖弟子账权威字段，保留政务账自治字段与玩家手动任命的师承。
   */
  syncFromDisciples: (disciples: Disciple[], currentYear: number) => void;
  /** 玩家下达治理方针 → 掌门按自身风格执行（可能偏离）→ 结果进入后续筛选与月报。 */
  issueGovernanceDirective: (priority: CommandPriority, date: GameDate) => GovernanceOutcome | null;
  discoverRecruits: (date: GameDate, maxCandidates?: number) => Candidate[];
  /** 登记一名额外候选（如招贤馆悬赏所得）进入候选名册，供后续具名入册。 */
  registerCandidate: (candidate: Candidate) => void;
  inspectCandidates: (date: GameDate) => void;
  focusCandidate: (candidateId: string) => void;
  returnCandidate: (candidateId: string) => void;
  /** 调整具名角色的培养关注等级，核心名额会被领域规则限制。 */
  setCharacterAttention: (characterId: string, attention: Character['attention']) => { ok: boolean; reason?: string };
  /** 指定/更换师父；师承关系写入角色履历。 */
  appointMentor: (apprenticeId: string, mentorId: string, date: GameDate) => { ok: boolean; reason?: string };
  clearMentor: (apprenticeId: string, date: GameDate) => { ok: boolean; reason?: string };
  /** 从普通人口组提拔一名凡人试修，人口守恒并生成可追踪角色。 */
  convertMortalToCultivator: (groupId: string, name: string, date: GameDate) => { ok: boolean; reason?: string; characterId?: string };
  nameCandidate: (candidateId: string, name: string, currentYear: number, talents?: Disciple['hiddenTalents']) => { ok: boolean; reason?: string; characterId?: string };
  refreshEconomy: (spiritStones: number) => void;
  /** 全组主要岗位迁移：来源岗位同步释放，不额外制造或复制人口。 */
  movePopulationJob: (groupId: string, targetJobType: PopulationGroup['assignedJobType'], amount: number, facilityId?: string) => { ok: boolean; moved: number; reason?: string };
  laborOverview: (buildings?: Building[]) => { farming: number; servantWork: number; idle: number; total: number; farmSlots: number; servantSlots: number; carryingCapacity: number };
  advanceMonth: (input: { year: number; month: number; spiritStones: number; facilities?: ReturnType<typeof createStandardFacilities>; buildings?: Building[]; foodStock?: number; materialStock?: number; populationMode?: 'active' | 'report_only'; namedPopulation?: number; annualMigration?: AnnualMigrationInflow[] }) => void;
  /** 重开新局：按具名弟子数重建人口组（具名从杂役组扣出，人口守恒）。 */
  resetForNewGame: (namedCount?: number) => void;
  /** 流亡重建：保留未选传人的历史角色，并让幸存传人成为新宗掌门。 */
  rebuildFromHeir: (heir: Disciple, disciples: Disciple[], date: GameDate) => void;
  exportSnapshot: () => ReformSnapshot;
  restoreSnapshot: (snapshot?: Partial<ReformSnapshot>) => void;
  setSuccessionCandidate: (characterId: string, currentYear: number) => void;
  /** 将在册角色任命为指定堂口的管事/堂主，任期与权限进入角色履历。 */
  appointCharacterPosition: (input: { characterId: string; positionType: 'steward' | 'hall_master'; facilityId?: string; date: GameDate; authority?: number }) => { ok: boolean; reason?: string; positionId?: string };
  /** 结束指定任期，保留完整任职履历。 */
  endCharacterPosition: (positionId: string, date: GameDate) => { ok: boolean; reason?: string };
  confirmSuccession: (characterId: string, date: GameDate, reason?: 'voluntary' | 'deceased' | 'departed' | 'ascended' | 'health' | 'player_confirmed') => { ok: boolean; reason?: string };
  /** 掌门单一权威桥：主线门人面板任命掌门后同步治理层（幂等）。返回治理层是否实际发生交接。 */
  adoptMasterFromGame: (characterId: string, date: GameDate) => boolean;
  /** 掌门单一权威桥：主线撤销掌门身份后同步治理层（幂等）。 */
  clearMasterFromGame: (characterId: string, date: GameDate) => void;
  archiveCurrentMaster: (status: 'deceased' | 'departed' | 'ascended', date: GameDate) => { ok: boolean; reason?: string };
  /** 具名角色降层回候选名册（specs/08 §2）：守卫 + 尊严保留 + 人口守恒。 */
  demoteCharacterToRoster: (characterId: string, date: GameDate) => { ok: boolean; reason?: string };
  syncSlotSnapshot: (slotIndex: number, snapshot?: ReformSnapshot) => void;
}

export interface ReformSnapshot {
  population: PopulationGroup[];
  roster: CandidateRoster;
  organization: ReformOrganizationState;
  governance: GovernanceProfile | null;
  lastGovernanceOutcome?: GovernanceOutcome | null;
  randomSeed: number;
  lastCandidateYear: number;
  lastEconomy: EconomySettlement | null;
  lastPopulationReport?: MonthlyPopulationReport | null;
  yearToDate?: MonthlyPopulationReport | null;
  lastAnnualPopulationReport?: AnnualPopulationReport | null;
}

export function candidateAge(candidate: Candidate) {
  return { child: 12, youth: 20, adult: 35, elder: 58 }[candidate.ageBand];
}

export function validReformSnapshot(value: Partial<ReformSnapshot> | undefined): value is ReformSnapshot {
  if (!value || !Array.isArray(value.population) || !value.roster?.candidates || !Array.isArray(value.roster.focusedIds) || !value.organization?.characters || !value.organization.positions || !Array.isArray(value.organization.leadership?.successionCandidateIds) || !Number.isInteger(value.randomSeed) || !Number.isInteger(value.lastCandidateYear)) return false;
  try {
    value.population.forEach(validatePopulationGroup);
    return true;
  } catch { return false; }
}

function accumulateMonth(previous: MonthlyPopulationReport | null, month: MonthlyPopulationReport): MonthlyPopulationReport {
  if (previous?.date.year !== month.date.year) return month;
  return {
    ...month, populationBefore: previous.populationBefore,
    births: previous.births + month.births, deaths: previous.deaths + month.deaths,
    migrationIn: previous.migrationIn + month.migrationIn, migrationOut: previous.migrationOut + month.migrationOut,
    cultivationUpgrades: previous.cultivationUpgrades + month.cultivationUpgrades,
    flows: [...previous.flows, ...month.flows],
  };
}

function emptyOrganization(): ReformOrganizationState {
  return { characters: {}, positions: {}, leadership: { successionCandidateIds: [] } };
}

function makeOrganization(disciples: Disciple[], year: number): ReformOrganizationState {
  const characters: Record<string, Character> = {};
  // 先建姓名索引，再投影：师承/好友在弟子层存的是姓名，政务层要的是角色 ID。
  const nameToId = buildDiscipleNameIndex(disciples);
  disciples.forEach(disciple => { characters[disciple.id] = adaptDiscipleToCharacter(disciple, year, nameToId); });
  const master = disciples.find(disciple => disciple.status === 'elder') ?? disciples[0];
  if (master) {
    const projected = characters[master.id];
    characters[master.id] = { ...projected, identity: 'elder', attributes: { ...projected.attributes, management: Math.max(55, projected.attributes.management), loyalty: Math.max(60, projected.attributes.loyalty), prestige: Math.max(45, projected.attributes.prestige) } };
  }
  return {
    characters,
    positions: {},
    leadership: { successionCandidateIds: [] },
  };
}

export const useReformStore = create<ReformState>()(persist((set, get) => ({
  population: createStandardPopulation(0),
  roster: createEmptyCandidateRoster(),
  organization: emptyOrganization(),
  governance: null,
  lastGovernanceOutcome: null,
  randomSeed: 1,
  lastCandidateYear: 0,
  lastEconomy: null,
  lastPopulationReport: null,
  yearToDate: null,
  lastAnnualPopulationReport: null,
  slotSnapshots: {},
  hydrated: false,

  hydrateFromGame: input => {
    const current = get();
    if (current.hydrated) return;
    const population = current.population.reduce((sum, group) => sum + populationTotal(group), 0) === STARTING_POPULATION_BASELINE.total && input.disciples.length > 0
      ? createStandardPopulation(input.disciples.length)
      : current.population;
    let organization = makeOrganization(input.disciples, input.year);
    const masterId = Object.values(organization.characters).find(character => character.identity === 'elder')?.id;
    const master = masterId ? organization.characters[masterId] : undefined;
    if (master) {
      const founded = foundOrganization(master, { year: Math.max(1, input.year), month: Math.max(1, input.month) });
      organization = { ...founded, characters: organization.characters };
    }
    set({
      population,
      organization,
      governance: master ? createGovernanceProfile({ character: master, style: 'pragmatic', startedAt: { year: Math.max(1, input.year - 3), month: 1 } }) : null,
      hydrated: true,
      lastEconomy: settleEconomyMonth({ groups: population, facilities: createStandardFacilities(), stock: { food: 600, materials: 80, spiritStones: Math.max(0, input.spiritStones) }, namedPopulation: input.disciples.length }),
    });
  },

  syncFromDisciples: (disciples, currentYear) => {
    const current = get();
    if (!current.hydrated) return; // 尚未水合时不应从空账起步，交由 hydrateFromGame 处理
    const next = syncOrganizationFromDisciples(current.organization, disciples, currentYear);
    if (next !== current.organization) set({ organization: next });
  },

  discoverRecruits: (date, maxCandidates = 4) => {
    const current = get();
    const result = generateAnnualCandidates({ date, groups: current.population, roster: current.roster, seed: current.randomSeed, maxCandidates, recruitment: true });
    const usedNames = new Set<string>([
      ...Object.values(current.organization.characters).map(c => c.name),
      ...Object.values(result.roster.candidates).map(c => c.displayName),
    ]);
    for (const candidate of result.candidates) {
      candidate.displayName = generateDiscipleName(usedNames);
      usedNames.add(candidate.displayName);
    }
    set({ roster: result.roster, randomSeed: result.seed });
    return result.candidates;
  },

  registerCandidate: candidate => set(state => ({
    roster: {
      ...state.roster,
      candidates: { ...state.roster.candidates, [candidate.id]: candidate },
    },
  })),

  inspectCandidates: date => {
    const current = get();
    // 掌门风格通过最近一次治理指令影响人才评价（specs/03 §6）。
    // 无指令时传 undefined，保持历史行为，躺平对照组不受影响。
    const result = generateAnnualCandidates({
      date, groups: current.population, roster: current.roster, seed: current.randomSeed,
      maxCandidates: 8, // specs/04 §1 / specs/11 §4：每年候选 3~8 名
      talentPreference: current.lastGovernanceOutcome?.talentPreference,
    });
    set({ roster: result.roster, randomSeed: result.seed, lastCandidateYear: date.year });
  },

  focusCandidate: candidateId => set(state => ({ roster: focusCandidate(state.roster, candidateId) })),
  returnCandidate: candidateId => set(state => ({ roster: returnCandidate(state.roster, candidateId) })),

  setCharacterAttention: (characterId, attention) => {
    try {
      set(state => ({ organization: { ...state.organization, characters: setCharacterAttention(state.organization, characterId, attention).characters } }));
      return { ok: true };
    } catch (error) {
      return { ok: false, reason: error instanceof Error ? error.message : '调整培养关注失败' };
    }
  },

  appointMentor: (apprenticeId, mentorId, date) => {
    try {
      set(state => ({ organization: appointMentor(state.organization, apprenticeId, mentorId, date) }));
      return { ok: true };
    } catch (error) {
      return { ok: false, reason: error instanceof Error ? error.message : '师承任命失败' };
    }
  },

  clearMentor: (apprenticeId, date) => {
    try {
      set(state => {
        const current = state.organization.characters[apprenticeId];
        if (!current?.mentorId) return { organization: state.organization };
        const next = clearMentor(state.organization, apprenticeId);
        return {
          organization: {
            ...next,
            characters: {
              ...next.characters,
              [apprenticeId]: {
                ...next.characters[apprenticeId],
                history: [...next.characters[apprenticeId].history, { id: `mentor:clear:${apprenticeId}:${date.year}-${date.month}`, date: { ...date }, type: 'mentorship_end', summary: '师承关系解除', importance: 'major' }],
              },
            },
          },
        };
      });
      return { ok: true };
    } catch (error) {
      return { ok: false, reason: error instanceof Error ? error.message : '解除师承失败' };
    }
  },

  convertMortalToCultivator: (groupId, name, date) => {
    const current = get();
    if (!name.trim()) return { ok: false, reason: '角色姓名不能为空' };
    const group = current.population.find(item => item.id === groupId);
    if (!group || populationTotal(group) <= 0 || group.realmBands.mortal <= 0) return { ok: false, reason: '该人口组没有可转修的凡人' };
    if (!(['adult', 'youth', 'elder', 'child'] as const).some(key => group.ageBands[key] > 0)) return { ok: false, reason: '该人口组没有可转修的人口年龄记录' };
    const nextPopulation = current.population.map(item => {
      if (item.id !== groupId) return item;
      const next = structuredClone(item);
      next.realmBands.mortal -= 1;
      const ageBand = (['adult', 'youth', 'elder', 'child'] as const).find(key => next.ageBands[key] > 0);
      if (!ageBand) return item;
      next.ageBands[ageBand] -= 1;
      next.householdCount = Math.max(1, Math.ceil(populationTotal(next) / 4));
      return next;
    });
    const characterId = `convert:${groupId}:${date.year}-${date.month}:${Object.keys(current.organization.characters).length}`;
    const character = createCharacter({ id: characterId, name: name.trim(), birthYear: date.year - 20, currentYear: date.year, identity: 'outer', realm: 'qi', attributes: { cultivation: 30, comprehension: 25, loyalty: 50, prestige: 3 } });
    character.originGroupId = groupId;
    character.history = [{ id: `convert:${characterId}`, date: { ...date }, type: 'cultivation', summary: '由凡民试修入门，脱离原劳务人口组', importance: 'major' }];
    set({ population: nextPopulation, organization: { ...current.organization, characters: { ...current.organization.characters, [characterId]: character } } });
    return { ok: true, characterId };
  },

  nameCandidate: (candidateId, name, currentYear, talents) => {
    const current = get();
    try {
      let character: Character;
      const result = nameCandidate({
        roster: current.roster,
        candidateId,
        name,
        currentYear,
        groups: current.population,
        createCharacter: (candidate, characterName, year) => {
          const realm = candidate.realmBand === 'goldenPlus' ? 'golden' : candidate.realmBand;
          character = createCharacter({
            id: `character:${candidate.id}`,
            name: characterName,
            birthYear: year - candidateAge(candidate),
            currentYear: year,
            identity: candidate.id.startsWith('recruit:') ? 'servant' : candidate.realmBand === 'mortal' ? 'mortal' : 'outer',
            realm,
            attributes: { cultivation: talents?.rootBone ?? candidate.potentialRange.max, physique: talents?.constitution ?? 0, comprehension: talents?.spiritRhythm ?? 0, loyalty: 55, prestige: 5 },
          });
          character.originGroupId = candidate.sourceGroupId;
          character.hiddenPotential = candidate.hiddenPotential;
          return character.id;
        },
      });
      set({ roster: result.roster, population: result.groups, organization: { ...current.organization, characters: { ...current.organization.characters, [result.characterId]: character! } } });
      return { ok: true, characterId: result.characterId };
    } catch (error) {
      return { ok: false, reason: error instanceof Error ? error.message : '具名化失败' };
    }
  },

  refreshEconomy: spiritStones => {
    const current = get();
    set({ lastEconomy: settleEconomyMonth({ groups: current.population, facilities: createStandardFacilities(), stock: { food: current.lastEconomy?.stock.food ?? 600, materials: current.lastEconomy?.stock.materials ?? 80, spiritStones: Math.max(0, spiritStones) }, namedPopulation: current.lastEconomy?.report.namedPopulation ?? 0 }) });
  },

  movePopulationJob: (groupId, targetJobType, amount, facilityId) => {
    const current = get();
    const source = current.population.find(group => group.id === groupId);
    const result = movePopulationJob(current.population, groupId, targetJobType, amount, facilityId);
    if (result.moved <= 0) return { ok: false, moved: 0, reason: result.reason };

    const sourceTotal = source ? populationTotal(source) : 0;
    const hasNewGroup = result.groups.some(group => group.id.startsWith(`${groupId}:shift:`));
    const population = hasNewGroup && result.moved < sourceTotal
      ? result.groups.map(group => group.id.startsWith(`${groupId}:shift:`)
        ? { ...group, id: `${group.id}:${Math.floor(performance.now())}` }
        : group)
      : result.groups;
    set({ population });
    return { ok: true, moved: result.moved };
  },

  laborOverview: (gameBuildings = []) => {
    const groups = get().population;
    const activeBuildings = gameBuildings.filter(b => b.status === 'active');
    const capacity = (type: string) => activeBuildings.filter(b => b.type === type).reduce((sum, building) => {
      const perBuilding = type === 'spirit_farm' ? farmSlotsForLevel(building.level) : type === 'servant_hall' ? 30 : (building.laborSlots ?? building.discipleCapacity ?? 0);
      return sum + perBuilding;
    }, 0);
    const effectiveByType = (type: string, jobType: string) => {
      const buildingsOfType = activeBuildings.filter(building => building.type === type);
      return buildingsOfType.reduce((sum, building) => {
        const assigned = groups.filter(group => {
          if (group.assignedJobType !== jobType) return false;
          const requested = group.assignedFacilityId ?? defaultFacilityIdForJob(jobType);
          // 旧开局使用 farm:main/workshop:main；映射到当前该类型的第一座实例。
          const effectiveFacility = requested === defaultFacilityIdForJob(jobType) && !buildingsOfType.some(entry => entry.id === requested)
            ? buildingsOfType[0]?.id
            : requested;
          return effectiveFacility === building.id;
        }).reduce((workers, group) => workers + group.ageBands.adult + Math.floor(group.ageBands.youth / 2), 0);
        const perBuilding = type === 'spirit_farm' ? farmSlotsForLevel(building.level) : type === 'servant_hall' ? 30 : (building.laborSlots ?? building.discipleCapacity ?? 0);
        return sum + Math.min(perBuilding, assigned);
      }, 0);
    };
    const farmSlots = capacity('spirit_farm');
    const servantSlots = capacity('servant_hall');
    const farming = effectiveByType('spirit_farm', 'farming');
    const servantWork = effectiveByType('servant_hall', 'servant_work');
    const otherWork = activeBuildings.filter(building => ['herb_garden', 'spirit_mine', 'material_workshop'].includes(building.type)).reduce((sum, building) => {
      const jobType = building.type === 'material_workshop' ? 'crafting' : 'gathering';
      const assigned = groups.filter(group => group.assignedJobType === jobType && group.assignedFacilityId === building.id).reduce((workers, group) => workers + group.ageBands.adult + Math.floor(group.ageBands.youth / 2), 0);
      return sum + Math.min(building.laborSlots ?? building.discipleCapacity ?? 0, assigned);
    }, 0);
    const total = groups.reduce((sum, group) => sum + populationTotal(group), 0);
    const eligible = groups.reduce((sum, group) => sum + group.ageBands.adult + Math.floor(group.ageBands.youth / 2), 0);
    return { farming, servantWork, idle: Math.max(0, eligible - farming - servantWork - otherWork), total, farmSlots, servantSlots, carryingCapacity: farmCarryingCapacity(farmSlots) };
  },

  advanceMonth: input => {
    const current = get();
    if (input.populationMode === 'report_only') {
      const total = () => current.population.reduce((sum, group) => sum + Object.values(group.ageBands).reduce((inner, value) => inner + value, 0), 0);
      // 外围户口不参与宗门资源结算，但每年年末要做一次生死更替：
      // 否则测灵人才池只出不进，几十次具名后就永久枯竭，等于把系统做成一次性的。
      if (input.month === 12) {
        const yearly = settlePopulationMonth({ date: { year: input.year, month: input.month }, groups: current.population, seed: current.randomSeed });
        set({
          population: yearly.groups,
          randomSeed: yearly.seed,
          lastPopulationReport: yearly.report,
          yearToDate: accumulateMonth(current.yearToDate, yearly.report),
          lastAnnualPopulationReport: { ...accumulateMonth(current.yearToDate, yearly.report), ...populationTotals(yearly.groups) },
        });
        return;
      }
      set({ lastPopulationReport: { date: { year: input.year, month: input.month }, populationBefore: total(), populationAfter: total(), births: 0, deaths: 0, migrationIn: 0, migrationOut: 0, cultivationUpgrades: 0, flows: [] } });
      return;
    }
    const populationResult = settlePopulationMonth({ date: { year: input.year, month: input.month }, groups: current.population, seed: current.randomSeed });
    // 年度外部迁入（天下宗门慕名来投）：并入普通人口组并记入当月人口报表，与自然迁入同口径。
    const migrated = input.annualMigration?.length
      ? applyAnnualMigration(populationResult.groups, populationResult.report, input.annualMigration)
      : null;
    const groupsAfterMigration = migrated?.groups ?? populationResult.groups;
    const populationReport = migrated?.report ?? populationResult.report;
    const workerFacilities = input.facilities ?? (input.buildings ? facilitiesFromBuildings(input.buildings) : createStandardFacilities());
    const foodStock = input.foodStock ?? current.lastEconomy?.stock.food ?? 600;
    const namedPopulation = input.namedPopulation ?? current.lastEconomy?.report.namedPopulation ?? 0;
    const economy = settleEconomyMonth({ groups: groupsAfterMigration, facilities: workerFacilities, stock: { food: foodStock, materials: input.materialStock ?? current.lastEconomy?.stock.materials ?? 80, spiritStones: Math.max(0, input.spiritStones) }, namedPopulation, prioritizeFood: true });
    const roster = input.month === 12 && current.lastCandidateYear !== input.year
      ? generateAnnualCandidates({ date: { year: input.year, month: 12 }, groups: economy.groups, roster: current.roster, seed: populationResult.seed })
      : null;
    const yearToDate = accumulateMonth(current.yearToDate, populationReport);
    set({
      yearToDate, population: economy.groups,
      randomSeed: roster?.seed ?? populationResult.seed,
      roster: roster?.roster ?? current.roster,
      lastCandidateYear: roster ? input.year : current.lastCandidateYear,
      lastEconomy: economy,
      lastPopulationReport: populationReport,
      lastAnnualPopulationReport: input.month === 12 ? {
        ...yearToDate,
        ...populationTotals(economy.groups),
      } : current.lastAnnualPopulationReport,
    });
  },

  resetForNewGame: (namedCount = 0) => set({ population: createStandardPopulation(namedCount), roster: createEmptyCandidateRoster(), organization: emptyOrganization(), governance: null, lastGovernanceOutcome: null, randomSeed: 1, lastCandidateYear: 0, lastEconomy: null, lastPopulationReport: null, yearToDate: null, lastAnnualPopulationReport: null, hydrated: false }),

  rebuildFromHeir: (heir, disciples, date) => {
    const current = get();
    const nameToId = buildDiscipleNameIndex(disciples);
    const projectedCharacters = Object.fromEntries(disciples.map(disciple => [disciple.id, adaptDiscipleToCharacter(disciple, date.year, nameToId)]));
    const allCharacters = { ...projectedCharacters, ...current.organization.characters };
    const projected = projectedCharacters[heir.id];
    const existingHeir = current.organization.characters[heir.id];
    const positions = Object.fromEntries(Object.entries(current.organization.positions)
      .map(([id, tenure]) => [id, { ...tenure, endedAt: tenure.endedAt ?? date }]));
    const characters = Object.fromEntries(Object.entries(allCharacters).map(([id, character]) => [id, {
      ...character,
      status: id === heir.id || character.status !== 'active' ? character.status : 'departed' as const,
      positionIds: [],
      history: id !== heir.id && character.status === 'active' ? [...character.history, {
        id: `exile-departure-${id}-${date.year}-${date.month}`, date: { ...date },
        type: 'sect_exile_departure', summary: `随宗门流亡后与新山门失联`, importance: 'legacy' as const,
      }] : character.history,
    }]));
    const founder: Character = {
      ...projected, ...existingHeir, status: 'active', identity: 'elder', positionIds: [],
      mentorId: undefined,
      history: [...(existingHeir?.history ?? projected.history), {
        id: `exile-founding-${heir.id}-${date.year}-${date.month}`, date: { ...date },
        type: 'sect_founding', summary: '携道统流亡重立山门', importance: 'legacy',
      }],
    };
    const organization = appointPosition({
      positions,
      characters: { ...characters, [heir.id]: founder },
      leadership: { successionCandidateIds: [], transitions: current.organization.leadership.transitions },
    }, {
      id: `exile:${heir.id}:${date.year}-${date.month}`, characterId: heir.id,
      positionType: 'sect_master', authority: 100, performance: 0, date,
    });
    set({
      population: current.population.map(group => ({ ...group, assignedJobType: 'unassigned', assignedFacilityId: undefined })),
      roster: createEmptyCandidateRoster(), organization,
      governance: createGovernanceProfile({ character: founder, style: 'pragmatic', startedAt: date }),
      lastGovernanceOutcome: null, lastEconomy: null, lastPopulationReport: null, yearToDate: null, hydrated: true,
    });
  },

  issueGovernanceDirective: (priority, date) => {
    const current = get();
    if (!current.governance) return null; // 无掌门时制度不擅自行动
    const command = issueGovernanceCommand({ type: 'major_action', issuedAt: date, priority, payload: { target: 'candidate_screening' } });
    const outcome = executeGovernanceCommand({ profile: current.governance, command });
    set({
      lastGovernanceOutcome: outcome,
      governance: { ...current.governance, lastEvaluatedAt: { ...date } },
    });
    return outcome;
  },

  exportSnapshot: () => {
    const { population, roster, organization, governance, lastGovernanceOutcome, randomSeed, lastCandidateYear, lastEconomy, lastPopulationReport, yearToDate, lastAnnualPopulationReport } = get();
    return structuredClone({ population, roster, organization, governance, lastGovernanceOutcome, randomSeed, lastCandidateYear, lastEconomy, lastPopulationReport, yearToDate, lastAnnualPopulationReport });
  },

  restoreSnapshot: snapshot => {
    if (!validReformSnapshot(snapshot)) return;
    set({
      ...snapshot,
      // 旧档可能只有单一「凡民」组：按当前总人口重切成凡民/杂役/外门，总数不变
      population: normalizePopulationGroups(snapshot.population, Object.keys(snapshot.organization?.characters ?? {}).length),
      yearToDate: snapshot.yearToDate ?? null,
      hydrated: true,
      lastEconomy: normalizeEconomySettlement(snapshot.lastEconomy),
    });
  },

  syncSlotSnapshot: (slotIndex, snapshot) => {
    const current = get();
    const next = { ...current.slotSnapshots };
    if (snapshot) next[slotIndex] = structuredClone(snapshot);
    else delete next[slotIndex];
    set({ slotSnapshots: next });
  },

  setSuccessionCandidate: (characterId, currentYear) => {
    const current = get();
    const candidate = current.organization.characters[characterId];
    if (!candidate || candidate.status !== 'active') throw new Error('继任人必须是重构名册中的在册角色');
    const organization = appointSuccessor({ state: current.organization, successorId: characterId, currentYear });
    set({ organization });
  },

  appointCharacterPosition: ({ characterId, positionType, facilityId, date, authority = 60 }) => {
    const current = get();
    try {
      if (positionType === 'steward' && Object.values(current.organization.positions).some(position => !position.endedAt && position.positionType === 'steward' && position.characterId === characterId)) {
        throw new Error('该角色已经担任管事');
      }
      if (positionType === 'hall_master') {
        if (!facilityId) throw new Error('堂主必须指定堂口');
        if (Object.values(current.organization.positions).some(position => !position.endedAt && position.positionType === 'hall_master' && position.characterId === characterId)) {
          throw new Error('一名角色只能担任一座建筑的堂主');
        }
      }
      const positionId = `${positionType}:${facilityId ?? 'sect'}:${characterId}:${date.year}-${date.month}`;
      const organization = appointPosition(current.organization, {
        id: positionId,
        characterId,
        positionType,
        facilityId,
        authority: Math.max(0, Math.min(100, authority)),
        performance: 0,
        date,
      });
      set({ organization });
      return { ok: true, positionId };
    } catch (error) {
      return { ok: false, reason: error instanceof Error ? error.message : '任职失败' };
    }
  },

  endCharacterPosition: (positionId, date) => {
    const current = get();
    try {
      set({ organization: endPosition(current.organization, positionId, date) });
      return { ok: true };
    } catch (error) {
      return { ok: false, reason: error instanceof Error ? error.message : '离任失败' };
    }
  },

  confirmSuccession: (characterId, date, reason = 'player_confirmed') => {
    const current = get();
    try {
      if (!current.organization.leadership.successionCandidateIds.includes(characterId)) throw new Error('请先将角色列为继任候选');
      const organization = confirmLeadershipTransition({ state: current.organization, successorId: characterId, date, reason, previousSupport: current.governance?.support ?? 50 });
      const successor = organization.characters[characterId];
      set({ organization, governance: successor ? createGovernanceProfile({ character: successor, style: successor.attributes.teaching >= 70 ? 'teacher' : successor.attributes.management >= 70 ? 'pragmatic' : successor.attributes.ambition >= 75 ? 'expansionist' : successor.attributes.cultivation >= 80 ? 'adventurous' : 'conservative', startedAt: date }) : current.governance });
      return { ok: true };
    } catch (error) {
      return { ok: false, reason: error instanceof Error ? error.message : '继任失败' };
    }
  },

  adoptMasterFromGame: (characterId, date) => {
    const current = get();
    const before = current.organization.leadership.currentMasterCharacterId;
    if (before === characterId) return false;
    const organization = adoptMasterFromGameDomain({
      state: current.organization,
      characterId,
      date,
      previousSupport: current.governance?.support ?? 50,
    });
    if (organization === current.organization) return false; // 幂等跳过 / 角色非在册
    const successor = organization.characters[characterId];
    const style = successor
      ? (successor.attributes.teaching >= 70 ? 'teacher' : successor.attributes.management >= 70 ? 'pragmatic' : successor.attributes.ambition >= 75 ? 'expansionist' : successor.attributes.cultivation >= 80 ? 'adventurous' : 'conservative')
      : 'pragmatic';
    set({
      organization,
      governance: successor ? createGovernanceProfile({ character: successor, style, startedAt: date }) : current.governance,
    });
    return true;
  },

  clearMasterFromGame: (characterId, date) => {
    const current = get();
    const organization = clearMasterFromGameDomain({ state: current.organization, characterId, date });
    if (organization === current.organization) return;
    set({ organization }); // 治理层进入无主状态；governance 档案保留以便回看
  },

  archiveCurrentMaster: (status, date) => {
    const current = get();
    const masterId = current.organization.leadership.currentMasterCharacterId;
    if (!masterId) return { ok: false, reason: '当前没有可归档的掌门' };
    try {
      set({ organization: archiveCharacter(current.organization, masterId, status, date, status === 'deceased' ? '掌门寿终或因危机离世' : '掌门离开宗门') });
      return { ok: true };
    } catch (error) {
      return { ok: false, reason: error instanceof Error ? error.message : '掌门归档失败' };
    }
  },

  demoteCharacterToRoster: (characterId, date) => {
    const current = get();
    const character = current.organization.characters[characterId];
    const guard = canDemoteCharacter({ character, leadership: current.organization.leadership });
    if (!guard.ok) return { ok: false, reason: guard.reason };
    try {
      const result = demoteCharacterToCandidate({ character: character!, roster: current.roster, groups: current.population, date });
      // 角色事实层：标记 retired 并追加一条降层履历（姓名/资质/原历史全部保留）
      const demotedCharacter = {
        ...character!,
        status: 'retired' as const,
        history: [...character!.history, {
          id: `demote:${characterId}:${date.year}-${date.month}`,
          date: { ...date },
          type: 'demotion',
          summary: '退居轻量名册，保留履历与身份尊严；ID 连续，可再次具名。',
          importance: 'major' as const,
        }],
      };
      set({
        population: result.groups,
        roster: result.roster,
        organization: { ...current.organization, characters: { ...current.organization.characters, [characterId]: demotedCharacter } },
      });
      return { ok: true };
    } catch (error) {
      return { ok: false, reason: error instanceof Error ? error.message : '降层失败' };
    }
  },
}), {
  name: 'sect-game-reform',
  version: 1,
  // 旧档自动恢复时补齐 report 新字段，避免顶栏 .toFixed() 读 undefined 白屏。
  // 同时把只有单一「凡民」组的旧人口重切成凡民/杂役/外门三组（总数不变）。
  merge: (persisted, current) => {
    const merged = { ...current, ...(persisted as Partial<ReformState>) };
    return {
      ...merged,
      population: normalizePopulationGroups(merged.population, Object.keys(merged.organization?.characters ?? {}).length),
      lastEconomy: normalizeEconomySettlement(merged.lastEconomy),
    };
  },
}));

export type { ReformState };
