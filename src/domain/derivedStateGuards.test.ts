import { describe, it, expect, beforeEach } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { useGameStore, mergeSavedGame } from '@/store/gameStore';
import { useClockStore } from '@/store/clockStore';
import { CURRENT_SAVE_FORMAT_VERSION } from '@/utils/saveSlots';
import { deriveTalentDisplay, generateTalentDisplay } from '@/utils/calculations';
import type { Disciple, HiddenTalents } from '@/types/disciple';

/**
 * 阶段 4「瘦身」守卫：
 * 1) 派生不落盘：Disciple 不再有 talentDisplay 字段，业务代码不得读写 .talentDisplay / 写 talentDisplay: 字面量
 *    （唯一例外：gameStore 的 stripLegacyTalentDisplay 负责读档时剥掉旧字段）；
 * 2) 展示走 deriveTalentDisplay(hiddenTalents) 现算，天赋变了文案就跟着变，旧档塞的旧值不生效；
 * 3) 停用字段期限：OtherSect 九个旧外交字段全部带 @deprecated，且业务代码不再引用。
 */

const SRC_ROOT = join(process.cwd(), 'src');

function collectSources(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) collectSources(full, out);
    else if (/\.(ts|tsx)$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name)) out.push(full);
  }
  return out;
}

const SOURCE_FILES = collectSources(SRC_ROOT).map(full => {
  const file = full.replace(/\\/g, '/');
  return { file, rel: file.slice(file.indexOf('/src/') + 1), content: readFileSync(full, 'utf8') };
});
const readSource = (rel: string) => SOURCE_FILES.find(f => f.rel === rel)?.content ?? '';

const DEPRECATED_SECT_FIELDS = [
  'baseFavorability', 'karmaFavorApplied', 'diplomaticStatus', 'tradeActive',
  'tradeFavorBonus', 'tradeInvestment', 'combatPowerAtTradeStart',
  'truceUntilYear', 'lastInteractionYear',
];

