import React from 'react';
import { useGameStore } from '@/store/gameStore';
import { SectLevelNames } from '@/types/game';
import { useUIStore } from '@/store/uiStore';
import { useReformStore } from '@/store/reformStore';
import { populationTotal } from '@/domain/reform/population';
import { STARTING_FOOD_PER_FARMER } from '@/domain/reform/laborRules';
import { SectIcon } from '@/components/icons/SectIcons';
import { Tooltip } from '@/components/ui/Tooltip';
import { useDevice } from '@/hooks/useDevice';
import { playClick } from '@/utils/sound';
import { TimeControls } from '@/components/TimeControls';
import { SystemMenu } from '@/components/SystemMenu';
import { QuickSoundButton } from '@/components/QuickSoundButton';

/**
 * 顶栏双形态：
 * - PC：一整条「府库天平」，资源同框、不漂浮，左侧印信可开宗门总览。
 * - 紧凑屏：保留原有单行/两行资源排布，时间控件与机关匣仍在同一条 HUD 内。
 */
export const TopBar: React.FC = () => {
  const { isCompact, isPortrait } = useDevice();
  const {
    sectName, sectLevel, reputation, spiritStones, karma,
    disciples, buildings, herbInventory, ironInventory, paperInventory,
    spiritStoneHistory, pendingEvents, openEvent,
  } = useGameStore();
  const { requestView, setShopOpen } = useUIStore();
  const lastEconomy = useReformStore(s => s.lastEconomy);
  const population = useReformStore(s => s.population);
  // laborOverview 每次调用都返回新对象：不能在 selector 里直接算，
  // 否则 useSyncExternalStore 会认定快照持续变化，触发无限重渲染并让整棵树卸载（黑屏）。
  const laborOverviewFn = useReformStore(s => s.laborOverview);
  const laborPreview = React.useMemo(
    () => laborOverviewFn(buildings),
    [laborOverviewFn, buildings],
  );
  const ordinaryPopulation = population.reduce((sum, group) => sum + populationTotal(group), 0);
  const totalPopulation = ordinaryPopulation + disciples.length;

  const activeBuildings = buildings.filter(b => b.status === 'active').length;
  const lastNet = spiritStoneHistory.length > 0
    ? spiritStoneHistory[spiritStoneHistory.length - 1].netIncome
    : null;

  // 粮仓面板：数据来自人口经济层（active 模式月度结算）。首次月结前 lastEconomy 为空，显示占位。
  // 旧档 report 可能缺新字段，全部走安全数值，避免 undefined.toFixed 炸穿整个应用。
  const safeNum = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
  const foodReport = lastEconomy?.report;
  const foodStock = lastEconomy ? Math.floor(safeNum(lastEconomy.stock?.food)) : null;
  const foodProduced = foodReport ? safeNum(foodReport.foodProduced) : 0;
  const foodConsumed = foodReport ? safeNum(foodReport.foodConsumed) : 0;
  const foodNet = foodReport ? foodProduced - foodConsumed : null;
  const foodShortage = foodReport ? safeNum(foodReport.foodShortage) : 0;
  const foodMonths = typeof foodReport?.warningMonthsOfFood === 'number' ? foodReport.warningMonthsOfFood : null;

  const crest = (
    <>
      <div className="command-crest"><span>宗</span></div>
      <div className="min-w-0">
        <div className="command-sect-line">
          <h1 className="command-sect-name">{sectName || '修仙宗门'}</h1>
          <span className="seal-badge text-[10px] px-1">{SectLevelNames[sectLevel]}</span>
        </div>
        <div className="command-sect-sub">山门纪元 · 诸事皆录</div>
      </div>
    </>
  );

  const pendingChip = pendingEvents.length > 0 && (
    <button
      className="command-pending-chip"
      onClick={(e) => { e.stopPropagation(); openEvent(pendingEvents[0].eventId); }}
      title="处理待决异闻"
    >
      <SectIcon name="warning" size={13} strokeWidth={1.8} />
      待决 {pendingEvents.length}
    </button>
  );

  if (isCompact) {
    return (
      <div className="relative z-30 shrink-0 topbar-root topbar-compact">
        <div className="absolute inset-0 topbar-shade pointer-events-none" />
        <div className={`relative ${isPortrait ? 'px-2 py-1' : 'px-1.5 py-1'}`}>
          <div className="flex items-center justify-between gap-2 whitespace-nowrap">
            <button
              className="flex items-center gap-1.5 sect-name-btn min-w-0"
              onClick={() => requestView({ panel: 'sect', tab: 'overview' })}
              title="查看宗门总览"
            >
              <div className="topbar-emblem topbar-emblem-compact shrink-0">
                <span className="font-display text-xs">宗</span>
              </div>
              <div className="text-left min-w-0">
                <div className="flex items-center gap-1.5">
                  <h1 className="font-display text-[13px] text-[var(--gold-200)] tracking-wider truncate max-w-[110px]">
                    {sectName || '修仙宗门'}
                  </h1>
                  <span className="seal-badge text-[10px] px-1">{SectLevelNames[sectLevel]}</span>
                </div>
                {isPortrait ? (
                  <div className="flex items-center gap-2 text-[11.5px] mt-0.5">
                    <span className="text-[var(--gold-300)]">灵石</span>
                    <span className={`font-bold ${spiritStones < 0 ? 'text-red-400' : 'text-[var(--gold-100)]'}`}>{Math.floor(spiritStones)}</span>
                    <span className="text-[var(--ink-500)]">|</span>
                    <span className="text-[var(--gold-300)]">声望</span>
                    <span className="font-bold text-[var(--gold-100)]">{Math.floor(reputation)}</span>
                  </div>
                ) : (
                  <>
                    <span className="text-[11.5px] text-[var(--gold-300)]">灵石</span>
                    <span className={`text-[11.5px] font-bold ${spiritStones < 0 ? 'text-red-400' : 'text-[var(--gold-100)]'}`}>{Math.floor(spiritStones)}</span>
                    <span className="text-[11.5px] text-[var(--gold-300)]">声望</span>
                    <span className="text-[11.5px] font-bold text-[var(--gold-100)]">{Math.floor(reputation)}</span>
                  </>
                )}
              </div>
            </button>

            <div className="flex items-center gap-1.5 shrink-0">
              <TimeControls inline />
              <QuickSoundButton />
              <SystemMenu variant="inline" />
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="relative z-30 shrink-0 topbar-root command-topbar">
      <div className="command-topbar-inner">
        <button
          className="command-identity"
          onClick={() => requestView({ panel: 'sect', tab: 'overview' })}
          title="打开宗门总览"
        >
          {crest}
        </button>

        <div className="command-resources">
          <div className="resource-cell resource-cell-primary">
            <span className="resource-label">灵石</span>
            <b className={spiritStones < 0 ? 'is-danger' : ''}>{Math.floor(spiritStones).toLocaleString()}</b>
          </div>
          <div className="resource-cell">
            <span className="resource-label">声望</span>
            <b>{Math.floor(reputation).toLocaleString()}</b>
          </div>
          <Tooltip position="bottom" content={(
            <div className="space-y-1 text-[11px] min-w-[190px]" style={{ color: '#e8dcc0' }}>
              <div className="mb-1 font-medium">灵石月净</div>
              {lastNet === null ? (
                <>
                  <div style={{ color: 'rgba(232,220,192,0.6)' }}>首次月结完成后显示上月净额。</div>
                  <div>开山首年有「开山贺仪」兜底：前 6 月每月 +90、后 6 月每月 +50 灵石。</div>
                  <div style={{ color: 'rgba(232,220,192,0.6)' }}>点此打开「宗门 → 经济」可看当前建筑与岗位的实时预估。</div>
                </>
              ) : (
                <div>上月净额 {lastNet >= 0 ? '+' : ''}{Math.round(lastNet)} 灵石；点此打开「宗门 → 经济」看明细与实时预估。</div>
              )}
            </div>
          )}>
            <div className="resource-cell">
              <span className="resource-label">月净</span>
              <b className={(lastNet ?? 0) < 0 ? 'is-danger' : 'is-good'}>
                {lastNet === null ? '待结算' : `${lastNet >= 0 ? '+' : ''}${Math.round(lastNet)}`}
              </b>
            </div>
          </Tooltip>
          <Tooltip position="bottom" content={(
            <div className="space-y-1 text-[11px] min-w-[200px]" style={{ color: '#e8dcc0' }}>
              <div className="mb-1 font-medium">宗门人口 {totalPopulation}</div>
              <div className="flex justify-between"><span style={{ color: 'rgba(232,220,192,0.6)' }}>普通劳力/家眷</span><span>{ordinaryPopulation} 人</span></div>
              <div className="flex justify-between"><span style={{ color: 'rgba(232,220,192,0.6)' }}>门下弟子</span><span>{disciples.length} 名</span></div>
              <div className="pt-1 text-[9px]" style={{ color: 'rgba(232,220,192,0.5)' }}>此处是两者合计。月报「人口」只统计门下弟子（{disciples.length}），口径不同并非漏记。</div>
            </div>
          )}>
            <div className="resource-cell">
              <span className="resource-label">宗门人口</span>
              <b>{totalPopulation}</b>
            </div>
          </Tooltip>
          <div className="resource-cell">
            <span className="resource-label">殿宇</span>
            <b>{activeBuildings}<i>/{buildings.length}</i></b>
          </div>
          <div className="resource-cell resource-cell-stock">
            <span className="resource-label">库藏</span>
            <b>药 {Math.floor(herbInventory)} · 铁 {Math.floor(ironInventory)} · 纸 {Math.floor(paperInventory)}</b>
          </div>
          <Tooltip position="bottom" content={(
            <div className="space-y-1 text-[11px] min-w-[190px]" style={{ color: '#e8dcc0' }}>
              <div className="mb-1 font-medium">粮仓 · 人口口粮</div>
              {foodReport ? (
                <>
                  <div className="flex justify-between"><span style={{ color: 'rgba(232,220,192,0.6)' }}>供养人口</span><span>{Math.round(foodReport.population)} 人</span></div>
                  <div className="flex justify-between"><span style={{ color: 'rgba(232,220,192,0.6)' }}>本月产粮</span><span style={{ color: '#9fd0b0' }}>+{foodProduced.toFixed(0)}</span></div>
                  <div className="flex justify-between"><span style={{ color: 'rgba(232,220,192,0.6)' }}>本月耗粮</span><span style={{ color: '#e89a90' }}>−{foodConsumed.toFixed(0)}</span></div>
                  <div className="flex justify-between"><span style={{ color: 'rgba(232,220,192,0.6)' }}>当前存粮</span><span>{foodStock ?? 0}</span></div>
                  {foodShortage > 0 && <div style={{ color: '#e89a90' }}>粮食缺口 {foodShortage.toFixed(0)}，人口健康与士气下降</div>}
                  {foodMonths !== null && <div className="pt-1" style={{ color: 'rgba(232,220,192,0.6)' }}>现有存粮约可支撑 {foodMonths.toFixed(1)} 个月</div>}
                  <div className="flex justify-between"><span style={{ color: 'rgba(232,220,192,0.6)' }}>当前班次预计</span><span>{Math.min(laborPreview.farming, laborPreview.farmSlots) * STARTING_FOOD_PER_FARMER - (foodReport.foodDemand ?? 100) >= 0 ? '+' : ''}{Math.min(laborPreview.farming, laborPreview.farmSlots) * STARTING_FOOD_PER_FARMER - (foodReport.foodDemand ?? 100)} 份/月</span></div>
                  <div className="flex justify-between"><span style={{ color: 'rgba(232,220,192,0.6)' }}>杂役堂上工</span><span>{Math.min(laborPreview.servantWork, laborPreview.servantSlots)} 人</span></div>
                  <div className="pt-1 text-[9px]" style={{ color: 'rgba(232,220,192,0.5)' }}>存粮和产需为上次实结；「当前班次预计」按此刻排班估算。</div>
                </>
              ) : (
                <div style={{ color: 'rgba(232,220,192,0.6)' }}>首次月度结算后显示粮仓数据。</div>
              )}
            </div>
          )}>
            <div className="resource-cell">
              <span className="resource-label">口粮</span>
              <b className={(foodNet ?? 0) < 0 ? 'is-danger' : 'is-good'}>
                {foodStock === null ? '待结算' : `${foodStock}${foodNet === null ? '' : ` (${foodNet >= 0 ? '+' : ''}${foodNet.toFixed(0)})`}`}
              </b>
            </div>
          </Tooltip>
          <div className="resource-cell">
            <span className="resource-label">正邪</span>
            <b className={karma > 0 ? 'is-good' : karma < 0 ? 'is-danger' : ''}>
              {karma > 0 ? '+' : ''}{karma}
            </b>
          </div>
        </div>

        <div className="command-topbar-tail">
          {pendingChip}
          <button
            type="button"
            className="command-market-button"
            onClick={() => { playClick(); setShopOpen(true); }}
            title="打开坊市"
          >
            <SectIcon name="shop" size={15} strokeWidth={1.8} />
            <span>坊市</span>
          </button>
          <QuickSoundButton />
        </div>
      </div>
    </div>
  );
};
