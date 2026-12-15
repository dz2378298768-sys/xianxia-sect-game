import type { BuildingType } from '@/types/building';
import type { GameDate } from '@/domain/reform/types';

export type OrderStatus = 'offered' | 'active' | 'completed' | 'expired' | 'cancelled';

export interface OrderMaterials {
  herbs?: number;
  iron?: number;
  paper?: number;
}

export interface ProductionOrder {
  id: string;
  title: string;
  description: string;
  buildingType: BuildingType;
  requiredUnits: number;
  progress: number;
  materials: OrderMaterials;
  rewardSpiritStones: number;
  rewardReputation: number;
  offeredAt: GameDate;
  deadline: GameDate;
  status: OrderStatus;
  buildingId?: string;
  acceptedAt?: GameDate;
  resolvedAt?: GameDate;
  failureReason?: string;
}
