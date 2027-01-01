import type { BuildingType } from '@/types/building';
import type { SectDistrictId } from '@/domain/sectDistricts';

/**
 * 宗门画位表（阶段 12 · 契约 10「画位属美术」）：
 *
 * 这里只存「建筑画在哪」——纯展示层的美术常量，与 `sectBaseMapLayout.ts` 的片区锚点同族。
 * 建筑在玩法层依然**没有坐标**：store / domain / 存档都不认识这张表，也不允许 import 它
 * （`src/domain/sectLivingMap.test.ts` 有源码守卫）。换底图/调位置只改这张表，不改游戏状态。
 *
 * 坐标口径（对照 public/maps/sect-base.webp，1600×900）：
 * - left：建筑「地基底线中点」的横向百分比（0~100）
 * - top ：地基底线纵向百分比（0~100）——图块下沿贴这条线
 * - width：图块宽度，占底图宽度的百分比（高度按立绘原始比例自动）
 */
export interface BuildingSlot {
  district: SectDistrictId;
  left: number;
  top: number;
  width: number;
}

export const BUILDING_SPRITE_SRC = (type: BuildingType): string => `/maps/buildings/${type}.webp`;
export const EMPTY_PLOT_SRC = '/maps/buildings/plot-empty.webp';

/**
 * 24 座建筑画位（山门迎客 / 文教问道 / 丹器工坊 / 灵植牧养 / 居所生活）。
 * 纵深遮挡由 top 自动推导（越靠下越靠前），见 SectMapPanel 的 zIndex 计算。
 */
export const SECT_BUILDING_SLOTS: Record<BuildingType, BuildingSlot> = {
  // 山门迎客：左下石阶广场（山门）+ 中央石坪内院（招贤馆 / 英灵祠 / 阵堂）
  mountain_gate: { district: 'gate', left: 32.5, top: 95.5, width: 11.5 },
  enshrinement_hall: { district: 'gate', left: 46.5, top: 81.5, width: 8.5 },
  recruit_hall: { district: 'gate', left: 54, top: 79.5, width: 8.5 },
  array_hall: { district: 'gate', left: 50.5, top: 74.5, width: 8 },

  // 文教问道：左中巨大石坪台地（讲经堂 / 藏经阁 / 演武场）+ 登顶石阶（观星台）+ 峰顶圆台（通天塔）
  lecture_hall: { district: 'scholar', left: 28, top: 58.5, width: 13 },
  secret_library: { district: 'scholar', left: 33, top: 52, width: 8.5 },
  training_ground: { district: 'scholar', left: 23, top: 53, width: 9.5 },
  observatory: { district: 'scholar', left: 45.5, top: 33.5, width: 6.5 },
  skyscraper_tower: { district: 'scholar', left: 52, top: 25.5, width: 9 },

  // 丹器工坊：左下山麓炉台区（丹堂 / 炼器堂 / 符堂 / 灵材作坊）+ 左侧山壁（灵矿）
  pill_hall: { district: 'craft', left: 22.5, top: 82, width: 10.5 },
  forge_hall: { district: 'craft', left: 30, top: 79, width: 10.5 },
  talisman_hall: { district: 'craft', left: 18.5, top: 76.5, width: 8 },
  material_workshop: { district: 'craft', left: 34, top: 84, width: 9 },
  spirit_mine: { district: 'craft', left: 11.5, top: 72, width: 9.5 },

  // 灵植牧养：溪畔田垄（灵田 / 药园）+ 栅栏草场（灵兽原）+ 竹林木屋（百草庐）
  spirit_farm: { district: 'nature', left: 75, top: 94, width: 14 },
  herb_garden: { district: 'nature', left: 67, top: 86.5, width: 8.5 },
  spirit_beast_garden: { district: 'nature', left: 84.5, top: 84, width: 11 },
  herb_cottage: { district: 'nature', left: 90.5, top: 89, width: 7 },

  // 居所生活：右中竹林空院台地（三居所 / 杂役堂 / 后勤署）+ 后方山壁（洞府）
  outer_residence: { district: 'living', left: 62, top: 62, width: 11.5 },
  inner_residence: { district: 'living', left: 67.5, top: 57, width: 10 },
  core_residence: { district: 'living', left: 63, top: 52.5, width: 8.5 },
  cave_mansion: { district: 'living', left: 73.5, top: 52, width: 8 },
  servant_hall: { district: 'living', left: 57.5, top: 65, width: 8.5 },
  logistics_hall: { district: 'living', left: 71.5, top: 64, width: 9 },
};
