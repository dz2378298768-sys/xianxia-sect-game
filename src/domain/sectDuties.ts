import type { Realm, RealmStage } from '@/types/disciple';
import { getStageBreakthroughRequired } from '@/utils/gameLogic';
import type { PanelType } from '@/store/uiStore';

export type SectDutyKind = 'risk' | 'opportunity' | 'disciple';

export interface SectDuty {
  id: string;
  kind: SectDutyKind;
  priority: number;
  title: string;
  reason: string;
  actionLabel?: string;
  target?: { panel: PanelType; discipleId?: string; destination?: 'economy' | 'promotion' | 'exploration' };
}

export interface SectDutyDisciple {
  id: string;
  name: string;
  realmProgress: number;
  realm: Realm;
  realmStage: RealmStage;
  satisfaction: number;
  age: number;
  maxAge: number;
  assignedBuilding: string | null;
  managingBuilding: string | null;
}

export interface SectDutyState {
  spiritStones: number;
  disciples: SectDutyDisciple[];
  buildings: { id: string; type?: string; status: string; assignedDisciples: string[] }[];
  pendingEncounters: unknown[];
  otherSects?: { id: string; name: string; diplomaticStatus: string; favorability: number }[];
  canPromote: boolean;
  nextLevelName?: string;
  lastNetIncome: number | null;
}

/**
 * 从权威状态推导当下最值得处理的三件事。只生成建议，不产生任何副作用。
 */
export function getSectDuties(state: SectDutyState): SectDuty[] {
  const duties: SectDuty[] = [];

  if (state.spiritStones < 0 || (state.lastNetIncome !== null && state.lastNetIncome < 0 && state.spiritStones < 100)) {
    duties.push({
      id: 'risk-spirit-stones',
      kind: 'risk',
      priority: 100,
      title: '灵石正在告急',
      reason: state.spiritStones < 0 ? '宗门已经入不敷出，继续推进可能触发停摆。' : '按当前月净收益，灵石储备很快会见底。',
      actionLabel: '查看经济',
      target: { panel: 'affairs', destination: 'economy' },
    });
  }

  const lowSatisfaction = state.disciples.find(d => d.satisfaction < 40);
  if (lowSatisfaction) {
    duties.push({
      id: `risk-satisfaction-${lowSatisfaction.id}`,
      kind: 'risk',
      priority: 90,
      title: `${lowSatisfaction.name} 心境不稳`,
      reason: `满意度仅 ${Math.floor(lowSatisfaction.satisfaction)}，继续忽视可能影响修炼与留宗。`,
      actionLabel: '查看弟子',
      target: { panel: 'disciples', discipleId: lowSatisfaction.id },
    });
  }

  const agingDisciple = state.disciples
    .filter(d => d.maxAge > 0 && d.maxAge - d.age <= 3)
    .sort((a, b) => (a.maxAge - a.age) - (b.maxAge - b.age))[0];
  if (agingDisciple) {
    duties.push({
      id: `disciple-lifespan-${agingDisciple.id}`,
      kind: 'disciple',
      priority: 85,
      title: `${agingDisciple.name} 寿元将尽`,
      reason: `预计剩余寿元不足三年，适合安排传承、交接或最后一次重要行动。`,
      actionLabel: '查看弟子',
      target: { panel: 'disciples', discipleId: agingDisciple.id },
    });
  }

  const nearBreakthrough = state.disciples
    .filter(d => d.realm !== 'spirit' || d.realmStage !== 'late')
    .map(d => ({ ...d, percent: Math.min(100, 100 * d.realmProgress / getStageBreakthroughRequired(d.realm, d.realmStage)) }))
    .filter(d => d.percent >= 85)
    .sort((a, b) => b.percent - a.percent)[0];
  if (nearBreakthrough) {
    duties.push({
      id: `disciple-breakthrough-${nearBreakthrough.id}`,
      kind: 'disciple',
      priority: 80,
      title: `${nearBreakthrough.name} 接近突破`,
      reason: `当前境界进度 ${Math.floor(nearBreakthrough.percent)}%，可以检查修炼岗位、功法与风险。`,
      actionLabel: '查看弟子',
      target: { panel: 'disciples', discipleId: nearBreakthrough.id },
    });
  }

  const strainedAlly = state.otherSects?.find(s => s.diplomaticStatus === 'ally' && s.favorability < 35);
  if (strainedAlly) {
    duties.push({
      id: `diplomacy-strained-${strainedAlly.id}`,
      kind: 'risk',
      priority: 70,
      title: `${strainedAlly.name} 的盟约正在松动`,
      reason: `当前好感仅 ${Math.floor(strainedAlly.favorability)}，继续忽视可能失去同盟支援。`,
      actionLabel: '查看外交',
      target: { panel: 'world' },
    });
  }

  if (state.pendingEncounters.length > 0) {
    duties.push({
      id: 'opportunity-exploration-encounter',
      kind: 'opportunity',
      priority: 95,
      title: '探索遭遇等待决断',
      reason: '探索队伍已经带回现场选择，继续推进时间前应先处理它。',
      actionLabel: '前往探索',
      target: { panel: 'world', destination: 'exploration' },
    });
  }

  if (state.canPromote && state.nextLevelName) {
    duties.push({
      id: 'opportunity-sect-promotion',
      kind: 'opportunity',
      priority: 75,
      title: `宗门晋升条件已达成`,
      reason: `晋升后将进入「${state.nextLevelName}」，解锁新的建筑与宗门行动。`,
      actionLabel: '查看宗务',
      target: { panel: 'affairs', destination: 'promotion' },
    });
  }

  const idleBuilding = state.disciples.some(d => d.age >= 18 && !d.assignedBuilding && !d.managingBuilding) && state.buildings.find(b => b.type === 'servant_hall' && b.status === 'active' && b.assignedDisciples.length === 0);
  if (idleBuilding) {
    duties.push({
      id: `opportunity-idle-building-${idleBuilding.id}`,
      kind: 'opportunity',
      priority: 60,
      title: '杂役堂可安排人手',
      reason: '有成年弟子尚未任职，可安排到空置的杂役堂做工，积累贡献。',
      actionLabel: '前往分配',
      target: { panel: 'buildings' },
    });
  }

  return duties.sort((a, b) => b.priority - a.priority).slice(0, 3);
}
