import type { Realm } from '@/types/disciple';
import type { AgeBand, Candidate, CandidateDiscoverySource, CandidateRoster, Character, GameDate, PopulationGroup, RealmBand, SectLeadership } from './types';
import { populationTotal } from './population';

const SOURCES: CandidateDiscoverySource[] = ['spirit_test', 'work_performance', 'lecture', 'steward_recommendation', 'exploration', 'chance_encounter'];
const SOURCE_LABELS: Record<CandidateDiscoverySource, string> = {
  spirit_test: '年度测灵', work_performance: '劳作表现', lecture: '讲学成绩',
  steward_recommendation: '管事举荐', exploration: '探索表现', chance_encounter: '偶发机缘',
};
const CEILINGS: Realm[] = ['mortal', 'qi', 'foundation', 'golden', 'nascent'];

function random(seed: number): [number, number] {
  const next = (Math.imul(seed >>> 0, 1664525) + 1013904223) >>> 0;
  return [next / 0x100000000, next];
}

function pick<T>(items: T[], seed: number): [T, number] {
  const [roll, next] = random(seed);
  return [items[Math.floor(roll * items.length)] ?? items[0], next];
}

function realmFromBand(band: RealmBand, roll: number): Realm {
  if (band === 'goldenPlus') return roll > 0.8 ? 'nascent' : 'golden';
  if (band === 'foundation') return roll > 0.92 ? 'golden' : 'foundation';
  if (band === 'qi') return roll > 0.96 ? 'foundation' : 'qi';
  return roll > 0.995 ? 'qi' : 'mortal';
}

export function createEmptyCandidateRoster(): CandidateRoster {
  return { candidates: {}, focusedIds: [] };
}

export function generateAnnualCandidates(input: {
  date: GameDate;
  groups: PopulationGroup[];
  roster?: CandidateRoster;
  seed: number;
  maxCandidates?: number;
  recruitment?: boolean;
  /**
   * 掌门人才偏好（specs/03 §6）：由治理指令的执行结果传入。
   * highPotential=更愿意赌天才（天才阈值放宽）；steady=偏好稳妥人选；balanced=原样。
   * 不传时保持历史行为，旧档与躺平对照组完全不受影响。
   */
  talentPreference?: 'steady' | 'balanced' | 'highPotential';
}): { roster: CandidateRoster; seed: number; candidates: Candidate[] } {
  let seed = input.seed >>> 0;
  const roster = { ...createEmptyCandidateRoster(), ...input.roster, candidates: { ...input.roster?.candidates } };
  const activeCount = Object.values(roster.candidates).filter(candidate => ['observing', 'focused'].includes(candidate.status)).length;
  const target = Math.min(input.maxCandidates ?? 8, Math.max(3, 3 + Math.floor(random(seed)[0] * 6)), Math.max(0, 24 - activeCount));
  const candidates: Candidate[] = [];
  const eligibleGroups = input.groups.filter(group => populationTotal(group) > 0);
  if (!eligibleGroups.length || target === 0) return { roster, seed, candidates };
  for (let index = 0; index < target; index += 1) {
    let roll: number;
    [roll, seed] = random(seed);
    let groupIndex: number;
    [groupIndex, seed] = pick(eligibleGroups.map((_, groupIndex) => groupIndex), seed);
    const group = eligibleGroups[groupIndex];
    const [source, sourceSeed] = pick(SOURCES, seed);
    seed = sourceSeed;
    const ageBands = Object.entries(group.ageBands).filter(([, count]) => count > 0) as [AgeBand, number][];
    const [ageBand] = ageBands[Math.floor(roll * ageBands.length)] ?? ['adult', 1];
    const realmBands = Object.entries(group.realmBands).filter(([, count]) => count > 0) as [RealmBand, number][];
    const [realmBand] = realmBands[Math.floor(roll * realmBands.length)] ?? ['mortal', 1];
    const [talentRoll, talentSeed] = random(seed);
    seed = talentSeed;
    // 掌门偏好改变"愿意赌天才"的阈值：高潜偏好把门槛从 96.5% 放宽到 93%，
    // 稳健偏好收紧到 98%。这是风格在人才评价上的可观察差异（specs/03 §6）。
    const talentThreshold = input.talentPreference === 'highPotential' ? 0.93
      : input.talentPreference === 'steady' ? 0.98 : 0.965;
    const estimated = realmFromBand(realmBand, talentRoll);
    const highPotential = talentRoll > talentThreshold;
    const id = `${input.recruitment ? 'recruit' : 'candidate'}:${input.date.year}:${index}:${seed.toString(36)}`;
    const candidate: Candidate = {
      id,
      displayName: `待考门人·${input.date.year}-${index + 1}`,
      sourceGroupId: group.id,
      ageBand,
      realmBand,
      discoveredAt: { ...input.date },
      observationUntilYear: input.date.year + (highPotential ? 2 : 1),
      status: 'observing',
      discoverySource: source,
      knownTags: [{ key: source, label: SOURCE_LABELS[source], confidence: 'observed', source: SOURCE_LABELS[source] }],
      estimatedCeiling: estimated,
      potentialRange: { min: highPotential ? 45 : 20, max: highPotential ? 92 : 68 },
      discoveryReason: `${SOURCE_LABELS[source]}表现突出，建议继续观察；当前信息尚不足以确认终身上限。`,
      hiddenPotential: { cultivationCeiling: highPotential ? 'foundation' : estimated, breakthroughBias: highPotential ? 0.35 : 0.05, hiddenTraits: highPotential ? ['未揭示的高潜'] : [] },
    };
    roster.candidates[id] = candidate;
    candidates.push(candidate);
  }
  return { roster: { candidates: { ...roster.candidates }, focusedIds: [...roster.focusedIds] }, seed, candidates };
}

