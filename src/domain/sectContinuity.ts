import type { SectHistoryEntry, SectLevel } from '@/types/game';

interface TraditionState {
  unlockedTalents: string[];
  fallenDisciples: { enshrined: boolean }[];
}

export function getTraditionRequirement(level: SectLevel, state: TraditionState) {
  if (level === 'famous' || level === 'dominant') {
    return { label: '在宗务研习流派天赋', current: state.unlockedTalents.length, required: level === 'famous' ? 1 : 2 };
  }
  if (level === 'eternal') {
    const hasHeritage = state.fallenDisciples.some(d => d.enshrined) || state.unlockedTalents.length >= 4;
    return { label: '供奉一位英灵，或研习四项流派天赋', current: Number(hasHeritage), required: 1 };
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
