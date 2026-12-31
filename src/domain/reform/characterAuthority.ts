import type { Ambition, BackgroundStory, Disciple, Personality } from '@/types/disciple';
import type { Faction } from '@/types/faction';
import type { Character, CharacterAttributes } from './types';

/**
 * 双账权威表（阶段 5a）。
 *
 * 同一名弟子在游戏里有两本账：
 * - 弟子账（`state.disciples`）：「人」的事实——姓名、年龄、境界、阶段、四项天赋、师承/好友、性格志向背景派生的政治画像；
 * - 政务账（`organization.characters`）：政治层的读模型——岗位、身份、忠诚/威望/野心/管理/传道、健康、关注度、履历。
 *
 * 两本账重叠的字段必须显式声明权威方，不允许「两边都写、看谁后来」：
 * - `'disciple'`：弟子账是唯一权威。政务账里的同名字段只是**投影缓存**，同步时由弟子账重算覆盖；
 * - `'political'`：政务账自治字段。同步器只建不覆盖（新弟子建档时播种一次；离宗后留作档案）。
 *
 * 新增 / 删除 `Character` / `CharacterAttributes` 字段时，`Record<…, …>` 会在编译期强制在此登记；
 * 守卫测试 `characterAuthority.test.ts` 再逐字段证明「弟子权威字段漂移会被同步修正、政治字段不被覆盖」。
 */
export type CharacterFieldAuthority = 'disciple' | 'political';

/**
 * 非 `attributes` 子结构字段的权威方。
 * 备注：`identity`（社会身份）在建档时由弟子待遇阶位播种，之后由政务系统维护（掌门尊位等），故归政治方。
 */
export const CHARACTER_FIELD_AUTHORITY = {
  id: 'disciple',
  name: 'disciple',
  birthYear: 'disciple',
  age: 'disciple',
  status: 'political',          // 政治账生命周期（在册/退隐/飞升/离宗/身故）
  identity: 'political',        // 建档时由弟子待遇阶位播种，其后政务系统维护
  realm: 'disciple',
  realmStage: 'disciple',
  roleIds: 'political',
  positionIds: 'political',
  originGroupId: 'political',
  parentCharacterIds: 'political',
  mentorId: 'disciple',         // 玩家手动钉住（mentorPinned）时除外，见 mergeCharacterFromDisciple
  mentorPinned: 'political',
  friendIds: 'disciple',
  politicalBias: 'disciple',
  knownTalents: 'political',
  hiddenPotential: 'political',
  health: 'political',
  attention: 'political',
  history: 'political',         // 履历在政务账累积；新角色建档时用弟子里程碑播种一次
} as const satisfies Record<Exclude<keyof Character, 'attributes'>, CharacterFieldAuthority>;

/** `CharacterAttributes` 九个属性的权威方：前四项是隐藏天赋投影（弟子账权威），后五项是政治自治属性。 */
export const CHARACTER_ATTRIBUTE_AUTHORITY = {
  cultivation: 'disciple',
  physique: 'disciple',
  comprehension: 'disciple',
  craft: 'disciple',
  management: 'political',
  teaching: 'political',
  loyalty: 'political',
  prestige: 'political',
  ambition: 'political',
} as const satisfies Record<keyof CharacterAttributes, CharacterFieldAuthority>;

type FlatCharacterKey = Exclude<keyof Character, 'attributes'>;

export type DiscipleOwnedCharacterField = {
  [K in FlatCharacterKey]: (typeof CHARACTER_FIELD_AUTHORITY)[K] extends 'disciple' ? K : never;
}[FlatCharacterKey];

export type PoliticalOwnedCharacterField = {
  [K in FlatCharacterKey]: (typeof CHARACTER_FIELD_AUTHORITY)[K] extends 'political' ? K : never;
}[FlatCharacterKey];

export type DiscipleOwnedAttributeField = {
  [K in keyof CharacterAttributes]: (typeof CHARACTER_ATTRIBUTE_AUTHORITY)[K] extends 'disciple' ? K : never;
}[keyof CharacterAttributes];

export type PoliticalOwnedAttributeField = {
  [K in keyof CharacterAttributes]: (typeof CHARACTER_ATTRIBUTE_AUTHORITY)[K] extends 'political' ? K : never;
}[keyof CharacterAttributes];