export function focusCandidate(roster: CandidateRoster, candidateId: string): CandidateRoster {
  const candidate = roster.candidates[candidateId];
  if (!candidate) throw new Error(`未知候选: ${candidateId}`);
  if (candidate.status !== 'observing' && candidate.status !== 'focused') throw new Error('只有观察中的候选可以重点关注');
  if (roster.focusedIds.includes(candidateId)) return roster;
  if (roster.focusedIds.length >= 24) throw new Error('重点关注名额已满');
  return { ...roster, focusedIds: [...roster.focusedIds, candidateId], candidates: { ...roster.candidates, [candidateId]: { ...candidate, status: 'focused' } } };
}

export function returnCandidate(roster: CandidateRoster, candidateId: string): CandidateRoster {
  const candidate = roster.candidates[candidateId];
  if (!candidate) throw new Error(`未知候选: ${candidateId}`);
  return { ...roster, focusedIds: roster.focusedIds.filter(id => id !== candidateId), candidates: { ...roster.candidates, [candidateId]: { ...candidate, status: 'returned' } } };
}

export function nameCandidate(input: {
  roster: CandidateRoster;
  candidateId: string;
  name: string;
  currentYear: number;
  createCharacter: (candidate: Candidate, name: string, currentYear: number) => string;
  groups: PopulationGroup[];
}): { roster: CandidateRoster; groups: PopulationGroup[]; characterId: string } {
  const candidate = input.roster.candidates[input.candidateId];
  if (!candidate || (candidate.status !== 'observing' && candidate.status !== 'focused')) throw new Error('候选当前不可具名化');
  if (!input.name.trim()) throw new Error('角色姓名不能为空');
  const group = input.groups.find(item => item.id === candidate.sourceGroupId);
  if (!group || populationTotal(group) <= 0) throw new Error('来源人口组已无可用人口');
  const nextGroups = input.groups.map(item => item.id === group.id ? removeOneFromGroup(item, candidate.realmBand, candidate.ageBand) : item);
  const characterId = input.createCharacter(candidate, input.name.trim(), input.currentYear);
  return {
    characterId,
    groups: nextGroups,
    roster: { ...input.roster, focusedIds: input.roster.focusedIds.filter(id => id !== candidate.id), candidates: { ...input.roster.candidates, [candidate.id]: { ...candidate, status: 'named', displayName: input.name.trim() } } },
  };
}

function removeOneFromGroup(group: PopulationGroup, realmBand: RealmBand, ageBand: AgeBand): PopulationGroup {
  const next = structuredClone(group);
  if (next.ageBands[ageBand] <= 0 || next.realmBands[realmBand] <= 0) throw new Error('候选标记的人口分布已经变化');
  next.ageBands[ageBand] -= 1;
  next.realmBands[realmBand] -= 1;
  next.householdCount = Math.max(1, Math.ceil(populationTotal(next) / 4));
  return next;
}

/** 降层人口守恒：与 removeOneFromGroup 严格互逆，把一名人口加回来源组。 */
function addOneToGroup(group: PopulationGroup, realmBand: RealmBand, ageBand: AgeBand): PopulationGroup {
  const next = structuredClone(group);
  next.ageBands[ageBand] += 1;
  next.realmBands[realmBand] += 1;
  next.householdCount = Math.max(1, Math.ceil(populationTotal(next) / 4));
  return next;
}

/**
 * 降层守卫（specs/08 §2）：掌门、长老、继任候选、核心关注、已不在册角色不得自动降层。
 * 只做判定不修改，供 UI 与 action 共用，避免两处规则漂移。
 */
