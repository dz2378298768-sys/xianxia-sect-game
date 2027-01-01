import type { BuildingType } from '@/types/building';
import type { SectDistrictId } from '@/domain/sectDistricts';

/**
 * 宗门画位表与三档立绘选择器（阶段 12 · 契约 10「画位属美术」 / M1 美术校准）：
 *
 * 这里只存「建筑画在哪、长什么样」——纯展示层的美术常量，与 `sectBaseMapLayout.ts` 的片区锚点同族。
 * 建筑在玩法层依然**没有坐标**：store / domain / 存档都不认识这张表，也不允许 import 它
 * （`src/domain/sectLivingMap.test.ts` 有源码守卫）。换底图/调位置只改这张表，不改游戏状态。
 *
 * 坐标口径（对照 public/maps/sect-base.webp，1600×900，与 docs/SECT_BUILDING_DESIGN.md §5.3 一致）：
 * - left：立绘「地基基座重心」的横向百分比（0~100，已按底部基座带加权重心标准化，非外接框几何中心）
 * - top ：立绘「接地线」的纵向百分比（0~100）——画布底边经 translate(-50%, -100%) 贴在这条线
 * - width：图块宽度占底图宽度的百分比（高度按立绘画布比例自动；不再叠乘等级 --grow，大小变化交给三档立绘）
 *
 * 落位三铁律（docs/SECT_BUILDING_DESIGN.md §5.1）：
 * 1. 底座透视椭圆落在原生台坪内场、16 周界点不踩路/阶/栏杆地脚/河道/田垄禁区；
 * 2. 高建筑往后放（小 top）、矮场院往前放（大 top），两两 alpha 遮挡率 < 22%；
 * 3. 灵田/药园/灵兽原走「原生地皮 + 田畔/草坡小景」，不铺假稻田不盖假草皮。
 */

export interface BuildingSlot {
  district: SectDistrictId;
  left: number;
  top: number;
  width: number;
}

export type BuildingSpriteTier = 1 | 2 | 3;

export const BUILDING_SPRITE_SRC = (type: BuildingType, tier: BuildingSpriteTier = 1): string =>
  tier === 1 ? `/maps/buildings/${type}.webp` : `/maps/buildings/${type}_t${tier}.webp`;
export const EMPTY_PLOT_SRC = '/maps/buildings/plot-empty.webp';

/**
 * 三档立绘分档规则（docs/SECT_BUILDING_DESIGN.md §4.1）：
 * - maxLevel === 1（通天塔）：恒 1 档；
 * - maxLevel > 10（居所 maxLevel=999 无硬顶）：Lv1–3 为 T1，Lv4–7 为 T2，Lv8+ 为 T3；
 * - 其余（3 ≤ maxLevel ≤ 10）：min(3, max(1, ceil(level / maxLevel * 3)))。
 */
export function buildingSpriteTier(maxLevel: number, level: number): BuildingSpriteTier {
  if (maxLevel <= 1) return 1;
  const lv = Math.max(1, Math.floor(Number.isFinite(level) ? level : 1));
  if (maxLevel > 10) return lv <= 3 ? 1 : lv <= 7 ? 2 : 3;
  return Math.min(3, Math.max(1, Math.ceil((lv / maxLevel) * 3))) as BuildingSpriteTier;
}

/**
 * 已备齐 T1/T2/T3 同画布立绘资产、可在游戏内按等级换档的建筑集合（M2 量产完成）。
 * 除通天塔（maxLevel=1，恒 T1）外，全宗 23 座可升级建筑均已入集合；
 * 同族三档严格共用像素画布与接地锚点，升级只换建筑本体细节。
 */
export const BUILDING_TIER_READY: ReadonlySet<BuildingType> = new Set<BuildingType>([
  'mountain_gate', 'recruit_hall', 'enshrinement_hall', 'array_hall',
  'lecture_hall', 'secret_library', 'observatory', 'training_ground',
  'pill_hall', 'forge_hall', 'talisman_hall', 'material_workshop', 'spirit_mine',
  'spirit_farm', 'herb_garden', 'spirit_beast_garden', 'herb_cottage',
  'inner_residence', 'core_residence', 'outer_residence', 'cave_mansion',
  'servant_hall', 'logistics_hall',
]);

