import type { AgeBand, AnnualMigrationInflow, AnnualPopulationReport, GameDate, MonthlyPopulationReport, PopulationFlowEvent, PopulationGroup, RealmBand } from './types';
import { defaultFacilityIdForJob } from './laborRules';
import { createPopulationGroup, populationTotal, populationTotals, validatePopulationGroup } from './population';

export interface SettlementInput {
  date: GameDate;
  groups: PopulationGroup[];
  seed: number;
}

export interface SettlementOutput {
  groups: PopulationGroup[];
  report: MonthlyPopulationReport;
  seed: number;
}

function random(seed: number): [number, number] {
  const next = (Math.imul(seed >>> 0, 1664525) + 1013904223) >>> 0;
  return [next / 0x100000000, next];
}

function takeBinomial(count: number, chance: number, seed: number): [number, number] {
  let hits = 0;
  let nextSeed = seed;
  const boundedChance = Math.max(0, Math.min(1, chance));
  for (let i = 0; i < count; i += 1) {
    const [roll, next] = random(nextSeed);
    nextSeed = next;
    if (roll < boundedChance) hits += 1;
  }
  return [hits, nextSeed];
}

function removeFromRealmBands(bands: Record<RealmBand, number>, amount: number): void {
  let remaining = amount;
  for (const band of ['mortal', 'qi', 'foundation', 'goldenPlus'] as RealmBand[]) {
    const removed = Math.min(bands[band], remaining);
    bands[band] -= removed;
    remaining -= removed;
  }
}

function shiftAgeBands(ageBands: Record<AgeBand, number>): void {
  const childToYouth = Math.floor(ageBands.child / 12);
  const youthToAdult = Math.floor(ageBands.youth / 10);
  const adultToElder = Math.floor(ageBands.adult / 30);
  ageBands.child -= childToYouth;
  ageBands.youth += childToYouth - youthToAdult;
  ageBands.adult += youthToAdult - adultToElder;
  ageBands.elder += adultToElder;
}

