import { ScrollText } from 'lucide-react';
import type { Building } from '@/types/building';
import { RESIDENCE_TYPES_WITH_CAVE } from '@/types/building';
import { BUILDING_CONTRIBUTION_BONUS } from '@/domain/balance';
import { getEnshrinementCapacity } from '@/domain/enshrinement';
import { PillTypeNames } from '@/types/pill';
import { ArtifactTypeNames } from '@/types/artifact';
import { TalismanTypeNames } from '@/types/talisman';
import { getResidenceCapacityByLevel, getResidenceCultivationBonus, getTrainingGroundCapacityByLevel, LECTURE_HALL_BONUS_BY_LEVEL, TRAINING_GROUND_LEVEL_TABLE } from '@/utils/gameLogic';

import { buildingCapacity, buildingConfig } from '@/domain/buildingLookup';
// 建筑月度产出的展示字段（与 calculateBuildingOutput 的返回结构对齐）
export interface EconomyOutputView {
  spiritStones: number;
  herbs: number;
  iron: number;
  paper: number;
  reputation: number;
  pills: number;
  artifacts: number;
  talismans: number;
  beasts: number;
}

interface BuildingEconomyCardProps {
  building: Building;
  output: EconomyOutputView;
  maintenance: number;
  upgradeCost: { spiritStones: number; reputation?: number } | null;
  /** 建筑变故/天灾的临时产出倍率（1 = 不受影响），用于解释展示数值为何被折算 */
  effectMultiplier?: number;
}

type Tone = 'red' | 'green' | 'orange' | 'blue';

const PURPOSE_BY_TYPE: Record<string, string> = {
  mountain_gate: '防御与声望中枢', lecture_hall: '提升听讲弟子修炼速度', servant_hall: '基础灵石产出与杂役岗位',
  spirit_farm: '生产灵草', spirit_mine: '开采玄铁', secret_library: '学习功法、战技与推演',
  pill_hall: '炼制丹药，供突破、延寿或出售', forge_hall: '炼制法器，供装备或出售', talisman_hall: '制作符箓，供战斗或出售',
  array_hall: '提升全宗防御', spirit_beast_garden: '饲养灵兽，辅助战斗与陪伴', skyscraper_tower: '高战力弟子飞升试炼',
  training_ground: '消耗贡献培养战力', outer_residence: '外门弟子居住与修炼', inner_residence: '内门弟子居住与修炼',
  core_residence: '核心弟子居住与修炼', cave_mansion: '长老居所与夺府挑战', enshrinement_hall: '供奉英灵并获得全宗加成',
  herb_garden: '专门生产灵草，供炼丹使用', material_workshop: '生产玄铁与灵纸，供炼器、制符使用', logistics_hall: '后勤调度与余料变卖',
};

// 子卡片用不透明深色边框 + 深墨标题：暖纸底上 20% 透明边框和浅彩标题几乎看不见，
// 玩家反馈"没框子、看不清"，这里统一加深到可读档位，同时保留红/绿/橙/蓝的语义色相。
const TONE_STYLES: Record<Tone, { border: string; bg: string; title: string; dot: string; card: string }> = {
  red: {
    border: 'border-[#A83B2B]/45',
    bg: 'bg-[#A83B2B]/[0.08]',
    title: 'text-[#A83B2B]',
    dot: 'bg-[#A83B2B]',
    card: 'economy-subcard economy-subcard-red',
  },
  green: {
    border: 'border-[#3F6049]/50',
    bg: 'bg-[#4A7A6B]/[0.12]',
    title: 'text-[#3F6049]',
    dot: 'bg-[#4A7A6B]',
    card: 'economy-subcard economy-subcard-green',
  },
  orange: {
    border: 'border-[#8A6A2A]/50',
    bg: 'bg-[#B8913E]/[0.12]',
    title: 'text-[#8A6A2A]',
    dot: 'bg-[#B8913E]',
    card: 'economy-subcard economy-subcard-orange',
  },
  blue: {
    border: 'border-[#3B6FA0]/50',
    bg: 'bg-[#3B6FA0]/[0.10]',
    title: 'text-[#3B6FA0]',
    dot: 'bg-[#3B6FA0]',
    card: 'economy-subcard economy-subcard-blue',
  },
};

const RESIDENCE_TYPES = RESIDENCE_TYPES_WITH_CAVE;

function Section({ title, tone, rows }: { title: string; tone: Tone; rows: string[] }) {
  const style = TONE_STYLES[tone];
  return (
    <div className={`economy-subcard rounded-xl border ${style.border} ${style.bg} ${style.card} px-2.5 py-2 min-w-0`}>
      <div className={`flex items-center gap-1.5 mb-1 ${style.title}`}>
        <span className={`w-1.5 h-1.5 rounded-full ${style.dot}`} />
        <span className="text-[11px] font-display tracking-wide font-semibold">{title}</span>
      </div>
      <div className="space-y-0.5">
        {rows.length === 0 ? (
          <div className="text-[11px] economy-subcard-empty">—</div>
        ) : (
          rows.map((row, i) => (
            <div key={i} className="text-[11px] leading-snug economy-subcard-row break-words">
              {row}
            </div>
          ))
        )}
      </div>
    </div>
  );
}

