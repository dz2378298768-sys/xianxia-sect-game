import { beforeEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { boundedResourceChange, clampNonNegative, getResourceAffordability } from '@/domain/resourceGuards';
import { getLearnBookAvailability } from '@/domain/learnBookEligibility';
import { createInitialDisciple } from '@/utils/gameLogic';
import type { BookConfig, BookTier, BookType } from '@/data/books';
import type { LearningBook } from '@/types/disciple';
import type { ChoiceEvent } from '@/types/game';
import { useGameStore } from '@/store/gameStore';

beforeEach(() => {
  useGameStore.getState().newGame('守卫测试宗');
});

function mkBook(overrides: Partial<BookConfig> = {}): BookConfig {
  return {
    id: 'test-book',
    type: 'technique',
    tier: 'qi',
    attribute: 'universal',
    name: '测试秘籍',
    description: '',
    cultivationBonus: 10,
    combatBonus: 5,
    quality: 50,
    learnDays: 1,
    ...overrides,
  };
}

function mkLearning(bookType: BookType, bookId: string, cultivationBonus: number, combatBonus: number): LearningBook {
  return {
    bookId,
    name: bookId,
    type: bookType,
    tier: 'qi' as BookTier,
    attribute: 'universal',
    cultivationBonus,
    combatBonus,
    progress: 0,
  } as LearningBook;
}

describe('契约 7.2 / 7.4 · 资源闸门与低余额边界不变量（R2 + R5）', () => {
  it('闸门钳制非负并拦截 NaN/Infinity，不把宗门扣成负债', () => {
    expect(boundedResourceChange(5, -80)).toBe(0);
    expect(boundedResourceChange(0, -1)).toBe(0);
    expect(boundedResourceChange(100, 25)).toBe(125);
    expect(boundedResourceChange(100, NaN)).toBe(100);
    expect(clampNonNegative(Number.NEGATIVE_INFINITY)).toBe(0);
  });

  it('可负担性判定给出人话原因，并与闸门结果一致', () => {
    const poor = getResourceAffordability(5, 3, { spiritStoneChange: -80, reputationChange: -10 });
    expect(poor.ok).toBe(false);
    expect(poor.reason).toContain('灵石不足');
    expect(poor.spiritStonesAfter).toBe(5);

    const lowRep = getResourceAffordability(500, 3, { reputationChange: -10 });
    expect(lowRep.ok).toBe(false);
    expect(lowRep.reason).toContain('声望不足');

    const ok = getResourceAffordability(100, 100, { spiritStoneChange: -80, reputationChange: -10 });
    expect(ok).toEqual({ ok: true, spiritStonesAfter: 20, reputationAfter: 90 });
  });

  it('分支抉择扣费超过余额时只扣到 0，灵石与声望均不为负', () => {
    useGameStore.setState({
      spiritStones: 5,
      reputation: 3,
      choiceEvent: {
        id: 'test-choice',
        title: '山门大典',
        description: '',
        choices: [{
          label: '举办大典',
          description: '',
          effects: { spiritStoneChange: -80, reputationChange: -10, notificationText: '大典' },
        }],
      } satisfies ChoiceEvent,
    });
    useGameStore.getState().resolveChoiceEvent(0);
    const s = useGameStore.getState();
    expect(s.spiritStones).toBe(0);
    expect(s.reputation).toBe(0);
    expect(s.choiceEvent).toBeNull();
  });

  it('灵石 5 连续触发月中建筑变故不会扣成负数', () => {
    for (let i = 0; i < 80; i++) {
      useGameStore.getState().tickWorldEvents();
      const s = useGameStore.getState();
      expect(s.spiritStones).toBeGreaterThanOrEqual(0);
      expect(s.reputation).toBeGreaterThanOrEqual(0);
      useGameStore.setState({ spiritStones: 5, reputation: 5 });
    }
  });
});

describe('契约 7.1 · 藏经阁学习资格单一真相源（R1 / 新 Bug #3）', () => {
  it('更高加成功法与战技允许自动替换，UI 与 store 同一判定', () => {
    const disciple = {
      ...createInitialDisciple('inner', 'qi'),
      contributionPoints: 500,
      learnedTechnique: mkLearning('technique', 'old-tech', 10, 3),
      learnedBattles: [mkLearning('battle', 'b1', 1, 10), mkLearning('battle', 'b2', 1, 20)],
    };
    const betterTech = getLearnBookAvailability(disciple, mkBook({ id: 'new-tech', cultivationBonus: 20 }), 50);
    expect(betterTech.ok).toBe(true);
    expect(betterTech.autoForget).toEqual({ bookType: 'technique', bookId: 'old-tech' });

    const betterBattle = getLearnBookAvailability(disciple, mkBook({ id: 'new-battle', type: 'battle', combatBonus: 30 }), 50);
    expect(betterBattle.ok).toBe(true);
    expect(betterBattle.autoForget).toEqual({ bookType: 'battle', bookId: 'b1' });

    const worseTech = getLearnBookAvailability(disciple, mkBook({ id: 'weak-tech', cultivationBonus: 5 }), 50);
    expect(worseTech.ok).toBe(false);
    expect(worseTech.reason).toContain('已学功法更好');

    const worseBattle = getLearnBookAvailability(disciple, mkBook({ id: 'weak-battle', type: 'battle', combatBonus: 5 }), 50);
    expect(worseBattle.ok).toBe(false);
    expect(worseBattle.reason).toContain('已学2本战技');
  });

  it('store.learnBook 实际执行自动替换，不要求玩家先手动遗忘', () => {
    const d = useGameStore.getState().disciples[0];
    const betterBook = mkBook({ id: 'auto-replace-tech', cultivationBonus: (d.learnedTechnique?.cultivationBonus ?? 0) + 10 });
    useGameStore.setState(state => ({
      libraryBooks: [...state.libraryBooks, betterBook],
      libraryCosts: { ...state.libraryCosts, qi: 0 },
      disciples: state.disciples.map(x => x.id === d.id
        ? { ...x, contributionPoints: 100, learningBook: null, learnedTechnique: mkLearning('technique', 'old-tech', 1, 1) }
        : x),
    }));
    const ok = useGameStore.getState().learnBook(d.id, betterBook.id);
    expect(ok).toBe(true);
    const after = useGameStore.getState().disciples.find(x => x.id === d.id);
    expect(after?.learnedTechnique).toBeNull();
    expect(after?.learningBook?.bookId).toBe(betterBook.id);
  });
});

describe('成因防线源码守卫（R1 / R2 / R3）', () => {
  const read = (p: string) => readFileSync(join(process.cwd(), p), 'utf-8');

  it('UI 与 store 调用同源纯函数，不再手抄判定或裸加减', () => {
    expect(read('src/components/ChoiceEventModal.tsx')).toContain('getResourceAffordability(');
    expect(read('src/components/LibraryPanel.tsx')).toContain('getLearnBookAvailability(');
    const store = read('src/store/gameStore.ts');
    expect(store).toContain('boundedResourceChange(');
    expect(store).not.toContain('spiritStones += ev.effects.spiritStoneChange');
    expect(store).not.toContain('spiritStones: state.spiritStones + (spiritStoneChange');
  });
});
