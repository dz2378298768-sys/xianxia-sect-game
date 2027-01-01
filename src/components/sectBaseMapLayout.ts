import type { SectDistrictId } from '@/domain/sectDistricts';

/**
 * 宗门底图锚点表（阶段 11 建立 / 阶段 12 适配底图 2.0「云台版」）：只存「片区印章」在底图上的百分比坐标，
 * 与底图像素解耦——换分辨率/换底图只需改这张表（与 sectBuildingSlots.ts 的画位表同宗），不改组件。
 * 当前锚点对应 public/maps/sect-base.webp（1600×900，16:9）。
 */
export interface DistrictAnchor {
  district: SectDistrictId;
  /** 印章中心在底图上的横向百分比（0~100） */
  left: number;
  /** 纵向百分比（0~100） */
  top: number;
}

export const SECT_BASE_MAP_SRC = '/maps/sect-base.webp';

export const DISTRICT_ANCHORS: DistrictAnchor[] = [
  { district: 'gate', left: 43, top: 89.5 },
  { district: 'scholar', left: 40.5, top: 49 },
  { district: 'craft', left: 25.5, top: 88 },
  { district: 'nature', left: 77, top: 79.5 },
  { district: 'living', left: 68.5, top: 69 },
];

export function anchorOf(district: SectDistrictId): DistrictAnchor {
  return DISTRICT_ANCHORS.find(a => a.district === district) ?? DISTRICT_ANCHORS[0];
}
