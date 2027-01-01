import { BUILDING_CONFIGS } from '@/data/buildings';
import { getBuildingCapacityAtLevel } from '@/domain/buildingLookup';
import type { Building } from '@/types/building';
import type { GameDate } from '@/domain/reform/types';
import type { OrderMaterials, ProductionOrder } from '@/types/productionOrder';

export const monthIndex = (date: GameDate) => date.year * 12 + date.month;

export function addMonths(date: GameDate, amount: number): GameDate {
  const index = monthIndex(date) + amount;
  return { year: Math.floor((index - 1) / 12), month: ((index - 1) % 12) + 1 };
}

export function materialsAvailable(stock: OrderMaterials, need: OrderMaterials): boolean {
  return (stock.herbs ?? 0) >= (need.herbs ?? 0)
    && (stock.iron ?? 0) >= (need.iron ?? 0)
    && (stock.paper ?? 0) >= (need.paper ?? 0);
}

export function consumeMaterials(stock: OrderMaterials, need: OrderMaterials): OrderMaterials {
  return {
    herbs: Math.max(0, (stock.herbs ?? 0) - (need.herbs ?? 0)),
    iron: Math.max(0, (stock.iron ?? 0) - (need.iron ?? 0)),
    paper: Math.max(0, (stock.paper ?? 0) - (need.paper ?? 0)),
  };
}

/**
 * 月度进度（D3 定案，与 balance.ts `computeBuildingOutput` 的 staffFactor 同一语法）：
 * Lv1 满「设计容量」= 1.0 单位/月；升级不加人只会更快，绝不因容量扩张而变慢；
 * 上限 2 单位/月，防止极端人力+高等级一单秒交。
 */
export function orderProgressPerMonth(building: Building): number {
  // 在岗人手 = 具名弟子 + 旧档遗留的无名劳力（现行排班里 assignedLabor 恒为 0）。
  const workers = Math.max(0, (building.assignedLabor ?? 0) + (building.assignedDisciples?.length ?? 0));
  const designCapacity = Math.max(1, BUILDING_CONFIGS[building.type]?.discipleCapacity ?? 1);
  const capacity = Math.max(designCapacity, getBuildingCapacityAtLevel(building.type, building.level));
  const staffFactor = Math.min(workers, capacity) / designCapacity;
  const levelBonus = 1 + Math.max(0, building.level - 1) * 0.25;
  return Math.min(2, staffFactor * levelBonus);
}

/** 委托模板：交付建筑不限，任何运转中的同类生产建筑皆可承接。 */
interface OrderTemplate {
  key: string;
  title: string;
  description: string;
  buildingType: Building['type'];
  requiredUnits: number;
  materials: OrderMaterials;
  rewardSpiritStones: number;
  rewardReputation: number;
  durationMonths: number;
}

/** 常驻的两张基础委托（药园 / 灵材作坊），保证每期都有稳当的小单可接。 */
const BASE_ORDERS: OrderTemplate[] = [
  {
    key: 'herb-basic', title: '青木堂急单', description: '为邻镇药商准备一批灵草，适合交给药园。',
    buildingType: 'herb_garden', requiredUnits: 3, materials: { herbs: 6 },
    rewardSpiritStones: 90, rewardReputation: 8, durationMonths: 4,
  },
  {
    key: 'material-basic', title: '玄铁矿契', description: '为行商冶炼基础玄铁，灵材作坊即可承接。',
    buildingType: 'material_workshop', requiredUnits: 2, materials: { iron: 4 },
    rewardSpiritStones: 120, rewardReputation: 10, durationMonths: 3,
  },
];