/** 弟子账权威的扁平字段列表（由权威表派生，不手抄）。 */
export const DISCIPLE_OWNED_CHARACTER_FIELDS = (Object.entries(CHARACTER_FIELD_AUTHORITY) as Array<[FlatCharacterKey, CharacterFieldAuthority]>)
  .filter(([, authority]) => authority === 'disciple')
  .map(([key]) => key) as DiscipleOwnedCharacterField[];

export const POLITICAL_OWNED_CHARACTER_FIELDS = (Object.entries(CHARACTER_FIELD_AUTHORITY) as Array<[FlatCharacterKey, CharacterFieldAuthority]>)
  .filter(([, authority]) => authority === 'political')
  .map(([key]) => key) as PoliticalOwnedCharacterField[];

export const DISCIPLE_OWNED_ATTRIBUTE_FIELDS = (Object.entries(CHARACTER_ATTRIBUTE_AUTHORITY) as Array<[keyof CharacterAttributes, CharacterFieldAuthority]>)
  .filter(([, authority]) => authority === 'disciple')
  .map(([key]) => key) as DiscipleOwnedAttributeField[];

export const POLITICAL_OWNED_ATTRIBUTE_FIELDS = (Object.entries(CHARACTER_ATTRIBUTE_AUTHORITY) as Array<[keyof CharacterAttributes, CharacterFieldAuthority]>)
  .filter(([, authority]) => authority === 'political')
  .map(([key]) => key) as PoliticalOwnedAttributeField[];

/** 弟子账投影到政务账的字段集合：类型级要求「每个弟子权威字段都有值」，漏投影字段编译不过。 */
export type DiscipleCharacterProjection = {
  [K in DiscipleOwnedCharacterField]: Character[K];
} & {
  attributes: Pick<CharacterAttributes, DiscipleOwnedAttributeField>;
};

/** 弟子四项隐藏天赋 → 政务角色属性的唯一映射口径。根骨→修为、体质→体魄、道缘→悟性、灵韵→工巧。 */
export function talentToAttributes(t: Readonly<Disciple['hiddenTalents']>): Pick<CharacterAttributes,
  'cultivation' | 'physique' | 'comprehension' | 'craft'> {
  return {
    cultivation: t.rootBone,
    physique: t.constitution,
    comprehension: t.daoFate,
    craft: t.spiritRhythm,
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

/** 从弟子账重算投影字段（纯函数，不读政务账）。 */
export function projectDiscipleToCharacterFields(
  disciple: Readonly<Disciple>,
  currentYear: number,
): DiscipleCharacterProjection {
  const ageYears = Math.floor(disciple.age);
  const mentorId = disciple.masterId && disciple.masterId !== disciple.id ? disciple.masterId : undefined;
  const friendIds = Array.from(new Set((disciple.friendIds ?? []).filter(id => !!id && id !== disciple.id)));
  return {
    id: disciple.id,
    name: disciple.name,
    birthYear: currentYear - ageYears,
    age: ageYears,
    realm: disciple.realm,
    realmStage: disciple.realmStage,
    mentorId,
    friendIds,
    politicalBias: derivePoliticalBias(disciple),
    attributes: talentToAttributes(disciple.hiddenTalents),
  };
}

/**
 * 表驱动同步：按权威表把 `'disciple'` 字段从弟子账重算写入，`'political'` 字段原样保留。
 * 玩家手动钉住的师承（`mentorPinned`）或关闭 `syncMentor` 时不覆盖 `mentorId`。
 */
export function mergeCharacterFromDisciple(
  existing: Character,
  disciple: Readonly<Disciple>,
  currentYear: number,
  options: { syncMentor?: boolean } = {},
): Character {
  const projection = projectDiscipleToCharacterFields(disciple, currentYear);
  const syncMentor = options.syncMentor !== false;
  const merged: Character = { ...existing };
  const writable = merged as unknown as Record<string, unknown>;
  for (const key of DISCIPLE_OWNED_CHARACTER_FIELDS) {
    if (key === 'id') continue;
    if (key === 'mentorId') {
      writable.mentorId = syncMentor && !existing.mentorPinned ? projection.mentorId : existing.mentorId;
      continue;
    }
    writable[key] = projection[key];
  }
  const attributes: CharacterAttributes = { ...existing.attributes };
  for (const key of DISCIPLE_OWNED_ATTRIBUTE_FIELDS) {
    attributes[key] = projection.attributes[key];
  }
  merged.attributes = attributes;
  return merged;
}
