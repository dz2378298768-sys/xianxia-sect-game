import React, { useState, useMemo } from 'react';
import { useGameStore } from '@/store/gameStore';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { SectIcon } from '@/components/icons/SectIcons';
import { SimpleAvatar } from '@/components/ui/Avatar';
import {
  TrialTypeNames, TrialTypeIcons, TrialDifficultyNames,
} from '@/types/game';
import type { Trial, TrialDifficulty } from '@/types/game';
import type { IconName } from '@/components/icons/SectIcons';
import type { Disciple } from '@/types/disciple';

function getRealmColor(realm: string): string {
  const colors: Record<string, string> = {
    mortal: 'text-[var(--ink-300)]',
    qi: 'text-blue-400',
    foundation: 'text-[var(--jade-light)]',
    golden: 'text-[var(--gold-300)]',
    nascent: 'text-purple-400',
    spirit: 'text-[var(--cinnabar)]',
  };
  return colors[realm] || 'text-[var(--ink-300)]';
}
import { assistantRiskMultiplier, calculateDiscipleCombatPower, estimateTrialSuccessRate } from '@/utils/gameLogic';
import { canDispatchTrial, canExplore, canExploreAssistant } from '@/domain/dispatchEligibility';
import { observatoryRiskMultiplier } from '@/domain/specialBuildings';
import { getRealmDisplay, DiscipleStatusNames } from '@/types/disciple';
import { EXPLORATION_REGIONS } from '@/data/exploration';
import { groupTrialHistory } from '@/domain/trialHistory';
import { Compass, Lock, Map } from 'lucide-react';

// 难度样式
const DIFF_STYLE: Record<TrialDifficulty, string> = {
  easy: 'text-[var(--jade-light)] border-[var(--jade-light)]/30 bg-[var(--jade-light)]/10',
  normal: 'text-[var(--gold-300)] border-[var(--gold-300)]/30 bg-[var(--gold-300)]/10',
  hard: 'text-orange-400 border-orange-400/30 bg-orange-400/10',
  extreme: 'text-red-400 border-red-400/30 bg-red-400/10',
};

