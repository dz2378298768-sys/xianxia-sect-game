import type { Ambition, BackgroundStory, Disciple, Personality } from '@/types/disciple';
import type { Faction } from '@/types/faction';
import type { Character, CharacterAttributes } from './types';

export function createCharacter(input: Pick<Character, 'id' | 'name' | 'birthYear' | 'identity' | 'realm'> & {
  currentYear: number;
  attributes?: Partial<CharacterAttributes>;
}): Character {
  if (!input.id.trim() || !input.name.trim()) throw new Error('角色缺少编号或姓名');
  // 角色年龄是「整岁」，但弟子层按月增龄会产生 26.3333 这类浮点；
  // 不取整会让「距晚年风险 153.6666666666667 年」直接印到界面上。
  const age = Math.floor(input.currentYear - input.birthYear);
  if (!Number.isFinite(age) || age < 0) throw new Error('角色年龄无效');
  return {
    id: input.id, name: input.name, birthYear: input.birthYear, age,
    identity: input.identity, realm: input.realm, realmStage: 'early', status: 'active',
    roleIds: [], positionIds: [], parentCharacterIds: [], knownTalents: [],
    attributes: { cultivation: 0, physique: 0, comprehension: 0, craft: 0, management: 0,
      teaching: 0, loyalty: 50, prestige: 0, ambition: 0, ...input.attributes },
    health: 'healthy', attention: 'roster', history: [],
  };
}

type Bias = Partial<Record<Faction['stance'], number>>;

const addBias = (bias: Bias, stance: Faction['stance'], value: number): void => {
  bias[stance] = Math.min(100, (bias[stance] ?? 0) + value);
};

/** 性格 → 派系立场倾向。好斗尚武、贪婪趋利、平和守成，其余按气质归类。 */
export function personalityPoliticalBias(personality: Personality): Bias {
  const bias: Bias = {};
  switch (personality) {
    case 'aggressive': addBias(bias, 'martial', 30); break;
    case 'greedy': addBias(bias, 'mercantile', 30); break;
    case 'peaceful': addBias(bias, 'traditional', 15); break;
    case 'diligent': addBias(bias, 'scholarly', 15); addBias(bias, 'reform', 10); break;
    case 'generous': addBias(bias, 'traditional', 10); addBias(bias, 'reform', 10); break;
    case 'friendly': addBias(bias, 'traditional', 10); addBias(bias, 'scholarly', 5); break;
    case 'loner': addBias(bias, 'martial', 5); break;
    case 'lazy': break;
  }
  return bias;
}

/** 志向 → 派系立场倾向。求道近丹学、复仇近武修、护宗守成。 */
export function ambitionPoliticalBias(ambition: Ambition): Bias {
  const bias: Bias = {};
  switch (ambition) {
    case 'dao': addBias(bias, 'scholarly', 25); break;
    case 'revenge': addBias(bias, 'martial', 20); break;
    case 'protect': addBias(bias, 'traditional', 25); break;
    case 'kinship': addBias(bias, 'traditional', 15); break;
    case 'longevity': addBias(bias, 'scholarly', 15); addBias(bias, 'traditional', 10); break;
  }
  return bias;
}

/** 出身 → 派系立场倾向。世家守成、散修好学问、匠人重营商。 */
export function backgroundPoliticalBias(background: BackgroundStory): Bias {
  const bias: Bias = {};
  switch (background) {
    case 'cultivation_family': addBias(bias, 'traditional', 20); break;
    case 'wandering_scholar': addBias(bias, 'scholarly', 15); addBias(bias, 'reform', 10); break;
    case 'sect_orphan': addBias(bias, 'traditional', 15); break;
    case 'fallen_noble': addBias(bias, 'traditional', 15); addBias(bias, 'reform', 10); break;
    case 'ancient_heritage': addBias(bias, 'scholarly', 20); break;
    case 'beast_tamer': addBias(bias, 'martial', 15); break;
    case 'artifact_artisan': addBias(bias, 'mercantile', 20); addBias(bias, 'scholarly', 10); break;
    case 'common_folk': addBias(bias, 'reform', 10); break;
  }
  return bias;
}

/** 汇总弟子的政治画像：性格 + 志向 + 出身三路倾向。 */
export function derivePoliticalBias(disciple: Readonly<Disciple>): Bias {
  const bias: Bias = {};
  const merge = (source: Bias) => {
    for (const [stance, value] of Object.entries(source) as Array<[Faction['stance'], number]>) {
      addBias(bias, stance, value);
    }
  };
  if (disciple.personality) merge(personalityPoliticalBias(disciple.personality));
  if (disciple.ambition) merge(ambitionPoliticalBias(disciple.ambition));
  if (disciple.background) merge(backgroundPoliticalBias(disciple.background));
  return bias;
}

/**
 * 将在册弟子投影为组织角色。旧档中的师父姓名不能直接当作角色 ID。
 *
 * @param nameToId 弟子姓名 → 角色 ID 的映射，用于把师承/好友从姓名解析为 ID。
 *   缺省时只保留名字，不强行挂关系（兼容旧调用与单测）。
 */
export function adaptDiscipleToCharacter(
  disciple: Readonly<Disciple>,
  currentYear: number,
  nameToId?: ReadonlyMap<string, string>,
): Character {
  const ageYears = Math.floor(disciple.age);
  const t = disciple.hiddenTalents;
  const character = createCharacter({
    id: disciple.id, name: disciple.name, birthYear: currentYear - ageYears, currentYear,
    identity: disciple.status, realm: disciple.realm,
    attributes: {
      cultivation: t.rootBone,
      physique: t.constitution,
      // 道缘 → 悟性（丹学派）, 灵韵 → 工巧（营商派）：让天赋差异真正进入派系分流。
      comprehension: t.daoFate,
      craft: t.spiritRhythm,
    },
  });
  const mentorId = disciple.master ? nameToId?.get(disciple.master) : undefined;
  const friendIds = nameToId
    ? (disciple.friends ?? []).map(name => nameToId.get(name)).filter((id): id is string => !!id)
    : [];
  return {
    ...character, age: ageYears, realmStage: disciple.realmStage,
    roleIds: disciple.assignedBuilding ? [disciple.assignedBuilding] : [],
    mentorId: mentorId && mentorId !== disciple.id ? mentorId : undefined,
    friendIds,
    politicalBias: derivePoliticalBias(disciple),
    history: (disciple.milestones ?? []).map(event => ({
      id: event.id, type: event.type, date: { ...event.date },
      summary: `${event.title}：${event.description}`, importance: 'major',
    })),
  };
}

/** 由弟子名册构建姓名 → 角色 ID；同名时先到者胜，避免关系挂错人。 */
export function buildDiscipleNameIndex(disciples: readonly Disciple[]): Map<string, string> {
  const index = new Map<string, string>();
  for (const disciple of disciples) {
    if (disciple.name && !index.has(disciple.name)) index.set(disciple.name, disciple.id);
  }
  return index;
}
