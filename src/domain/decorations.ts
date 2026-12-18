import type { GameDate } from '@/domain/reform/types';
import type { Decoration, DecorationType, SectSpaceState } from '@/types/space';
import {
  ROAD_SUBDIV,
  decoratedCellSet,
  decoratedPlotIds,
  parseRoadCell,
  roadGridSize,
} from './spacePlanning';

/**
 * 小格装饰：灵松、赤枫、翠竹、花圃、石碑、石灯、假山、莲池。
 * 装饰不产出资源、不参与月结，只占 3×3 细分小格中的 1 小格：
 * 同一块地里可以"中间铺路、两侧栽树"，已有建筑的小格不能摆。
 * 纯函数，不读写 store。
 */

export interface DecorationDef {
  id: DecorationType;
  name: string;
  /** 单件花费（灵石） */
  cost: number;
  description: string;
}

export const DECORATION_DEFS: DecorationDef[] = [
  { id: 'spirit_pine', name: '灵松', cost: 20, description: '苍翠常青的松树，宜列于山门与神道两侧。' },
  { id: 'red_maple', name: '赤枫', cost: 24, description: '霜叶似火，给青绿的山门添一抹暖色。' },
  { id: 'bamboo', name: '翠竹', cost: 18, description: '三五竿修竹，宜植于藏经阁、洞府旁。' },
  { id: 'flower_bed', name: '花圃', cost: 15, description: '一方矮花圃，可沿主道成排点缀。' },
  { id: 'stele', name: '石碑', cost: 40, description: '刻着宗门戒律与沿革的石碑，庄重醒目。' },
  { id: 'stone_lantern', name: '石灯', cost: 30, description: '檐下石灯透出暖光，沿路排开最有气氛。' },
  { id: 'rockery', name: '假山', cost: 55, description: '叠石成峰，可做庭院的视觉中心。' },
  { id: 'lotus_pond', name: '莲池', cost: 70, description: '一汪碧水浮着睡莲，山间灵气自生。' },
];

export function decorationById(id: string): DecorationDef | undefined {
  return DECORATION_DEFS.find(d => d.id === id);
}

export const decorationsOf = (space: SectSpaceState): Decoration[] => space.decorations ?? [];

/** 某小格上的装饰（没有则 undefined）。 */
export function decorationAtCell(space: SectSpaceState, cellId: string): Decoration | undefined {
  return decorationsOf(space).find(d => d.cellId === cellId);
}

/** 装饰是否可摆在某小格：须在本区网格内、不压建筑占地、不压道路、不与其他装饰重叠。 */
export function validateDecoration(space: SectSpaceState, cellId: string): string[] {
  const cell = parseRoadCell(cellId);
  if (!cell) return ['位置无效'];
  const { cols, rows } = roadGridSize();
  if (cell.sx < 0 || cell.sy < 0 || cell.sx >= cols || cell.sy >= rows) return ['位置超出宗门地界'];
  const hostId = `${cell.regionId}:${Math.floor(cell.sx / ROAD_SUBDIV)},${Math.floor(cell.sy / ROAD_SUBDIV)}`;
  const host = space.plots.find(p => p.id === hostId);
  if (!host) return ['这片区域尚未开垦'];
  if (host.occupiedBy) return ['不能摆在建筑占地上'];
  if (space.roads.some(road => road.plotIds.includes(cellId))) return ['此处已有道路'];
  if (decoratedCellSet(space).has(cellId)) return ['此处已有装饰'];
  return [];
}

export function placeDecoration(
  space: SectSpaceState,
  input: { id: string; type: DecorationType; cellId: string; date: GameDate },
): SectSpaceState {
  if (!input.id || decorationsOf(space).some(d => d.id === input.id)) throw new Error('装饰编号无效或已存在');
  const issues = validateDecoration(space, input.cellId);
  if (issues.length) throw new Error(`摆放失败：${issues.join('、')}`);
  const decoration: Decoration = {
    id: input.id,
    type: input.type,
    cellId: input.cellId,
    placedAt: { ...input.date },
  };
  return { ...space, decorations: [...decorationsOf(space), decoration] };
}

/** 拆除装饰：不返还灵石。 */
export function removeDecoration(space: SectSpaceState, decorationId: string): SectSpaceState {
  return { ...space, decorations: decorationsOf(space).filter(d => d.id !== decorationId) };
}

/** 某块地内已摆的装饰（焦点面板展示用）。 */
export function decorationsOnPlot(space: SectSpaceState, plotId: string): Decoration[] {
  return decorationsOf(space).filter(d => {
    const c = parseRoadCell(d.cellId);
    return !!c && `${c.regionId}:${Math.floor(c.sx / ROAD_SUBDIV)},${Math.floor(c.sy / ROAD_SUBDIV)}` === plotId;
  });
}

/** 某区域内已摆的装饰（场景渲染用）。 */
export function decorationsInRegion(space: SectSpaceState, regionId: string): Decoration[] {
  return decorationsOf(space).filter(d => parseRoadCell(d.cellId)?.regionId === regionId);
}

/** 某地块是否已有装饰（建筑校验用）。 */
export function plotHasDecoration(space: SectSpaceState, plotId: string): boolean {
  return decoratedPlotIds(space).has(plotId);
}
