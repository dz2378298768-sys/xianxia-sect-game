import type { ShopItem, ShopCategory } from '@/types/shop';
import { PILL_CONFIGS } from '@/data/pills';
import { ARTIFACT_CONFIGS } from '@/data/artifacts';
import { TALISMAN_CONFIGS } from '@/data/talismans';
import { BEAST_CONFIGS } from '@/data/beasts';
import { MATERIAL_NAMES, BASIC_RESOURCE_IDS } from '@/types/resource';
import type { BasicResourceId, ResourceId } from '@/types/resource';
import { SPECIAL_MATERIALS } from '@/data/specialMaterials';

// 丹方：每类丹药的配方，售价 = 该丹药 sellPrice × 3（配方比成品贵）
function buildPillRecipes(): ShopItem[] {
  return Object.values(PILL_CONFIGS).map(p => ({
    id: `pill_recipe:${p.type}`,
    category: 'pill_recipe' as ShopCategory,
    name: `${p.name.replace(/丹$/, '')}丹方`,
    description: `解锁丹堂生产「${p.name}」的配方。${p.effect}`,
    price: Math.floor(p.sellPrice * 3),
    recipePillType: p.type,
  }));
}

// 丹药成品：售价 = sellPrice，出售价 = floor(sellPrice * 0.5)
function buildPills(): ShopItem[] {
  return Object.values(PILL_CONFIGS).map(p => ({
    id: `pill:${p.type}`,
    category: 'pill' as ShopCategory,
    name: p.name,
    description: p.effect,
    price: p.sellPrice,
    sellPrice: Math.floor(p.sellPrice * 0.5),
    pillType: p.type,
  }));
}

function buildArtifactRecipes(): ShopItem[] {
  return Object.values(ARTIFACT_CONFIGS).map(a => ({
    id: `artifact_recipe:${a.type}`,
    category: 'artifact_recipe' as ShopCategory,
    name: `${a.name}图谱`,
    description: `解锁炼器堂锻造「${a.name}」的图谱。${a.effect}`,
    price: Math.floor(a.sellPrice * 3),
    recipeArtifactType: a.type,
  }));
}

function buildArtifacts(): ShopItem[] {
  return Object.values(ARTIFACT_CONFIGS).map(a => ({
    id: `artifact:${a.type}`,
    category: 'artifact' as ShopCategory,
    name: a.name,
    description: a.effect,
    price: a.sellPrice,
    sellPrice: Math.floor(a.sellPrice * 0.5),
    artifactType: a.type,
  }));
}

function buildTalismanRecipes(): ShopItem[] {
  return Object.values(TALISMAN_CONFIGS).map(t => ({
    id: `talisman_recipe:${t.type}`,
    category: 'talisman_recipe' as ShopCategory,
    name: `${t.name.replace(/符$/, '')}符谱`,
    description: `解锁符堂绘制「${t.name}」的符谱。${t.effect}`,
    price: Math.floor(t.sellPrice * 3),
    recipeTalismanType: t.type,
  }));
}

function buildTalismans(): ShopItem[] {
  return Object.values(TALISMAN_CONFIGS).map(t => ({
    id: `talisman:${t.type}`,
    category: 'talisman' as ShopCategory,
    name: t.name,
    description: t.effect,
    price: t.sellPrice,
    sellPrice: Math.floor(t.sellPrice * 0.5),
    talismanType: t.type,
  }));
}

function buildBeasts(): ShopItem[] {
  return Object.values(BEAST_CONFIGS).map(b => ({
    id: `beast:${b.type}`,
    category: 'beast' as ShopCategory,
    name: b.name,
    description: `${b.description} 品阶 ${b.tier} · 战力 +${b.combatPowerBonus}${b.lifespanBonus ? ` · 寿命 +${b.lifespanBonus} 年` : ''}`,
    price: b.spiritStoneCost,
    sellPrice: Math.min(b.sellPrice, Math.floor(b.spiritStoneCost * 0.5)),
    beastType: b.type,
  }));
}

// 基础原材料：灵草/玄铁/灵纸（生产建筑产出，也可在商店购买）
const BASIC_MATERIAL_CONFIGS: Record<BasicResourceId, { description: string; price: number }> = {
  herb: { description: '炼丹与寻兽用材，由药园和灵田产出', price: 10 },
  iron: { description: '炼器基础矿石，由灵材作坊和灵矿产出', price: 15 },
  paper: { description: '制符基础材料，由灵材作坊产出', price: 8 },
};

function buildMaterialItem(id: ResourceId, description: string, price: number): ShopItem {
  return {
    id: `material:${id}`,
    category: 'material' as ShopCategory,
    name: MATERIAL_NAMES[id],
    description,
    price,
    sellPrice: Math.floor(price * 0.5),
    materialId: id,
  };
}

function buildBasicMaterials(): ShopItem[] {
  return BASIC_RESOURCE_IDS.map(id =>
    buildMaterialItem(id, BASIC_MATERIAL_CONFIGS[id].description, BASIC_MATERIAL_CONFIGS[id].price),
  );
}

// 特殊原材料：炼制丹药/法器/符箓所需的稀有材料
function buildMaterials(): ShopItem[] {
  return (Object.keys(SPECIAL_MATERIALS) as Array<keyof typeof SPECIAL_MATERIALS>).map(id =>
    buildMaterialItem(id, SPECIAL_MATERIALS[id].description, SPECIAL_MATERIALS[id].price),
  );
}

export const SHOP_ITEMS: ShopItem[] = [
  ...buildBasicMaterials(),
  ...buildMaterials(),
  ...buildPillRecipes(),
  ...buildPills(),
  ...buildArtifactRecipes(),
  ...buildArtifacts(),
  ...buildTalismanRecipes(),
  ...buildTalismans(),
  ...buildBeasts(),
];

export const SHOP_CATEGORIES: { key: ShopCategory; label: string }[] = [
  { key: 'material', label: '材料' },
  { key: 'pill_recipe', label: '丹方' },
  { key: 'pill', label: '丹药' },
  { key: 'artifact_recipe', label: '图谱' },
  { key: 'artifact', label: '法器' },
  { key: 'talisman_recipe', label: '符谱' },
  { key: 'talisman', label: '符箓' },
  { key: 'beast', label: '灵兽' },
];

export function getShopItemsByCategory(category: ShopCategory): ShopItem[] {
  return SHOP_ITEMS.filter(i => i.category === category);
}
