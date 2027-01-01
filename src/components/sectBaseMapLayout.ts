import type { SectDistrictId } from '@/domain/sectDistricts';

/**
 * 宗门底图锚点表（阶段 11）：只存「片区印章」在底图上的百分比坐标，
 * 与底图像素解耦——换分辨率/换底图只需改这张表，不改组件。
 * 当前锚点对应 public/maps/sect-base.webp（盆地型构图 16:9）。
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
  { district: 'gate', left: 12, top: 79 },
  { district: 'scholar', left: 47, top: 33 },
  { district: 'craft', left: 21, top: 53 },
  { district: 'nature', left: 76, top: 82 },
  { district: 'living', left: 84, top: 53 },
];

export function anchorOf(district: SectDistrictId): DistrictAnchor {
  return DISTRICT_ANCHORS.find(a => a.district === district) ?? DISTRICT_ANCHORS[0];
}