export function canDemoteCharacter(input: {
  character: Character | undefined;
  leadership: Pick<SectLeadership, 'currentMasterCharacterId' | 'actingMasterCharacterId' | 'successionCandidateIds'>;
}): { ok: boolean; reason?: string } {
  const character = input.character;
  if (!character) return { ok: false, reason: '角色不存在' };
  if (character.status !== 'active') return { ok: false, reason: '仅具名在册角色可降层' };
  if (character.identity === 'elder') return { ok: false, reason: '长老不可降层，请先卸去长老之位' };
  if (input.leadership.currentMasterCharacterId === character.id || input.leadership.actingMasterCharacterId === character.id) {
    return { ok: false, reason: '掌门不可降层，请先完成掌门交接' };
  }
  if (input.leadership.successionCandidateIds.includes(character.id)) {
    return { ok: false, reason: '继任候选不可降层，请先移出继任名单' };
  }
  if (character.attention === 'core') return { ok: false, reason: '核心关注角色不可降层，请先取消核心关注' };
  return { ok: true };
}

/**
 * 降层核心（specs/08 §2 + 大纲 4.5）：具名 Character 降回轻量候选名册。
 * 保留姓名、来源组、已知资质与履历摘要（写进 discoveryReason），并把具名化时扣除的一名人口加回来源组。
 * ID 连续：复用 candidate:<...> 原 ID（具名角色 id 形如 character:<candidateId>），可再次具名化。
 */
export function demoteCharacterToCandidate(input: {
  character: Character;
  roster: CandidateRoster;
  groups: PopulationGroup[];
  date: GameDate;
}): { roster: CandidateRoster; groups: PopulationGroup[]; candidateId: string } {
  const character = input.character;
  // 具名角色 ID 形如 character:<candidateId>；旧档映射角色可能没有该前缀，用稳定派生 ID 兜底。
  const candidateId = character.id.startsWith('character:')
    ? character.id.slice('character:'.length)
    : `demoted:${character.id}`;
  const ageBand: AgeBand = character.age >= 58 ? 'elder' : character.age >= 30 ? 'adult' : character.age >= 18 ? 'youth' : 'child';
  const realmBand: RealmBand = character.realm === 'mortal' ? 'mortal'
    : character.realm === 'qi' ? 'qi'
    : character.realm === 'foundation' ? 'foundation' : 'goldenPlus';

  // 复用原候选（保留其资质/来源/发现记录），没有则据角色事实重建一条候选。
  const prior = input.roster.candidates[candidateId];
  const candidate: Candidate = prior
    ? {
        ...prior,
        status: 'observing',
        displayName: character.name,
        // 尊严保留：角色在册期间新确认的资质合并回候选（按 key 去重），不丢失观察所得。
        knownTags: character.knownTalents.length
          ? [...prior.knownTags.filter(tag => !character.knownTalents.some(t => t.key === tag.key)), ...character.knownTalents]
          : prior.knownTags,
        discoveryReason: `曾具名入门，后退居名册；保留原有资质与 ${character.history.length} 条履历。ID 连续，可再次具名。`,
      }
    : {
        id: candidateId,
        displayName: character.name,
        sourceGroupId: character.originGroupId ?? '',
        ageBand,
        realmBand,
        discoveredAt: { ...input.date },
        observationUntilYear: input.date.year + 1,
        status: 'observing',
        discoverySource: 'steward_recommendation',
        knownTags: character.knownTalents.length ? [...character.knownTalents] : [{ key: 'legacy', label: '旧档在册', confidence: 'confirmed', source: '存档迁移' }],
        estimatedCeiling: character.realm,
        potentialRange: { min: 40, max: 80 },
        discoveryReason: `由在册角色降层而来；保留姓名、资质与 ${character.history.length} 条履历。ID 连续，可再次具名。`,
        hiddenPotential: character.hiddenPotential ?? { cultivationCeiling: character.realm, breakthroughBias: 0.05, hiddenTraits: [] },
      };

  // 人口守恒：具名化时从来源组扣过一人，降层时加回；来源组已不存在则跳过（旧档兜底）。
  const sourceGroupId = candidate.sourceGroupId;
  const hasSourceGroup = input.groups.some(group => group.id === sourceGroupId && populationTotal(group) > 0);
  const nextGroups = hasSourceGroup
    ? input.groups.map(group => group.id === sourceGroupId ? addOneToGroup(group, candidate.realmBand, candidate.ageBand) : group)
    : input.groups;

  return {
    groups: nextGroups,
    roster: {
      ...input.roster,
      focusedIds: input.roster.focusedIds.filter(id => id !== candidateId),
      candidates: { ...input.roster.candidates, [candidateId]: candidate },
    },
    candidateId,
  };
}
