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

export function orderProgressPerMonth(building: Building, transportMultiplier: number): number {
  const workers = Math.max(0, building.assignedLabor ?? 0);
  const demand = Math.max(1, Math.ceil(building.laborSlots ?? 1));
  const levelBonus = 1 + Math.max(0, building.level - 1) * 0.25;
  return Math.min(1, workers / demand) * levelBonus * transportMultiplier;
}

export function createOrderOffers(date: GameDate): ProductionOrder[] {
  return [
    {
      id: `order-herb-${date.year}-${date.month}`,
      title: '青木堂急单',
      description: '为邻镇药商准备一批灵草，适合交给药园。',
      buildingType: 'herb_garden', requiredUnits: 3, progress: 0,
      materials: { herbs: 6 }, rewardSpiritStones: 90, rewardReputation: 8,
      offeredAt: { ...date }, deadline: addMonths(date, 3), status: 'offered',
    },
    {
      id: `order-material-${date.year}-${date.month}`,
      title: '玄铁矿契',
      description: '为行商冶炼基础玄铁，运输链路不通会拖慢交付。',
      buildingType: 'material_workshop', requiredUnits: 2, progress: 0,
      materials: { iron: 4 }, rewardSpiritStones: 120, rewardReputation: 10,
      offeredAt: { ...date }, deadline: addMonths(date, 3), status: 'offered',
    },
  ];
}

export function normalizeOrders(value: unknown, date: GameDate): ProductionOrder[] {
  if (!Array.isArray(value)) return createOrderOffers(date);
  return value.filter((o): o is ProductionOrder => !!o && typeof o === 'object' && typeof (o as ProductionOrder).id === 'string')
    .map(o => ({ ...o, progress: Math.max(0, Number(o.progress) || 0) }));
}
