import type { GameDate } from '@/domain/reform/types';

/**
 * 容量报告：人口、仓储、岗位、设施容量与超标后果。
 * 产出由 buildings 月度结算唯一计算，本文件只保留容量说明。
 */
export interface CapacityReport {
  date: GameDate;
  population: number;
  housingCapacity: number;
  housingOverflow: number;
  storageUsed: number;
  storageCapacity: number;
  laborSupply: number;
  laborDemand: number;
  /** 超标后果与可执行解决路径，供玩家读。 */
  warnings: string[];
}
