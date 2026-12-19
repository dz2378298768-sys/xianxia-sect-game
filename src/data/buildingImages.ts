// 建筑类型 → 生成的水墨建筑图片路径
// 注意：路径必须经过 assetUrl 处理，否则 file:// 下会被解析到磁盘根导致裂图。
import { assetUrl } from '@/utils/assetUrl';

const RAW_BUILDING_IMAGE_MAP: Record<string, string> = {
  mountain_gate: '/buildings/mountain-gate.jpg',
  lecture_hall: '/buildings/lecture-hall.jpg',
  servant_hall: '/buildings/servant-hall.jpg',
  secret_library: '/buildings/secret-library.jpg',
  outer_residence: '/buildings/outer-residence.jpg',
  inner_residence: '/buildings/inner-residence.jpg',
  core_residence: '/buildings/core-residence.jpg',
  pill_hall: '/buildings/pill-hall.jpg',
  forge_hall: '/buildings/sutra-hall.jpg',
  talisman_hall: '/buildings/artifact-hall.jpg',
  array_hall: '/buildings/array-hall.jpg',
  spirit_beast_garden: '/buildings/spirit-beast-garden.jpg',
  cave_mansion: '/buildings/cave-mansion.jpg',
  skyscraper_tower: '/buildings/skyscraper-tower.jpg',
  training_ground: '/buildings/training-ground.jpg',
  enshrinement_hall: '/buildings/enshrinement-hall.jpg',
  // 开局四类基建 + 灵矿：补齐配图，避免沙盘/清单里光秃秃
  spirit_farm: '/buildings/spirit-farm.jpg',
  spirit_mine: '/buildings/spirit-mine.jpg',
  herb_garden: '/buildings/herb-garden.jpg',
  material_workshop: '/buildings/material-workshop.jpg',
  logistics_hall: '/buildings/logistics-hall.jpg',
  // 第三阶段：三座机制型建筑（观星台 / 百草庐 / 招贤馆）
  observatory: '/buildings/observatory.jpg',
  herb_cottage: '/buildings/herb-cottage.jpg',
  recruit_hall: '/buildings/recruit-hall.jpg',
};

export const BUILDING_IMAGE_MAP: Record<string, string> = Object.fromEntries(
  Object.entries(RAW_BUILDING_IMAGE_MAP).map(([key, raw]) => [key, assetUrl(raw)]),
);

export function getBuildingImage(type: string): string | undefined {
  return BUILDING_IMAGE_MAP[type];
}