// ===== 试炼卡片 =====
const TrialCard: React.FC<{ trial: Trial }> = ({ trial }) => {
  const store = useGameStore();
  const [showDispatch, setShowDispatch] = useState(false);
  const [dispatchError, setDispatchError] = useState<string | null>(null);
  const { disciples } = useGameStore();

  // 可派遣弟子：与 store 共用 canDispatchTrial（含 ADULT_AGE 成年门槛与学秘籍/突破/在途过滤），按战力降序
  const availableDisciples = useMemo(() =>
    [...disciples.filter(d => canDispatchTrial(d).ok)]
      .sort((a, b) => calculateDiscipleCombatPower(b) - calculateDiscipleCombatPower(a)),
    [disciples],
  );

  const assignedDisciple = trial.assignedDiscipleId
    ? disciples.find(d => d.id === trial.assignedDiscipleId)
    : null;

  const isCompleted = trial.status === 'completed';
  const isFailed = trial.status === 'failed';
  const isInProgress = trial.status === 'in_progress';

  return (
    <div className={`trial-card trial-card--${trial.difficulty} trial-card--${trial.status}`}>
      <div className="trial-card-header">
        <div className="flex items-center gap-1.5">
          <SectIcon name={TrialTypeIcons[trial.type] as IconName} size={14} strokeWidth={1.8} className="text-[var(--gold-300)]" />
          <span className="font-display text-sm text-[var(--gold-200)]">{trial.name}</span>
        </div>
        <span className={`text-[9px] px-1.5 py-0.5 rounded border ${DIFF_STYLE[trial.difficulty]}`}>
          {TrialDifficultyNames[trial.difficulty]}
        </span>
      </div>

      <div className="text-[10px] text-[var(--ink-300)] mb-2 leading-relaxed line-clamp-2">
        {trial.description}
      </div>

      <div className="grid grid-cols-3 gap-1 text-[9px] text-center mb-2">
        <div className="bg-[rgba(30,40,60,0.6)] rounded px-1 py-0.5">
          <div className="text-[var(--ink-400)]">类型</div>
          <div className="text-[var(--gold-300)]">{TrialTypeNames[trial.type]}</div>
        </div>
        <div className="bg-[rgba(30,40,60,0.6)] rounded px-1 py-0.5">
          <div className="text-[var(--ink-400)]">建议战力</div>
          <div className="text-[var(--cinnabar)]">{trial.requiredPower}</div>
        </div>
        <div className="bg-[rgba(30,40,60,0.6)] rounded px-1 py-0.5">
          <div className="text-[var(--ink-400)]">耗时</div>
          <div className="text-[var(--jade-light)]">{trial.durationMonths}个月</div>
        </div>
      </div>

      {/* 成功率预估：与结算同一公式；进行中按实际派遣弟子，可派遣时按建议战力 */}
      <div className="flex justify-between text-[9px] text-[var(--ink-400)] mb-2">
        <span>
          成功率{' '}
          <span className="text-[var(--jade-light)] font-medium">
            {Math.round(estimateTrialSuccessRate(trial, assignedDisciple ?? null) * 100)}%
          </span>
        </span>
        <span>
          失败后受伤 <span className="text-orange-400">{Math.round(trial.injuryRate * 100)}%</span>
        </span>
      </div>

      {/* 奖励预览 */}
      <div className="text-[9px] text-[var(--ink-400)] mb-2">
        <span className="text-[var(--gold-300)]">奖励：</span>{trial.rewards.description}
      </div>

      {/* 进行中：进度条 */}
      {isInProgress && assignedDisciple && (
        <div className="mb-2">
          <div className="flex justify-between text-[9px] text-[var(--ink-400)] mb-0.5">
            <span className="text-[var(--jade-light)]">{assignedDisciple.name} 执行中</span>
            <span>{Math.floor(trial.progress)}%</span>
          </div>
          <div className="h-1.5 rounded-full bg-[rgba(30,40,60,0.6)] overflow-hidden">
            <div className="h-full bg-gradient-to-r from-[var(--gold-500)] to-[var(--gold-300)] transition-all" style={{ width: `${trial.progress}%` }} />
          </div>
          <button
            onClick={() => store.cancelTrial(trial.id)}
            className="w-full mt-1.5 text-[10px] py-1 rounded border border-red-400/30 text-red-400 hover:bg-red-400/10 transition-colors"
          >
            取消试炼
          </button>
        </div>
      )}

      {/* 已完成/失败 */}
      {(isCompleted || isFailed) && (
        <div className={`text-center text-[10px] py-1 rounded ${isCompleted ? 'bg-[var(--jade-light)]/10 text-[var(--jade-light)]' : 'bg-red-400/10 text-red-400'}`}>
          {isCompleted ? '试炼完成' : '试炼失败'}
        </div>
      )}

      {/* 可用：派遣按钮 */}
      {trial.status === 'available' && (
        <button
          onClick={() => { setDispatchError(null); setShowDispatch(!showDispatch); }}
          className="w-full text-[11px] py-1.5 rounded border border-[var(--gold-300)]/30 text-[var(--gold-300)] hover:bg-[var(--gold-300)]/10 transition-colors flex items-center justify-center gap-1.5"
        >
          <SectIcon name="disciple" size={12} strokeWidth={1.8} />
          {showDispatch ? '收起' : '派遣弟子'}
        </button>
      )}

      {/* 弟子选择列表 */}
      {showDispatch && trial.status === 'available' && (
        <div className="mt-2 p-2 rounded bg-[rgba(20,28,40,0.8)] border border-[var(--gold-300)]/15 max-h-48 overflow-y-auto">
          {dispatchError && (
            <div className="mb-1.5 px-2 py-1 rounded bg-red-500/10 border border-red-400/30 text-[10px] text-red-400">
              {dispatchError}
            </div>
          )}
          {availableDisciples.length === 0 ? (
            <div className="text-center text-[10px] text-[var(--ink-400)] py-2">暂无可派遣弟子</div>
          ) : (
            availableDisciples.map(d => {
              const power = calculateDiscipleCombatPower(d);
              const powerOk = power >= trial.requiredPower;
              return (
                <button
                  key={d.id}
                  onClick={() => {
                    const r = store.dispatchDiscipleToTrial(trial.id, d.id);
                    if (!r.ok) {
                      setDispatchError(r.reason || '派遣失败，请检查弟子当前状态');
                      return;
                    }
                    setDispatchError(null);
                    setShowDispatch(false);
                  }}
                  className="w-full flex items-center gap-2 px-2 py-1.5 rounded hover:bg-[var(--gold-300)]/10 transition-colors border border-transparent hover:border-[var(--gold-300)]/20 mb-0.5"
                >
                  <SimpleAvatar seed={d.avatarSeed} size={26} status={d.status} realm={d.realm} name={d.name} />
                  <div className="flex-1 min-w-0 text-left">
                    <div className="text-[11px] text-[var(--gold-200)] truncate">{d.name}</div>
                    <div className={`text-[9px] ${getRealmColor(d.realm)}`}>
                      {getRealmDisplay(d)} · {DiscipleStatusNames[d.status]}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className={`text-[10px] font-bold ${powerOk ? 'text-[var(--jade-light)]' : 'text-orange-400'}`}>
                      {power}
                    </div>
                    <div className="text-[8.5px] text-[var(--ink-400)]">
                      成功率 {Math.round(estimateTrialSuccessRate(trial, d) * 100)}%
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>
      )}
    </div>
  );
};

// ===== 探索游历子组件 =====
interface ExplorationSectionProps {
  disciples: Disciple[];
  trials: Trial[];
  initiateExploration: (regionId: string, discipleId: string, gatherHerbs?: boolean, assistantId?: string) => { ok: boolean; reason?: string };
  unlockedRegions: string[];
  autoExploreRegions: Record<string, boolean>;
  toggleAutoExplore: (regionId: string) => void;
  explorationMapFragments: number;
  hasCompleteMap: boolean;
}

const ExplorationSection: React.FC<ExplorationSectionProps> = ({
  disciples, trials, initiateExploration, unlockedRegions,
  autoExploreRegions, toggleAutoExplore, explorationMapFragments, hasCompleteMap,
}) => {
  // 每个区域独立管理选择的弟子（key=regionId, value=discipleId）
  const [selectedByRegion, setSelectedByRegion] = useState<Record<string, string | null>>({});
  const [gatherHerbs, setGatherHerbs] = useState(false);
  const [assistantId, setAssistantId] = useState('');
  const [dispatchMsg, setDispatchMsg] = useState<string | null>(null);

  // 探索区域配置
  const regions = EXPLORATION_REGIONS;
  // 观星台：探索风险乘区（无观星台时为 1）
  const obsRisk = observatoryRiskMultiplier(useGameStore(s => s.buildings));

  // 进行中的探索试炼
  const activeExplorations = trials.filter(
    t => t.type.startsWith('explore_') && t.status === 'in_progress'
  );

  // 可派遣的探索领队：与 store 共用 canExplore（含成年、非在途、非突破、非学秘籍）
  const availableDisciples = [...disciples.filter(
    d => canExplore(d).ok
  )].sort((a, b) => calculateDiscipleCombatPower(b) - calculateDiscipleCombatPower(a));

  const handleDispatch = (regionId: string) => {
    const discipleId = selectedByRegion[regionId];
    if (!discipleId || discipleId === '_open_') {
      setDispatchMsg('请先选择弟子');
      return;
    }
    const result = initiateExploration(regionId, discipleId, regionId === 'outer' && gatherHerbs, regionId === 'outer' && assistantId ? assistantId : undefined);
    if (result.ok && regionId === 'outer') setAssistantId('');
    setDispatchMsg(result.ok ? '探索队伍已出发！' : (result.reason ?? '派遣失败'));
    if (result.ok) {
      setSelectedByRegion(prev => ({ ...prev, [regionId]: null }));
    }
    setTimeout(() => setDispatchMsg(null), 3000);
  };

  return (
    <div className="space-y-6">
      {/* 地图碎片进度 */}
      <div className="flex items-center gap-4 text-xs text-sect-jade/70 px-1">
        <div className="flex items-center gap-1">
          <Map size={14} className="text-sky-400" />
          <span>地图碎片：</span>
          <span className="text-sky-400 font-bold">{explorationMapFragments}/3</span>
          {explorationMapFragments >= 3 && (
            <span className="text-green-400 ml-1">✓ 已拼合</span>
          )}
        </div>
        <div className="flex items-center gap-1">
          <Map size={14} className="text-amber-400" />
          <span>完整地图：</span>
          {hasCompleteMap ? (
            <span className="text-green-400 font-bold">已获得</span>
          ) : (
            <span className="text-sect-jade/40">未获得</span>
          )}
        </div>
      </div>

      {/* 进行中的探索 */}
      {activeExplorations.length > 0 && (
        <Card className="p-4">
          <h2 className="font-display text-base text-sky-400 mb-3 flex items-center gap-2">
            <Compass size={16} />
            探索进行中
          </h2>
          <div className="space-y-2">
            {activeExplorations.map(t => {
              const disciple = disciples.find(d => d.id === t.assignedDiscipleId);
              const progress = t.progress;
              return (
                <div key={t.id} className="flex items-center gap-3 p-2 rounded bg-white/5">
                  <div className="w-8 h-8 rounded-full bg-sky-500/20 flex items-center justify-center">
                    <Compass size={14} className="text-sky-400" />
                  </div>
                  <div className="flex-1">
                    <div className="text-sm text-sect-jade">{t.name}</div>
                    <div className="text-xs text-sect-jade/60">
                      队长 {disciple?.name ?? '未知'} · 计划 {t.durationMonths} 个月
                      <button className="ml-2 underline" onClick={() => useGameStore.getState().cancelTrial(t.id)}>撤回全队（放弃奖励）</button>
                    </div>
                  </div>
                  <div className="text-xs text-sky-400">
                    {Math.round(progress)}%
                  </div>
                  <div className="w-16 h-1.5 rounded-full bg-gray-700">
                    <div className="h-full rounded-full bg-gradient-to-r from-sky-500 to-sky-400" style={{ width: `${Math.min(100, progress)}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      )}

      {/* 探索区域 */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {regions.map(region => {
          const candidates = availableDisciples.filter(d => region.id !== 'outer' || d.id !== assistantId);
          const captain = candidates.find(d => d.id === selectedByRegion[region.id]);
          const isUnlocked = unlockedRegions.includes(region.id);
          const isActive = activeExplorations.some(t => t.type === region.trialType);
          // 自动探索默认开启，只有显式关闭过才显示为关
          const autoOn = autoExploreRegions[region.id] !== false;
          return (
            <Card key={region.id} className={`p-4 ${!isUnlocked ? 'opacity-50' : ''}`}>
              <div className="flex items-start justify-between mb-3">
                <div className="flex items-center gap-3">
                  <div className={`w-12 h-12 rounded-full flex items-center justify-center ${
                    !isUnlocked ? 'bg-gray-500/20' : 'bg-sky-500/20'
                  }`}>
                    {!isUnlocked ? (
                      <Lock size={20} className="text-gray-500" />
                    ) : (
                      <Compass size={20} className="text-sky-400" />
                    )}
                  </div>
                  <div>
                    <h3 className="font-display text-sect-jade">{region.name}</h3>
                    <div className="text-[10px] text-sect-jade/60 flex items-center gap-2">
                      <span>建议战力 ≥{region.minPower.toLocaleString()}</span>
                      <span>耗时 {region.baseDurationMonths}个月</span>
                    </div>
                  </div>
                </div>
                {isUnlocked && (
                  <button
                    onClick={() => toggleAutoExplore(region.id)}
                    className={`flex items-center gap-1 px-2 py-0.5 rounded text-[10px] border transition-all ${
                      autoOn
                        ? 'bg-[rgba(74,122,107,0.2)] border-[var(--jade-light)]/50 text-[var(--jade-light)]'
                        : 'border-[var(--ink-400)]/30 text-[var(--ink-300)] hover:border-[var(--jade-light)]/30'
                    }`}
                    title={autoOn ? '自动探索已开启' : '点击开启自动探索'}
                  >
                    <span className={autoOn ? '' : 'opacity-40'}>自动</span>
                    <span className={`inline-block w-6 h-3 rounded-full relative transition-all ${
                      autoOn ? 'bg-[var(--jade-light)]/60' : 'bg-[var(--ink-400)]/30'
                    }`}>
                      <span className={`absolute top-0.5 w-2 h-2 rounded-full bg-white transition-all ${
                        autoOn ? 'left-3.5' : 'left-0.5'
                      }`} />
                    </span>
                  </button>
                )}
              </div>

              <p className="text-xs text-sect-jade/60 mb-3 leading-relaxed">
                {region.description}
              </p>

              {isUnlocked && !isActive ? (
                <div className="space-y-2">
                  {region.id === 'outer' && <div className="space-y-2 text-xs text-sect-jade">
                    <label>此行目的 <select value={gatherHerbs ? 'herbs' : 'scout'} onChange={e => setGatherHerbs(e.target.value === 'herbs')}>
                      <option value="scout">巡山 · 成功得10灵石、3声望、5灵草</option>
                      <option value="herbs">采药 · 花8灵石，成功得24灵草供炼丹</option>
                    </select></label>
                    <label className="block">随行弟子 <select value={assistantId} onChange={e => setAssistantId(e.target.value)}>
                      <option value="">队长独行</option>
                      {availableDisciples.filter(d => d.id !== selectedByRegion.outer && canExploreAssistant(d).ok).map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
                    </select></label>
                    <p>{captain ? `预计失败率：独行 ${(100 * Math.max(0.02, region.riskRate * obsRisk / Math.max(0.5, calculateDiscipleCombatPower(captain) / Math.max(1, region.minPower)))).toFixed(1)}%，当前编队 ${(100 * Math.max(0.02, region.riskRate * obsRisk * assistantRiskMultiplier(availableDisciples.find(d => d.id === assistantId), gatherHerbs) / Math.max(0.5, calculateDiscipleCombatPower(captain) / Math.max(1, region.minPower)))).toFixed(1)}%。` : '选择队长后可比较失败率。'}携伴另需5灵石，成功后随行者得1点实战经验。战斗专精擅护队，丹道专精擅采药，实战经验可进一步降险。{obsRisk < 1 ? `观星台已为探索降险 ${Math.round((1 - obsRisk) * 100)}%。` : ''}</p>
                  </div>}
                  {/* 选中弟子显示 */}
                  <button
                    onClick={() => setSelectedByRegion(prev => ({ ...prev, [region.id]: prev[region.id] ? null : '_open_' }))}
                    className="w-full text-xs px-2 py-1.5 rounded border border-white/20 text-sect-jade flex items-center justify-between transition-colors"
                    style={{
                      background: selectedByRegion[region.id] && selectedByRegion[region.id] !== '_open_'
                        ? 'rgba(56,189,248,0.15)'
                        : 'rgba(255,255,255,0.05)',
                    }}
                  >
                    {captain ? (
                      <span>
                        {captain.name}
                        <span className="text-sect-jade/50 ml-1">
                          战力 {Math.floor(calculateDiscipleCombatPower(captain)).toLocaleString()}
                        </span>
                      </span>
                    ) : (
                      <span className="text-sect-jade/50">选择派遣弟子...</span>
                    )}
                    <span className="text-sect-jade/40">{selectedByRegion[region.id] === '_open_' ? '▲' : '▼'}</span>
                  </button>

                  {/* 弟子列表（展开） */}
                  {selectedByRegion[region.id] === '_open_' && (
                    <div className="p-1.5 rounded border border-sky-500/20 bg-[rgba(20,28,40,0.95)] max-h-48 overflow-y-auto space-y-0.5">
                      {candidates.length === 0 ? (
                        <div className="text-center text-[10px] text-sect-jade/40 py-2">暂无可派遣弟子</div>
                      ) : (
                        candidates.map(d => (
                          <button
                            key={d.id}
                            onClick={() => setSelectedByRegion(prev => ({ ...prev, [region.id]: d.id }))}
                            className="w-full flex items-center gap-2 px-2 py-1.5 rounded hover:bg-sky-500/10 transition-colors text-left"
                          >
                            <SimpleAvatar seed={d.avatarSeed} size={24} status={d.status} realm={d.realm} name={d.name} />
                            <div className="flex-1 min-w-0">
                              <div className="text-[11px] text-sect-jade truncate">{d.name}</div>
                              <div className="text-[9px] text-sect-jade/50">
                                {getRealmDisplay(d)} · {DiscipleStatusNames[d.status]}
                              </div>
                            </div>
                            <div className="text-[10px] text-sky-400 font-bold">
                              {Math.floor(calculateDiscipleCombatPower(d)).toLocaleString()}
                            </div>
                          </button>
                        ))
                      )}
                    </div>
                  )}

                  <button
                    onClick={() => handleDispatch(region.id)}
                    disabled={!captain}
                    className="w-full text-xs py-1.5 rounded transition-all"
                    style={{
                      background: selectedByRegion[region.id] && selectedByRegion[region.id] !== '_open_'
                        ? 'rgba(56,189,248,0.2)'
                        : 'rgba(255,255,255,0.05)',
                      border: `1px solid ${
                        selectedByRegion[region.id] && selectedByRegion[region.id] !== '_open_'
                          ? 'rgba(56,189,248,0.4)'
                          : 'rgba(255,255,255,0.1)'
                      }`,
                      color: selectedByRegion[region.id] && selectedByRegion[region.id] !== '_open_'
                        ? 'var(--gold-200)'
                        : 'var(--ink-400)',
                    }}
                  >
                    派遣探索
                  </button>
                  {dispatchMsg && (
                    <div className={`text-xs text-center ${dispatchMsg.includes('失败') ? 'text-red-400' : 'text-green-400'}`}>
                      {dispatchMsg}
                    </div>
                  )}
                </div>
              ) : !isUnlocked ? (
                <div className="text-xs text-sect-jade/40 text-center py-2">
                  <Lock size={12} className="inline mr-1" />
                  {region.unlockHint}
                </div>
              ) : (
                <div className="text-xs text-sky-400 text-center py-2 animate-pulse">
                  探索中...
                </div>
              )}
            </Card>
          );
        })}
      </div>
    </div>
  );
};

// ===== 主面板 =====
type WorldTab = 'trials' | 'exploration';

export const WorldPanel: React.FC = () => {
  const store = useGameStore();
  const { trials, disciples, autoTrialEnabled, toggleAutoTrial, refreshTrials } = store;
  const [activeTab, setActiveTab] = useState<WorldTab>('trials');
  const [showHistory, setShowHistory] = useState(false);
  // 四方分区的「世界」页：只保留试炼与探索；外交契约统一在「区域」页。
  // 试炼统计（排除探索类型试炼，探索有独立页签）
  const isNormalTrial = (t: Trial) => !t.type.startsWith('explore_');
  const availableTrials = trials.filter(t => t.status === 'available' && isNormalTrial(t));
  const inProgressTrials = trials.filter(t => t.status === 'in_progress' && isNormalTrial(t));
  const completedTrials = trials.filter(t => t.status === 'completed' && isNormalTrial(t));
  const failedTrials = trials.filter(t => t.status === 'failed' && isNormalTrial(t));
  // 历年刷新会积累大量同名试炼，直接平铺会重复堆满界面。
  // 按「名称+难度」归并为一条历史记录，默认折叠，展开才看明细。
  const historyGroups = groupTrialHistory([...completedTrials, ...failedTrials]);

  return (
    <div className="panel-sheet">
      <p className="text-[11.5px] text-[var(--ink-400)]">
        试炼与探索独立于区域外交系统，执行结果不会重复计入外交结算。
      </p>

      {/* 子页签 */}
      <div className="flex gap-1.5 overflow-x-auto scrollbar-none">
        <button
          onClick={() => setActiveTab('trials')}
          className={`filter-chip ${
            activeTab === 'trials'
              ? 'bg-[var(--gold-300)]/15 text-[var(--gold-300)] border border-[var(--gold-300)]/40'
              : ''
          }`}
        >
          <SectIcon name="sword" size={14} strokeWidth={1.8} />
          试炼
          {availableTrials.length > 0 && (
            <span className="text-[9px] bg-[var(--cinnabar)] text-white rounded-full px-1.5 py-0.5">{availableTrials.length}</span>
          )}
        </button>
        <button
          onClick={() => setActiveTab('exploration')}
          className={`filter-chip ${
            activeTab === 'exploration'
              ? 'bg-[var(--gold-300)]/15 text-[var(--gold-300)] border border-[var(--gold-300)]/40'
              : ''
          }`}
        >
          <Compass size={14} className="text-sky-400" />
          探索游历
        </button>
      </div>


      {/* ===== 试炼页签 ===== */}
      {activeTab === 'trials' && (
        <>
          {/* 试炼统计 */}
          <div className="grid grid-cols-4 gap-2">
            <div className="bg-[rgba(30,40,60,0.4)] rounded-lg p-2 text-center border border-[var(--gold-300)]/10">
              <div className="text-[10px] text-[var(--ink-400)]">可接取</div>
              <div className="font-display text-base text-[var(--gold-300)]">{availableTrials.length}</div>
            </div>
            <div className="bg-[rgba(30,40,60,0.4)] rounded-lg p-2 text-center border border-[var(--jade-light)]/10">
              <div className="text-[10px] text-[var(--ink-400)]">进行中</div>
              <div className="font-display text-base text-[var(--jade-light)]">{inProgressTrials.length}</div>
            </div>
            <div className="bg-[rgba(30,40,60,0.4)] rounded-lg p-2 text-center border border-[var(--jade-light)]/10">
              <div className="text-[10px] text-[var(--ink-400)]">已完成</div>
              <div className="font-display text-base text-[var(--jade-light)]">{completedTrials.length}</div>
            </div>
            <div className="bg-[rgba(30,40,60,0.4)] rounded-lg p-2 text-center border border-red-400/10">
              <div className="text-[10px] text-[var(--ink-400)]">已失败</div>
              <div className="font-display text-base text-red-400">{failedTrials.length}</div>
            </div>
          </div>

          <Card>
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <h2 className="font-display text-sm text-gold-gradient">试炼任务</h2>
                <Badge variant="default" size="sm">{trials.length} 项</Badge>
              </div>
              {/* 试炼操作按钮区 */}
              <div className="flex items-center gap-2">
                {/* 刷新试炼按钮 */}
                <button
                  onClick={() => refreshTrials()}
                  className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs border border-[var(--ink-400)]/30 text-[var(--ink-300)] hover:border-[var(--gold-400)]/50 hover:text-[var(--gold-300)] transition-all"
                  title="立即刷新试炼列表（按本宗当前战力重新生成）"
                >
                  <SectIcon name="sword" size={12} strokeWidth={1.8} />
                  <span>刷新试炼</span>
                </button>
                {/* 自动试炼开关 */}
                <button
                  onClick={() => toggleAutoTrial()}
                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs border transition-all ${
                    autoTrialEnabled
                      ? 'bg-[rgba(74,122,107,0.2)] border-[var(--jade-light)]/50 text-[var(--jade-light)]'
                      : 'border-[var(--ink-400)]/30 text-[var(--ink-300)] hover:border-[var(--jade-light)]/30'
                  }`}
                  title={autoTrialEnabled ? '已开启：每月自动派遣空闲弟子执行可完成的试炼' : '点击开启：每月自动派遣空闲弟子执行可完成的试炼'}
                >
                  <SectIcon name="talisman" size={12} strokeWidth={1.8} />
                  <span>自动试炼</span>
                  <span className={`ml-0.5 inline-block w-7 h-3.5 rounded-full relative transition-all ${
                    autoTrialEnabled ? 'bg-[var(--jade-light)]/60' : 'bg-[var(--ink-400)]/30'
                  }`}>
                    <span className={`absolute top-0.5 w-2.5 h-2.5 rounded-full bg-white transition-all ${
                      autoTrialEnabled ? 'left-4' : 'left-0.5'
                    }`} />
                  </span>
                </button>
              </div>
            </div>

            <p className="text-sect-jade/50 text-xs mb-3 leading-relaxed">
              每年自动刷新适合本宗战力的试炼任务。派遣弟子执行可获取灵石、声望、原料、贡献等奖励。
              弟子战力越高成功率越大，失败可能受伤修为倒退。
              {autoTrialEnabled && <span className="text-[var(--jade-light)]">已开启自动试炼：每月自动派遣空闲弟子执行可完成的试炼。</span>}
            </p>

            {availableTrials.length + inProgressTrials.length === 0 && historyGroups.length === 0 ? (
              <div className="text-center py-8 text-sect-jade/40 text-sm">
                眼下没有合适的试炼。点击「刷新试炼」重新寻访，或等待来年刷新。
              </div>
            ) : (
              <div className="space-y-4">
                {/* 可接取 / 进行中：一张一张展示，玩家要操作 */}
                {(availableTrials.length > 0 || inProgressTrials.length > 0) && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {[...availableTrials, ...inProgressTrials].map(trial => (
                      <TrialCard key={trial.id} trial={trial} />
                    ))}
                  </div>
                )}
                {/* 历史记录：同名归并 + 默认折叠，不再逐年重复堆满屏幕 */}
                {historyGroups.length > 0 && (
                  <div className="border-t border-[var(--ink-400)]/20 pt-3">
                    <button
                      onClick={() => setShowHistory(v => !v)}
                      className="w-full flex items-center justify-between px-3 py-2 rounded-lg border border-[var(--ink-400)]/25 text-[11px] text-[var(--ink-300)] hover:border-[var(--gold-300)]/40 hover:text-[var(--gold-300)] transition-all"
                    >
                      <span>
                        历史记录 · {historyGroups.length} 类试炼（累计 {completedTrials.length + failedTrials.length} 次）
                      </span>
                      <span>{showHistory ? '收起 ▲' : '展开 ▼'}</span>
                    </button>
                    {showHistory && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 mt-2">
                        {historyGroups.map(g => {
                          const key = `${g.name}|${g.difficulty}`;
                          return (
                            <div key={key} className="flex items-center justify-between gap-2 rounded-lg border border-[var(--ink-400)]/15 bg-[rgba(30,40,60,0.35)] px-3 py-2">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <span className="font-display text-[11px] text-[var(--gold-200)] truncate">{g.name}</span>
                                <span className={`text-[9px] px-1.5 py-0.5 rounded border shrink-0 ${DIFF_STYLE[g.difficulty]}`}>
                                  {TrialDifficultyNames[g.difficulty]}
                                </span>
                              </div>
                              <span className="text-[10px] text-[var(--ink-400)] shrink-0">
                                成 {g.completed} · 败 {g.failed}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </Card>
        </>
      )}

      {/* ===== 探索游历页签 ===== */}
      {activeTab === 'exploration' && (
        <ExplorationSection
          disciples={disciples}
          trials={trials}
          initiateExploration={store.initiateExploration}
          unlockedRegions={store.unlockedExplorationRegions}
          autoExploreRegions={store.autoExploreRegions}
          toggleAutoExplore={store.toggleAutoExplore}
          explorationMapFragments={store.explorationMapFragments}
          hasCompleteMap={store.hasCompleteMap}
        />
      )}
    </div>
  );
};