/** 运行期选图唯一入口：23 座按等级换三档，通天塔恒走 T1（不指向不存在的 _t2/_t3 文件）。 */
export function resolveBuildingSpriteSrc(type: BuildingType, level: number, maxLevel: number): string {
  if (!BUILDING_TIER_READY.has(type)) return BUILDING_SPRITE_SRC(type, 1);
  return BUILDING_SPRITE_SRC(type, buildingSpriteTier(maxLevel, level));
}

/**
 * 24 座终版画位（M1 校准版，docs/SECT_BUILDING_DESIGN.md §5.3）。
 * 纵深遮挡由 top 自动推导（越靠下越靠前），见 SectMapPanel 的 zIndex 计算。
 */
export const SECT_BUILDING_SLOTS: Record<BuildingType, BuildingSlot> = {
  // 山门迎客：中央大广场主位（山门居中靠后）+ 左后阵坛、左前英灵祠、右前招贤馆拱卫
  mountain_gate: { district: 'gate', left: 49.8, top: 72.4, width: 8.4 },
  recruit_hall: { district: 'gate', left: 53.8, top: 74.2, width: 6 },
  enshrinement_hall: { district: 'gate', left: 45.2, top: 78.4, width: 6 },
  array_hall: { district: 'gate', left: 44, top: 71.8, width: 4.8 },

  // 文教问道：左大台坪（讲经堂 / 藏经阁）+ 登山道转角石台（观星台）+ 台下圆草石台（演武场）+ 峰顶圆台（通天塔）
  lecture_hall: { district: 'scholar', left: 26.07, top: 50.57, width: 7.6 },
  secret_library: { district: 'scholar', left: 31.21, top: 49.26, width: 5.7 },
  observatory: { district: 'scholar', left: 37.83, top: 40.21, width: 4.4 },
  training_ground: { district: 'scholar', left: 32.8, top: 61.26, width: 6.5 },
  skyscraper_tower: { district: 'scholar', left: 52.49, top: 22.3, width: 8.7 },

  // 丹器工坊：左下山麓炉台夯土坪（丹 / 器 / 符 / 灵材）+ 左侧山岩壁根（灵矿）
  pill_hall: { district: 'craft', left: 22.21, top: 75.83, width: 7 },
  forge_hall: { district: 'craft', left: 20.69, top: 82.83, width: 5.7 },
  talisman_hall: { district: 'craft', left: 14.07, top: 75.8, width: 5.6 },
  material_workshop: { district: 'craft', left: 29.04, top: 81.91, width: 6.1 },
  spirit_mine: { district: 'craft', left: 9.21, top: 77.21, width: 6.8 },

  // 灵植牧养：原生稻田田头土坪（灵田小景）+ 溪左岸草坡小景（灵兽 / 药圃）+ 竹林木屋（百草庐）
  spirit_farm: { district: 'nature', left: 76.11, top: 84.89, width: 7 },
  herb_garden: { district: 'nature', left: 65.49, top: 76.37, width: 5.4 },
  spirit_beast_garden: { district: 'nature', left: 70, top: 72.4, width: 4.6 },
  herb_cottage: { district: 'nature', left: 91.17, top: 72.17, width: 5.9 },

  // 居所生活：右中院台 R1 / 右后小院 R2（三居所）+ 古松右崖石根（洞府）+ R1 下外院坡地（杂役 / 后勤）
  outer_residence: { district: 'living', left: 62.57, top: 60.71, width: 6 },
  inner_residence: { district: 'living', left: 66.34, top: 59.26, width: 5.8 },
  core_residence: { district: 'living', left: 69.14, top: 53.11, width: 5.4 },
  cave_mansion: { district: 'living', left: 88.4, top: 61.66, width: 5.7 },
  servant_hall: { district: 'living', left: 60.93, top: 67.5, width: 5.3 },
  logistics_hall: { district: 'living', left: 66.77, top: 67.34, width: 5.3 },
};