describe('阶段 4 守卫：天赋展示派生不落盘', () => {
  it('Disciple 类型不再声明 talentDisplay；TalentDisplay 类型保留给派生函数', () => {
    const typeSrc = readSource('src/types/disciple.ts');
    const start = typeSrc.indexOf('export interface Disciple {');
    const end = typeSrc.indexOf('\n}', start);
    const discipleBody = typeSrc.slice(start, end);
    expect(discipleBody).not.toMatch(/\btalentDisplay\b/);
    expect(discipleBody).toMatch(/\bhiddenTalents:\s*HiddenTalents;/);
    expect(typeSrc).toMatch(/export interface TalentDisplay \{/);
  });

  it('业务代码不读写 .talentDisplay、也不写 talentDisplay: 字段（剥离旧档字段的 gameStore 除外）', () => {
    const offenders: string[] = [];
    const legacyStripWhitelist = ['src/store/gameStore.ts'];
    for (const { rel, content } of SOURCE_FILES) {
      const lines = content.split(/\r?\n/);
      lines.forEach((line, i) => {
        if (/\btalentDisplay\s*:/.test(line)) {
          offenders.push(`${rel}:${i + 1}: ${line.trim()}`);
        } else if (/\.talentDisplay\b/.test(line) && !legacyStripWhitelist.includes(rel)) {
          offenders.push(`${rel}:${i + 1}: ${line.trim()}`);
        }
      });
    }
    expect(offenders).toEqual([]);
    // gameStore 里只允许出现剥离旧字段的那一处读取（'talentDisplay' in / delete copy.talentDisplay）
    const store = readSource('src/store/gameStore.ts');
    const hits = store.split(/\r?\n/).filter(l => /talentDisplay/.test(l) && !/^(\/\*|\*|\/\/)/.test(l.trim()));
    expect(hits.length).toBeLessThanOrEqual(3);
    expect(store).toMatch(/stripLegacyTalentDisplay/);
  });

  it('deriveTalentDisplay 按 hiddenTalents 现算，天赋一改文案立即跟着变', () => {
    const talents: HiddenTalents = {
      rootBone: 95, spiritRhythm: 60, constitution: 50, daoFate: 40,
      spiritRoots: [{ type: 'fire', quality: 90 }],
    };
    const d = { hiddenTalents: talents } as Pick<Disciple, 'hiddenTalents'>;
    const shown = deriveTalentDisplay(d);
    expect(shown).toEqual(generateTalentDisplay(talents));
    expect(shown.nickname).toContain('天才');
    expect(shown.nickname).toContain('根骨奇佳');

    // 同一名弟子天赋被改（突破洗髓/传承等），无需回写落盘字段，展示自动更新
    const changed = deriveTalentDisplay({ hiddenTalents: { ...talents, rootBone: 10 } });
    expect(changed.nickname).toContain('钝根');
    expect(changed.nickname).not.toContain('天才');
    expect(changed.rootBoneDesc).not.toBe(shown.rootBoneDesc);

    // 脏数据兜底：缺 hiddenTalents 也不炸
    const fallback = deriveTalentDisplay({ hiddenTalents: undefined as unknown as HiddenTalents });
    expect(fallback.rootBoneDesc).toBe('');
    expect(fallback.nickname).toBe('');
  });
});

describe('阶段 4 守卫：旧档落盘的 talentDisplay 读档即丢', () => {
  beforeEach(() => {
    useGameStore.getState().newGame('瘦身宗');
    useClockStore.getState().reset();
  });

  it('mergeSavedGame 剥掉弟子对象上的 talentDisplay，且不拒档不升版本', () => {
    const state = useGameStore.getState();
    const first = state.disciples[0];
    const legacy = {
      ...first,
      hiddenTalents: { ...first.hiddenTalents, rootBone: 12 },
      talentDisplay: {
        rootBoneDesc: '绝世', spiritRhythmDesc: '绝世', constitutionDesc: '绝世',
        daoFateDesc: '绝世', nickname: '旧档遗留·假天赋', spiritRootDesc: '旧根骨',
      },
    } as unknown as Disciple;
    const snapshot = {
      ...state,
      saveFormatVersion: CURRENT_SAVE_FORMAT_VERSION,
      disciples: [legacy, ...state.disciples.slice(1)],
    };
    const restored = mergeSavedGame(snapshot, state);
    expect(restored.unsupportedSaveNotice).toBeFalsy();
    const restoredFirst = restored.disciples[0] as Disciple & { talentDisplay?: unknown };
    expect('talentDisplay' in restoredFirst).toBe(false);
    // 旧档里那套假天赋文案不会生效，展示按真实的 hiddenTalents 现算
    const shown = deriveTalentDisplay(restoredFirst);
    expect(shown.nickname).not.toContain('假天赋');
    expect(shown.rootBoneDesc).toBe(generateTalentDisplay(restoredFirst.hiddenTalents).rootBoneDesc);
  });
});

describe('阶段 4 守卫：OtherSect 停用外交字段登记了移除期限', () => {
  it('九个旧外交字段全部带 @deprecated 标注', () => {
    const typeSrc = readSource('src/types/game.ts');
    const start = typeSrc.indexOf('export interface OtherSect {');
    const end = typeSrc.indexOf('\n}', start);
    const body = typeSrc.slice(start, end);
    const lines = body.split(/\r?\n/);
    for (const field of DEPRECATED_SECT_FIELDS) {
      const idx = lines.findIndex(l => new RegExp(`^\\s*${field}\\?:`).test(l));
      expect(idx, `${field} 应仍在 OtherSect 类型里登记`).toBeGreaterThanOrEqual(0);
      const above = lines.slice(Math.max(0, idx - 2), idx).join('\n');
      expect(above, `${field} 必须带 @deprecated 注释`).toContain('@deprecated');
    }
    expect(body).toMatch(/阶段 5 结构变更时移除/);
  });

  it('业务代码不再引用这些停用字段（类型声明与注释除外）', () => {
    const offenders: string[] = [];
    const fieldPattern = new RegExp(DEPRECATED_SECT_FIELDS.join('|'));
    for (const { rel, content } of SOURCE_FILES) {
      if (rel === 'src/types/game.ts') continue;
      const lines = content.split(/\r?\n/);
      lines.forEach((line, i) => {
        const trimmed = line.trim();
        if (trimmed.startsWith('*') || trimmed.startsWith('//') || trimmed.startsWith('/*')) return;
        if (fieldPattern.test(line)) offenders.push(`${rel}:${i + 1}: ${trimmed}`);
      });
    }
    expect(offenders).toEqual([]);
  });
});
