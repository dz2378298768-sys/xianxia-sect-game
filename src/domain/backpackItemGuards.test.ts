import { describe, expect, it, beforeEach } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { useGameStore } from '@/store/gameStore';
import { useClockStore } from '@/store/clockStore';
import { reclaimDisciplesInventory } from '@/utils/gameLogic';
import type { Disciple, DiscipleBackpackItem, DiscipleBackpackKind } from '@/types/disciple';
import type { ResourceId } from '@/types/resource';
import { getMaterialContributionUnitPrice } from '@/domain/contributionPricing';

/**
 * 阶段 5d 守卫：弟子背包收口成按 kind 判别的联合类型。
 *
 * 旧写法把原材料伪装成 `kind='artifact'` + `itemType='material:<中文名>'`，
 * 业务代码里到处 `startsWith('material:')` / `slice` 拆前缀再查中文名。
 * 现在原材料独立成 `kind='material'`，itemType 直接是 ResourceId；
 * 旧档升级只在读档层（resourceMigration.normalizeBackpackItems）做一次。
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
  return { rel: file.slice(file.indexOf('/src/') + 5), content: readFileSync(full, 'utf8') };
});

const sourceOf = (rel: string) => SOURCE_FILES.find(f => f.rel === rel)?.content ?? '';

describe('5d 弟子背包判别联合守卫', () => {
  it('types/disciple.ts：背包是五类判别联合，material 的 itemType 是 ResourceId，不再有裸 string', () => {
    const src = sourceOf('types/disciple.ts');
    expect(src).toMatch(/kind:\s*'pill';\s*itemType:\s*PillType/);
    expect(src).toMatch(/kind:\s*'artifact';\s*itemType:\s*ArtifactType/);
    expect(src).toMatch(/kind:\s*'talisman';\s*itemType:\s*TalismanType/);
    expect(src).toMatch(/kind:\s*'beast';\s*itemType:\s*BeastType/);
    expect(src).toMatch(/kind:\s*'material';\s*itemType:\s*ResourceId/);
    expect(src).not.toMatch(/itemType:\s*string\b/);
  });

  it('类型层面：kind 与 itemType 错配编译期即报错', () => {
    const material: DiscipleBackpackItem = { kind: 'material', itemType: 'herb', quantity: 1 };
    // @ts-expect-error 法器不能装材料 ResourceId
    const wrongArtifact: DiscipleBackpackItem = { kind: 'artifact', itemType: 'herb', quantity: 1 };
    // @ts-expect-error 材料不能装中文名
    const wrongMaterial: DiscipleBackpackItem = { kind: 'material', itemType: '灵草', quantity: 1 };
    // @ts-expect-error 丹药不能装 ResourceId
    const wrongPill: DiscipleBackpackItem = { kind: 'pill', itemType: 'longevity_flower', quantity: 1 };
    const kinds: DiscipleBackpackKind[] = ['pill', 'artifact', 'talisman', 'beast', 'material'];
    expect(material.kind).toBe('material');
    expect(wrongArtifact.kind).toBe('artifact');
    expect(wrongMaterial.kind).toBe('material');
    expect(wrongPill.kind).toBe('pill');
    expect(kinds).toHaveLength(5);
  });

  it('业务代码不再识别 material: 前缀，旧键解析只许出现在迁移层 resourceMigration.ts', () => {
    const backpackFiles = ['store/gameStore.ts', 'utils/gameLogic.ts', 'components/DisciplesPanel.tsx'];
    for (const rel of backpackFiles) {
      const src = sourceOf(rel);
      expect(src, `${rel} 不得再 startsWith('material:')`).not.toMatch(/startsWith\(\s*['"]material:/);
      expect(src, `${rel} 不得再手拼 material: 前缀`).not.toMatch(/`material:\$\{/);
      expect(src, `${rel} 不得再引用旧规整函数`).not.toMatch(/normalizeBackpackMaterialItemType/);
    }
    const legacyParsers = SOURCE_FILES
      .filter(f => f.rel !== 'domain/resourceMigration.ts')
      .filter(f => /\bresolveLegacyResourceKey\b/.test(f.content))
      .map(f => f.rel);
    expect(legacyParsers).toEqual([]);
  });

  it('gameLogic 离宗回收：kind=material 统一按 ResourceId 结算进基础/特殊材料库存', () => {
    const base = useGameStore.getState().disciples[0];
    const d: Disciple = {
      ...base,
      equippedArtifact: null,
      equippedTalisman: null,
      equippedBeast: null,
      backpack: [
        { kind: 'material', itemType: 'herb', quantity: 3 },
        { kind: 'material', itemType: 'iron', quantity: 2 },
        { kind: 'material', itemType: 'longevity_flower', quantity: 1 },
        { kind: 'pill', itemType: 'recovery_pill', quantity: 2 },
        { kind: 'artifact', itemType: 'flying_sword', quantity: 1 },
      ],
    };
    const report = reclaimDisciplesInventory([d]);
    expect(report.herbs).toBe(3);
    expect(report.iron).toBe(2);
    expect(report.specialMaterials.longevity_flower).toBe(1);
    expect(report.pills.recovery_pill).toBe(2);
    expect(report.artifacts.flying_sword).toBe(1);
    expect(Object.keys(report.artifacts).some(k => k.startsWith('material:'))).toBe(false);
  });
});

describe('5d 弟子背包存取闭环（store）', () => {
  beforeEach(() => {
    useGameStore.getState().newGame('背包宗');
    useClockStore.getState().reset();
  });

  it('exchangeMaterialByDisciple 写入 kind=material + ResourceId；取回后库存与背包同步回滚', () => {
    const initial = useGameStore.getState();
    const target = initial.disciples[0];
    useGameStore.setState({
      disciples: initial.disciples.map(d =>
        d.id === target.id ? { ...d, contributionPoints: 5000, backpack: [] } : d,
      ),
      herbInventory: 10,
      specialMaterials: { ...initial.specialMaterials, spirit_jade: 4 },
    });

    const herbRes = useGameStore.getState().exchangeMaterialByDisciple(target.id, 'herb', 3, 25);
    expect(herbRes.ok).toBe(true);
    const jadeRes = useGameStore.getState().exchangeMaterialByDisciple(target.id, 'spirit_jade', 2, 10);
    expect(jadeRes.ok).toBe(true);

    let after = useGameStore.getState();
    let updated = after.disciples.find(d => d.id === target.id)!;
    const expectedCost = getMaterialContributionUnitPrice('herb') * 3 + getMaterialContributionUnitPrice('spirit_jade') * 2;
    expect(updated.contributionPoints).toBe(5000 - expectedCost);
    expect(updated.backpack).toEqual([
      { kind: 'material', itemType: 'herb', quantity: 3 },
      { kind: 'material', itemType: 'spirit_jade', quantity: 2 },
    ]);
    expect(after.herbInventory).toBe(7);
    expect(after.specialMaterials.spirit_jade).toBe(2);

    const take = useGameStore.getState().takeItemFromDisciple(target.id, 'material', 'herb', 1);
    expect(take.ok).toBe(true);
    after = useGameStore.getState();
    updated = after.disciples.find(d => d.id === target.id)!;
    expect(updated.backpack).toEqual([
      { kind: 'material', itemType: 'herb', quantity: 2 },
      { kind: 'material', itemType: 'spirit_jade', quantity: 2 },
    ]);
    expect(after.herbInventory).toBe(8);
  });

  it('giveItemToDisciple 按仓库命中校验并写入对应品类的判别条目', () => {
    const initial = useGameStore.getState();
    const target = initial.disciples[0];
    useGameStore.setState({
      disciples: initial.disciples.map(d => (d.id === target.id ? { ...d, backpack: [] } : d)),
      pillInventory: [{ type: 'recovery_pill', quantity: 5 }],
    });
    const res = useGameStore.getState().giveItemToDisciple(target.id, 'pill', 'recovery_pill', 2);
    expect(res.ok).toBe(true);
    const after = useGameStore.getState();
    const updated = after.disciples.find(d => d.id === target.id)!;
    expect(updated.backpack).toEqual([{ kind: 'pill', itemType: 'recovery_pill', quantity: 2 }]);
    expect(after.pillInventory.find(p => p.type === 'recovery_pill')?.quantity).toBe(3);

    // 仓库里没有的 type 不可入包
    const ghost = useGameStore.getState().giveItemToDisciple(target.id, 'pill', 'not_a_pill', 1);
    expect(ghost.ok).toBe(false);
    expect(useGameStore.getState().disciples.find(d => d.id === target.id)!.backpack)
      .toEqual([{ kind: 'pill', itemType: 'recovery_pill', quantity: 2 }]);
  });

  it('原材料背包条目不再占用 artifact 库存筒，也不影响法器取下路径', () => {
    const initial = useGameStore.getState();
    const target = initial.disciples[0];
    useGameStore.setState({
      disciples: initial.disciples.map(d =>
        d.id === target.id
          ? {
            ...d,
            backpack: [
              { kind: 'material', itemType: 'herb' as ResourceId, quantity: 1 },
              { kind: 'artifact', itemType: 'flying_sword', quantity: 1 },
            ],
          }
          : d,
      ),
      herbInventory: 0,
      artifactInventory: [],
    });
    const takeMaterial = useGameStore.getState().takeItemFromDisciple(target.id, 'material', 'herb', 1);
    expect(takeMaterial.ok).toBe(true);
    const takeArtifact = useGameStore.getState().takeItemFromDisciple(target.id, 'artifact', 'flying_sword', 1);
    expect(takeArtifact.ok).toBe(true);
    const after = useGameStore.getState();
    expect(after.herbInventory).toBe(1);
    expect(after.artifactInventory.find(a => a.type === 'flying_sword')?.quantity).toBe(1);
    expect(after.disciples.find(d => d.id === target.id)!.backpack).toEqual([]);
  });
});
