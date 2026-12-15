import type { GameDate, PositionTenure, PositionType, ReformOrganizationState } from './types';

const EXCLUSIVE_POSITIONS = new Set<PositionType>([
  'sect_master',
  'acting_sect_master',
]);

export function appointPosition(
  state: ReformOrganizationState,
  input: Omit<PositionTenure, 'id' | 'startedAt' | 'endedAt'> & { id: string; date: GameDate },
): ReformOrganizationState {
  const character = state.characters[input.characterId];
  if (!character) throw new Error(`Unknown character: ${input.characterId}`);
  if (character.status !== 'active') throw new Error('Only active characters can hold positions');
  if (state.positions[input.id]) throw new Error(`Position tenure already exists: ${input.id}`);

  if (input.positionType === 'hall_master' && !input.facilityId) throw new Error('堂主必须指定堂口');
  const current = Object.values(state.positions).find(position => {
    if (position.endedAt) return false;
    if (EXCLUSIVE_POSITIONS.has(input.positionType)) return EXCLUSIVE_POSITIONS.has(position.positionType);
    return position.positionType === input.positionType && position.facilityId === input.facilityId &&
      (input.positionType === 'hall_master' || position.characterId === input.characterId);
  });
  if (current) {
    throw new Error(`Position is already occupied: ${input.positionType}`);
  }

  const tenure: PositionTenure = {
    id: input.id,
    characterId: input.characterId,
    positionType: input.positionType,
    facilityId: input.facilityId,
    startedAt: input.date,
    authority: input.authority,
    performance: input.performance,
    successionPlanCharacterId: input.successionPlanCharacterId,
  };

  return {
    ...state,
    positions: { ...state.positions, [tenure.id]: tenure },
    characters: {
      ...state.characters,
      [character.id]: {
        ...character,
        positionIds: [...character.positionIds, tenure.id],
      },
    },
    leadership: input.positionType === 'sect_master'
      ? { ...state.leadership, currentMasterCharacterId: character.id }
      : input.positionType === 'acting_sect_master'
        ? { ...state.leadership, actingMasterCharacterId: character.id }
        : state.leadership,
  };
}

export function endPosition(
  state: ReformOrganizationState,
  positionId: string,
  date: GameDate,
): ReformOrganizationState {
  const tenure = state.positions[positionId];
  if (!tenure) throw new Error(`Unknown position tenure: ${positionId}`);
  if (tenure.endedAt) return state;

  if (date.year < tenure.startedAt.year || (date.year === tenure.startedAt.year && date.month < tenure.startedAt.month)) {
    throw new Error('离任日期早于上任日期');
  }
  const character = state.characters[tenure.characterId];
  const positions = {
    ...state.positions,
    [positionId]: { ...tenure, endedAt: date },
  };

  return {
    ...state,
    positions,
    characters: character
      ? {
          ...state.characters,
          [character.id]: {
            ...character,
            positionIds: character.positionIds.filter((id) => id !== positionId),
          },
        }
      : state.characters,
    leadership: tenure.positionType === 'sect_master'
      ? { ...state.leadership, currentMasterCharacterId: undefined }
      : tenure.positionType === 'acting_sect_master'
        ? { ...state.leadership, actingMasterCharacterId: undefined }
        : state.leadership,
  };
}
