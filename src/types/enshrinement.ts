import type { Disciple, DiscipleStatus, Realm, SectIdentity } from '@/types/disciple';

/** 已故弟子记录：用作英灵祠的供奉候选 */
export interface FallenDisciple {
  /** 原弟子 id（同一弟子只记录一次） */
  id: string;
  name: string;
  /** 生前待遇阶位 */
  status: DiscipleStatus;
  /** 终结身份：寿终记为 deceased，离宗记为 departed（身份权威层） */
  identity?: SectIdentity;
  /** 生前境界 */
  realm: Realm;
  /** 寿终时贡献点 */
  contribution: number;
  lifetimeWorkMerit?: number;
  /** 享年 */
  age: number;
  avatarSeed: Disciple['avatarSeed'];
  heirName?: string;
  milestones?: Disciple['milestones'];
  deathYear: number;
  deathMonth: number;
  /** 是否已供奉入祠 */
  enshrined: boolean;
}