export function settlePopulationMonth(input: SettlementInput): SettlementOutput {
  let seed = input.seed >>> 0;
  const flows: PopulationFlowEvent[] = [];
  let births = 0;
  let deaths = 0;
  let migrationIn = 0;
  let migrationOut = 0;
  let cultivationUpgrades = 0;
  const populationBefore = input.groups.reduce((sum, group) => sum + populationTotal(group), 0);
  const groups = input.groups.map(group => {
    const next = structuredClone(group);
    const total = populationTotal(next);
    // 供养恶化会先反映到健康，再抑制生育；否则断粮人口仍按满额增长，农业承载力永远追不上人口。
    const healthBirthModifier = Math.max(0.15, Math.min(1, next.health / 100));
    const [born, birthSeed] = takeBinomial(next.ageBands.adult, next.growthProfile.birthRate / 12 * healthBirthModifier, seed);
    births += born;
    seed = birthSeed;
    next.ageBands.child += born;
    next.realmBands.mortal += born;
    if (born) flows.push({ targetGroupId: next.id, amount: born, reason: 'birth' });

    // 死亡率必须换算成「人均概率」再乘总人口：
    // 原写法把各年龄段死亡率累加后直接当成人均率，等于把 elder 的高死亡率乘到了全组人头上，
    // 58 人的组一个月会死掉七八个，刚开局的人口结构一个月就被冲垮。
    const mortalityPerCapita = (next.ageBands.elder * 0.018 + next.ageBands.adult * 0.001 + next.ageBands.youth * 0.0002)
      / Math.max(1, total);
    const baseMortality = mortalityPerCapita *
      next.growthProfile.mortalityModifier * (1 + (100 - next.health) / 150);
    const [died, deathSeed] = takeBinomial(total, baseMortality, seed);
    deaths += died;
    seed = deathSeed;
    let remaining = died;
    for (const band of ['elder', 'adult', 'youth', 'child'] as AgeBand[]) {
      const removed = Math.min(next.ageBands[band], remaining);
      next.ageBands[band] -= removed;
      remaining -= removed;
    }
    removeFromRealmBands(next.realmBands, died);
    if (died) flows.push({ sourceGroupId: next.id, amount: died, reason: 'death' });

    const [incoming, incomingSeed] = takeBinomial(Math.max(1, Math.floor(total / 20)), next.growthProfile.migrationInRate / 12, seed);
    migrationIn += incoming;
    seed = incomingSeed;
    next.ageBands.adult += incoming;
    next.realmBands.mortal += incoming;
    if (incoming) flows.push({ targetGroupId: next.id, amount: incoming, reason: 'migration_in' });

    // 供养压力会推人离开（specs/02 §5：先降效率与健康，再产生流失）。
    // 只降 health 不产生流失，人口会一路涨过农业承载力，断粮变成永久的常态。
    const distress = next.health < 75 ? (75 - next.health) / 75 : 0;
    const [rolledOut, outgoingSeed] = takeBinomial(
      Math.max(0, Math.floor(total / 30)),
      next.growthProfile.migrationOutRate / 12 + distress * 0.04,
      seed,
    );
    // 断粮最重时每月约 2~3% 人口离开，几个月内回到产能线；
    // 系数太小会被 floor 截断成 0（机制等于没写），太大会让一次歉收就人口腰斩。
    const distressOut = Math.floor(distress * total * 0.06);
    const outgoing = rolledOut + distressOut;
    migrationOut += outgoing;
    seed = outgoingSeed;
    remaining = outgoing;
    for (const band of ['adult', 'youth', 'elder', 'child'] as AgeBand[]) {
      const removed = Math.min(next.ageBands[band], remaining);
      next.ageBands[band] -= removed;
      remaining -= removed;
    }
    removeFromRealmBands(next.realmBands, outgoing);
    if (outgoing) flows.push({ sourceGroupId: next.id, amount: outgoing, reason: 'migration_out' });

    const [cultivated, cultivationSeed] = takeBinomial(next.realmBands.mortal, next.growthProfile.cultivationRate / 12, seed);
    cultivationUpgrades += cultivated;
    seed = cultivationSeed;
    next.realmBands.mortal -= cultivated;
    next.realmBands.qi += cultivated;
    if (cultivated) flows.push({ sourceGroupId: next.id, targetGroupId: next.id, amount: cultivated, reason: 'cultivation' });
    shiftAgeBands(next.ageBands);
    next.householdCount = Math.max(1, Math.ceil(populationTotal(next) / 4));
    validatePopulationGroup(next);
    return next;
  });
  const populationAfter = groups.reduce((sum, group) => sum + populationTotal(group), 0);
  return { groups, seed, report: { date: input.date, populationBefore, populationAfter, births, deaths, migrationIn, migrationOut, cultivationUpgrades, flows } };
}

/**
 * 年度外部迁入（天下宗门慕名来投）：把迁入者并入凡民组（若缺则并入最大组）的壮年、凡俗段，
 * 并把人数记入当月人口报告（migrationIn 与 migration_in 流），与自然迁入同一口径。
 */
export function applyAnnualMigration(
  groups: PopulationGroup[],
  report: MonthlyPopulationReport,
  inflows: AnnualMigrationInflow[],
): { groups: PopulationGroup[]; report: MonthlyPopulationReport; totalIn: number } {
  const totalIn = inflows.reduce((sum, item) => sum + Math.max(0, Math.floor(item.count)), 0);
  if (totalIn <= 0 || groups.length === 0) return { groups, report, totalIn: 0 };
  const target = groups.find(group => group.identity === 'mortal')
    ?? [...groups].sort((a, b) => populationTotal(b) - populationTotal(a))[0];
  const nextGroups = groups.map(group => {
    if (group.id !== target.id) return group;
    const next = structuredClone(group);
    next.ageBands.adult += totalIn;
    next.realmBands.mortal += totalIn;
    next.householdCount = Math.max(1, Math.ceil(populationTotal(next) / 4));
    validatePopulationGroup(next);
    return next;
  });
  return {
    groups: nextGroups,
    report: {
      ...report,
      populationAfter: report.populationAfter + totalIn,
      migrationIn: report.migrationIn + totalIn,
      flows: [...report.flows, { targetGroupId: target.id, amount: totalIn, reason: 'migration_in' }],
    },
    totalIn,
  };
}

