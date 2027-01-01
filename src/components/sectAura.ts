import type { SectLevel } from '@/types/game';
import { SectLevelOrder } from '@/types/game';

/**
 * 五重气象（阶段 13）：把宗门等级翻译成画面参数。
 *
 * 五个等级的描述本来就是五幅画（茅屋竹篱 → 青砖灰瓦 → 朱墙碧瓦云雾缭绕 → 金顶玉阶灵光冲天 → 仙宫悬浮紫气东来），
 * 这里只给出「光/雾/色/天象」四个旋钮；画面侧用 CSS 变量 + 开关层消费，**不新增任何图片**。
 *
 * 约束：数值随等级单调不降（测试断言），满档取 1 / 1 / 1。
 */
export interface SectAura {
  /** 灯火强度（0~1，驱动建筑脚下暖光池的亮度） */
  lamps: number;
  /** 雾气浓度（0~1，驱动接气层不透明度） */
  mist: number;
  /** 暖金强度（0~1，驱动光色层的暖调不透明度） */
  warm: number;
  /** 饱和度增益（场景层 filter: saturate） */
  sat: number;
  /** 旗幡：各片区印上方飘起的宗门小旗 */
  flags: boolean;
  /** 飞鸟：晴空掠过的 3 只飞鸟 */
  birds: boolean;
  /** 灵脉灵光：峰顶通天塔的冲天灵光 */
  glow: boolean;
  /** 紫气：东来紫霞 */
  purple: boolean;
}

export const SECT_AURAS: Record<SectLevel, SectAura> = {
  // 草创期 · 茅屋竹篱：素墨薄雾、几乎无灯、饱和度压低
  founding: { lamps: 0.12, mist: 0.42, warm: 0.04, sat: 0.86, flags: false, birds: false, glow: false, purple: false },
  // 小有名气 · 青砖灰瓦：几盏灯亮起，炊烟暖调初现
  known: { lamps: 0.34, mist: 0.44, warm: 0.18, sat: 0.94, flags: false, birds: false, glow: false, purple: false },
  // 声名鹊起 · 朱墙碧瓦云雾缭绕：灯成片、旗幡起、云带鸟掠
  famous: { lamps: 0.58, mist: 0.52, warm: 0.34, sat: 1.02, flags: true, birds: true, glow: false, purple: false },
  // 一方霸主 · 金顶玉阶灵光冲天：灯海全开、灵脉冲天、霞光偏暖
  dominant: { lamps: 0.82, mist: 0.54, warm: 0.5, sat: 1.1, flags: true, birds: true, glow: true, purple: false },
  // 万古长青 · 仙宫悬浮紫气东来：紫霞、云海翻涌、鹤鸟盘旋
  eternal: { lamps: 1, mist: 0.6, warm: 0.62, sat: 1.16, flags: true, birds: true, glow: true, purple: true },
};

export function auraOf(level: SectLevel): SectAura {
  return SECT_AURAS[level] ?? SECT_AURAS.founding;
}

/** 等级在 SectLevelOrder 中的序位（0~4），供测试与画面用。 */
export function auraRank(level: SectLevel): number {
  const i = SectLevelOrder.indexOf(level);
  return i < 0 ? 0 : i;
}
