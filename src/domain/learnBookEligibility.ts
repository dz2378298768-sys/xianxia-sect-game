/**
 * 藏经阁学习资格单一真相源（契约 7.1 / 成因 R1 规则复抄）。
 *
 * store 的 learnBook 与 UI 的 LibraryPanel.canLearnCheck 共同调用本函数；
 * 尤其是「更高加成自动遗忘旧功法 / 替换最弱战技」的判断，UI 不再手抄一份把玩家挡死。
 */

import { RealmNames, RealmOrder, type Disciple } from '@/types/disciple';
import { BookAttributeNames, type BookConfig } from '@/data/books';
import { canLearnBook } from '@/utils/bookGenerator';

const TIER_REALM: Record<string, string> = {
  qi: 'qi',
  foundation: 'foundation',
  golden: 'golden',
  nascent: 'nascent',
};

export interface AutoForgetInstruction {
  bookType: 'technique' | 'battle';
  bookId: string;
}

export interface LearnBookAvailability {
  ok: boolean;
  reason?: string;
  autoForget?: AutoForgetInstruction | null;
}

export function getLearnBookAvailability(
  disciple: Disciple,
  book: BookConfig,
  cost: number,
): LearnBookAvailability {
  if (disciple.learningBook) return { ok: false, reason: '正在学习其他书籍' };

  const requiredRealm = TIER_REALM[book.tier];
  if (!requiredRealm) return { ok: false, reason: '秘籍层级无效' };
  const discipleRealmIndex = RealmOrder.indexOf(disciple.realm);
  const requiredRealmIndex = (RealmOrder as readonly string[]).indexOf(requiredRealm);
  if (discipleRealmIndex < requiredRealmIndex) {
    return { ok: false, reason: `需要${RealmNames[RealmOrder[requiredRealmIndex]]}以上` };
  }

  if (!canLearnBook(disciple.hiddenTalents.spiritRoots || [], book)) {
    return { ok: false, reason: `灵根不符（需${BookAttributeNames[book.attribute]}）` };
  }

  if (disciple.contributionPoints < cost) {
    return { ok: false, reason: `贡献点不足（需${cost}）` };
  }

  let autoForget: AutoForgetInstruction | null = null;
  if (book.type === 'technique' && disciple.learnedTechnique) {
    if (book.cultivationBonus > disciple.learnedTechnique.cultivationBonus) {
      autoForget = { bookType: 'technique', bookId: disciple.learnedTechnique.bookId };
    } else {
      return { ok: false, reason: '已学功法更好（请先遗忘）' };
    }
  }
  if (book.type === 'battle' && disciple.learnedBattles.length >= 2) {
    const weakest = [...disciple.learnedBattles].sort((a, b) => a.combatBonus - b.combatBonus)[0];
    if (weakest && book.combatBonus > weakest.combatBonus) {
      autoForget = { bookType: 'battle', bookId: weakest.bookId };
    } else {
      return { ok: false, reason: '已学2本战技且新书加成不更高' };
    }
  }

  return { ok: true, autoForget };
}
