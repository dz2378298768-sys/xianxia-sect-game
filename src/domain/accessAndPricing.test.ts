import { describe, expect, it, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { canDispatchTrial, canExplore, canExploreAssistant } from '@/domain/dispatchEligibility';
import {
  getItemContributionUnitPrice,
  getMaterialContributionUnitPrice,
  isValidExchangeQuantity,
} from '@/domain/contributionPricing';
import { getEffectiveTalismanTactic, getTalismanUseAvailability } from '@/domain/craftingEffects';
import { PILL_CONFIGS } from '@/data/pills';
import { ARTIFACT_CONFIGS } from '@/data/artifacts';
import { TALISMAN_CONFIGS } from '@/data/talismans';
import { BEAST_CONFIGS } from '@/data/beasts';
import { BASIC_RESOURCE_IDS, SPECIAL_RESOURCE_IDS } from '@/types/resource';
import { ADULT_AGE } from '@/utils/gameLogic';
import { useGameStore } from '@/store/gameStore';
import { useClockStore } from '@/store/clockStore';

const cleanAdult = { age: ADULT_AGE, onTrialId: null, isBreakingThrough: false, isLearningSecret: false };

describe('契约 5 · 共享准入资格函数', () => {
  it('四种状态门槛对试炼、探索领队、随行助手判定一致', () => {
    for (const fn of [canDispatchTrial, canExplore, canExploreAssistant]) {
      expect(fn(cleanAdult).ok).toBe(true);
      expect(fn({ ...cleanAdult, age: ADULT_AGE - 1 }).ok).toBe(false);
      expect(fn({ ...cleanAdult, onTrialId: 'trial-x' }).ok).toBe(false);
      expect(fn({ ...cleanAdult, isBreakingThrough: true }).ok).toBe(false);
      expect(fn({ ...cleanAdult, isLearningSecret: true }).ok).toBe(false);
      for (const bad of [fn({ ...cleanAdult, isLearningSecret: true }), fn({ ...cleanAdult, age: 10 })]) {
        expect(typeof bad.reason).toBe('string');
        expect((bad.reason || '').length).toBeGreaterThan(0);
      }
    }
  });

  it('UI 派遣与探索候选人不再手写第二份过滤条件，且 WarehousePanel 无手填贡献入口', () => {
    const wp = readFileSync(join(process.cwd(), 'src/components/WorldPanel.tsx'), 'utf-8');
    const wh = readFileSync(join(process.cwd(), 'src/components/WarehousePanel.tsx'), 'utf-8');
    expect(wp).not.toContain('should not happen');
    expect(wp).toContain('canDispatchTrial(d).ok');
    expect(wh).not.toMatch(/matContrib|inputContribution|需花贡献（手动|花费贡献（手动/);
  });
});

describe('契约 5 · 固定贡献单价与数值防御', () => {
  beforeEach(() => {
    useGameStore.getState().newGame('准入价格契约宗');
    useClockStore.getState().reset();
  });

  it('所有成品与材料标准单价均为正整数（灵兽与自动兑换 AI 公式一致）', () => {
    for (const cfg of Object.values(PILL_CONFIGS)) {
      expect(getItemContributionUnitPrice('pill', cfg.type)).toBe(cfg.contributionCost);
    }
    for (const cfg of Object.values(ARTIFACT_CONFIGS)) {
      expect(getItemContributionUnitPrice('artifact', cfg.type)).toBe(cfg.contributionCost);
    }
    for (const cfg of Object.values(TALISMAN_CONFIGS)) {
      expect(getItemContributionUnitPrice('talisman', cfg.type)).toBe(cfg.contributionCost);
    }
    for (const cfg of Object.values(BEAST_CONFIGS)) {
      const p = getItemContributionUnitPrice('beast', cfg.type);
      expect(p).toBe(Math.max(50, cfg.spiritStoneCost * 3));
    }
    expect(getItemContributionUnitPrice('pill', 'not_a_pill')).toBe(0);
    for (const id of [...BASIC_RESOURCE_IDS, ...SPECIAL_RESOURCE_IDS]) {
      const p = getMaterialContributionUnitPrice(id);
      expect(Number.isInteger(p) && p > 0, `${id} 单价应为正整数`).toBe(true);
    }
  });

  it('isValidExchangeQuantity 拦截 NaN、小数、0 与负数', () => {
    for (const q of [NaN, Infinity, 0, -1, 1.5, '2', undefined, null]) {
      expect(isValidExchangeQuantity(q)).toBe(false);
    }
    expect(isValidExchangeQuantity(1)).toBe(true);
    expect(isValidExchangeQuantity(10)).toBe(true);
  });

  it('store 不传第 4 参时按固定单价扣款，数量/旧参脏值拒绝且不产生扣款流水', () => {
    const s0 = useGameStore.getState();
    const d = s0.disciples[0];
    useGameStore.setState(st => ({
      herbInventory: 100,
      disciples: st.disciples.map(x => (x.id === d.id ? { ...x, contributionPoints: 2000, backpack: [] } : x)),
    }));

    const unitHerb = getMaterialContributionUnitPrice('herb');
    const okRes = useGameStore.getState().exchangeMaterialByDisciple(d.id, 'herb', 3);
    expect(okRes.ok).toBe(true);
    expect(useGameStore.getState().disciples.find(x => x.id === d.id)!.contributionPoints).toBe(2000 - unitHerb * 3);
    expect(useGameStore.getState().contributionLogs[0].amount).toBe(-unitHerb * 3);

    for (const badQty of [NaN, 0, -2, 1.5]) {
      const r = useGameStore.getState().exchangeMaterialByDisciple(d.id, 'herb', badQty);
      expect(r.ok).toBe(false);
      expect(r.reason).toBeTruthy();
    }
    expect(useGameStore.getState().exchangeMaterialByDisciple(d.id, 'herb', 1, -10).ok).toBe(false);
    expect(useGameStore.getState().disciples.find(x => x.id === d.id)!.contributionPoints).toBe(2000 - unitHerb * 3);
    expect(useGameStore.getState().herbInventory).toBe(97);
  });

  it('成品兑换贡献不足时不扣库存，流水金额与实扣标准单价一致', () => {
    const s0 = useGameStore.getState();
    const d = s0.disciples[0];
    const cost = getItemContributionUnitPrice('pill', 'foundation_pill');
    useGameStore.setState(st => ({
      pillInventory: [{ type: 'foundation_pill', quantity: 5 }],
      disciples: st.disciples.map(x => (x.id === d.id ? { ...x, contributionPoints: cost - 1 } : x)),
    }));
    const fail = useGameStore.getState().exchangeItemByDisciple(d.id, 'pill', 'foundation_pill');
    expect(fail.ok).toBe(false);
    expect(useGameStore.getState().pillInventory[0].quantity).toBe(5);

    useGameStore.setState(st => ({
      disciples: st.disciples.map(x => (x.id === d.id ? { ...x, contributionPoints: cost + 20 } : x)),
    }));
    const ok = useGameStore.getState().exchangeItemByDisciple(d.id, 'pill', 'foundation_pill');
    expect(ok.ok).toBe(true);
    expect(useGameStore.getState().disciples.find(x => x.id === d.id)!.contributionPoints).toBe(20);
    expect(useGameStore.getState().contributionLogs[0].amount).toBe(-cost);
  });
});

describe('契约 5 · 符箓可用性与按钮口径同源', () => {
  it('成功率封顶时纯成功率符不可用，免伤/灵石类辅助符仍可用', () => {
    const pureRate = getEffectiveTalismanTactic('thunder_talisman', false);
    const capped = getTalismanUseAvailability(pureRate, 0.95);
    expect(capped.canUse).toBe(false);
    expect(capped.reason).toContain('成功率已达上限');

    const mid = getTalismanUseAvailability(pureRate, 0.5);
    expect(mid.canUse).toBe(true);
    expect(mid.boosted).toBeCloseTo(0.65);

    const heal = getTalismanUseAvailability(getEffectiveTalismanTactic('heal_talisman', false), 0.99);
    expect(heal.canUse).toBe(true);

    const teleport = getTalismanUseAvailability(getEffectiveTalismanTactic('teleport_talisman', true), 0.99);
    expect(teleport.canUse).toBe(true);
  });

  it('开光上品战术效果 ×1.2 由共享纯函数统一给出', () => {
    const normal = getEffectiveTalismanTactic('ice_talisman', false);
    const refined = getEffectiveTalismanTactic('ice_talisman', true);
    expect(refined.successChance!).toBeCloseTo((normal.successChance ?? 0) * 1.2);
    expect(refined.injuryReduction!).toBeCloseTo((normal.injuryReduction ?? 0) * 1.2);
    expect(refined.label).toContain('上品');
  });
});
