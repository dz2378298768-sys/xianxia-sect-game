import type { Disciple } from '@/types/disciple';
import type { Character, CharacterAttributes, ReformOrganizationState } from './types';
import { mergeCharacterFromDisciple } from './characterAuthority';

// 阶段 5a：天赋映射与政治画像的纯函数归口在 characterAuthority.ts（权威表同文件），此处保留原导出路径。
export {
  talentToAttributes,
  personalityPoliticalBias,
  ambitionPoliticalBias,
  backgroundPoliticalBias,
  derivePoliticalBias,
} from './characterAuthority';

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

/**
 * 将在册弟子投影为组织角色（新弟子建档 = 身份初始化 + 按权威表投影弟子权威字段 + 播种履历）。
 *
 * 阶段 3 起弟子层关系字段本身就是 ID（masterId / friendIds），投影不再需要
 * 「姓名 → 角色 ID」反查；阶段 5a 起投影字段全部来自 `characterAuthority.ts` 的权威表。
 */
export function adaptDiscipleToCharacter(
  disciple: Readonly<Disciple>,
  currentYear: number,
): Character {
  const ageYears = Math.floor(disciple.age);
  const base = createCharacter({
    id: disciple.id, name: disciple.name, birthYear: currentYear - ageYears, currentYear,
    identity: disciple.status, realm: disciple.realm,
  });
  // 天赋四项、关系、政治画像、年龄/生日/境界等弟子权威字段统一由权威表投影覆盖，不在本文件手抄。
  const projected = mergeCharacterFromDisciple(base, disciple, currentYear);
  return {
    ...projected,
    roleIds: disciple.assignedBuilding ? [disciple.assignedBuilding] : [],
    history: (disciple.milestones ?? []).map(event => ({
      id: event.id, type: event.type, date: { ...event.date },
      summary: `${event.title}：${event.description}`, importance: 'major',
    })),
  };
}

/** 粗粒度判变：任一字段值不同即认定变化（Character 为纯数据对象，字段数固定且很少）。 */
function characterChanged(a: Character, b: Character): boolean {
  if (a === b) return false;
  const keys = Object.keys(a) as (keyof Character)[];
  if (keys.length !== Object.keys(b).length) return true;
  return keys.some(key => JSON.stringify(a[key]) !== JSON.stringify(b[key]));
}

/**
 * 增量同步：让政务账持续跟随弟子账演化，但不破坏政务系统自己的积累。
 *
 * 阶段 5a 起按 `CHARACTER_FIELD_AUTHORITY` 权威表逐字段同步：
 * - 弟子账权威字段（姓名/年龄/生日/境界/阶段/四项天赋/政治画像/好友/师承）每次从弟子账重算覆盖；
 * - 政务账自治字段（岗位/身份/忠诚/威望/野心/管理/传道/健康/关注度/履历）原样保留——
 *   新弟子整条建档、老弟子只刷投影，玩家手动钉住的师承（mentorPinned）不覆盖；
 * - 已不在弟子账里的角色（离宗/身故/遣散）保留原样不删档：履历、继任资格与历史叙事仍属宗门档案。
 *
 * @param options.syncMentor 是否把弟子账 masterId 同步成 mentorId。默认 true。
 */
export function syncOrganizationFromDisciples(
  organization: ReformOrganizationState,
  disciples: readonly Disciple[],
  currentYear: number,
  options: { syncMentor?: boolean } = {},
): ReformOrganizationState {
  const syncMentor = options.syncMentor !== false;
  const characters: Record<string, Character> = {};
  let changed = false;

  for (const disciple of disciples) {
    const existing = organization.characters[disciple.id];
    if (!existing) {
      // 新弟子（后续招募/事件/子女）——整条投影进政务账。
      characters[disciple.id] = adaptDiscipleToCharacter(disciple, currentYear);
      changed = true;
      continue;
    }
    const merged = mergeCharacterFromDisciple(existing, disciple, currentYear, { syncMentor });
    characters[disciple.id] = merged;
    if (characterChanged(merged, existing)) changed = true;
  }

  // 离宗留档案：弟子账里已没有的角色保持原对象引用原样保留，不擅自删除或改写。
  for (const [id, character] of Object.entries(organization.characters)) {
    if (!(id in characters)) characters[id] = character;
  }

  return changed ? { ...organization, characters } : organization;
}
