import type { Character, GameDate, ReformOrganizationState } from './types';

export const MAX_CORE_ATTENTION = 6;
export const MAX_MENTOR_APPRENTICES = 6;

export function setCharacterAttention(
  state: ReformOrganizationState,
  characterId: string,
  attention: Character['attention'],
): ReformOrganizationState {
  const character = state.characters[characterId];
  if (!character || character.status !== 'active') throw new Error('只有在册角色可以调整培养关注');
  if (attention === 'core') {
    const currentCore = Object.values(state.characters).filter(item => item.status === 'active' && item.attention === 'core' && item.id !== characterId).length;
    if (currentCore >= MAX_CORE_ATTENTION) throw new Error(`核心培养名额已满（最多 ${MAX_CORE_ATTENTION} 人）`);
  }
  return {
    ...state,
    characters: { ...state.characters, [characterId]: { ...character, attention } },
  };
}

export function appointMentor(
  state: ReformOrganizationState,
  apprenticeId: string,
  mentorId: string,
  date: GameDate,
): ReformOrganizationState {
  const apprentice = state.characters[apprenticeId];
  const mentor = state.characters[mentorId];
  if (!apprentice || !mentor) throw new Error('师徒角色不存在');
  if (apprenticeId === mentorId) throw new Error('角色不能拜自己为师');
  if (apprentice.status !== 'active' || mentor.status !== 'active') throw new Error('师徒双方都必须在册');
  if (mentor.realm === 'mortal' || mentor.attributes.teaching < 20) throw new Error('师父至少需要具备修行或传道能力');
  if (apprentice.mentorId === mentorId) return state;
  const apprenticeCount = Object.values(state.characters).filter(item => item.status === 'active' && item.mentorId === mentorId && item.id !== apprenticeId).length;
  if (apprenticeCount >= MAX_MENTOR_APPRENTICES) throw new Error(`该师父门下已满（最多 ${MAX_MENTOR_APPRENTICES} 名）`);
  const previousMentor = apprentice.mentorId;
  const characters = { ...state.characters };
  characters[apprenticeId] = {
    ...apprentice,
    mentorId,
    // 玩家手动任命钉住师承，月度增量同步不再用弟子账的 master 覆盖。
    mentorPinned: true,
    history: [...apprentice.history, { id: `mentor:${apprenticeId}:${mentorId}:${date.year}-${date.month}`, date: { ...date }, type: 'mentorship', summary: `拜 ${mentor.name} 为师`, importance: 'major' }],
  };
  if (previousMentor && characters[previousMentor]) {
    characters[previousMentor] = { ...characters[previousMentor] };
  }
  return { ...state, characters };
}

export function clearMentor(state: ReformOrganizationState, apprenticeId: string): ReformOrganizationState {
  const apprentice = state.characters[apprenticeId];
  if (!apprentice) throw new Error('徒弟角色不存在');
  if (!apprentice.mentorId) return state;
  // 手动解除同样钉住：避免月度同步又按弟子账的 master 把师父接回来。
  return { ...state, characters: { ...state.characters, [apprenticeId]: { ...apprentice, mentorId: undefined, mentorPinned: true } } };
}
