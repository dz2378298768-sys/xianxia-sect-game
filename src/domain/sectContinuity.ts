import type { SectHistoryEntry, SectLevel } from '@/types/game';

interface TraditionState {
  taskCounters?: Record<string, number>;
  unlockedTalents: string[];
  fallenDisciples: { enshrined: boolean; heirName?: string }[];
}

export function getTraditionRequirement(level: SectLevel, state: TraditionState) {
  if (level === 'famous' || level === 'dominant') {
    return { label: '在宗务研习流派天赋', current: state.unlockedTalents.length, required: level === 'famous' ? 1 : 2 };
  }
  if (level === 'eternal') {
    const hasHeritage = state.fallenDisciples.some(d => Boolean(d.heirName));
    return { label: '亲传承继遗泽，或在师父生前完成传艺', current: Number(hasHeritage || Boolean(state.taskCounters?.livingHeritage)), required: 1 };
  }
  return null;
}

type AscensionInfo = { discipleName: string; year: number; month: number };

export function restoreAscension(save: { gameWon?: boolean; victoryInfo?: AscensionInfo | null; sectHistory?: SectHistoryEntry[] }) {
  const victoryInfo = save.victoryInfo ?? null;
  let sectHistory = save.sectHistory ?? [];
  if (victoryInfo && !sectHistory.some(entry => entry.type === 'ascension')) {
    const { discipleName, year, month } = victoryInfo;
    sectHistory = [{ id: `ascension-archive-${year}-${month}`, type: 'ascension', date: { year, month },
      title: `${discipleName} 白日飞升`, description: '据宗门飞升记录补录。' }, ...sectHistory];
  }
  return { gameWon: Boolean(victoryInfo || save.gameWon), victoryInfo, sectHistory };
}
