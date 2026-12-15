import type { Disciple } from '@/types/disciple';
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

/** 将在册弟子投影为组织角色。旧档中的师父姓名不能直接当作角色 ID。 */
export function adaptDiscipleToCharacter(disciple: Readonly<Disciple>, currentYear: number): Character {
  const ageYears = Math.floor(disciple.age);
  const character = createCharacter({
    id: disciple.id, name: disciple.name, birthYear: currentYear - ageYears, currentYear,
    identity: disciple.status, realm: disciple.realm,
    attributes: { cultivation: disciple.hiddenTalents.rootBone, physique: disciple.hiddenTalents.constitution },
  });
  return {
    ...character, age: ageYears, realmStage: disciple.realmStage,
    roleIds: disciple.assignedBuilding ? [disciple.assignedBuilding] : [],
    history: (disciple.milestones ?? []).map(event => ({
      id: event.id, type: event.type, date: { ...event.date },
      summary: `${event.title}：${event.description}`, importance: 'major',
    })),
  };
}
