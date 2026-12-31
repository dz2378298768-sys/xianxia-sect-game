import React, { useState, useMemo } from 'react';
import { useGameStore } from '@/store/gameStore';
import { useUIStore } from '@/store/uiStore';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Modal } from '@/components/ui/Modal';
import {
  Building2, Users, ArrowUp, ArrowDown, Power, PowerOff,
  Lock, Gem, Star, Heart, Sparkles,
  TrendingUp, Plus, Shield, BookOpen, FlaskConical,
  Hammer, Scroll, Zap, TreePine, Crown, X, Swords
} from 'lucide-react';
import { Tooltip } from '@/components/ui/Tooltip';
import { LibraryPanel } from '@/components/LibraryPanel';
import { BuildingEconomyCard } from '@/components/BuildingEconomyCard';
import { calculateBuildingMaintenance, calculateBuildingOutput, getResidenceUpgradeCost, getCaveMansionUpgradeCost, calculateDiscipleCombatPower, SKYSCRAPER_TOWER_COMBAT_POWER, SKYSCRAPER_ASCENSION_STONES, scaleBuildingOutput } from '@/utils/gameLogic';
import { isEventFlagActive, eventFlagRemainingMonths, ASCENSION_BUFF_WIN_RATE_BONUS } from '@/domain/eventFlags';
import { calculateIntegratedModifiers, buildingOutputMultiplier } from '@/domain/integratedModifiers';
import { buildRequirementReason } from '@/domain/buildRequirements';
import { RealmOrder, DiscipleStatusNames, getRealmDisplay } from '@/types/disciple';
import type { DiscipleStatus } from '@/types/disciple';
import { BuildingType, RESIDENCE_TYPES, RESIDENCE_TYPES_WITH_CAVE, isResidenceType, MAX_PRODUCTION_SLOTS, getAvailableSlots } from '@/types/building';
import type { BuildingUpgradeCost, BuildingConfig, Building, ProductionTarget } from '@/types/building';
import { BUILDING_CONFIGS } from '@/data/buildings';
import { PillTypeNames } from '@/types/pill';
import type { ResourceId } from '@/types/resource';
import { getMaterialName } from '@/types/resource';
import { getMaterialCount } from '@/domain/resources';
import type { PillType } from '@/types/pill';
import { ArtifactTypeNames } from '@/types/artifact';
import type { ArtifactType } from '@/types/artifact';
import { TalismanTypeNames } from '@/types/talisman';
import type { TalismanType } from '@/types/talisman';
import { SectIcon } from '@/components/icons/SectIcons';
import { SimpleAvatar } from '@/components/ui/Avatar';
import { getBuildingImage } from '@/data/buildingImages';
import { BeastTypeNames } from '@/types/beast';
import type { BeastType } from '@/types/beast';
import { BEAST_CONFIGS, BEAST_HABITATS, beastCaptureChance } from '@/data/beasts';
import { getRegionById } from '@/data/exploration';
import { getEnshrinementCapacity, getSpiritMeritTier, canEnshrine, ENSHRINEMENT_MIN_CONTRIBUTION } from '@/domain/enshrinement';
import { PILL_CONFIGS } from '@/data/pills';
import { ARTIFACT_CONFIGS } from '@/data/artifacts';
import { TALISMAN_CONFIGS } from '@/data/talismans';
import { buildingCapacity, buildingConfig, buildingName, lookupBuildingName } from '@/domain/buildingLookup';
// 普通成员岗位统一在「人口治理」面板分配；建筑详情仅管理具名弟子。

/** 建筑圆形缩略图：优先用生成的水墨建筑图，无图则回退图标 */
const BuildingThumb: React.FC<{ type: string; size?: number; locked?: boolean; className?: string }> = ({
  type, size = 48, locked = false, className = '',
}) => {
  const img = getBuildingImage(type);
  return (
    <div
      className={`building-thumb shrink-0 ${locked ? 'building-thumb-locked' : ''} ${className}`}
      style={{ width: size, height: size }}
    >
      {img ? (
        <img src={img} alt="" className="building-thumb-img" />
      ) : (
        <span className={`text-sect-gold flex items-center justify-center w-full h-full`}>
          {getBuildingIcon(type)}
        </span>
      )}
    </div>
  );
};

const BUILDING_PURPOSES: Record<string, string> = {
  mountain_gate: '山门防御与宗门声望',
  lecture_hall: '提升听讲弟子的修炼速度',
  servant_hall: '基础灵石产出与杂役岗位',
  spirit_farm: '灵草生产（需灵土地形）',
  spirit_mine: '玄铁生产（需矿脉地形）',
  secret_library: '学习功法、战技与推演',
  pill_hall: '消耗灵草炼丹，可突破、延寿或出售',
  forge_hall: '消耗玄铁炼器，装备弟子或出售',
  talisman_hall: '消耗灵纸制符，用于战斗或出售',
  array_hall: '提升全宗防御能力',
  spirit_beast_garden: '饲养灵兽，辅助战斗与陪伴',
  skyscraper_tower: '高战力弟子的飞升试炼',
  training_ground: '消耗贡献培养弟子战力',
  outer_residence: '增加外门弟子容量与修炼速度',
  inner_residence: '增加内门弟子容量与修炼速度',
  core_residence: '增加核心弟子容量与修炼速度',
  cave_mansion: '长老居所，可挑战夺府',
  enshrinement_hall: '供奉英灵，获得全宗加成',
  herb_garden: '专门生产灵草，供炼丹使用',
  material_workshop: '生产玄铁与灵纸，供炼器、制符使用',
  logistics_hall: '后勤调度与余料变卖',
};

const DiscipleStatusDisplayNames: Record<string, string> = {
  servant: '杂役',
  outer: '外门',
  inner: '内门',
  core: '核心',
  elder: '长老',
};

function getCategoryName(category: string) {
  switch (category) {
    case 'production': return '生产';
    case 'service': return '服务';
    case 'special': return '特殊';
    default: return '建筑';
  }
}

function getBuildingIcon(type: string) {
  switch (type) {
    case 'mountain_gate': return <Shield size={24} />;
    case 'lecture_hall': return <BookOpen size={24} />;
    case 'servant_hall': return <TreePine size={24} />;
    case 'pill_hall': return <FlaskConical size={24} />;
    case 'forge_hall': return <Hammer size={24} />;
    case 'talisman_hall': return <Scroll size={24} />;
    case 'secret_library': return <BookOpen size={24} />;
    case 'array_hall': return <Zap size={24} />;
    case 'spirit_beast_garden': return <TreePine size={24} />;
    case 'skyscraper_tower': return <Crown size={24} />;
    case 'training_ground': return <Swords size={24} />;
    default: return <Building2 size={24} />;
  }
}

/**
 * 建筑图鉴：全部蓝图一览（含未解锁）。
 * 独立作为「领地 → 建筑图鉴」一级 tab，玩家不必再翻建筑清单底部找折叠区。
 */