export function settlePopulationYear(input: Omit<SettlementInput, 'date'> & { year: number }): {
  groups: PopulationGroup[]; report: AnnualPopulationReport; seed: number;
} {
  let groups = input.groups;
  let seed = input.seed;
  const reports: MonthlyPopulationReport[] = [];
  for (let month = 1; month <= 12; month += 1) {
    const result = settlePopulationMonth({ date: { year: input.year, month }, groups, seed });
    groups = result.groups;
    seed = result.seed;
    reports.push(result.report);
  }
  const first = reports[0];
  const last = reports[reports.length - 1];
  const totals = populationTotals(groups);
  return {
    groups, seed,
    report: {
      ...last,
      populationBefore: first.populationBefore,
      births: reports.reduce((sum, report) => sum + report.births, 0),
      deaths: reports.reduce((sum, report) => sum + report.deaths, 0),
      migrationIn: reports.reduce((sum, report) => sum + report.migrationIn, 0),
      migrationOut: reports.reduce((sum, report) => sum + report.migrationOut, 0),
      cultivationUpgrades: reports.reduce((sum, report) => sum + report.cultivationUpgrades, 0),
      flows: reports.flatMap(report => report.flows),
      ...totals,
    },
  };
}

/** 固定开局：10 名具名修炼苗子 + 90 名普通成员 = 宗门总人口 100。 */
export const STARTING_POPULATION_BASELINE = {
  total: 100,
  /** 凡俗山民：开局务农，也作为可转岗的人口基础。 */
  mortal: 58,
  /** 初始30名杂役扣除10名具名苗子，剩余20名普通杂役。 */
  servant: 30,
  /** 开局外门普通成员。 */
  outer: 12,
  namedCultivationProspects: 10,
} as const;

/** 按权重把总额切成整数份，保证合计恰好等于 total（最大余数法）。 */
function allocateInts(total: number, weights: number[]): number[] {
  const safe = Math.max(0, Math.floor(total));
  const sum = weights.reduce((acc, value) => acc + value, 0) || 1;
  const raw = weights.map(weight => (safe * weight) / sum);
  const base = raw.map(value => Math.floor(value));
  let rest = safe - base.reduce((acc, value) => acc + value, 0);
  const byFraction = raw
    .map((value, index) => ({ index, fraction: value - Math.floor(value) }))
    .sort((a, b) => b.fraction - a.fraction);
  for (let i = 0; i < byFraction.length && rest > 0; i++) {
    base[byFraction[i].index] += 1;
    rest -= 1;
  }
  return base;
}

/** 年龄段权重：幼年 / 青年 / 壮年 / 晚年 */
const AGE_WEIGHTS: Record<'mortal' | 'servant' | 'outer', number[]> = {
  mortal: [0.21, 0.28, 0.41, 0.1],
  servant: [0.1, 0.27, 0.47, 0.16],
  outer: [0.08, 0.33, 0.5, 0.09],
};

/** 境界段权重：凡俗 / 炼气 / 筑基 / 金丹以上 */
const REALM_WEIGHTS: Record<'mortal' | 'servant' | 'outer', number[]> = {
  mortal: [1, 0, 0, 0],
  servant: [0.6, 0.4, 0, 0],
  outer: [0.08, 0.67, 0.25, 0],
};

/** 人口组构造：按身份与人数生成一组，年龄段与境界段各自精确求和。 */
function buildStandardGroup(identity: 'mortal' | 'servant' | 'outer', size: number, options?: { birthRate?: number; cultivationRate?: number; noJob?: boolean }): PopulationGroup {
  const [child, youth, adult, elder] = allocateInts(size, AGE_WEIGHTS[identity]);
  const [mortal, qi, foundation, goldenPlus] = allocateInts(size, REALM_WEIGHTS[identity]);
  const id = identity === 'mortal' ? 'origin:commoners' : identity === 'servant' ? 'origin:servants' : 'origin:outer';
  return createPopulationGroup({
    id,
    locationId: 'sect:valley',
    identity,
    ageBands: { child, youth, adult, elder },
    realmBands: { mortal, qi, foundation, goldenPlus },
    growthProfile: {
      birthRate: options?.birthRate ?? 0.12,
      migrationInRate: 0.02,
      migrationOutRate: 0.01,
      mortalityModifier: 1,
      cultivationRate: options?.cultivationRate ?? 0.01,
    },
    morale: 70,
    health: 85,
    ...(options?.noJob ? {} : identity === 'servant'
      ? { assignedJobType: 'servant_work' as const, assignedFacilityId: defaultFacilityIdForJob('servant_work') }
      : { assignedJobType: 'farming' as const, assignedFacilityId: defaultFacilityIdForJob('farming') }),
  });
}

