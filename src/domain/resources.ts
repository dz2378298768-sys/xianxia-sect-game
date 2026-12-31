/**
 * 材料库存读写入口（路线图阶段 2）。
 *
 * 契约：
 *  - 基础材料（herb/iron/paper）住标量字段 herbInventory / ironInventory / paperInventory；
 *  - 特殊材料住 specialMaterials: Partial<Record<SpecialResourceId, number>>；
 *  - 任何「查某种材料有多少 / 增减某种材料」都走这里，不要在业务层手写按中文名比较材料的分支。
 */
import type { MaterialAmount, ResourceId, SpecialResourceId } from '@/types/resource';

/** 特殊材料库存形状（键只能是特殊材料 ID） */
export type SpecialMaterialStore = Partial<Record<SpecialResourceId, number>>;

/** 四种材料库存字段的最小形状（GameState 与月结累加器都满足） */
export interface MaterialStock {
  herbInventory: number;
  ironInventory: number;
  paperInventory: number;
  specialMaterials: SpecialMaterialStore;
}

/** 读取某种材料当前库存 */
export function getMaterialCount(stock: MaterialStock, id: ResourceId): number {
  if (id === 'herb') return stock.herbInventory;
  if (id === 'iron') return stock.ironInventory;
  if (id === 'paper') return stock.paperInventory;
  return stock.specialMaterials[id] ?? 0;
}

/**
 * 返回「增减若干种材料后」的新库存对象（不改原对象；负数结果按 0 兜底）。
 * 结果可直接展开进 set(...) 或 patch。
 */
export function withMaterials(stock: MaterialStock, changes: readonly MaterialAmount[]): MaterialStock {
  let herb = stock.herbInventory;
  let iron = stock.ironInventory;
  let paper = stock.paperInventory;
  let special = stock.specialMaterials;
  let copied = false;
  for (const change of changes) {
    const id = change.resourceId;
    if (id === 'herb') herb = Math.max(0, herb + change.amount);
    else if (id === 'iron') iron = Math.max(0, iron + change.amount);
    else if (id === 'paper') paper = Math.max(0, paper + change.amount);
    else {
      if (!copied) {
        special = { ...special };
        copied = true;
      }
      special[id] = Math.max(0, (special[id] ?? 0) + change.amount);
    }
  }
  return { herbInventory: herb, ironInventory: iron, paperInventory: paper, specialMaterials: special };
}

/** 单种材料增减的便捷写法 */
export function withMaterial(stock: MaterialStock, id: ResourceId, delta: number): MaterialStock {
  return withMaterials(stock, [{ resourceId: id, amount: delta }]);
}
