import type { Character, GameDate, ReformOrganizationState } from './types';
import { appointPosition, endPosition } from './positions';

export function foundOrganization(founder: Character, date: GameDate): ReformOrganizationState {
  if (founder.positionIds.length) throw new Error('开宗角色已有任期');
  return appointPosition({
    characters: { [founder.id]: founder }, positions: {}, leadership: { successionCandidateIds: [] },
  }, {
    id: `founding:${founder.id}`, characterId: founder.id, positionType: 'sect_master',
    authority: 100, performance: 0, date,
  });
}

/** 同步结束任期并归档人物，防止离宗、寿终或飞升后仍有掌门权限。 */
export function archiveCharacter(state: ReformOrganizationState, id: string,
  status: 'ascended' | 'departed' | 'deceased', date: GameDate, summary: string): ReformOrganizationState {
  const character = state.characters[id];
  if (!character) throw new Error(`未知人物 ${id}`);
  if (character.status === status) return state;
  if (character.status !== 'active' && character.status !== 'retired') throw new Error('人物已经归档');
  let next = state;
  for (const tenureId of character.positionIds) next = endPosition(next, tenureId, date);
  return {
    ...next,
    characters: { ...next.characters, [id]: { ...next.characters[id], status,
      history: [...character.history, { id: `${id}:${status}`, date: { ...date }, type: status, summary, importance: 'legacy' }],
    } },
    leadership: {
      ...next.leadership,
      currentMasterCharacterId: next.leadership.currentMasterCharacterId === id ? undefined : next.leadership.currentMasterCharacterId,
      actingMasterCharacterId: next.leadership.actingMasterCharacterId === id ? undefined : next.leadership.actingMasterCharacterId,
      successionCandidateIds: next.leadership.successionCandidateIds.filter(candidate => candidate !== id),
      pendingTransition: next.leadership.currentMasterCharacterId === id
        ? { reason: status, date: { ...date }, previousSupport: 50 }
        : next.leadership.pendingTransition,
    },
  };
}
