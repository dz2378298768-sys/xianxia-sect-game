/**
 * 阶段 14 · 气象早晚（天光时辰，纯展示层）：
 *
 * 与阶段 13 的「五重气象」（宗门等级气质）正交——
 *   - `sectAura` 回答「宗门到了什么境界」（灯/雾/暖/旗/鸟/灵光/紫气）；
 *   - `sectTimeOfDay` 回答「此刻天光如何」（晨/昼/暮/夜），只调光、雾与灯火增益，不改任何玩法数值。
 *
 * 四时（春夏秋冬）继续由 month 决定并独立叠色；天光选择存组件本地 state，
 * 自动轮转或玩家点角标切换，**不落库、不进 store、不进存档**（契约 10）。
 */

export type SectTimeOfDay = 'morning' | 'day' | 'dusk' | 'night';
export type TodSelection = 'auto' | SectTimeOfDay;

export interface TimeOfDayVisual {
  id: SectTimeOfDay;
  /** 角标短名 */
  label: string;
  /** 角标印记 */
  glyph: string;
  /** 画卷场景明度（作用于底图 + 立绘 + 小人） */
  sceneBrightness: number;
  /** 与 sectAura.lamps 相乘的灯火增益 */
  lampBoost: number;
  /** 与 sectAura.warm 相乘的暖金增益 */
  warmBoost: number;
  /** 夜间星月开关 */
  celestial: boolean;
}

export const TIME_OF_DAY_ORDER: readonly SectTimeOfDay[] = ['morning', 'day', 'dusk', 'night'];

export const SECT_TIMES_OF_DAY: Record<SectTimeOfDay, TimeOfDayVisual> = {
  morning: { id: 'morning', label: '晨曦', glyph: '晨', sceneBrightness: 1.0, lampBoost: 0.55, warmBoost: 1.15, celestial: false },
  day: { id: 'day', label: '晴昼', glyph: '昼', sceneBrightness: 1.04, lampBoost: 0.35, warmBoost: 0.7, celestial: false },
  dusk: { id: 'dusk', label: '暮霞', glyph: '暮', sceneBrightness: 0.94, lampBoost: 1.2, warmBoost: 1.45, celestial: false },
  night: { id: 'night', label: '夜阑', glyph: '夜', sceneBrightness: 0.78, lampBoost: 2.2, warmBoost: 0.55, celestial: true },
};

/** 天光轮换步长（毫秒）：自动模式下每 24 秒换一档，一轮 96 秒，缓慢如日影移动。 */
export const TOD_AUTO_INTERVAL_MS = 24_000;

export function timeOfDayOf(id: SectTimeOfDay): TimeOfDayVisual {
  return SECT_TIMES_OF_DAY[id] ?? SECT_TIMES_OF_DAY.day;
}

/** 自动轮转：晨 → 昼 → 暮 → 夜 → 晨。 */
export function advanceTimeOfDay(id: SectTimeOfDay): SectTimeOfDay {
  const i = TIME_OF_DAY_ORDER.indexOf(id);
  return TIME_OF_DAY_ORDER[(i + 1) % TIME_OF_DAY_ORDER.length];
}

/** 点角标循环：自动 → 晨 → 昼 → 暮 → 夜 → 自动（手动锁定后仍可点回自动）。 */
export function nextTimeSelection(selection: TodSelection): TodSelection {
  if (selection === 'auto') return 'morning';
  const i = TIME_OF_DAY_ORDER.indexOf(selection);
  return i < 0 || i === TIME_OF_DAY_ORDER.length - 1 ? 'auto' : TIME_OF_DAY_ORDER[i + 1];
}

/** 展示角标文案：自动时标「转」提示正在轮转，手动时标明当前时辰。 */
export function timeOfDayBadge(selection: TodSelection, effective: SectTimeOfDay): string {
  const label = timeOfDayOf(effective).label;
  return selection === 'auto' ? `转 · ${label}` : label;
}