export function BuildingCodexPanel() {
  const buildings = useGameStore(s => s.buildings);
  const sectLevel = useGameStore(s => s.sectLevel);
  const reputation = useGameStore(s => s.reputation);

  const codex = useMemo(() => (Object.values(BUILDING_CONFIGS) as BuildingConfig[])
    .map(config => {
      const built = buildings.find(b => b.type === config.type);
      const lockReason = buildRequirementReason(config.unlockRequirement, { sectLevel, reputation, buildings });
      return { config, built, lockReason };
    })
    .sort((a, b) => {
      const rank = (x: typeof a) => x.built ? 0 : x.lockReason ? 2 : 1;
      return rank(a) - rank(b) || a.config.category.localeCompare(b.config.category) || a.config.name.localeCompare(b.config.name, 'zh');
    }), [buildings, sectLevel, reputation]);
  const lockedCount = codex.filter(x => !x.built && x.lockReason).length;

  return (
    <div className="panel-sheet">
      <p className="text-[11px] text-[var(--ink-400)]">
        全部 {codex.length} 种建筑 · 已建 {buildings.length} 座 · 未解锁 {lockedCount} 种（灰色虚线框）
      </p>
      <div className="building-codex-grid">
        {codex.map(({ config, built, lockReason }) => {
          const img = getBuildingImage(config.type);
          const statusText = built
            ? `已建 · ${built.level} 级${built.status === 'locked' ? ' · 停运' : ''}`
            : lockReason
              ? `未解锁 · ${lockReason}`
              : '可建造';
          return (
            <div
              key={config.type}
              className={`building-codex-item ${!built && lockReason ? 'is-locked' : ''} ${built ? 'is-built' : ''}`}
            >
              <div className="building-codex-thumb">
                {img ? <img src={img} alt="" /> : <span>{getBuildingIcon(config.type)}</span>}
              </div>
              <div className="building-codex-info">
                <b>{config.name}</b>
                <span className="building-codex-cat">{getCategoryName(config.category)}</span>
                <p className="building-codex-desc">{config.description}</p>
                <span className={`building-codex-status ${!built && lockReason ? 'is-locked' : built ? 'is-built' : ''}`}>
                  {statusText}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/**
 * 贡献度设置编辑器：
 * 玩家可为每个建筑手动调整"每名弟子每月额外获得贡献"和"每名弟子每月消耗贡献"
 */
interface ContributionSettingsEditorProps {
  building: Building;
  onChange: (settings: { monthlyGainPerDisciple?: number; monthlyCostPerDisciple?: number }) => void;
  onReset: () => void;
}
const ContributionSettingsEditor: React.FC<ContributionSettingsEditorProps> = ({ building, onChange, onReset }) => {
  const settings = building.contributionSettings || {};
  const [gainVal, setGainVal] = useState<string>(
    typeof settings.monthlyGainPerDisciple === 'number' ? String(settings.monthlyGainPerDisciple) : ''
  );
  const [costVal, setCostVal] = useState<string>(
    typeof settings.monthlyCostPerDisciple === 'number' ? String(settings.monthlyCostPerDisciple) : ''
  );

  const commit = (patch: { monthlyGainPerDisciple?: number; monthlyCostPerDisciple?: number }) => {
    const next: { monthlyGainPerDisciple?: number; monthlyCostPerDisciple?: number } = {
      monthlyGainPerDisciple:
        'monthlyGainPerDisciple' in patch ? patch.monthlyGainPerDisciple : settings.monthlyGainPerDisciple,
      monthlyCostPerDisciple:
        'monthlyCostPerDisciple' in patch ? patch.monthlyCostPerDisciple : settings.monthlyCostPerDisciple,
    };
    onChange(next);
  };

  return (
    <div className="contribution-settings">
      <div className="contribution-settings-header">
        <span className="contribution-settings-title">
          <SectIcon name="gem" size={11} />贡献参数
        </span>
        <button
          type="button"
          className="contribution-reset-btn"
          onClick={() => {
            setGainVal(''); setCostVal(''); onReset();
          }}
        >
          重置为默认
        </button>
      </div>
      <div className="contribution-settings-grid">
        <label className="contribution-field">
          <span className="contribution-field-label">每人每月获得 +</span>
          <input
            type="number"
            className="contribution-field-input"
            min={0}
            placeholder="默认按公式"
            value={gainVal}
            onChange={e => {
              const v = e.target.value;
              setGainVal(v);
              if (v.trim() === '') commit({ monthlyGainPerDisciple: undefined });
              else {
                const n = parseInt(v, 10);
                if (!Number.isNaN(n)) commit({ monthlyGainPerDisciple: Math.max(0, n) });
              }
            }}
          />
        </label>
        <label className="contribution-field">
          <span className="contribution-field-label">每人每月消耗 -</span>
          <input
            type="number"
            className="contribution-field-input"
            min={0}
            placeholder="默认 0"
            value={costVal}
            onChange={e => {
              const v = e.target.value;
              setCostVal(v);
              if (v.trim() === '') commit({ monthlyCostPerDisciple: undefined });
              else {
                const n = parseInt(v, 10);
                if (!Number.isNaN(n)) commit({ monthlyCostPerDisciple: Math.max(0, n) });
              }
            }}
          />
        </label>
      </div>
      <div className="text-[10px] text-sect-jade/50 mt-2 leading-snug">
        提示：获得贡献会在默认工作贡献之外 <em className="text-sect-gold">再加</em>；
        消耗贡献会在最后 <em className="text-red-400/80">再减</em>。不填表示按原公式/默认0。
      </div>
    </div>
  );
};

/**
 * 生产目标选择器（多槽位自定义下拉）
 * - 槽位数 = min(MAX_PRODUCTION_SLOTS, building.level)（1级1槽、2级2槽、3级3槽）
 * - 用自定义下拉替代原生 <select>，避免 Android WebView 放大选项字体
 * - 已设置槽位可清除；未解锁槽位显示锁标
 */
interface ProductionTargetSelectorProps {
  building: Building;
  unlockedPillRecipes: string[];
  unlockedArtifactRecipes: string[];
  unlockedTalismanRecipes: string[];
  onSet: (slotIndex: number, target: ProductionTarget) => void;
  onClear: (slotIndex: number) => void;
}
const ProductionTargetSelector: React.FC<ProductionTargetSelectorProps> = ({
  building, unlockedPillRecipes, unlockedArtifactRecipes, unlockedTalismanRecipes, onSet, onClear,
}) => {
  const [openSlot, setOpenSlot] = useState<number | null>(null);
  const availableSlots = getAvailableSlots(building.level);
  const slots = building.productionTargets || [];

  // 该建筑对应的配方类型
  const isPill = building.type === 'pill_hall';
  const isArtifact = building.type === 'forge_hall';
  const isTalisman = building.type === 'talisman_hall';

  const recipes: string[] = isPill ? unlockedPillRecipes
    : isArtifact ? unlockedArtifactRecipes
    : isTalisman ? unlockedTalismanRecipes
    : [];

  const getName = (t: string): string =>
    isPill ? (PillTypeNames as Record<string, string>)[t]
    : isArtifact ? (ArtifactTypeNames as Record<string, string>)[t]
    : isTalisman ? (TalismanTypeNames as Record<string, string>)[t]
    : t;

  const getRecipe = (t: string) => isPill
    ? PILL_CONFIGS[t as PillType]
    : isArtifact
      ? ARTIFACT_CONFIGS[t as ArtifactType]
      : TALISMAN_CONFIGS[t as TalismanType];

  const makeTarget = (t: string): ProductionTarget =>
    isPill ? { pillType: t as PillType }
    : isArtifact ? { artifactType: t as ArtifactType }
    : isTalisman ? { talismanType: t as TalismanType }
    : {};

  const getSlotLabel = (idx: number): string => {
    const s = slots[idx];
    if (!s) return '未设置';
    if (s.pillType) return PillTypeNames[s.pillType as keyof typeof PillTypeNames];
    if (s.artifactType) return ArtifactTypeNames[s.artifactType as keyof typeof ArtifactTypeNames];
    if (s.talismanType) return TalismanTypeNames[s.talismanType as keyof typeof TalismanTypeNames];
    return '未设置';
  };

  const isSlotFilled = (idx: number): boolean => {
    const s = slots[idx];
    return !!(s && (s.pillType || s.artifactType || s.talismanType));
  };

  const getSlotType = (idx: number): string => {
    const s = slots[idx];
    if (!s) return '';
    return s.pillType || s.artifactType || s.talismanType || '';
  };

  // 当前目标是否已解锁（未解锁的配方仍显示名称，但标红提醒玩家更换）
  const isSlotUnlocked = (idx: number): boolean => {
    const t = getSlotType(idx);
    return !t || recipes.includes(t);
  };

  // 库存读数：让玩家一眼看到当前目标缺哪种材料
  const { herbInventory, ironInventory, paperInventory, specialMaterials } = useGameStore();
  const stockOf = (resourceId: ResourceId): number =>
    getMaterialCount({ herbInventory, ironInventory, paperInventory, specialMaterials }, resourceId);

  const noRecipes = recipes.length === 0;

  return (
    <div className="bg-blue-500/10 border border-blue-500/30 rounded p-2 production-target-selector">
      <div className="flex items-center justify-between mb-1.5">
        <div className="flex items-center gap-1.5">
          <FlaskConical size={12} className="text-blue-300" />
          <span className="font-display text-blue-300 text-xs">生产目标</span>
        </div>
        <span className="text-[10px] text-sect-jade/60">
          {availableSlots}/{MAX_PRODUCTION_SLOTS} 槽位（{building.level} 级）
        </span>
      </div>

      {/* 槽位列表 */}
      <div className="space-y-1">
        {Array.from({ length: MAX_PRODUCTION_SLOTS }).map((_, idx) => {
          const unlocked = idx < availableSlots;
          const filled = isSlotFilled(idx);
          const isOpen = openSlot === idx;
          return (
            <div key={idx} className="production-slot-row">
              <div className="flex items-center gap-1.5">
                <span className="production-slot-index">{idx + 1}</span>
                <button
                  type="button"
                  className={`production-slot-btn ${filled ? 'production-slot-btn-filled' : ''} ${!unlocked ? 'production-slot-btn-locked' : ''}`}
                  disabled={!unlocked}
                  onClick={() => {
                    if (!unlocked) return;
                    setOpenSlot(isOpen ? null : idx);
                  }}
                >
                  {!unlocked ? (
                    <><Lock size={11} className="mr-1" />需 {idx + 1} 级</>
                  ) : filled && !isSlotUnlocked(idx) ? (
                    <span className="truncate text-red-300 inline-flex items-center"><Lock size={11} className="mr-1 shrink-0" />{getSlotLabel(idx)}（未解锁）</span>
                  ) : (
                    <span className="truncate">{getSlotLabel(idx)}</span>
                  )}
                </button>
                {unlocked && filled && (
                  <button
                    type="button"
                    className="production-slot-clear"
                    onClick={() => {
                      onClear(idx);
                      if (isOpen) setOpenSlot(null);
                    }}
                    title="清除"
                  >
                    <X size={11} />
                  </button>
                )}
              </div>

              {/* 自定义下拉选项 */}
              {unlocked && isOpen && (
                <div className="production-slot-dropdown">
                  {noRecipes ? (
                    <div className="text-[10px] text-yellow-400 px-2 py-1.5">
                      尚未解锁任何配方，请前往商店购买丹方/图谱/符谱
                    </div>
                  ) : (
                    <>
                      <button
                        type="button"
                        className={`production-slot-option ${!filled ? 'production-slot-option-active' : ''}`}
                        onClick={() => {
                          onClear(idx);
                          setOpenSlot(null);
                        }}
                      >
                        — 未设置 —
                      </button>
                      {recipes.map(t => {
                        const name = getName(t);
                        // 同一槽位不允许重复选择已在其他槽位选中的目标
                        const usedElsewhere = slots.some((s, i) =>
                          i !== idx && (s.pillType === t || s.artifactType === t || s.talismanType === t)
                        );
                        const current = filled && (
                          (isPill && slots[idx]?.pillType === t) ||
                          (isArtifact && slots[idx]?.artifactType === t) ||
                          (isTalisman && slots[idx]?.talismanType === t)
                        );
                        return (
                          <button
                            key={t}
                            type="button"
                            className={`production-slot-option ${current ? 'production-slot-option-active' : ''} ${usedElsewhere ? 'production-slot-option-used' : ''}`}
                            disabled={usedElsewhere && !current}
                            onClick={() => {
                              onSet(idx, makeTarget(t));
                              setOpenSlot(null);
                            }}
                          >
                            <span className="min-w-0 text-left">
                              <span className="block truncate">{name}</span>
                              {getRecipe(t) && (
                                <span className="block text-[9px] text-sect-jade/60 truncate">
                                  {getRecipe(t)!.materials.map(m => `${getMaterialName(m.resourceId)}×${m.amount}`).join(' · ')} · {getRecipe(t)!.effect}
                                </span>
                              )}
                            </span>
                            {usedElsewhere && !current && <Lock size={10} className="ml-1 shrink-0" />}
                          </button>
                        );
                      })}
                    </>
                  )}
                </div>
              )}

              {/* 槽位提示：未解锁 or 当前材料库存是否足够 */}
              {unlocked && filled && (() => {
                if (!isSlotUnlocked(idx)) {
                  return (
                    <div className="production-slot-hint text-[9px] text-red-300 pl-5 leading-snug">
                      目标配方尚未解锁，本月不会生产；请点槽位更换，或前往坊市购买对应丹方/图谱/符谱
                    </div>
                  );
                }
                const recipe = getRecipe(getSlotType(idx));
                if (!recipe) return null;
                return (
                  <div className="production-slot-hint text-[9px] pl-5 leading-snug text-sect-jade/60">
                    需：
                    {recipe.materials.map((m, i) => {
                      const have = stockOf(m.resourceId);
                      const enough = have >= m.amount;
                      return (
                        <span key={m.resourceId} className={enough ? 'text-sect-jade/75' : 'text-red-300'}>
                          {i > 0 ? ' · ' : ''}{getMaterialName(m.resourceId)}×{m.amount}（库存 {Math.floor(have)}）
                        </span>
                      );
                    })}
                  </div>
                );
              })()}
            </div>
          );
        })}
      </div>

      {noRecipes && (
        <div className="text-[10px] text-yellow-400 mt-1">尚未解锁任何配方，请前往坊市购买丹方/图谱/符谱</div>
      )}
      {recipes.length > 0 && (
        <div className="mt-2 text-[9px] text-sect-jade/55 leading-relaxed">
          材料来源：灵草来自药园/灵田，玄铁与灵纸来自灵材作坊，稀材可从对应探索区域获得，也能在坊市材料区补购。
        </div>
      )}
    </div>
  );
};

export const BuildingsPanel: React.FC = () => {
  const {
    buildings, disciples, spiritStones, herbInventory, reputation, sectLevel,
    eventFlags, year, month,
    upgradeBuilding, downgradeBuilding, toggleBuilding, setBuildingManager,
    setProductionTarget, clearProductionTarget, craftNow, setBuildingContributionSettings,
    unlockedPillRecipes, unlockedArtifactRecipes, unlockedTalismanRecipes,
    buyBeast, captureBeast, beastInventory, trainBeastBond,
    buyCaveMansion, challengeCaveMansion, challengeSkyscraperTower,
    assignDiscipleToBuilding, removeDiscipleFromResidence,
    fallenDisciples, enshrineDisciple, unenshrineDisciple, activeEffects,
    sectSpace, factionState, politicalState,
  } = useGameStore();
  const { selectedBuildingId, setSelectedBuildingId, requestView } = useUIStore();
  const [, setBuildError] = useState<string | null>(null);
  const [craftFeedback, setCraftFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [showVacant, setShowVacant] = useState(false);
  const [showManagerPicker, setShowManagerPicker] = useState(false);
  const [showBeastCapturePicker, setShowBeastCapturePicker] = useState(false);
  const [selectedCaptureBeast, setSelectedCaptureBeast] = useState<BeastType>('spirit_fox');
  const [showChallengePicker, setShowChallengePicker] = useState(false);
  const [showElderPicker, setShowElderPicker] = useState(false);
  const [showAssignPicker, setShowAssignPicker] = useState(false);
  const [towerChallengerId, setTowerChallengerId] = useState<string | null>(null);

  // 显示错误提示
  const showError = (message: string) => {
    setBuildError(message);
    setTimeout(() => setBuildError(null), 3000);
  };

  // 手动开炉：复用月结同源算法，立即产出并给出可见反馈
  const handleCraftNow = (buildingId: string) => {
    const b = buildings.find(x => x.id === buildingId);
    const result = craftNow(buildingId);
    if (result.ok) {
      const names = (result.produced || []).map(p => `${p.name}×${p.quantity}`).join('、');
      const tail = result.reason ? `；${result.reason}` : '';
      setCraftFeedback({ ok: true, text: `${lookupBuildingName(b?.type, '堂口')}开炉成：${names}${tail}` });
    } else {
      setCraftFeedback({ ok: false, text: result.reason || '开炉失败' });
    }
    setTimeout(() => setCraftFeedback(null), 3600);
  };

  const handleUpgrade = (buildingId: string) => {
    const ok = upgradeBuilding(buildingId);
    if (!ok) {
      const b = buildings.find(x => x.id === buildingId);
      const reason = b ? getUpgradeBlockReason(b) : null;
      showError(reason || '无法升级');
    }
  };

  // 与 store.upgradeBuilding 的资源校验完全对齐：
  // 灵石 + 声望 两类资源同时校验，避免按钮可点但点击静默失败。
  const getUpgradeBlockReason = (building: Building): string | null => {
    if (building.level >= buildingConfig(building).maxLevel) return '已满级';
    // 通天塔为结局建筑，不可升级
    if (building.type === 'skyscraper_tower') return '通天塔不可升级';

    const isCave = building.type === 'cave_mansion';
    const isResidence = RESIDENCE_TYPES.includes(building.type);
    let cost;
    if (isCave) {
      cost = getCaveMansionUpgradeCost(building.level);
      if (!cost) return '无法升级';
    } else if (isResidence) {
      cost = getResidenceUpgradeCost(building);
      if (!cost) return '无法升级';
    } else {
      // 与 store 一致：以配置表为准，旧存档自带的“首次免费”档位不参与计算
      cost = BUILDING_CONFIGS[building.type as BuildingType]?.upgradeCosts[building.level - 1];
      if (!cost) return '无法升级';
    }

    if (spiritStones < cost.spiritStones) return '灵石不足';
    const needReputation = cost.reputation ?? 0;
    if (reputation < needReputation) return '声望不足';
    return null;
  };

  const canUpgrade = (building: Building) => getUpgradeBlockReason(building) === null;

  const getUpgradeCost = (building: Building): BuildingUpgradeCost | null => {
    if (building.level >= buildingConfig(building).maxLevel) return null;
    const isCave = building.type === 'cave_mansion';
    const isResidence = RESIDENCE_TYPES.includes(building.type);
    if (isCave) {
      return getCaveMansionUpgradeCost(building.level);
    }
    if (isResidence) {
      return getResidenceUpgradeCost(building);
    }
    return BUILDING_CONFIGS[building.type as BuildingType]?.upgradeCosts[building.level - 1] || null;
  };

  const isResidenceBuilding = (type: string) => {
    return isResidenceType(type);
  };
  
  const activeBuildings = buildings.filter(b => b.status === 'active');

  // 空缺堂口：活跃、无管理者、有容量、非居所类建筑（居所无需长老管理）
  const RESIDENCE_TYPES_FOR_VACANT = RESIDENCE_TYPES_WITH_CAVE;
  const vacantBuildings = buildings.filter(b =>
    b.status === 'active' &&
    !b.managerId &&
    buildingCapacity(b) > 0 &&
    !RESIDENCE_TYPES_FOR_VACANT.includes(b.type)
  );
  
  const selectedBuilding = buildings.find(b => b.id === selectedBuildingId);
  const assignedDisciples = selectedBuilding 
    ? disciples.filter(d => selectedBuilding.assignedDisciples.includes(d.id))
    : [];
  // 居所（除洞府走专用流程外）也开放「安排入住 / 移出居所」，让玩家能直接在建筑详情里管理住户
  const selectedIsResidence = !!selectedBuilding && isResidenceType(selectedBuilding.type);
  const selectedCanManageMembers = !!selectedBuilding && selectedBuilding.type !== 'cave_mansion';

  // 建筑图鉴已独立为「领地 → 建筑图鉴」tab；这里只统计未解锁数量给指路牌看。
  const lockedCount = useMemo(() => (Object.values(BUILDING_CONFIGS) as BuildingConfig[])
    .filter(config => !buildings.some(b => b.type === config.type) && buildRequirementReason(config.unlockRequirement, { sectLevel, reputation, buildings }))
    .length, [buildings, sectLevel, reputation]);
  // 与月末结算同一修正链：变故/天灾、治理法案、设施等级、运输与落位区域效率
  const integratedModifiers = calculateIntegratedModifiers({
    space: sectSpace,
    buildings,
    factionState,
    policies: politicalState?.governancePolicies,
    population: disciples.filter(d => d.status !== 'mortal').length,
  });
  const effectMultiplier = selectedBuilding
    ? buildingOutputMultiplier(selectedBuilding, {
        activeEffects, space: sectSpace, integratedModifiers,
      })
    : 1;
  const output = selectedBuilding
    ? scaleBuildingOutput(calculateBuildingOutput(selectedBuilding, assignedDisciples), effectMultiplier)
    : {
        spiritStones: 0, herbs: 0, iron: 0, paper: 0, reputation: 0,
        pills: 0, artifacts: 0, talismans: 0, beasts: 0,
        breakdown: {
          levelBonus: 0,
          managerBonus: 0,
          talentBonus: 0,
          capacityRatio: 0,
          workerCount: 0,
          totalMultiplier: 0,
        }
      };
  const maintenance = selectedBuilding 
    ? calculateBuildingMaintenance(selectedBuilding)
    : 0;
  
  function getRealmColor(realm: string): string {
    const colors: Record<string, string> = {
      mortal: 'text-gray-400',
      qi: 'text-blue-400',
      foundation: 'text-green-400',
      golden: 'text-yellow-400',
      nascent: 'text-purple-400',
      spirit: 'text-pink-400',
    };
    return colors[realm] || 'text-sect-jade';
  }
  
  function getTalentLevel(value: number): string {
    if (value >= 80) return '绝世';
    if (value >= 60) return '优秀';
    if (value >= 40) return '普通';
    if (value >= 20) return '欠佳';
    return '低劣';
  }
  
  return (
    <div className="panel-sheet">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <p className="text-[11px] text-[var(--ink-400)]">
          已启用 {activeBuildings.length} / 共 {buildings.length} 座建筑
        </p>
        <Button
          variant="gold"
          size="sm"
          onClick={() => { requestView({ panel: 'territory', tab: 'space' }); }}
        >
          <Plus size={16} className="mr-1" />
          前往地图建造
        </Button>
      </div>

      {/* 空缺堂口管理：列出无长老管理的堂口，点击跳转详情分配长老 */}
      {vacantBuildings.length > 0 && (
        <div className="bg-yellow-500/10 border border-yellow-500/30 rounded-lg p-3">
          <button
            onClick={() => setShowVacant(!showVacant)}
            className="w-full flex items-center justify-between cursor-pointer"
          >
            <div className="flex items-center gap-2 text-yellow-400">
              <Building2 size={16} />
              <span className="font-display">空缺堂口 · {vacantBuildings.length} 个待管理</span>
            </div>
            <span className="text-xs text-sect-jade/50">{showVacant ? '收起' : '展开'}</span>
          </button>
          {showVacant && (
            <div className="mt-3 space-y-2">
              <p className="text-xs text-sect-jade/50 mb-2">以下堂口暂无长老管辖，点击前往分配长老</p>
              {vacantBuildings.map(b => (
                <button
                  key={b.id}
                  onClick={() => setSelectedBuildingId(b.id)}
                  className="w-full flex items-center justify-between p-2 rounded bg-sect-ink-light/30 hover:bg-sect-gold/10 transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-2">
                    <span className="text-sect-gold">{getBuildingIcon(b.type)}</span>
                    <span className="text-sm text-sect-jade">{buildingName(b)}</span>
                  </div>
                  <span className="text-xs text-sect-jade/50">
                    {b.assignedDisciples.length}/{buildingCapacity(b)} 弟子
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 建筑头像网格：点击直接进入建筑详情 */}
      <div className="building-avatar-grid">
        {buildings.map(building => {
          const isLocked = building.status === 'locked';
          const isClosed = building.status === 'closed';
          const img = getBuildingImage(building.type);

          const statusClass = isLocked
            ? 'building-avatar-status-locked'
            : isClosed
            ? 'building-avatar-status-closed'
            : '';

          return (
            <div
              key={building.id}
              className="building-avatar-item"
            >
              {/* 头像 + 等级角标 + 人数/维护费叠加层 + 名称：点击直接进入详情 */}
              <div
                className="w-full cursor-pointer"
                onClick={() => setSelectedBuildingId(building.id)}
              >
                <div className={`building-avatar-thumb ${statusClass}`}>
                  {img ? (
                    <img src={img} alt={buildingName(building)} />
                  ) : (
                    <span className="text-sect-gold flex items-center justify-center w-full h-full">
                      {getBuildingIcon(building.type)}
                    </span>
                  )}
                  <span className="building-avatar-level">{building.level} 级</span>
                  {/* 人数/满额叠加层（左下角）— 仅对非锁定建筑显示 */}
                  {!isLocked && buildingCapacity(building) > 0 && (
                    <span className="building-avatar-count" title={`弟子 ${building.assignedDisciples.length}/${buildingCapacity(building)}`}>
                      {building.assignedDisciples.length}/{buildingCapacity(building)}
                    </span>
                  )}
                  {/* 维护费叠加层（右下角）— 仅对开启中建筑显示 */}
                  {!isLocked && !isClosed && (() => {
                    const upkeep = calculateBuildingMaintenance(building);
                    return (
                      <span className="building-avatar-maintenance" title={upkeep > 0 ? `每月维护 ${upkeep} 灵石` : '无维护开销'}>
                        {upkeep > 0 ? `-${upkeep}` : '0'}
                      </span>
                    );
                  })()}
                </div>
                <div className="building-avatar-name">{buildingName(building)}</div>
                <div className="building-avatar-purpose">{BUILDING_PURPOSES[building.type] ?? '宗门设施'}</div>
              </div>
            </div>
          );
        })}
      </div>

      {/* 建筑图鉴指路牌：完整图鉴已独立为「领地 → 建筑图鉴」tab */}
      <div className="building-codex-entry">
        <span className="flex items-center gap-2">
          <BookOpen size={16} />
          <span className="font-display">建筑图鉴</span>
          {lockedCount > 0 && <span className="building-codex-badge">{lockedCount} 种未解锁</span>}
        </span>
        <Button variant="gold" size="sm" onClick={() => requestView({ panel: 'territory', tab: 'codex' })}>
          查看全部蓝图 →
        </Button>
      </div>

      <Modal
        isOpen={!!selectedBuilding}
        onClose={() => setSelectedBuildingId(null)}
        title={lookupBuildingName(selectedBuilding?.type, '建筑详情')}
        size="xl"
      >
        {selectedBuilding && (
          <div className="space-y-3">
            {/* 顶部：头像 + 标题 + 描述 —— 装饰性卡片 */}
            <div className="relative overflow-hidden p-3 rounded-xl bg-gradient-to-br from-sect-gold/8 to-sect-ink-light/10 border border-sect-gold/20">
              {/* 装饰性背景元素 */}
              <div className="absolute -top-6 -right-6 w-24 h-24 rounded-full bg-sect-gold/5 blur-xl" />
              <div className="absolute -bottom-4 -left-4 w-16 h-16 rounded-full bg-sect-herb/5 blur-lg" />
              <div className="flex items-start gap-3 relative z-10">
                <div className="relative shrink-0">
                  <div className="absolute inset-0 rounded-full bg-sect-gold/15 blur-md" />
                  <BuildingThumb type={selectedBuilding.type} size={56} />
                  <div className="absolute -top-1 -right-1 min-w-[22px] h-[22px] rounded-full bg-gradient-to-br from-sect-gold to-yellow-600 flex items-center justify-center shadow-lg shadow-sect-gold/20">
                    <span className="text-[9px] font-display text-ink-900 font-bold px-1">{selectedBuilding.level}</span>
                  </div>
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <h2 className="font-display text-base text-gold-gradient leading-none tracking-wide">
                      {buildingName(selectedBuilding)}
                    </h2>
                    <Badge
                      size="sm"
                      variant={buildingConfig(selectedBuilding).category === 'production' ? 'herb' : buildingConfig(selectedBuilding).category === 'special' ? 'pill' : 'default'}
                    >
                      {getCategoryName(buildingConfig(selectedBuilding).category)}
                    </Badge>
                  </div>
                  <p className="text-[11px] text-sect-jade/80 mt-1 leading-relaxed">
                    {buildingConfig(selectedBuilding).description}
                  </p>
                  {/* 建筑状态标签行 */}
                  <div className="flex items-center gap-2 mt-1.5">
                    <span className="inline-flex items-center gap-1 text-[9px] text-sect-gold/60 bg-sect-gold/8 px-1.5 py-0.5 rounded-full">
                      {selectedBuilding.level}/{buildingConfig(selectedBuilding).maxLevel} 级
                    </span>
                    <span className="inline-flex items-center gap-1 text-[9px] text-sect-jade/50">
                      弟子 {assignedDisciples.length}/{buildingCapacity(selectedBuilding)}
                    </span>
                    {buildingConfig(selectedBuilding).minDiscipleStatus && (
                      <span className="inline-flex items-center gap-1 text-[9px] text-sect-jade/50">
                        准入 {DiscipleStatusDisplayNames[buildingConfig(selectedBuilding).minDiscipleStatus]}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* 统一数值档案：所有建筑共用同一手机端模板 */}
            <BuildingEconomyCard
              building={selectedBuilding}
              output={output}
              maintenance={maintenance}
              upgradeCost={getUpgradeCost(selectedBuilding)}
              effectMultiplier={effectMultiplier}
            />

            {selectedBuilding.type === 'spirit_beast_garden' && (
              <div className="relative overflow-hidden rounded-xl border border-emerald-500/25 bg-gradient-to-br from-emerald-500/8 to-emerald-500/2 p-3">
                <div className="absolute -top-8 -right-8 w-20 h-20 rounded-full bg-emerald-500/5 blur-xl" />
                <div className="flex items-center gap-2 mb-2 relative z-10">
                  <span className="p-1.5 rounded-lg bg-emerald-500/15">
                    <TreePine size={14} className="text-emerald-300" />
                  </span>
                  <span className="font-display text-emerald-300 text-xs">灵兽原</span>
                </div>

                {/* 按目标品种购买或依栖地线索捕捉 */}
                <div className="grid grid-cols-2 gap-1.5">
                  <select
                    className="h-8 min-w-0 rounded border border-sect-gold/30 bg-sect-ink-light/70 px-1.5 text-[10px] text-sect-jade"
                    value={selectedCaptureBeast}
                    onChange={event => setSelectedCaptureBeast(event.target.value as BeastType)}
                    aria-label="选择灵兽品种"
                  >
                    {Object.values(BEAST_CONFIGS).map(beast => (
                      <option key={beast.type} value={beast.type}>{beast.name} · {beast.spiritStoneCost} 灵石</option>
                    ))}
                  </select>
                  <Button
                    variant="gold"
                    size="sm"
                    className="text-[11px] py-1"
                    disabled={spiritStones < (BEAST_CONFIGS[selectedCaptureBeast]?.spiritStoneCost ?? 0)}
                    onClick={() => {
                      const r = buyBeast(selectedCaptureBeast);
                      if (!r.ok && r.reason) showError(r.reason);
                    }}
                  >
                    <span className="flex items-center justify-center gap-1"><Gem size={11} />按价购入</span>
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="col-span-2 text-[11px] py-1 border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/10"
                    onClick={() => setShowBeastCapturePicker(v => !v)}
                  >
                    派遣寻兽 · 灵草作饵
                  </Button>
                </div>
                <div className="text-[9px] text-sect-jade/55">坊市购入可指定品种；寻兽消耗灵草，栖地与战力门槛公开，失败也会消耗诱饵。</div>

                {/* 捕捉弟子与栖地选择 */}
                {showBeastCapturePicker && (
                  <div className="bg-sect-ink-light/40 border border-emerald-500/20 rounded p-1.5 max-h-56 overflow-y-auto">
                    <div className="text-[10px] text-sect-jade/60 mb-1">选择目标栖地与空闲弟子</div>
                    <select
                      className="mb-1 h-8 w-full rounded border border-emerald-500/30 bg-sect-ink-light/70 px-1.5 text-[10px] text-sect-jade"
                      value={selectedCaptureBeast}
                      onChange={event => setSelectedCaptureBeast(event.target.value as BeastType)}
                      aria-label="选择寻兽栖地"
                    >
                      {Object.values(BEAST_CONFIGS).map(beast => (
                        <option key={beast.type} value={beast.type}>{beast.name} · {BEAST_HABITATS[beast.type].name} · {getRegionById(BEAST_HABITATS[beast.type].regionId)?.name} · {BEAST_HABITATS[beast.type].herbCost} 株灵草 · 战力 {BEAST_HABITATS[beast.type].minimumPower}</option>
                      ))}
                    </select>
                    {disciples.filter(d => !d.onTrialId && !d.isBreakingThrough).length === 0 ? (
                      <div className="text-[10px] text-yellow-400 px-1 py-1">暂无可用弟子</div>
                    ) : (
                      <div className="space-y-0.5">
                        {disciples
                          .filter(d => !d.onTrialId && !d.isBreakingThrough)
                          .sort((a, b) => calculateDiscipleCombatPower(b) - calculateDiscipleCombatPower(a))
                          .map(d => (
                          <button
                            key={d.id}
                            type="button"
                            className="w-full flex items-center justify-between px-2 py-1 rounded bg-sect-ink-light/30 hover:bg-emerald-500/15 transition-colors"
                            onClick={() => {
                              const r = captureBeast(d.id, selectedCaptureBeast);
                              if (!r.ok && r.reason) showError(r.reason);
                              setShowBeastCapturePicker(false);
                            }}
                          >
                            <span className="text-[11px] text-sect-jade">{d.name}</span>
                            <span className="flex items-center gap-2">
                              <span className={`text-[10px] ${getRealmColor(d.realm)}`}>
                                {getRealmDisplay(d)}
                              </span>
                              <span className="text-[9px] text-sect-gold/60">
                                战力 {Math.floor(calculateDiscipleCombatPower(d)).toLocaleString()} · 成功率 {Math.round(beastCaptureChance(calculateDiscipleCombatPower(d), BEAST_HABITATS[selectedCaptureBeast].minimumPower) * 100)}%
                              </span>
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* 灵兽库存 */}
                <div className="bg-sect-ink-light/30 border border-emerald-500/15 rounded p-1.5">
                  <div className="text-[10px] text-emerald-300/80 mb-1">灵兽存栏</div>
                  {beastInventory.length === 0 ? (
                    <div className="text-[10px] text-sect-jade/40">尚无灵兽</div>
                  ) : (
                    <div className="grid grid-cols-2 gap-1">
                      {beastInventory.map(b => (
                        <div key={b.type} className="flex items-center justify-between px-1.5 py-0.5 rounded bg-emerald-500/5">
                          <span className="text-[11px] text-sect-jade">{BeastTypeNames[b.type]}</span>
                          <span className="text-[10px] text-emerald-300">×{b.quantity}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="bg-sect-ink-light/30 border border-emerald-500/15 rounded p-1.5 space-y-1.5">
                  <div className="text-[10px] text-emerald-300/80">灵契合练 · 消耗 3 株灵草（需灵兽苑开放）</div>
                  {disciples.filter(d => d.equippedBeast).length === 0 ? (
                    <div className="text-[10px] text-sect-jade/40">先为弟子装备灵兽，再可提升灵契</div>
                  ) : (
                    <div className="space-y-1">
                      {disciples.filter(d => d.equippedBeast).map(d => {
                        const type = d.equippedBeast!;
                        const level = Math.min(5, Math.max(0, Math.floor(d.beastBonds?.[type] ?? 0)));
                        const basePower = BEAST_CONFIGS[type]?.combatPowerBonus ?? 0;
                        const nextGain = Math.floor(basePower * (1 + (level + 1) * 0.1)) - Math.floor(basePower * (1 + level * 0.1));
                        return (
                          <div key={d.id} className="flex items-center justify-between gap-2 rounded bg-emerald-500/5 px-1.5 py-1">
                            <div className="min-w-0">
                              <div className="text-[10px] text-sect-jade truncate">{d.name} · {BeastTypeNames[type]} {level}/5 级</div>
                              <div className="text-[9px] text-emerald-300/70">灵兽战力 +{Math.floor(basePower * (1 + level * 0.1))} · 下级再 +{nextGain}</div>
                            </div>
                            <Button
                              variant="ghost"
                              size="sm"
                              className="shrink-0 text-[10px] py-0.5 border-emerald-500/30 text-emerald-300"
                              disabled={level >= 5 || herbInventory < 3 || !buildings.some(b => b.type === 'spirit_beast_garden' && b.status === 'active')}
                              onClick={() => {
                                const result = trainBeastBond(d.id);
                                if (!result.ok && result.reason) showError(result.reason);
                              }}
                            >
                              {level >= 5 ? '已满阶' : '合练'}
                            </Button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                  <div className="text-[9px] text-sect-jade/50">仓库灵草：×{herbInventory} · 灵契只强化该弟子当前装备的同种灵兽</div>
                </div>
              </div>
            )}

            {selectedBuilding.type === 'cave_mansion' && (() => {
              const residents = assignedDisciples;
              const elders = disciples.filter(d => d.status === 'elder');
              const nonResidentElders = elders.filter(d => !selectedBuilding.assignedDisciples.includes(d.id));
              const isFull = selectedBuilding.assignedDisciples.length >= buildingCapacity(selectedBuilding);
              return (
                <div className="bg-gradient-to-br from-purple-500/10 to-yellow-500/5 border border-sect-gold/40 rounded p-2 text-[11px] space-y-2">
                  <div className="font-display text-sect-gold flex items-center gap-1">
                    <Crown size={12} />洞府长老居所
                  </div>
                  <div className="text-[10px] text-sect-gold/80">
                    {selectedBuilding.level} 级 · 容量 {selectedBuilding.assignedDisciples.length}/{buildingCapacity(selectedBuilding)}
                    {isFull ? <span className="text-red-400 ml-1">（已满）</span> : <span className="text-emerald-400 ml-1">（有空位）</span>}
                  </div>

                  {/* 当前居住长老 */}
                  {residents.length > 0 && (
                    <div className="bg-sect-ink-light/40 rounded p-1.5 border border-sect-gold/10">
                      <div className="text-[10px] text-sect-gold/70 mb-1">洞府内长老</div>
                      <div className="space-y-1">
                        {residents.map(r => {
                          const power = calculateDiscipleCombatPower(r);
                          return (
                            <div key={r.id} className="flex items-center justify-between gap-1 bg-sect-ink-light/30 rounded px-1.5 py-1">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <SimpleAvatar seed={r.avatarSeed} name={r.name} status={r.status} realm={r.realm} size={18} />
                                <span className="text-[11px] text-sect-jade truncate">{r.name}</span>
                              </div>
                              <span className="text-[10px] text-sect-herb-light font-mono whitespace-nowrap">战力 {power}</span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* 空位 / 挑战 操作区 */}
                  <div className="grid grid-cols-2 gap-1.5">
                    {!isFull && (
                      <Button
                        variant="gold"
                        size="sm"
                        className="text-[11px] py-1 col-span-2"
                        disabled={nonResidentElders.length === 0}
                        onClick={() => setShowElderPicker(true)}
                      >
                        <span className="flex items-center justify-center gap-1">
                          <Plus size={11} />安排长老入住 ({nonResidentElders.length})
                        </span>
                      </Button>
                    )}
                    {isFull && residents.length > 0 && (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="text-[11px] py-1 col-span-2 border-red-500/40 text-red-300 hover:bg-red-500/15"
                        disabled={nonResidentElders.length === 0}
                        onClick={() => setShowChallengePicker(true)}
                      >
                        <span className="flex items-center justify-center gap-1">
                          <Swords size={11} />发起挑战 ({nonResidentElders.length})
                        </span>
                      </Button>
                    )}
                  </div>

                  {/* 选择长老入住 */}
                  {showElderPicker && !isFull && (
                    <div className="bg-sect-ink-light/40 border border-sect-gold/20 rounded p-1.5 max-h-40 overflow-y-auto">
                      <div className="text-[10px] text-sect-gold/80 mb-1">选择一名无洞府长老入住（消耗 1000 贡献）</div>
                      {nonResidentElders.length === 0 ? (
                        <div className="text-[10px] text-sect-jade/50">所有长老均已入住</div>
                      ) : (
                        <div className="space-y-0.5">
                          {nonResidentElders.map(d => (
                            <button
                              key={d.id}
                              type="button"
                              className="w-full flex items-center justify-between px-2 py-1 rounded bg-sect-ink-light/30 hover:bg-sect-gold/20 transition-colors disabled:opacity-50"
                              disabled={d.contributionPoints < 1000}
                              onClick={() => {
                                if (buyCaveMansion(d.id)) {
                                  setShowElderPicker(false);
                                } else {
                                  showError('入住洞府失败');
                                }
                              }}
                            >
                              <span className="flex items-center gap-1 text-[11px] text-sect-jade">
                                <SimpleAvatar seed={d.avatarSeed} name={d.name} status={d.status} realm={d.realm} size={16} />
                                {d.name}
                              </span>
                              <span className={`text-[10px] ${d.contributionPoints < 1000 ? 'text-red-400' : 'text-sect-gold'}`}>
                                贡献 {Math.floor(d.contributionPoints)}
                              </span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {/* 挑战选择器 */}
                  {showChallengePicker && isFull && (
                    <div className="bg-sect-ink-light/40 border border-red-500/20 rounded p-1.5 max-h-56 overflow-y-auto space-y-2">
                      <div className="text-[10px] text-red-300 mb-1">选择挑战方长老 → 再选择被挑战的洞府居住长老（挑战方消耗 1000 贡献）</div>
                      {nonResidentElders.length === 0 ? (
                        <div className="text-[10px] text-sect-jade/50">无符合条件的非洞府长老</div>
                      ) : (
                        nonResidentElders.map(challenger => (
                          <div key={challenger.id} className="bg-sect-ink-light/30 rounded p-1.5 border border-sect-gold/10">
                            <div className="flex items-center justify-between mb-1">
                              <span className="text-[11px] text-sect-jade flex items-center gap-1">
                                <SimpleAvatar seed={challenger.avatarSeed} name={challenger.name} status={challenger.status} realm={challenger.realm} size={16} />
                                {challenger.name}
                              </span>
                              <span className="text-[10px] text-sect-herb-light font-mono">
                                战力 {calculateDiscipleCombatPower(challenger)}
                              </span>
                            </div>
                            <div className="text-[10px] text-sect-jade/60 mb-1">挑战：</div>
                            <div className="space-y-0.5">
                              {residents.map(defender => {
                                const dPower = calculateDiscipleCombatPower(defender);
                                const cPower = calculateDiscipleCombatPower(challenger);
                                const winRate = Math.round((cPower / (cPower + dPower)) * 100);
                                return (
                                  <button
                                    key={defender.id}
                                    type="button"
                                    className="w-full flex items-center justify-between gap-1 px-2 py-1 rounded bg-sect-ink-light/40 hover:bg-red-500/15 transition-colors disabled:opacity-50"
                                    disabled={challenger.contributionPoints < 1000}
                                    onClick={() => {
                                      const r = challengeCaveMansion(challenger.id, defender.id);
                                      if (r.success) {
                                        setShowChallengePicker(false);
                                      } else if (r.reason) {
                                        showError(r.reason);
                                      }
                                    }}
                                  >
                                    <span className="flex items-center gap-1 text-[11px] text-sect-jade">
                                      <SimpleAvatar seed={defender.avatarSeed} name={defender.name} status={defender.status} realm={defender.realm} size={14} />
                                      {defender.name}
                                    </span>
                                    <span className="text-[10px] text-red-300/80">
                                      战力 {dPower} · 胜率约 {winRate}%
                                    </span>
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  )}
                </div>
              );
            })()}

            {selectedBuilding.type === 'skyscraper_tower' && (() => {
              // 通天塔挑战：战力达 20 万的弟子可挑战，胜利飞升，失败境界跌落一级
              const eligibleDisciples = disciples.filter(d => calculateDiscipleCombatPower(d) >= SKYSCRAPER_TOWER_COMBAT_POWER);
              const challenger = towerChallengerId ? disciples.find(d => d.id === towerChallengerId) : null;
              const challengerPower = challenger ? calculateDiscipleCombatPower(challenger) : 0;
              const ascensionBuffActive = isEventFlagActive(eventFlags, 'ascension_buff', year, month);
              const ascensionBuffBonus = ascensionBuffActive ? ASCENSION_BUFF_WIN_RATE_BONUS : 0;
              const winRateOf = (power: number) => Math.round(
                Math.min(0.95, Math.max(0.05, power / (power + SKYSCRAPER_TOWER_COMBAT_POWER) + ascensionBuffBonus)) * 100,
              );
              const winRate = challenger ? winRateOf(challengerPower) : 0;
              return (
                <div className="bg-gradient-to-br from-yellow-500/10 to-amber-600/5 border border-yellow-400/40 rounded p-2 text-[11px] space-y-2">
                  <div className="font-display text-yellow-300 flex items-center gap-1">
                    <Crown size={12} />通天塔 · 飞升试炼
                  </div>
                  <div className="space-y-0.5 text-sect-jade/80 leading-snug">
                    <div>✓ 通天塔战力 <span className="text-yellow-300 font-mono">{SKYSCRAPER_TOWER_COMBAT_POWER.toLocaleString()}</span></div>
                    <div>★ 弟子战力达 {SKYSCRAPER_TOWER_COMBAT_POWER / 10000} 万方可挑战，胜利即飞升仙界，留下 {SKYSCRAPER_ASCENSION_STONES} 灵石供后辈修行</div>
                    <div>⚠ 挑战失败，境界跌落一级，修为受损</div>
                    {ascensionBuffActive && (
                      <div className="text-emerald-300">
                        ✦ 飞升护法气运生效中：渡劫胜率 +{Math.round(ASCENSION_BUFF_WIN_RATE_BONUS * 100)}%（剩余 {eventFlagRemainingMonths(eventFlags, 'ascension_buff', year, month)} 个月）
                      </div>
                    )}
                  </div>

                  {/* 候选挑战弟子列表 */}
                  <div className="bg-sect-ink-light/40 rounded p-1.5 border border-yellow-400/20">
                    <div className="text-[10px] text-yellow-300/80 mb-1">
                      可挑战弟子（战力 ≥ 20 万）：{eligibleDisciples.length} 人
                    </div>
                    {eligibleDisciples.length === 0 ? (
                      <div className="text-[10px] text-sect-jade/50">暂无弟子达到挑战条件，继续修炼。</div>
                    ) : (
                      <div className="space-y-0.5">
                        {eligibleDisciples.map(d => {
                          const power = calculateDiscipleCombatPower(d);
                          const wr = winRateOf(power);
                          const isSelected = towerChallengerId === d.id;
                          return (
                            <button
                              key={d.id}
                              type="button"
                              className={`w-full flex items-center justify-between gap-1 px-2 py-1 rounded transition-colors ${isSelected ? 'bg-yellow-500/20 border border-yellow-400/50' : 'bg-sect-ink-light/30 hover:bg-yellow-500/15'}`}
                              onClick={() => setTowerChallengerId(isSelected ? null : d.id)}
                            >
                              <span className="flex items-center gap-1 text-[11px] text-sect-jade min-w-0">
                                <SimpleAvatar seed={d.avatarSeed} name={d.name} status={d.status} realm={d.realm} size={16} />
                                <span className="truncate">{d.name}</span>
                                <span className="text-[9px] text-sect-jade/50">{getRealmDisplay(d)}</span>
                              </span>
                              <span className="text-[10px] text-yellow-300/90 font-mono whitespace-nowrap">
                                战力 {power.toLocaleString()} · 胜率 {wr}%
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* 确认挑战 */}
                  {challenger && (
                    <div className="bg-yellow-500/10 border border-yellow-400/30 rounded p-1.5 space-y-1.5">
                      <div className="text-[10px] text-yellow-200/90 leading-snug">
                        确认由 <span className="text-yellow-300 font-display">{challenger.name}</span>（战力 {challengerPower.toLocaleString()}）挑战通天塔？
                        <br />预估胜率 <span className="text-yellow-300 font-display">{winRate}%</span>，失败将跌落至 <span className="text-red-300">{getRealmDisplay({ realm: RealmOrder[Math.max(0, RealmOrder.indexOf(challenger.realm) - 1)], realmStage: 'late' })}</span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <Button
                          variant="gold"
                          size="sm"
                          className="text-[11px] py-1 flex-1"
                          onClick={() => {
                            const r = challengeSkyscraperTower(challenger.id);
                            if (!r.success && r.reason) {
                              showError(r.reason);
                            } else {
                              setTowerChallengerId(null);
                            }
                          }}
                        >
                          <span className="flex items-center justify-center gap-1">
                            <Sparkles size={11} />确认挑战 · 飞升试炼
                          </span>
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="text-[11px] py-1"
                          onClick={() => setTowerChallengerId(null)}
                        >
                          取消
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })()}

            {selectedBuilding.type === 'training_ground' && (() => {
              const trainingDisciples = disciples.filter(d => selectedBuilding.assignedDisciples.includes(d.id));
              return (
                <div className="bg-gradient-to-br from-orange-500/10 to-red-600/5 border border-orange-400/40 rounded p-2 text-[11px] space-y-2">
                  <div className="font-display text-orange-300 flex items-center gap-1">
                    <Swords size={12} />演武场 · 修炼弟子 <span className="text-[10px] text-sect-jade/50">{selectedBuilding.level} 级</span>
                  </div>
                  {trainingDisciples.length > 0 && (
                    <div className="space-y-0.5">
                      <div className="text-[10px] text-orange-300/80">修炼弟子：</div>
                      {trainingDisciples.map(d => {
                        const exp = d.combatExperience || 0;
                        const progress = exp >= 100 ? '圆满' : `${exp}/100`;
                        return (
                          <div key={d.id} className="flex items-center gap-1.5 px-1.5 py-0.5 bg-sect-ink-light/40 rounded">
                            <SimpleAvatar seed={d.avatarSeed} name={d.name} status={d.status} realm={d.realm} size={16} />
                            <span className="text-sect-jade text-[11px]">{d.name}</span>
                            <span className="ml-auto text-[10px] text-orange-300/80">
                              战力经验 {progress}{exp >= 100 ? ' ✓' : ''}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                  {trainingDisciples.length === 0 && (
                    <div className="text-[10px] text-sect-jade/50">暂无弟子在此修炼，请分配弟子到演武场。</div>
                  )}
                </div>
              );
            })()}

            {selectedBuilding.type === 'enshrinement_hall' && (() => {
              const capacity = getEnshrinementCapacity(selectedBuilding.level);
              const enshrined = fallenDisciples.filter(f => f.enshrined);
              const activeSpirits = enshrined.slice(0, capacity);
              const dormantCount = Math.max(0, enshrined.length - capacity);
              const reputationPerMonth = activeSpirits.reduce((s, f) => s + getSpiritMeritTier(f.contribution), 0);
              const cultivationPercent = activeSpirits.reduce((s, f) => s + getSpiritMeritTier(f.contribution), 0);
              const candidates = fallenDisciples
                .filter(f => !f.enshrined && f.contribution >= ENSHRINEMENT_MIN_CONTRIBUTION)
                .sort((a, b) => b.contribution - a.contribution);
              const isActive = selectedBuilding.status === 'active';
              const upgradeCost = getUpgradeCost(selectedBuilding);
              const canUp = canUpgrade(selectedBuilding);
              const tierName = (t: number) => (t >= 3 ? '三档·英烈' : t >= 2 ? '二档·功勋' : '一档·有功');
              return (
                <div className="rounded-lg border border-amber-400/30 bg-gradient-to-br from-amber-500/10 to-amber-700/5 p-2.5 space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="font-display text-amber-200 flex items-center gap-1 text-xs">
                      <Sparkles size={13} />英灵祠 · 英灵庇佑
                      <span className="text-[10px] text-sect-jade/50">{selectedBuilding.level} 级</span>
                    </div>
                    <Button
                      variant={isActive ? 'ghost' : 'gold'}
                      size="sm"
                      className="text-[10px] py-0.5 px-2"
                      onClick={() => toggleBuilding(selectedBuilding.id)}
                    >
                      {isActive ? '暂停祭祀' : '恢复祭祀'}
                    </Button>
                  </div>

                  <div className="grid grid-cols-3 gap-1.5 text-center">
                    <div className="bg-sect-ink-light/40 rounded p-1">
                      <div className="text-[10px] text-sect-jade/60">供奉</div>
                      <div className="text-[12px] text-amber-200 font-mono">{enshrined.length}/{capacity}</div>
                    </div>
                    <div className="bg-sect-ink-light/40 rounded p-1">
                      <div className="text-[10px] text-sect-jade/60">声望/月</div>
                      <div className="text-[12px] text-amber-200 font-mono">+{isActive ? reputationPerMonth : 0}</div>
                    </div>
                    <div className="bg-sect-ink-light/40 rounded p-1">
                      <div className="text-[10px] text-sect-jade/60">全宗修炼</div>
                      <div className="text-[12px] text-amber-200 font-mono">+{isActive ? cultivationPercent : 0}%</div>
                    </div>
                  </div>

                  {!isActive && (
                    <div className="text-[10px] text-yellow-400/80">
                      祭祀已暂停，英灵庇佑暂不生效；恢复后立即获得加成。
                    </div>
                  )}
                  {dormantCount > 0 && (
                    <div className="text-[10px] text-red-300/80">
                      有 {dormantCount} 位英灵因祠内容量不足而休眠，升级英灵祠后自动生效。
                    </div>
                  )}

                  <div>
                    <div className="text-[11px] text-amber-200/90 mb-1">祠中英灵</div>
                    {enshrined.length === 0 ? (
                      <div className="text-[10px] text-sect-jade/45 py-1">
                        尚无弟子入祠。寿终且生前贡献 ≥ {ENSHRINEMENT_MIN_CONTRIBUTION} 的弟子可在此供奉。
                      </div>
                    ) : (
                      <div className="space-y-0.5 max-h-40 overflow-y-auto pr-1">
                        {enshrined.map((f, idx) => {
                          const dormant = idx >= capacity;
                          return (
                            <div
                              key={f.id}
                              className={`flex items-center gap-1.5 px-2 py-1 rounded border ${dormant
                                ? 'border-sect-ink-light/40 bg-sect-ink-light/20 opacity-60'
                                : 'border-amber-400/20 bg-sect-ink-light/40'}`}
                            >
                              <SimpleAvatar seed={f.avatarSeed} size={20} status={f.status} realm={f.realm} name={f.name} />
                              <span className="text-[11px] text-sect-jade">{f.name}{f.heirName && ` · 传人 ${f.heirName}`}</span>
                              <Badge variant="default" size="sm">{DiscipleStatusNames[f.status]}</Badge>
                              <span className="text-[10px] text-sect-jade/60">在册劳绩 {f.lifetimeWorkMerit ?? '未记录'} · 遗留贡献 {f.contribution}</span>
                              <span className="text-[10px] text-amber-200/80">{tierName(getSpiritMeritTier(f.contribution))}</span>
                              {dormant && <span className="text-[9px] text-red-300">休眠</span>}
                              <button
                                className="ml-auto text-sect-jade/30 hover:text-red-300"
                                onClick={() => { if (!unenshrineDisciple(f.id)) showError('移出失败'); }}
                              >
                                <X size={11} />
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  <div>
                    <div className="text-[11px] text-amber-200/90 mb-1">
                      可供奉英灵（生前贡献 ≥ {ENSHRINEMENT_MIN_CONTRIBUTION}）
                    </div>
                    {candidates.length === 0 ? (
                      <div className="text-[10px] text-sect-jade/45 py-1">
                        暂无符合条件的英灵。弟子寿终后会在此出现。
                      </div>
                    ) : (
                      <div className="space-y-0.5 max-h-40 overflow-y-auto pr-1">
                        {candidates.map(f => {
                          const check = canEnshrine(f, selectedBuilding.level, enshrined.length);
                          return (
                            <div key={f.id} className="flex items-center gap-1.5 px-2 py-1 rounded bg-sect-ink-light/30">
                              <SimpleAvatar seed={f.avatarSeed} size={20} status={f.status} realm={f.realm} name={f.name} />
                              <span className="text-[11px] text-sect-jade">{f.name}{f.heirName && ` · 传人 ${f.heirName}`}</span>
                              <Badge variant="default" size="sm">{DiscipleStatusNames[f.status]}</Badge>
                              <span className="text-[10px] text-sect-jade/60">
                                {getRealmDisplay({ realm: f.realm, realmStage: 'early' })} · 在册劳绩 {f.lifetimeWorkMerit ?? '未记录'} · 遗留贡献 {f.contribution}
                              </span>
                              <Button
                                variant="gold"
                                size="sm"
                                className="ml-auto text-[10px] py-0.5 px-2"
                                disabled={!isActive || !check.ok}
                                title={!isActive ? '祭祀已暂停，请先恢复祭祀' : check.reason}
                                onClick={() => { if (!enshrineDisciple(f.id)) showError(check.reason || '供奉失败'); }}
                              >
                                {!isActive ? '祭祀暂停' : (check.ok ? '供奉' : '不可供奉')}
                              </Button>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* 升级 */}
                  {upgradeCost && selectedBuilding.level < buildingConfig(selectedBuilding).maxLevel && (
                    <div className="rounded border border-sect-gold/20 bg-sect-gold/5 p-2">
                      <div className="flex items-center justify-between mb-1">
                        <span className="text-[11px] text-sect-gold flex items-center gap-1">
                          <ArrowUp size={11} />升级英灵祠
                        </span>
                        <span className="text-[10px] text-sect-jade/70">
                          {selectedBuilding.level} 级 → {selectedBuilding.level + 1} 级 · 容量 {capacity} → {getEnshrinementCapacity(selectedBuilding.level + 1)}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] text-sect-jade/80 flex items-center gap-1">
                          <Gem size={11} className="text-sect-gold" />{upgradeCost.spiritStones}
                        </span>
                        {!!upgradeCost.reputation && (
                          <span className="text-[10px] text-blue-300 flex items-center gap-1">
                            <Star size={11} />{upgradeCost.reputation}
                          </span>
                        )}
                        <Button
                          variant="gold"
                          size="sm"
                          className="ml-auto text-[10px] py-0.5 px-2"
                          disabled={!canUp}
                          onClick={() => handleUpgrade(selectedBuilding.id)}
                        >
                          {canUp ? '升级' : (getUpgradeBlockReason(selectedBuilding) || '无法升级')}
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })()}

            {buildingCapacity(selectedBuilding) > 0 && (
              <>
                {/* 升级区域 */}
                {(() => {
                  const detailUpgradeCost = getUpgradeCost(selectedBuilding);
                  const detailCanUpgrade = canUpgrade(selectedBuilding);
                  const detailBlockReason = getUpgradeBlockReason(selectedBuilding);
                  return detailUpgradeCost && selectedBuilding.level < buildingConfig(selectedBuilding).maxLevel ? (
                    <div className="rounded-lg border border-sect-gold/25 bg-gradient-to-br from-sect-gold/8 to-sect-gold/2 p-2.5">
                      <div className="flex items-center justify-between mb-2">
                        <div className="min-w-0">
                          <div className="font-display text-sect-gold flex items-center gap-1.5 text-xs">
                            <ArrowUp size={13} />升级建筑
                          </div>
                          <div className="text-[10px] text-sect-jade/70 mt-0.5">
                            {selectedBuilding.level} 级 → {selectedBuilding.level + 1} 级
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="flex items-center gap-1 text-[11px] text-sect-jade/80">
                            <Gem size={12} className="text-sect-gold" /> {detailUpgradeCost.spiritStones}
                          </span>
                          {detailUpgradeCost.reputation && detailUpgradeCost.reputation > 0 && (
                            <span className="flex items-center gap-1 text-[11px] text-blue-300/80">
                              <Star size={12} /> {detailUpgradeCost.reputation}
                            </span>
                          )}
                        </div>
                      </div>
                      <Button
                        variant="gold"
                        size="sm"
                        className="w-full text-xs py-1.5"
                        onClick={() => handleUpgrade(selectedBuilding.id)}
                        disabled={!detailCanUpgrade}
                      >
                        {detailCanUpgrade ? '升级' : (detailBlockReason || '无法升级')}
                      </Button>
                    </div>
                  ) : null;
                })()}

                {/* 降级区域 */}
                {(() => {
                  if (selectedBuilding.level <= 1) return null;
                  const isCave = selectedBuilding.type === 'cave_mansion';
                  const isRes = isResidenceBuilding(selectedBuilding.type);
                  let refundStones = 0;
                  if (isCave) {
                    const c = getCaveMansionUpgradeCost(selectedBuilding.level - 1);
                    if (c) refundStones = c.spiritStones;
                  } else if (isRes) {
                    // 优先使用建筑实际记录的升级费用（旧存档为旧价格，避免多退）
                    const stored = buildingConfig(selectedBuilding).upgradeCosts[selectedBuilding.level - 2];
                    if (stored) {
                      refundStones = stored.spiritStones;
                    } else {
                      const c = getResidenceUpgradeCost({ ...selectedBuilding, level: selectedBuilding.level - 1 });
                      if (c) refundStones = c.spiritStones;
                    }
                  } else {
                    const c = buildingConfig(selectedBuilding).upgradeCosts[selectedBuilding.level - 2];
                    if (c) refundStones = c.spiritStones;
                  }
                  return (
                    <div className="rounded-lg border border-red-500/20 bg-gradient-to-br from-red-500/5 to-transparent p-2.5">
                      <div className="flex items-center justify-between mb-2">
                        <div className="min-w-0">
                          <div className="font-display text-red-300/90 flex items-center gap-1.5 text-xs">
                            <ArrowDown size={13} />降级建筑
                          </div>
                          <div className="text-[10px] text-sect-jade/70 mt-0.5">
                            {selectedBuilding.level} 级 → {selectedBuilding.level - 1} 级
                          </div>
                        </div>
                        {refundStones > 0 && (
                          <div className="flex items-center gap-2 text-[11px] text-emerald-400 shrink-0 flex-wrap justify-end">
                            <span className="flex items-center gap-1"><Gem size={12} /> {refundStones}</span>
                            {(() => {
                              const r = isCave
                                ? 0
                                : isRes
                                ? getResidenceUpgradeCost({ ...selectedBuilding, level: selectedBuilding.level - 1 })?.reputation ?? 0
                                : buildingConfig(selectedBuilding).upgradeCosts[selectedBuilding.level - 2]?.reputation ?? 0;
                              return r > 0 ? <span className="flex items-center gap-1 text-blue-300"><Star size={12} /> {r}</span> : null;
                            })()}
                          </div>
                        )}
                      </div>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="w-full border-red-500/40 text-red-300 hover:bg-red-500/10 text-xs py-1"
                        onClick={() => {
                          if (confirm(`确认将「${buildingName(selectedBuilding)}」降级至 ${selectedBuilding.level - 1} 级？将返还升级时消耗的资源。`)) {
                            const r = downgradeBuilding(selectedBuilding.id);
                            if (!r.success && r.reason) alert(r.reason);
                          }
                        }}
                      >
                        降级并返还资源
                      </Button>
                    </div>
                  );
                })()}

                {/* 关闭/启用切换 */}
                <div className="rounded-lg border border-sect-ink-light/40 bg-sect-ink-light/10 p-2.5">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      {selectedBuilding.status === 'active' ? (
                        <PowerOff size={14} className="text-red-400" />
                      ) : (
                        <Power size={14} className="text-emerald-400" />
                      )}
                      <span className="text-[11px] text-sect-jade/80">
                        {selectedBuilding.status === 'active' ? '运行中' : '已关闭'}
                      </span>
                    </div>
                    <Button
                      variant={selectedBuilding.status === 'active' ? 'ghost' : 'gold'}
                      size="sm"
                      className="text-[10px] py-0.5 px-2"
                      onClick={() => toggleBuilding(selectedBuilding.id)}
                    >
                      {selectedBuilding.status === 'active' ? '关闭' : '启用'}
                    </Button>
                  </div>
                  {selectedBuilding.status === 'closed' && (
                    <div className="text-[10px] text-yellow-400/70 mt-1.5">
                      已关闭的建筑不会产生维护费，但也不会产出任何资源
                    </div>
                  )}
                </div>

                <div className="divider-gold !my-0" />

                {/* 堂主管理 */}
                {(() => {
                  const canHaveManager = buildingCapacity(selectedBuilding) > 0 &&
                    !RESIDENCE_TYPES_FOR_VACANT.includes(selectedBuilding.type);
                  if (!canHaveManager) return null;
                  const currentManager = selectedBuilding.managerId
                    ? disciples.find(d => d.id === selectedBuilding.managerId)
                    : null;
                  // 堂主任命规则：金丹期（golden）及以上方可担任
                  const goldenIndex = RealmOrder.indexOf('golden');
                  const candidates = disciples.filter(d => RealmOrder.indexOf(d.realm) >= goldenIndex);
                  return (
                    <div className="rounded-lg border border-purple-500/25 bg-gradient-to-br from-purple-500/8 to-purple-500/2 p-2.5">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <span className="p-1 rounded-md bg-purple-500/15">
                            <Crown size={13} className="text-sect-spirit" />
                          </span>
                          <span className="font-display text-sect-spirit text-xs">堂主</span>
                          {currentManager ? (
                            <span className="text-[11px] text-sect-jade/90 font-medium">{currentManager.name}</span>
                          ) : (
                            <span className="text-[10px] text-yellow-400/90 bg-yellow-500/10 px-1.5 py-0.5 rounded">空缺中</span>
                          )}
                        </div>
                        <Button variant="ghost" size="sm" className="text-[10px] py-0.5 px-2"
                          onClick={() => setShowManagerPicker(!showManagerPicker)}>
                          {currentManager ? '撤换' : '任命'}
                        </Button>
                      </div>
                      {showManagerPicker && (
                        <div className="mt-2 space-y-0.5 max-h-56 overflow-y-auto pr-1">
                          {currentManager && (
                            <button
                              onClick={() => { setBuildingManager(selectedBuilding.id, null); setShowManagerPicker(false); }}
                              className="w-full flex items-center justify-between px-2 py-1 rounded bg-red-500/10 hover:bg-red-500/20 transition-colors"
                            >
                              <span className="text-[11px] text-red-300">免去 {currentManager.name} 堂主之职</span>
                              <X size={12} className="text-red-400" />
                            </button>
                          )}
                          {candidates.length === 0 ? (
                            <div className="text-center py-2 text-[10px] text-sect-jade/40">
                              暂无合格弟子（需金丹期及以上）
                            </div>
                          ) : candidates.map(d => (
                            <button
                              key={d.id}
                              onClick={() => { setBuildingManager(selectedBuilding.id, d.id); setShowManagerPicker(false); }}
                              className="w-full flex items-center justify-between px-2 py-1 rounded bg-sect-ink-light/30 hover:bg-sect-gold/10 transition-colors"
                            >
                              <div className="flex items-center gap-1.5">
                                <span className="text-[11px] text-sect-jade">{d.name}</span>
                                <Badge variant="default" size="sm">{DiscipleStatusNames[d.status]}</Badge>
                                <span className={`text-[10px] ${getRealmColor(d.realm)}`}>{getRealmDisplay(d)}</span>
                              </div>
                              <span className="text-[10px] text-sect-jade/50">贡献 {d.contributionPoints}</span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })()}

                {/* 生产目标选择器：丹堂/炼器堂/符堂（多槽位，按等级解锁） */}
                {(selectedBuilding.type === 'pill_hall' || selectedBuilding.type === 'forge_hall' || selectedBuilding.type === 'talisman_hall') && (
                  <>
                  <ProductionTargetSelector
                    building={selectedBuilding}
                    unlockedPillRecipes={unlockedPillRecipes}
                    unlockedArtifactRecipes={unlockedArtifactRecipes}
                    unlockedTalismanRecipes={unlockedTalismanRecipes}
                    onSet={(slotIndex, target) => setProductionTarget(selectedBuilding.id, slotIndex, target)}
                    onClear={(slotIndex) => clearProductionTarget(selectedBuilding.id, slotIndex)}
                  />
                  <div className="craft-now-row">
                    <button
                      type="button"
                      className="craft-now-btn"
                      onClick={() => handleCraftNow(selectedBuilding.id)}
                      title="按当前在岗弟子与原料，立即炼制一次（月结时仍会自动生产）"
                    >
                      <FlaskConical size={13} />
                      <span>立即开炉</span>
                    </button>
                    <span className="craft-now-hint">消耗原料与弟子贡献，即刻{selectedBuilding.type === 'pill_hall' ? '成丹' : selectedBuilding.type === 'forge_hall' ? '成器' : '成符'}入库</span>
                  </div>
                  {craftFeedback && (
                    <div className={craftFeedback.ok ? 'craft-feedback craft-feedback--ok' : 'craft-feedback craft-feedback--fail'}>
                      {craftFeedback.text}
                    </div>
                  )}
                  </>
                )}

                {/* 贡献度设置：居所类建筑不显示（居所不涉及贡献产出/消耗） */}
                {!isResidenceType(selectedBuilding.type) && (
                  <ContributionSettingsEditor
                    building={selectedBuilding}
                    onChange={settings => setBuildingContributionSettings(selectedBuilding.id, settings)}
                    onReset={() => setBuildingContributionSettings(selectedBuilding.id, { monthlyGainPerDisciple: undefined, monthlyCostPerDisciple: undefined })}
                  />
                )}

                {/* 在堂弟子 —— 再紧凑，头像小一点，行高差小 */}
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <h3 className="font-display text-xs text-sect-gold/90 flex items-center gap-1.5">
                      <span className="p-1 rounded-md bg-sect-gold/10">
                        <Users size={13} className="text-sect-gold" />
                      </span>
                      在{selectedIsResidence ? '住' : '堂'}弟子 ({assignedDisciples.length}/{buildingCapacity(selectedBuilding)})
                    </h3>
                    <div className="flex items-center gap-1.5">
                      {selectedBuilding.type !== 'secret_library' && (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="text-[10px] py-0.5 px-2 border border-sect-gold/30 text-sect-jade/80 hover:text-sect-gold hover:border-sect-gold/60"
                          onClick={() => { setSelectedBuildingId(selectedBuilding.id); requestView({ panel: 'territory', tab: 'allocation' }); }}
                          title="跳转到「弟子分配」面板"
                        >
                          <Plus size={11} className="mr-0.5" />
                          分配面板
                        </Button>
                      )}
                      {selectedCanManageMembers && (
                        <Button
                          size="sm"
                          variant="gold"
                          className="text-[10px] py-0.5 px-2"
                          onClick={() => setShowAssignPicker(v => !v)}
                          disabled={selectedBuilding.assignedDisciples.length >= buildingCapacity(selectedBuilding)}
                        >
                          <Plus size={11} className="mr-0.5" />
                          {selectedIsResidence ? '安排入住' : '分配弟子'}
                        </Button>
                      )}
                    </div>
                  </div>

                  {/* 简易分配器：直接从符合条件的弟子中挑一个加入（居所则为安排入住） */}
                  {showAssignPicker && selectedCanManageMembers && (() => {
                    const statusOrder: DiscipleStatus[] = ['mortal', 'servant', 'outer', 'inner', 'core', 'elder'];
                    const minIdx = buildingConfig(selectedBuilding).minDiscipleStatus ? statusOrder.indexOf(buildingConfig(selectedBuilding).minDiscipleStatus) : 0;
                    // 找所有 1) 符合身份准入 2) 未在此建筑 3) 非长老的弟子（长老不参与生产分配，除非是讲经堂/藏经阁——允许所有）
                    const isSpecial = selectedBuilding.type === 'lecture_hall' || selectedBuilding.type === 'secret_library';
                    const candidates = disciples.filter(d => {
                      if (selectedBuilding.assignedDisciples.includes(d.id)) return false;
                      const sIdx = statusOrder.indexOf(d.status);
                      if (sIdx < minIdx) return false;
                      if (!isSpecial && d.status === 'elder') return false;
                      return true;
                    });
                    return (
                      <div className="bg-sect-ink-light/40 border border-sect-gold/20 rounded p-1.5 mb-2">
                        <div className="text-[10px] text-sect-jade/60 mb-1">
                          {selectedIsResidence
                            ? '点击弟子安排入住（会自动从原居所迁入）'
                            : '点击弟子加入此堂口（会自动从之前的工作堂口移除，保留居所）'}
                          {selectedBuilding.assignedDisciples.length >= buildingCapacity(selectedBuilding) && <span className="ml-1 text-red-300">（已满）</span>}
                        </div>
                        {candidates.length === 0 ? (
                          <div className="text-[10px] text-yellow-400 px-1 py-1">暂无符合条件的弟子（身份准入：{DiscipleStatusDisplayNames[buildingConfig(selectedBuilding).minDiscipleStatus ?? ''] || '无'}）</div>
                        ) : (
                          <div className="space-y-0.5 max-h-40 overflow-y-auto pr-0.5">
                            {candidates.map(d => {
                              const curBd = selectedIsResidence
                                ? buildings.find(b => RESIDENCE_TYPES_FOR_VACANT.includes(b.type) && b.assignedDisciples.includes(d.id))
                                : buildings.find(b => !RESIDENCE_TYPES_FOR_VACANT.includes(b.type) && b.assignedDisciples.includes(d.id));
                              return (
                                <button
                                  key={d.id}
                                  type="button"
                                  className="w-full flex items-center justify-between px-2 py-1 rounded bg-sect-ink-light/30 hover:bg-sect-gold/10 transition-colors disabled:opacity-40"
                                  disabled={selectedBuilding.assignedDisciples.length >= buildingCapacity(selectedBuilding)}
                                  onClick={() => {
                                    assignDiscipleToBuilding(d.id, selectedBuilding.id);
                                    if (selectedBuilding.assignedDisciples.length + 1 >= buildingCapacity(selectedBuilding)) {
                                      setShowAssignPicker(false);
                                    }
                                  }}
                                >
                                  <div className="flex items-center gap-1.5 min-w-0">
                                    <SimpleAvatar seed={d.avatarSeed} size={20} status={d.status} realm={d.realm} name={d.name} />
                                    <span className="text-[11px] text-sect-jade">{d.name}</span>
                                    <Badge variant="default" size="sm">{DiscipleStatusNames[d.status]}</Badge>
                                    <span className={`text-[10px] ${getRealmColor(d.realm)}`}>{getRealmDisplay(d)}</span>
                                  </div>
                                  <span className="text-[10px] text-sect-jade/50">
                                    {curBd ? `原：${buildingName(curBd)}` : (selectedIsResidence ? '无居所' : '空闲')}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        )}
                        <div className="mt-1.5 text-right">
                          <Button size="sm" variant="ghost" className="text-[10px] py-0.5 px-2"
                            onClick={() => setShowAssignPicker(false)}>收起</Button>
                        </div>
                      </div>
                    );
                  })()}

                  {assignedDisciples.length === 0 ? (
                    <div className="text-center py-4 text-[11px] text-sect-jade/40">
                      {selectedIsResidence
                        ? '暂无弟子入住，点击右上角「安排入住」或前往「弟子分配」面板安排'
                        : '暂无弟子在此处修行，点击右上角「分配弟子」或前往「弟子分配」面板安排'}
                    </div>
                  ) : (
                    <div className="space-y-1 max-h-60 overflow-y-auto pr-1">
                      {assignedDisciples.map(disciple => (
                        <div key={disciple.id}
                          className="flex items-center gap-2 px-2 py-1 rounded border border-sect-gold/15 bg-sect-ink-light/30 hover:border-sect-gold/40 transition-colors">
                          <SimpleAvatar seed={disciple.avatarSeed} size={30} status={disciple.status} realm={disciple.realm} name={disciple.name} />
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="font-display text-[11px] text-sect-jade leading-none">
                                {disciple.name}
                              </span>
                              <Badge variant="default" size="sm">{DiscipleStatusNames[disciple.status]}</Badge>
                              <span className={`text-[10px] ${getRealmColor(disciple.realm)}`}>
                                {getRealmDisplay(disciple)}
                              </span>
                              {selectedBuilding.managerId === disciple.id && (
                                <Badge variant="gold" size="sm">
                                  <Crown size={10} className="mr-0.5" />堂主
                                </Badge>
                              )}
                            </div>
                            <div className="flex items-center gap-3 mt-0.5 text-[10px] text-sect-jade/60">
                              <span className="flex items-center gap-0.5">
                                <Sparkles size={10} className="text-sect-gold/60" />
                                灵韵{getTalentLevel(disciple.hiddenTalents.spiritRhythm)}
                              </span>
                              <span className="flex items-center gap-0.5">
                                <TrendingUp size={10} className="text-sect-herb-light/60" />
                                贡献 {disciple.contributionPoints}
                              </span>
                              <span className="flex items-center gap-0.5">
                                <Heart size={10} className="text-red-400/60" />
                                {Math.floor(disciple.age)}岁
                              </span>
                            </div>
                          </div>
                          <div className="text-right shrink-0 flex items-center gap-1">
                            {selectedBuilding.type !== 'cave_mansion' && (
                              <Tooltip content={selectedIsResidence ? `将${disciple.name}移出此居所` : `将${disciple.name}移出此堂口`}>
                                <button
                                  className="text-sect-jade/30 hover:text-red-300 transition-colors"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    if (selectedIsResidence) removeDiscipleFromResidence(disciple.id, selectedBuilding.id);
                                    else assignDiscipleToBuilding(disciple.id, null);
                                  }}
                                >
                                  <X size={12} />
                                </button>
                              </Tooltip>
                            )}
                            <div>
                              <div className="text-[9px] text-sect-jade/60">修为</div>
                              <div className="text-[11px] text-sect-jade leading-none">
                                {Math.floor(disciple.realmProgress)}%
                              </div>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

              </>
            )}

            {selectedBuilding.type === 'secret_library' && (
              <>
                <div className="divider-gold !my-0" />
                <LibraryPanel buildingId={selectedBuilding.id} />
              </>
            )}
          </div>
        )}
      </Modal>
      
    </div>
  );
};
