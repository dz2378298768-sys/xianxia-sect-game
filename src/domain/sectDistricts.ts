import { RESIDENCE_TYPES_WITH_CAVE, type BuildingType } from '@/types/building';

/**
 * 宗门五片区（阶段 11 · 2D 长卷）：纯界面分组，不再有任何坐标/地块/道路/加成含义。
 * 24 座建筑按职责归入五区，地图上只立五枚片区印，点开再展开该区建筑。
 * 新增建筑必须登记进某一区——`sectDistricts.test.ts` 会核对 24 座一个不漏。
 */
export type SectDistrictId = 'gate' | 'scholar' | 'craft' | 'nature' | 'living';

export interface SectDistrict {
  id: SectDistrictId;
  name: string;
  /** 片区的气质说明（地图详情与图鉴用） */
  motto: string;
  buildings: BuildingType[];
}

export const SECT_DISTRICTS: SectDistrict[] = [
  {
    id: 'gate',
    name: '山门迎客',
    motto: '前山门户，迎来送往，护山阵眼与英灵同在',
    buildings: ['mountain_gate', 'recruit_hall', 'enshrinement_hall', 'array_hall'],
  },
  {
    id: 'scholar',
    name: '文教问道',
    motto: '后山高处，讲经藏典，观星演武，问道通天',
    buildings: ['lecture_hall', 'secret_library', 'observatory', 'training_ground', 'skyscraper_tower'],
  },
  {
    id: 'craft',
    name: '丹器工坊',
    motto: '西麓炉烟，炼丹锻器，符阵灵材皆出此处',
    buildings: ['pill_hall', 'forge_hall', 'talisman_hall', 'material_workshop', 'spirit_mine'],
  },
  {
    id: 'nature',
    name: '灵植牧养',
    motto: '溪畔田垄与北岭草庐，灵草灵兽，宗门粮仓',
    buildings: ['spirit_farm', 'herb_garden', 'spirit_beast_garden', 'herb_cottage'],
  },
  {
    id: 'living',
    name: '居所生活',
    motto: '东麓竹海，弟子起居，杂役后勤，烟火所在',
    buildings: [...RESIDENCE_TYPES_WITH_CAVE, 'servant_hall', 'logistics_hall'],
  },
];

export function districtOfBuilding(type: string): SectDistrict | undefined {
  return SECT_DISTRICTS.find(d => (d.buildings as string[]).includes(type));
}
