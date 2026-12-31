import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { useGameStore, mergeSavedGame } from './gameStore';
import { useClockStore } from './clockStore';
import { CURRENT_SAVE_FORMAT_VERSION } from '@/utils/saveSlots';
import { BUILDING_CONFIGS } from '@/data/buildings';
import {
  LEGACY_BUILDING_COPY_KEYS,
  buildingCapacity,
  buildingConfig,
  buildingName,
} from '@/domain/buildingLookup';
import { sectHousingCapacity } from '@/domain/capacity';
import type { Building, BuildingOutput } from '@/types/building';

/**
 * 「Building 真瘦身」6b 读档回归：
 * 旧档建筑实例上抄着一份过期的配置副本（14 个字段），经 mergeSavedGame / loadFromSlot 后必须全部剥离；
 * 实例状态（等级/在岗/堂主/生产目标/标记…）原样保留，读取配置时直接走 BUILDING_CONFIGS 与派生容量。
 */
function legacyCopyOf(b: Building): Building {
  return {
    ...b,
    name: '旧名·' + b.type,
    maxLevel: 1,
    baseOutput: { spiritStones: -99, herbs: -1 } as BuildingOutput,
    upgradeCosts: [{ spiritStones: 0 }],
    discipleCapacity: 777,
    description: '旧版描述',
    category: 'special',
    primaryOutput: 'reputation',
    buildCost: { spiritStones: 1 },
    minDiscipleStatus: 'elder',
    monthlyContributionCost: 999,
    unlockRequirement: { sectLevel: 'eternal' },
    discipleEffect: { cultivationSpeed: -0.5 },
    facilityRule: { capacity: 777, laborSlots: 0, inputRequirements: {}, outputProfile: {}, maintenance: 0, influenceRadius: 0 },
  } as unknown as Building;
}

function expectNoLegacyCopies(buildings: Building[]) {
  for (const b of buildings) {
    for (const key of LEGACY_BUILDING_COPY_KEYS) {
      expect(Object.prototype.hasOwnProperty.call(b, key), `建筑 ${b.id} 不应残留副本字段 ${key}`).toBe(false);
    }
  }
}

describe('Building 6b 读档剥离旧配置副本', () => {
  beforeEach(() => {
    useGameStore.getState().newGame('瘦身宗');
    useClockStore.getState().reset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('mergeSavedGame：14 个旧副本字段全部剥离，实例状态保留且配置读取立即走当前配置表', () => {
    const state = useGameStore.getState();
    const savedBuildings = state.buildings.map(legacyCopyOf);
    const pillar = savedBuildings.find(b => b.type === 'servant_hall')!;
    pillar.level = 2;
    pillar.assignedDisciples = state.disciples.slice(0, 2).map(d => d.id);
    pillar.managerId = state.disciples[0].id;
    const target = { kind: 'pill' as const, id: 'pill_test', count: 1 };
    (pillar as Building & { productionTargets?: unknown[] }).productionTargets = [target];

    const snapshot = {
      ...state,
      saveFormatVersion: CURRENT_SAVE_FORMAT_VERSION,
      buildings: savedBuildings,
    };
    const restored = mergeSavedGame(snapshot, state);
    expect(restored.unsupportedSaveNotice).toBeFalsy();
    expect(restored.saveFormatVersion).toBe(CURRENT_SAVE_FORMAT_VERSION);
    expectNoLegacyCopies(restored.buildings);

    for (const b of restored.buildings) {
      expect(b.type in BUILDING_CONFIGS).toBe(true);
      expect(buildingName(b)).toBe(BUILDING_CONFIGS[b.type].name);
      expect(buildingConfig(b)).toBe(BUILDING_CONFIGS[b.type]);
    }

    const restoredPillar = restored.buildings.find(b => b.type === 'servant_hall')!;
    expect(restoredPillar.level).toBe(2);
    expect(restoredPillar.assignedDisciples).toEqual(pillar.assignedDisciples);
    expect(restoredPillar.managerId).toBe(pillar.managerId);
    expect(restoredPillar.productionTargets).toEqual([target]);
    expect(buildingCapacity(restoredPillar)).toBe(BUILDING_CONFIGS.servant_hall.discipleCapacity + 10);

    const restoredResidence = restored.buildings.find(b => b.type === 'outer_residence')!;
    expect(restoredResidence.level).toBe(10);
    expect(buildingCapacity(restoredResidence)).toBe(100);
    expect(restoredResidence.starterBedsGranted).toBe(true);
    expect(sectHousingCapacity(restored.buildings)).toBeGreaterThanOrEqual(100);
  });

  it('改 BUILDING_CONFIGS 后旧档读入立即生效（实例不存副本，无需回写）', () => {
    const state = useGameStore.getState();
    const cfg = BUILDING_CONFIGS.pill_hall;
    const originalOutput = { ...cfg.baseOutput };
    const originalDesc = cfg.description;
    const originalCap = cfg.discipleCapacity;

    const savedBuildings = state.buildings.map(legacyCopyOf);
    const legacyPill = legacyCopyOf({
      id: 'pill_legacy', type: 'pill_hall', level: 2, status: 'active',
      elderBonus: 0, assignedDisciples: [], managerId: null,
    } as Building);
    savedBuildings.push(legacyPill);
    const snapshot = { ...state, saveFormatVersion: CURRENT_SAVE_FORMAT_VERSION, buildings: savedBuildings };

    try {
      (cfg as { baseOutput: BuildingOutput }).baseOutput = { spiritStones: 4321 };
      cfg.description = '调平衡后的新描述';
      cfg.discipleCapacity = 66;

      const restored = mergeSavedGame(snapshot, state);
      expectNoLegacyCopies(restored.buildings);
      const pill = restored.buildings.find(b => b.id === 'pill_legacy')!;
      expect(buildingConfig(pill).baseOutput.spiritStones).toBe(4321);
      expect(buildingConfig(pill).description).toBe('调平衡后的新描述');
      expect(buildingCapacity(pill)).toBe(66 + 10);
    } finally {
      cfg.baseOutput = originalOutput;
      cfg.description = originalDesc;
      cfg.discipleCapacity = originalCap;
    }
  });

  it('loadFromSlot 手动读档同样剥离旧副本字段，不带回实例', () => {
    const data = new Map<string, string>();
    const storage = {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => { data.set(k, v); },
      removeItem: (k: string) => { data.delete(k); },
    };
    vi.stubGlobal('window', { localStorage: storage });
    vi.stubGlobal('localStorage', storage);

    const game = useGameStore.getState();
    game.saveToSlot(0);
    // 篡改槽位里的 JSON，塞入 14 个旧副本字段模拟历史版本存档
    const rawKey = 'sect-save-slots';
    const slots = JSON.parse(data.get(rawKey) ?? '[]');
    if (!slots[0] || !Array.isArray(slots[0].snapshot?.buildings)) {
      throw new Error('未在槽位 JSON 中找到 buildings 数组');
    }
    slots[0].snapshot.buildings = slots[0].snapshot.buildings.map(legacyCopyOf);
    data.set(rawKey, JSON.stringify(slots));

    expect(useGameStore.getState().loadFromSlot(0)).toBe(true);
    const loaded = useGameStore.getState().buildings;
    expect(loaded.length).toBeGreaterThan(0);
    expectNoLegacyCopies(loaded);
  });
});