/**
 * 统一建筑数值模板（手机端 2×2）
 * 固定四块：建筑消耗 / 建筑产出 / 弟子消耗 / 弟子获得
 * 所有数值均从当前建筑等级、配置与运行时产出推导，避免各堂口各写一套。
 */
export function BuildingEconomyCard({ building, output, maintenance, upgradeCost, effectMultiplier = 1 }: BuildingEconomyCardProps) {
  const level = building.level;
  const isActive = building.status === 'active';
  const bonus = BUILDING_CONTRIBUTION_BONUS[building.type] ?? 0;
  const training = TRAINING_GROUND_LEVEL_TABLE[Math.min(level, 3)] || TRAINING_GROUND_LEVEL_TABLE[1];
  const lectureBonus = LECTURE_HALL_BONUS_BY_LEVEL[Math.min(level, 3)] || 20;

  // ===== 建筑消耗 =====
  const costRows: string[] = [];
  // 升级后容量：等级只提升在岗容量，不乘算产出，需明确告知玩家升级到底买到什么
  const nextCapacity = (() => {
    if (level >= buildingConfig(building).maxLevel) return buildingCapacity(building);
    // 英灵祠的升级收益是「供奉位」而不是在岗容量，单独展示，这里不参与通用容量行
    if (building.type === 'enshrinement_hall') return buildingCapacity(building);
    if (RESIDENCE_TYPES.includes(building.type)) {
      return getResidenceCapacityByLevel(building.type, level + 1);
    }
    if (building.type === 'training_ground') return getTrainingGroundCapacityByLevel(level + 1);
    if (buildingCapacity(building) > 0) return buildingCapacity(building) + 10;
    return buildingCapacity(building);
  })();
  if (isActive) {
    if (maintenance > 0) costRows.push(`维护 ${maintenance} 灵石/月`);
    if (upgradeCost) {
      const reputation = upgradeCost.reputation ? ` + ${upgradeCost.reputation} 声望` : '';
      costRows.push(`升级 ${upgradeCost.spiritStones} 灵石${reputation}`);
      if (nextCapacity > buildingCapacity(building)) {
        costRows.push(`容量 ${buildingCapacity(building)} → ${nextCapacity} 人`);
      }
      if (building.type === 'enshrinement_hall') {
        costRows.push(`供奉位 ${getEnshrinementCapacity(level)} → ${getEnshrinementCapacity(level + 1)}`);
      }
    } else if (level >= buildingConfig(building).maxLevel) {
      costRows.push('已达最高等级');
    }
  } else {
    costRows.push('已关闭：暂停维护');
    costRows.push('重新开启后恢复');
  }

  // ===== 建筑产出 =====
  const outputRows: string[] = [];
  const pushOutput = (label: string, value: number) => {
    if (value > 0) outputRows.push(`${label} +${value}/月`);
  };
  if (isActive) {
    pushOutput('灵石', output.spiritStones);
    pushOutput('灵草', output.herbs);
    pushOutput('玄铁', output.iron);
    pushOutput('灵纸', output.paper);
    pushOutput('声望', output.reputation);
    pushOutput('丹药', output.pills);
    pushOutput('法器', output.artifacts);
    pushOutput('符箓', output.talismans);
    pushOutput('灵兽', output.beasts);

    if (building.type === 'mountain_gate') outputRows.push(`满员防御 +${level * 5}%`);
    if (building.type === 'array_hall') outputRows.push(`全宗防御 +${10 + (level - 1) * 5}%`);
    if (building.type === 'enshrinement_hall') outputRows.push('英灵庇佑：声望 / 修炼');

    // 生产堂的成品由「生产目标」决定，不在 baseOutput 里，需单独展示，否则玩家只看到代工灵石
    if (building.type === 'pill_hall' || building.type === 'forge_hall' || building.type === 'talisman_hall') {
      const labels = (building.productionTargets || [])
        .map(t => {
          if (t.pillType) return PillTypeNames[t.pillType as keyof typeof PillTypeNames];
          if (t.artifactType) return ArtifactTypeNames[t.artifactType as keyof typeof ArtifactTypeNames];
          if (t.talismanType) return TalismanTypeNames[t.talismanType as keyof typeof TalismanTypeNames];
          return null;
        })
        .filter((v): v is string => !!v);
      outputRows.push(labels.length > 0 ? `成品：${labels.join('、')}` : '成品：未设置生产目标');
    }
    if (building.type === 'training_ground' && outputRows.length === 0) outputRows.push('无资源产出（培养战力）');
    if (RESIDENCE_TYPES.includes(building.type) && outputRows.length === 0) outputRows.push('无资源产出（提升修炼）');
  } else {
    outputRows.push('建筑关闭，本月无产出');
  }
  if (isActive && effectMultiplier !== 1) {
    outputRows.unshift(`宗门变故：本月产出 ×${effectMultiplier}`);
  }
  if (outputRows.length === 0) outputRows.push('无资源产出');

  // ===== 弟子消耗 =====
  const discipleCostRows: string[] = [];
  switch (building.type) {
    case 'lecture_hall':
      // 讲经堂只扣固定的听讲费，弟子本身仍按身份获得贡献（净额通常为正）
      discipleCostRows.push(`听讲 -${Math.abs(bonus)} 贡献/月（身份贡献另计）`);
      break;
    case 'training_ground':
      discipleCostRows.push(`演武 -${training.cost} 贡献/月`);
      break;
    case 'pill_hall':
      discipleCostRows.push('炼丹：灵草 + 贡献');
      break;
    case 'forge_hall':
      discipleCostRows.push('炼器：玄铁 + 贡献');
      break;
    case 'talisman_hall':
      discipleCostRows.push('制符：灵纸 + 贡献');
      break;
    case 'spirit_beast_garden':
      discipleCostRows.push('灵兽饲料 2 灵草/只/月');
      break;
    case 'secret_library':
      discipleCostRows.push('学书 100~2000 贡献');
      break;
    case 'cave_mansion':
      discipleCostRows.push('入住 / 夺府 1000 贡献');
      break;
    default:
      break;
  }

  // ===== 弟子获得 =====
  const discipleGainRows: string[] = [];
  if (bonus > 0) discipleGainRows.push(`+${bonus} 贡献/月`);
  switch (building.type) {
    case 'mountain_gate':
      discipleGainRows.push('驻守，满员享防御加成');
      break;
    case 'lecture_hall':
      discipleGainRows.push(`修炼 +${lectureBonus}%（讲师可再提升）`);
      break;
    case 'servant_hall':
      discipleGainRows.push('灵韵越高，贡献与材料越多');
      break;
    case 'secret_library':
      discipleGainRows.push('功法 / 战技；金丹推演 +贡献');
      break;
    case 'pill_hall':
      discipleGainRows.push('丹药（突破 / 延寿）');
      break;
    case 'forge_hall':
      discipleGainRows.push('法器（装备 / 出售）');
      break;
    case 'talisman_hall':
      discipleGainRows.push('符箓（战斗 / 出售）');
      break;
    case 'array_hall':
      discipleGainRows.push('布阵，享全宗防御加成');
      break;
    case 'spirit_beast_garden':
      discipleGainRows.push('灵兽（战斗 / 陪伴）');
      break;
    case 'training_ground':
      discipleGainRows.push(`+${training.gain} 战力经验/月（100 = +5% 战力）`);
      break;
    case 'outer_residence':
    case 'inner_residence':
    case 'core_residence':
    case 'cave_mansion':
      discipleGainRows.push(`修炼 +${getResidenceCultivationBonus(building.type, level)}%`);
      break;
    case 'enshrinement_hall':
      discipleGainRows.push('全宗修炼 +1%~3% / 英灵');
      break;
    case 'skyscraper_tower':
      discipleGainRows.push('飞升资格');
      break;
    default:
      break;
  }

  // 关闭的建筑没有任何弟子效果：讲学加成、灵兽喂养、演武场经验都已停，
  // 不能继续罗列弟子消耗，否则玩家会以为「关了还在扣贡献」。
  if (!isActive) {
    discipleCostRows.length = 0;
    discipleGainRows.length = 0;
    discipleGainRows.push('建筑关闭，弟子停止工作');
  }

  return (
    <div className="rounded-2xl border border-sect-gold/20 bg-gradient-to-b from-sect-ink-light/35 to-sect-ink/20 overflow-hidden">
      <div className="px-3 py-2 border-b border-sect-gold/15 bg-gradient-to-r from-sect-gold/10 to-transparent">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <ScrollText size={13} className="text-sect-gold shrink-0" />
            <span className="font-display text-[11px] text-sect-gold tracking-wide">建物作用</span>
          </div>
          <span className="text-[9px] text-sect-jade/70 whitespace-nowrap">{level}/{buildingConfig(building).maxLevel} 级 · {RESIDENCE_TYPES_WITH_CAVE.includes(building.type) ? '入住' : '在岗'} {building.assignedDisciples.length}/{buildingCapacity(building)}</span>
        </div>
        <p className="mt-1 text-[11px] leading-relaxed text-sect-jade/90">{PURPOSE_BY_TYPE[building.type] ?? '宗门设施'}</p>
      </div>

      <div className="grid grid-cols-2 gap-2 p-2.5">
        <Section title="建筑消耗" tone="red" rows={costRows} />
        <Section title="建筑产出" tone="green" rows={outputRows} />
        <Section title="弟子消耗" tone="orange" rows={discipleCostRows} />
        <Section title="弟子获得" tone="blue" rows={discipleGainRows} />
      </div>
    </div>
  );
}