/**
 * 生成标准新局的九十名普通成员。
 * 具名苗子由主名册表示；调用者必须确保具名人数与主名册一致，严禁把具名数当成额外人口。
 * 58 名凡民 + 20 名普通杂役 + 12 名外门普通成员 = 90 名普通成员。
 * 默认58名凡民务农、20名杂役上工，外门组保持空岗可调度。
 */
export function createStandardPopulation(namedServants: number = STARTING_POPULATION_BASELINE.namedCultivationProspects as number): PopulationGroup[] {
  const named = Math.max(0, Math.min(STARTING_POPULATION_BASELINE.servant, Math.floor(namedServants)));
  const groups: PopulationGroup[] = [];
  const ordinaryMortal = STARTING_POPULATION_BASELINE.mortal;
  const ordinaryServant = STARTING_POPULATION_BASELINE.servant - named;
  const ordinaryOuter = STARTING_POPULATION_BASELINE.outer;
  const ordinaryTotal = ordinaryMortal + ordinaryServant + ordinaryOuter;
  const targetOrdinaryTotal = Math.max(0, STARTING_POPULATION_BASELINE.total - named);
  const scale = ordinaryTotal > 0 ? targetOrdinaryTotal / ordinaryTotal : 0;
  const mortalSize = Math.round(ordinaryMortal * scale);
  const outerSize = Math.round(ordinaryOuter * scale);
  const servantSize = Math.max(0, targetOrdinaryTotal - mortalSize - outerSize);

  if (mortalSize > 0) {
    groups.push(buildStandardGroup('mortal', mortalSize, { birthRate: 0.13, cultivationRate: 0.004 }));
  }
  if (servantSize > 0) {
    groups.push(buildStandardGroup('servant', servantSize, { birthRate: 0.11, cultivationRate: 0.015 }));
  }
  if (outerSize > 0) {
    groups.push(buildStandardGroup('outer', outerSize, { birthRate: 0.08, cultivationRate: 0.045, noJob: true }));
  }
  return groups;
}

/**
 * 读档规整：补齐缺失的人口身份组，保持总人口不变。
 *
 * 旧档只有单一「凡民」组（100 人全归一类），玩家读档后看到的是一座"没有层次的宗门"。
 * 这里按开局基线比例把总人口重新切成三组，让老档也长出社会结构；
 * 已经分好组的存档原样返回，一个字节都不动。
 */
export function normalizePopulationGroups(groups: PopulationGroup[] | undefined, namedPopulation: number = 0): PopulationGroup[] {
  const valid = (Array.isArray(groups) ? groups : []).filter(group => {
    try {
      validatePopulationGroup(group);
      return true;
    } catch {
      return false;
    }
  });
  if (valid.length === 0) return createStandardPopulation(namedPopulation);

  const hasServant = valid.some(group => group.identity === 'servant');
  const hasOuter = valid.some(group => group.identity === 'outer');
  if (hasServant && hasOuter) return valid;

  const total = valid.reduce((sum, group) => sum + populationTotal(group), 0);
  if (total <= 0) return createStandardPopulation(namedPopulation);

  const baseline = STARTING_POPULATION_BASELINE;
  const ordinaryTarget = Math.max(0, total - Math.max(0, Math.floor(namedPopulation)));
  const mortalSize = Math.round((ordinaryTarget * baseline.mortal) / (baseline.mortal + baseline.servant + baseline.outer));
  const outerSize = Math.round((ordinaryTarget * baseline.outer) / (baseline.mortal + baseline.servant + baseline.outer));
  const servantSize = Math.max(0, ordinaryTarget - mortalSize - outerSize);

  const rebuilt: PopulationGroup[] = [];
  if (mortalSize > 0) rebuilt.push(buildStandardGroup('mortal', mortalSize));
  if (servantSize > 0) rebuilt.push(buildStandardGroup('servant', servantSize));
  if (outerSize > 0) rebuilt.push(buildStandardGroup('outer', outerSize, { noJob: true }));
  return rebuilt;
}
