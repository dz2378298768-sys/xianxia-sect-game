import { describe, it, expect, beforeEach } from 'vitest';
import { useGameStore, mergeSavedGame } from './gameStore';
import { useClockStore } from './clockStore';
import { CURRENT_SAVE_FORMAT_VERSION } from '@/utils/saveSlots';
import { BUILDING_CONFIGS } from '@/data/buildings';
import type { Building, BuildingOutput } from '@/types/building';

/**
 * 阶段 4a 读档回归：旧档里的建筑实例抄着一份过期的配置副本（旧名字/旧产出/旧升级费/旧描述…），
 * 经 mergeSavedGame 后必须按当前 BUILDING_CONFIGS 重刷；实例状态（在岗弟子/堂主/等级…）原样保留。
 */
describe('阶段 4 读档刷新建筑配置副本', () => {
  beforeEach(() => {
    useGameStore.getState().newGame('瘦身宗');
    useClockStore.getState().reset();
  });

  function staleSavedBuildings(): Building[] {
    const state = useGameStore.getState();
    return state.buildings.map(b => ({
      ...b,
      name: '旧名·' + b.type,
      maxLevel: 1,
      baseOutput: { spiritStones: -99, herbs: -1 } as BuildingOutput,
      upgradeCosts: [{ spiritStones: 0 }],
      discipleCapacity: 777,
      description: '旧版描述',
      category: 'special',
      primaryOutput: 'reputation',
      ...(b.type === 'outer_residence' ? { starterBedsGranted: true, assignedDisciples: [] } : {}),
    })) as Building[];
  }

  it('读旧档后配置副本全部换新，实例状态（等级/在岗/标记）保留', () => {
    const state = useGameStore.getState();
    const savedBuildings = staleSavedBuildings();
    const pillar = savedBuildings.find(b => b.type === 'servant_hall')!;
    pillar.level = 2;
    pillar.assignedDisciples = state.disciples.slice(0, 2).map(d => d.id);
    pillar.managerId = state.disciples[0].id;

    const snapshot = {
      ...state,
      saveFormatVersion: CURRENT_SAVE_FORMAT_VERSION,
      buildings: savedBuildings,
    };
    const restored = mergeSavedGame(snapshot, state);
    expect(restored.unsupportedSaveNotice).toBeFalsy();

    for (const b of restored.buildings) {
      const cfg = BUILDING_CONFIGS[b.type];
      expect(cfg).toBeDefined();
      expect(b.name).toBe(cfg.name);
      expect(b.maxLevel).toBe(cfg.maxLevel);
      expect(b.baseOutput).toEqual(cfg.baseOutput);
      expect(b.upgradeCosts).toBe(cfg.upgradeCosts);
      expect(b.description).toBe(cfg.description);
      expect(b.category).toBe(cfg.category);
      expect(b.primaryOutput).toBe(cfg.primaryOutput);
    }

    const restoredPillar = restored.buildings.find(b => b.type === 'servant_hall')!;
    expect(restoredPillar.level).toBe(2);
    expect(restoredPillar.assignedDisciples).toEqual(pillar.assignedDisciples);
    expect(restoredPillar.managerId).toBe(pillar.managerId);
    // 非居所容量：配置容量 + 每级 10
    expect(restoredPillar.discipleCapacity).toBe(BUILDING_CONFIGS.servant_hall.discipleCapacity + 10);

    const restoredResidence = restored.buildings.find(b => b.type === 'outer_residence')!;
    // 开局外门居所 Lv10 → 100 床，旧档脏容量 777 被覆盖
    expect(restoredResidence.level).toBe(10);
    expect(restoredResidence.discipleCapacity).toBe(100);
    expect(restoredResidence.starterBedsGranted).toBe(true);
  });

  it('改 BUILDING_CONFIGS 任一数值后读旧档立即生效（不用等新局）', () => {
    const state = useGameStore.getState();
    const cfg = BUILDING_CONFIGS.pill_hall;
    const originalOutput = { ...cfg.baseOutput };
    const originalDesc = cfg.description;
    const originalCosts = cfg.upgradeCosts;
    // 给存档塞一座带旧副本的丹堂
    const savedBuildings = [
      ...staleSavedBuildings().filter(b => b.type !== 'pill_hall'),
      { ...staleSavedBuildings()[0], id: 'pill_legacy', type: 'pill_hall', level: 2, starterBedsGranted: undefined } as Building,
    ];
    const snapshot = { ...state, saveFormatVersion: CURRENT_SAVE_FORMAT_VERSION, buildings: savedBuildings };
    try {
      (cfg as { baseOutput: BuildingOutput }).baseOutput = { spiritStones: 4321 };
      cfg.description = '调平衡后的新描述';
      (cfg as { upgradeCosts: typeof originalCosts }).upgradeCosts = [
        { spiritStones: 1 }, { spiritStones: 2 },
      ];
      const restored = mergeSavedGame(snapshot, state);
      const pill = restored.buildings.find(b => b.id === 'pill_legacy')!;
      expect(pill.baseOutput.spiritStones).toBe(4321);
      expect(pill.description).toBe('调平衡后的新描述');
      expect(pill.upgradeCosts[0].spiritStones).toBe(1);
      expect(pill.discipleCapacity).toBe(BUILDING_CONFIGS.pill_hall.discipleCapacity + 10);
    } finally {
      (cfg as { baseOutput: BuildingOutput }).baseOutput = originalOutput;
      cfg.description = originalDesc;
      (cfg as { upgradeCosts: typeof originalCosts }).upgradeCosts = originalCosts;
    }
  });
});