/** 轮换委托池（8 张）：按月依次登场，覆盖灵田、灵矿、丹堂、炼器、符堂、灵兽原等。 */
const ROTATING_ORDERS: OrderTemplate[] = [
  {
    key: 'herb-decoction', title: '百草堂药散', description: '百草堂配制药散，急需药园再侍弄几畦灵草。',
    buildingType: 'herb_garden', requiredUnits: 4, materials: { herbs: 8 },
    rewardSpiritStones: 115, rewardReputation: 9, durationMonths: 5,
  },
  {
    key: 'material-paper', title: '云纹纸契', description: '制符世家预定一批云纹灵纸，愿以玄铁换工。',
    buildingType: 'material_workshop', requiredUnits: 3, materials: { iron: 3, paper: 2 },
    rewardSpiritStones: 140, rewardReputation: 11, durationMonths: 4,
  },
  {
    key: 'farm-grain', title: '山麓粮行', description: '山下粮行定购一批灵谷，灵田正可趁势出货。',
    buildingType: 'spirit_farm', requiredUnits: 3, materials: { herbs: 4 },
    rewardSpiritStones: 85, rewardReputation: 7, durationMonths: 4,
  },
  {
    key: 'mine-ore', title: '百炼钢盟', description: '毗邻的炼器坊联合订铁，灵矿须按期出矿。',
    buildingType: 'spirit_mine', requiredUnits: 3, materials: { iron: 5 },
    rewardSpiritStones: 135, rewardReputation: 11, durationMonths: 4,
  },
  {
    key: 'pill-order', title: '云溪丹阁', description: '云溪丹阁托制一炉成丹，丹堂需备足草药与火候。',
    buildingType: 'pill_hall', requiredUnits: 2, materials: { herbs: 10 },
    rewardSpiritStones: 180, rewardReputation: 14, durationMonths: 4,
  },
  {
    key: 'forge-order', title: '铸剑山庄', description: '铸剑山庄遣人订制一批法器坯，炼器堂可练手又可入账。',
    buildingType: 'forge_hall', requiredUnits: 2, materials: { iron: 8 },
    rewardSpiritStones: 215, rewardReputation: 16, durationMonths: 4,
  },
  {
    key: 'talisman-order', title: '护山符约', description: '山下镇民合买护宅灵符，符堂接下这桩善缘。',
    buildingType: 'talisman_hall', requiredUnits: 2, materials: { paper: 6 },
    rewardSpiritStones: 170, rewardReputation: 13, durationMonths: 4,
  },
  {
    key: 'beast-order', title: '灵兽铃契', description: '一位驯兽师愿出高价，只求灵兽原代养两头幼兽。',
    buildingType: 'spirit_beast_garden', requiredUnits: 2, materials: { herbs: 8 },
    rewardSpiritStones: 160, rewardReputation: 12, durationMonths: 4,
  },
];

/**
 * 当期可接委托：两张基础单 + 三张轮换单（按月份步进 3 选取，10 个月内遍览全部 10 张模板）。
 * 所有卡片都可由同一张模板按月生成稳定 id，读档缺省与月结补单共用本函数。
 */
export function createOrderOffers(date: GameDate): ProductionOrder[] {
  const index = monthIndex(date);
  const rotatingCount = ROTATING_ORDERS.length;
  const picked: OrderTemplate[] = [BASE_ORDERS[0], BASE_ORDERS[1]];
  for (let step = 0; step < 3; step++) {
    picked.push(ROTATING_ORDERS[(index + step * 3) % rotatingCount]);
  }
  return picked.map(template => ({
    id: `order-${template.key}-${date.year}-${date.month}`,
    title: template.title,
    description: template.description,
    buildingType: template.buildingType,
    requiredUnits: template.requiredUnits,
    progress: 0,
    materials: { ...template.materials },
    rewardSpiritStones: template.rewardSpiritStones,
    rewardReputation: template.rewardReputation,
    offeredAt: { ...date },
    deadline: addMonths(date, template.durationMonths),
    status: 'offered',
  }));
}

/** 全部委托模板（含基础单）——供图鉴/测试核对模板总数。 */
export function orderTemplateCount(): number {
  return BASE_ORDERS.length + ROTATING_ORDERS.length;
}

/** 全部模板的稳定标识，供测试核对轮换覆盖。 */
export const ORDER_TEMPLATE_KEYS: string[] = [...BASE_ORDERS, ...ROTATING_ORDERS].map(t => t.key);

export function normalizeOrders(value: unknown, date: GameDate): ProductionOrder[] {
  if (!Array.isArray(value)) return createOrderOffers(date);
  return value.filter((o): o is ProductionOrder => !!o && typeof o === 'object' && typeof (o as ProductionOrder).id === 'string')
    .map(o => ({ ...o, progress: Math.max(0, Number(o.progress) || 0) }));
}
