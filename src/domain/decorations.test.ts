import { describe, it, expect } from 'vitest';
import {
  DECORATION_DEFS,
  decorationAtCell,
  decorationById,
  decorationsOnPlot,
  placeDecoration,
  removeDecoration,
  validateDecoration,
} from './decorations';
import {
  createInitialSpace,
  normalizeSpaceState,
  placeFacility,
  placeRoad,
  recommendPlots,
  roadCellId,
  seedSpaceFromBuildings,
  validatePlacement,
  validateRoad,
} from './spacePlanning';
import { createInitialBuildings } from '@/utils/gameLogic';
import type { SectSpaceState } from '@/types/space';

const date = { year: 1, month: 1 };
/** 带开局格局的空间（未铺开局路网）：山门在 (3,7)、中轴 (3,3)-(4,6) 留空、(4,6) 为空地 */
const initialSpace = () => seedSpaceFromBuildings(createInitialSpace(), createInitialBuildings());
/** 空格子：山谷 (4,6) 地块内的 (13,19) 小格（开局格局里 (4,6) 是空地） */
const freeCell = roadCellId('valley', 13, 19);
/** 山门 (3,7) 占地的中心小格：不能摆装饰 */
const gateCell = roadCellId('valley', 10, 22);
/** 中轴神道 (3,4) 地块的中心小格：留白，可铺路也可摆装饰 */
const avenueCell = roadCellId('valley', 10, 13);

function withDecor(type: (typeof DECORATION_DEFS)[number]['id'], cellId: string, space: SectSpaceState = initialSpace()) {
  return placeDecoration(space, { id: `d-${type}`, type, cellId, date });
}

describe('小格装饰：8 种点缀物与占用规则', () => {
  it('8 种装饰齐全、各有名称与花费，编号唯一', () => {
    expect(DECORATION_DEFS).toHaveLength(8);
    expect(new Set(DECORATION_DEFS.map(d => d.id)).size).toBe(8);
    for (const d of DECORATION_DEFS) {
      expect(d.name.length).toBeGreaterThan(0);
      expect(d.cost).toBeGreaterThan(0);
      expect(d.cost).toBeLessThanOrEqual(100);
      expect(decorationById(d.id)).toEqual(d);
    }
  });

  it('校验：非法坐标、越界、未开垦区、建筑占地、已有道路、重复摆放都不允许', () => {
    const space = initialSpace();
    expect(validateDecoration(space, 'not-a-cell')).toContain('位置无效');
    expect(validateDecoration(space, 'valley:r-1,0')).toContain('位置无效');
    expect(validateDecoration(space, roadCellId('valley', 24, 0))).toContain('位置超出宗门地界');
    expect(validateDecoration(space, roadCellId('valley', 0, 24))).toContain('位置超出宗门地界');
    // 未开垦的东市坊没有地块
    expect(validateDecoration(space, roadCellId('east_market', 1, 1))).toContain('这片区域尚未开垦');
    expect(validateDecoration(space, gateCell)).toContain('不能摆在建筑占地上');
    // 同一块地的其余小格可以摆（(3,7) 是山门占地，(4,6) 是空地）
    expect(validateDecoration(space, freeCell)).toEqual([]);
    const paved = placeRoad(space, { roadId: 'r1', plotIds: [roadCellId('valley', 10, 12)], date });
    expect(validateDecoration(paved, roadCellId('valley', 10, 12))).toContain('此处已有道路');
    const decorated = withDecor('stele', freeCell, space);
    expect(validateDecoration(decorated, freeCell)).toContain('此处已有装饰');
  });

  it('摆放与拆除：落格、可查、可拆、不返还', () => {
    const space = withDecor('spirit_pine', freeCell);
    expect(space.decorations).toHaveLength(1);
    expect(decorationAtCell(space, freeCell)?.type).toBe('spirit_pine');
    expect(decorationsOnPlot(space, 'valley:4,6')).toHaveLength(1);
    expect(decorationsOnPlot(space, 'valley:4,5')).toHaveLength(0);
    expect(() => placeDecoration(space, { id: 'd-spirit_pine', type: 'red_maple', cellId: avenueCell, date })).toThrow();
    const removed = removeDecoration(space, space.decorations[0].id);
    expect(removed.decorations).toHaveLength(0);
    expect(decorationAtCell(removed, freeCell)).toBeUndefined();
  });

  it('同一块地可以「中间铺路、两侧栽树」：装饰与道路各占不同小格，互不冲突', () => {
    // 中轴神道 (3,4) 地块内：中线 (10,13) 铺路，左侧 (9,12) 栽灵松、右侧 (11,14) 立石灯
    let space = placeRoad(initialSpace(), { roadId: 'r1', plotIds: [roadCellId('valley', 10, 13)], date });
    space = withDecor('spirit_pine', roadCellId('valley', 9, 12), space);
    space = withDecor('stone_lantern', roadCellId('valley', 11, 14), space);
    expect(space.decorations).toHaveLength(2);
    // 同一小格上想再铺路会被拦住
    expect(validateRoad(space, [roadCellId('valley', 9, 12)])).toContain('此处已有装饰，先移开再铺路');
    // 邻近的其它小格照常能铺
    expect(validateRoad(space, [roadCellId('valley', 9, 13)])).toEqual([]);
    // 有装饰的整块地不能再建楼（建筑要整格），拆掉装饰或换一块空地即可
    expect(validatePlacement(space, 'logistics_hall', ['valley:3,4'])).toContain('occupied');
  });

  it('有装饰的地块不会进自动推荐位', () => {
    // 北岭 (2,1) 空地摆一件假山：推荐位应自动绕开它
    const space = withDecor('rockery', roadCellId('north_ridge', 7, 4), initialSpace());
    expect(decorationAtCell(space, roadCellId('north_ridge', 7, 4))?.type).toBe('rockery');
    for (const option of recommendPlots(space, 'spirit_mine', 3)) {
      expect(option).not.toContain('north_ridge:2,1');
    }
    expect(validatePlacement(space, 'spirit_mine', ['north_ridge:2,1'])).toContain('occupied');
  });

  it('旧存档没有 decorations 字段时读档补空数组，损坏条目被过滤', () => {
    const base = createInitialSpace();
    const { decorations: _decorations, ...legacy } = base;
    expect(normalizeSpaceState(legacy).decorations).toEqual([]);
    const mixed = normalizeSpaceState({
      ...base,
      decorations: [
        { id: 'ok', type: 'bamboo', cellId: roadCellId('valley', 9, 12), placedAt: date },
        { id: 'bad-cell', type: 'bamboo', cellId: 'valley:3,4', placedAt: date },
        null,
        { id: 'no-type', cellId: roadCellId('valley', 9, 13), placedAt: date },
      ],
    });
    expect(mixed.decorations.map(d => d.id)).toEqual(['ok']);
  });

  it('建筑与装饰同格互斥：已有建筑的地块摆不了装饰，有装饰的地块建不了楼', () => {
    let space = placeFacility(createInitialSpace(), { facilityId: 'gate', blueprintId: 'mountain_gate', plotIds: ['valley:0,0'], date });
    expect(validateDecoration(space, roadCellId('valley', 1, 1))).toContain('不能摆在建筑占地上');
    space = withDecor('lotus_pond', roadCellId('valley', 4, 1), space);
    expect(validatePlacement(space, 'logistics_hall', ['valley:1,0'])).toContain('occupied');
    // 拆掉装饰后恢复可建
    expect(validatePlacement(removeDecoration(space, 'd-lotus_pond'), 'logistics_hall', ['valley:1,0'])).toEqual([]);
  });
});
