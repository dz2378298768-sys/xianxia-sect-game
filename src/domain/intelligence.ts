import type { GameDate } from '@/domain/reform/types';
import type { ExternalAction, IntelRecord, IntelligenceLevel, WorldState } from '@/types/region';
import { disclose } from './treatySystem';

const LEVEL_ORDER: IntelligenceLevel[] = ['unknown', 'rumor', 'observed', 'verified'];

/** 提升情报层级（不降级）。 */
export function raiseLevel(current: IntelligenceLevel, to: IntelligenceLevel): IntelligenceLevel {
  return LEVEL_ORDER.indexOf(to) > LEVEL_ORDER.indexOf(current) ? to : current;
}

/** 行动生成/更新情报线索；行动本身只暴露线索，真实数值需另行确认。 */
export function recordIntel(world: WorldState, action: ExternalAction): WorldState {
  const id = `intel:${action.powerId}`;
  const existing = world.intel.find(i => i.id === id);
  const nextLevel = action.kind === 'aid' ? 'observed' : 'rumor';
  if (existing) {
    return {
      ...world,
      intel: world.intel.map(i => i.id === id
        ? { ...i, level: raiseLevel(i.level, nextLevel), clue: action.clue, updatedAt: action.date }
        : i),
    };
  }
  const record: IntelRecord = {
    id, subjectId: action.powerId,
    level: nextLevel, clue: action.clue, updatedAt: action.date,
  };
  return { ...world, intel: [...world.intel, record] };
}

/** 投入资源核实情报：只有投入后才披露真实数值。 */
export function verifyIntel(world: WorldState, intelId: string, confirmedValue: number, date: GameDate): WorldState {
  return {
    ...world,
    intel: world.intel.map(i => i.id === intelId
      ? { ...i, level: 'verified', confirmedValue, updatedAt: date }
      : i),
  };
}

/** 玩家可见的情报文本：层级决定披露程度。 */
export function intelText(record: IntelRecord): string {
  return disclose(record.level, record.clue, record.confirmedValue);
}

/** 势力是否已被玩家所知（有 rumor 及以上情报）。 */
export function isKnown(world: WorldState, powerId: string): boolean {
  const record = world.intel.find(i => i.subjectId === powerId);
  return !!record && record.level !== 'unknown';
}
