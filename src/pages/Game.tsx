import React, { useState, useEffect, useRef } from 'react';
import { useGameStore } from '@/store/gameStore';
import { useUIStore } from '@/store/uiStore';
import { MountainScene } from '@/components/MountainScene';
import { TopBar } from '@/components/TopBar';
import { QuickRail } from '@/components/QuickRail';
import { RailModals, type RailModal } from '@/components/RailModals';
import { BottomNav } from '@/components/BottomNav';
import { MainMenu } from '@/components/MainMenu';
import { MonthlyReportModal } from '@/components/MonthlyReportModal';
import { BuildingsPanel } from '@/components/BuildingsPanel';
import { DisciplesPanel } from '@/components/DisciplesPanel';
import { WarehousePanel } from '@/components/WarehousePanel';
import { OverviewPanel } from '@/components/OverviewPanel';
import { RulesPanel } from '@/components/RulesPanel';
import { SectInfoDrawer } from '@/components/SectInfoDrawer';
import { WorldPanel } from '@/components/WorldPanel';
import { ActivitiesPanel } from '@/components/ActivitiesPanel';
import { EventHistoryModal } from '@/components/EventHistoryModal';
import { useDevice } from '@/hooks/useDevice';
import { useModalPause } from '@/hooks/useModalPause';
import { TimeControls } from '@/components/TimeControls';
import { GameClock } from '@/components/GameClock';
import { EventModal } from '@/components/EventModal';
import { ShopPanel } from '@/components/ShopPanel';
import { OpeningGuideModal } from '@/components/OpeningGuideModal';
import { SiegeReportModal } from '@/components/SiegeReportModal';
import { SectCombatPanel } from '@/components/SectCombatPanel';
import { ChoiceEventModal } from '@/components/ChoiceEventModal';
import { ExplorationEncounterModal } from '@/components/ExplorationModal';
import { EconomyPanel } from '@/components/EconomyPanel';
import { EldersPanel } from '@/components/EldersPanel';
import { AllocationPanel } from '@/components/AllocationPanel';
import { SectIcon } from '@/components/icons/SectIcons';
import type { IconName } from '@/components/icons/SectIcons';
import { AnimatedNumber } from '@/components/AnimatedNumber';
import { playClick, playConfirm, playCancel, playNotify, playLevelUp, playError } from '@/utils/sound';
import { playBGM, hasBGMStarted } from '@/utils/audio';
import { getSectDuties } from '@/domain/sectDuties';
import { SectLevelNames, SectLevelRequirementsMap } from '@/types/game';
import type { PanelType } from '@/store/uiStore';

/**
 * 合并面板容器：affairs = overview + economy + rules + elders + combat
 *
 * 原来的做法是面板内再套一行文字标签页，形成「底部导航 + 面板标签页」两层导航，
 * 玩家要记两套位置。现在改成面板头部的分段控件，与面板标题同处一层，
 * 视觉上读作「这个面板的几个视图」而不是第二套导航。
 */
const AffairsPanel: React.FC = () => {
  const [tab, setTab] = React.useState<'overview' | 'economy' | 'rules' | 'elders' | 'combat'>('overview');
  const requestedDestination = useUIStore(s => s.requestedDestination);
  const requestDestination = useUIStore(s => s.requestDestination);
  React.useEffect(() => {
    if (requestedDestination === 'economy') setTab('economy');
    if (requestedDestination === 'promotion') setTab('overview');
    if (requestedDestination === 'economy' || requestedDestination === 'promotion') requestDestination(null);
  }, [requestedDestination, requestDestination]);
  const tabs = [
    { key: 'overview' as const, label: '总览' },
    { key: 'economy' as const, label: '经济' },
    { key: 'rules' as const, label: '门规' },
    { key: 'elders' as const, label: '长老' },
    { key: 'combat' as const, label: '战力' },
  ];

  return (
    <div className="flex flex-col h-full">
      <div className="panel-segmented" role="tablist">
        {tabs.map(t => (
          <button
            key={t.key}
            role="tab"
            aria-selected={tab === t.key}
            className={`panel-segment ${tab === t.key ? 'panel-segment-active' : ''}`}
            onClick={() => { playClick(); setTab(t.key); }}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div className="flex-1 overflow-y-auto overflow-x-hidden min-h-0">
        {tab === 'overview' && <OverviewPanel />}
        {tab === 'economy' && <EconomyPanel />}
        {tab === 'rules' && <RulesPanel />}
        {tab === 'elders' && <EldersPanel />}
        {tab === 'combat' && <SectCombatPanel />}
      </div>
    </div>
  );
};

/**
 * 建造面板合并容器：buildings + allocation
 * 同样用分段控件替代标签页。
 */
const BuildingsPanelContainer: React.FC = () => {
  const [tab, setTab] = React.useState<'buildings' | 'allocation'>('buildings');

  return (
    <div className="flex flex-col h-full">
      <div className="panel-segmented" role="tablist">
        <button
          role="tab"
          aria-selected={tab === 'buildings'}
          className={`panel-segment ${tab === 'buildings' ? 'panel-segment-active' : ''}`}
          onClick={() => { playClick(); setTab('buildings'); }}
        >建造</button>
        <button
          role="tab"
          aria-selected={tab === 'allocation'}
          className={`panel-segment ${tab === 'allocation' ? 'panel-segment-active' : ''}`}
          onClick={() => { playClick(); setTab('allocation'); }}
        >分配</button>
      </div>
      <div className="flex-1 overflow-y-auto overflow-x-hidden min-h-0">
        {tab === 'buildings' && <BuildingsPanel />}
        {tab === 'allocation' && <AllocationPanel />}
      </div>
    </div>
  );
};

/**
 * 主界面速览：左上角常驻三枚数值胶囊，点击直达对应面板。
 * 数据只取已有状态，避免与顶栏重复展示。
 */
const HomeHud: React.FC = () => {
  const disciples = useGameStore(s => s.disciples);
  const buildings = useGameStore(s => s.buildings);
  const spiritStones = useGameStore(s => s.spiritStones);
  const lastNet = useGameStore(s => {
    const last = s.spiritStoneHistory[s.spiritStoneHistory.length - 1];
    return last ? last.netIncome : null;
  });
  const setActivePanel = useUIStore(s => s.setActivePanel);

  const activeBuildings = buildings.filter(b => b.status === 'active').length;
  const inDanger = spiritStones < 0;

  return (
    <>
      {/* 灵石赤字：边缘红晕，危险在余光中可见 */}
      {inDanger && <div className="hud-danger-vignette" aria-hidden="true" />}
      <div className="home-hud">
        <button className="home-hud-chip" onClick={() => { playClick(); setActivePanel('disciples'); }} title="查看弟子">
          <SectIcon name="disciple" size={13} strokeWidth={1.8} />
          <span className="home-hud-label">弟子</span>
          <b className="home-hud-value"><AnimatedNumber value={disciples.length} /></b>
        </button>
        <button className="home-hud-chip" onClick={() => { playClick(); setActivePanel('buildings'); }} title="查看建造">
          <SectIcon name="building" size={13} strokeWidth={1.8} />
          <span className="home-hud-label">建筑</span>
          <b className="home-hud-value">{activeBuildings}/{buildings.length}</b>
        </button>
        <button className="home-hud-chip" onClick={() => { playClick(); setActivePanel('affairs'); }} title="查看宗务">
          <SectIcon name={lastNet !== null && lastNet < 0 ? 'trendDown' : 'trendUp'} size={13} strokeWidth={1.8} />
          <span className="home-hud-label">月净</span>
          <b className="home-hud-value">
            {lastNet === null ? '—' : (
              <AnimatedNumber value={lastNet} format={v => `${v >= 0 ? '+' : ''}${Math.round(v)}`} />
            )}
          </b>
        </button>
      </div>
    </>
  );
};

/**
 * 竖屏首页：山景只占顶部 30%，下方 70% 留给要务与资源。
 * 让玩家打开游戏第一眼就知道现在该做什么，而不是面对一片山景发呆。
 */
const PortraitHome: React.FC = () => {
  const disciples = useGameStore(s => s.disciples);
  const spiritStones = useGameStore(s => s.spiritStones);
  const reputation = useGameStore(s => s.reputation);
  const buildings = useGameStore(s => s.buildings);
  const otherSects = useGameStore(s => s.otherSects);
  const canPromote = useGameStore(s => s.canPromoteSect);
  const lastNetIncome = useGameStore(s => s.spiritStoneHistory.at(-1)?.netIncome ?? null);
  const setActivePanel = useUIStore(s => s.setActivePanel);
  const requestDestination = useUIStore(s => s.requestDestination);
  const setSelectedDiscipleId = useUIStore(s => s.setSelectedDiscipleId);
  const pendingEvents = useGameStore(s => s.pendingEvents);
  const openEvent = useGameStore(s => s.openEvent);
  const [railModal, setRailModal] = useState<RailModal>(null);

  const { canPromote: promotable, nextLevel } = canPromote();
  const sectLevel = useGameStore(s => s.sectLevel);
  const nextLevelReq = nextLevel ? SectLevelRequirementsMap[nextLevel] : null;

  // 宗门阶段进度：与 canPromoteSect 判定同一口径，只显示数值型要求
  const stageRows: { label: string; current: number; required: number; met: boolean; pct: number }[] = [];
  if (nextLevelReq) {
    const add = (label: string, current: number, required: number) => {
      if (!required) return;
      stageRows.push({
        label, current, required,
        met: current >= required,
        pct: Math.min(100, (current / required) * 100),
      });
    };
    add('声望', reputation, nextLevelReq.reputation);
    add('灵石', spiritStones, nextLevelReq.spiritStones);
    add('弟子', disciples.length, nextLevelReq.discipleCount ?? 0);
    const lv2 = buildings.filter(b => b.status === 'active' && b.level >= 2).length;
    add('二级建筑', lv2, nextLevelReq.level2Buildings ?? 0);
    const lv3 = buildings.filter(b => b.status === 'active' && b.level >= 3).length;
    add('三级建筑', lv3, nextLevelReq.level3Buildings ?? 0);
    add('长老', disciples.filter(d => d.status === 'elder').length, nextLevelReq.elderCount ?? 0);
  }

  const duties = getSectDuties({
    spiritStones,
    disciples,
    buildings,
    pendingEncounters: useGameStore.getState().pendingEncounters,
    otherSects,
    canPromote: promotable,
    nextLevelName: nextLevel ? SectLevelNames[nextLevel] : undefined,
    lastNetIncome,
  });

  const openDuty = (target?: { panel: PanelType; discipleId?: string; destination?: 'economy' | 'promotion' | 'exploration' }) => {
    playClick();
    if (!target) { setActivePanel('affairs'); return; }
    if (target.destination) requestDestination(target.destination);
    if (target.discipleId) setSelectedDiscipleId(target.discipleId);
    setActivePanel(target.panel);
  };

  return (
    <div className="portrait-home">
      {/* 山门近况：一眼看清家底，资源卡不再平铺成四块灰格 */}
      <div className="portrait-home-stats">
        <div className="portrait-stat">
          <span className="portrait-stat-label">灵石</span>
          <b className="portrait-stat-value">
            <AnimatedNumber value={Math.floor(spiritStones)} showDelta />
          </b>
        </div>
        <div className="portrait-stat">
          <span className="portrait-stat-label">声望</span>
          <b className="portrait-stat-value">
            <AnimatedNumber value={Math.floor(reputation)} />
          </b>
        </div>
        <div className="portrait-stat">
          <span className="portrait-stat-label">弟子</span>
          <b className="portrait-stat-value">
            <AnimatedNumber value={disciples.length} />
          </b>
        </div>
        <div className="portrait-stat">
          <span className="portrait-stat-label">月净</span>
          <b className="portrait-stat-value">
            {lastNetIncome === null ? '—' : (
              <AnimatedNumber
                value={lastNetIncome}
                format={v => `${v >= 0 ? '+' : ''}${Math.round(v)}`}
              />
            )}
          </b>
        </div>
      </div>

      <div className="portrait-duties">
        <div className="portrait-duties-head">
          <span className="font-display text-[13px] text-[var(--gold-200)]">本月宗门要务</span>
          <span className="text-[11px] text-[var(--ink-400)]">
            {duties.length ? `${duties.length} 项待办` : '诸事顺遂'}
          </span>
        </div>
        {duties.length === 0 ? (
          <div className="portrait-duty-empty">
            宗门眼下没有紧急事项，可巡视山景或推进月份。
          </div>
        ) : (
          duties.slice(0, 3).map(d => (
            <button
              key={d.id}
              className={`portrait-duty ${d.priority >= 90 ? 'portrait-duty-high' : ''}`}
              onClick={() => openDuty(d.target)}
            >
              <span className="portrait-duty-text">{d.title}</span>
              <span className="portrait-duty-go">前往</span>
            </button>
          ))
        )}
      </div>

      {/* 宗门阶段进度：要务少时这块填满空白，同时是玩家随时需要的信息 */}
      <div className="portrait-stage">
        <div className="portrait-stage-head">
          <span className="font-display text-[13px] text-[var(--gold-200)]">宗门阶段</span>
          <span className="seal-badge text-[10px] px-1">{SectLevelNames[sectLevel]}</span>
        </div>
        <div className="portrait-stage-body">
          {stageRows.map(row => (
            <div key={row.label} className="portrait-stage-row">
              <span className="portrait-stage-label">{row.label}</span>
              <div className="portrait-stage-bar">
                <div
                  className={`portrait-stage-fill ${row.met ? 'met' : ''}`}
                  style={{ width: `${row.pct}%` }}
                />
              </div>
              <span className={`portrait-stage-num ${row.met ? 'met' : ''}`}>
                {Math.floor(row.current)}/{row.required}
              </span>
            </div>
          ))}
        </div>
        <div className="portrait-stage-foot">
          {promotable ? (
            <button
              className="portrait-stage-cta"
              onClick={() => { playClick(); requestDestination('promotion'); setActivePanel('affairs'); }}
            >
              条件已达成，前往晋升
            </button>
          ) : (
            <span className="portrait-stage-hint">
              {nextLevel ? `距「${SectLevelNames[nextLevel]}」还差 ${stageRows.filter(r => !r.met).length} 项` : '宗门已至最高阶段'}
            </span>
          )}
        </div>
      </div>

      {/* 快捷入口：竖屏下替代左侧竖排状态栏，避免压住山景 */}
      <div className="portrait-quick">
        <span className="portrait-quick-label">山门事务</span>
        <div className="portrait-quick-row">
          <PortraitQuickItem icon="scroll" label="任务" onClick={() => { playClick(); setRailModal('tasks'); }} />
          <PortraitQuickItem icon="lantern" label="异闻" onClick={() => {
            playClick();
            if (pendingEvents.length > 0) openEvent(pendingEvents[0].eventId);
            else setRailModal('events');
          }} />
          <PortraitQuickItem icon="chart" label="报告" onClick={() => { playClick(); setRailModal('reports'); }} />
          <PortraitQuickItem icon="group" label="关注" onClick={() => { playClick(); setRailModal('followed'); }} />
        </div>
      </div>

      <RailModals open={railModal} onClose={() => setRailModal(null)} />
    </div>
  );
};

/** 竖屏快捷入口单项 */
const PortraitQuickItem: React.FC<{ icon: IconName; label: string; onClick: () => void }> = ({ icon, label, onClick }) => (
  <button className="portrait-quick-item" onClick={onClick}>
    <SectIcon name={icon} size={18} strokeWidth={1.7} />
    <span>{label}</span>
  </button>
);

const GameLayout: React.FC = () => {
  const { buildings, gameStarted, showMainMenu, startGame, newGame, reportView, loadFromSlot } = useGameStore();
  const { activePanel, setActivePanel, selectedBuildingId, setSelectedBuildingId } = useUIStore();
  const device = useDevice();
  const isCompact = device.isCompact;
  const isPortrait = device.isPortrait;

  // ESC 关闭当前面板；模态层由各自的弹窗处理，这里只管面板层
  React.useEffect(() => {
    if (!activePanel) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      playCancel();
      setActivePanel(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activePanel, setActivePanel]);

  // 面板动画状态
  const [panelAnim, setPanelAnim] = React.useState<'enter' | 'exit' | 'idle'>('idle');
  const prevPanelRef = React.useRef<typeof activePanel>(null);
  const panelRef = React.useRef<HTMLDivElement>(null);

  // HUD 悬浮在场景上：把它的真实高度写进 CSS 变量，供其余浮层让位
  const hudRef = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    const el = hudRef.current;
    if (!el) return;
    const apply = () => {
      document.documentElement.style.setProperty('--hud-h', `${el.offsetHeight}px`);
    };
    apply();
    const ro = new ResizeObserver(apply);
    ro.observe(el);
    window.addEventListener('resize', apply);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', apply);
      document.documentElement.style.removeProperty('--hud-h');
    };
  }, [gameStarted]);

  React.useEffect(() => {
    if (activePanel && activePanel !== prevPanelRef.current) {
      // 新面板打开
      setPanelAnim('enter');
      const timer = setTimeout(() => setPanelAnim('idle'), 350);
      prevPanelRef.current = activePanel;
      // 面板打开前重新量一次 HUD 高度，避免字体加载/安全区变化后用到旧值造成遮挡
      const hud = hudRef.current;
      if (hud) {
        document.documentElement.style.setProperty('--hud-h', `${hud.offsetHeight}px`);
      }
      return () => clearTimeout(timer);
    } else if (!activePanel) {
      setPanelAnim('idle');
      prevPanelRef.current = null;
    }
  }, [activePanel]);

  // 游戏开始后，在首次用户点击时启动 BGM + 音效
  React.useEffect(() => {
    if (!gameStarted) return;

    const handler = () => {
      // 首次交互启动 BGM
      if (!hasBGMStarted()) {
        playBGM();
      }
    };

    document.addEventListener('click', handler, { once: true });
    return () => document.removeEventListener('click', handler);
  }, [gameStarted]);

  const renderPanel = () => {
    switch (activePanel) {
      case 'affairs': return <AffairsPanel />;
      case 'disciples': return <DisciplesPanel />;
      case 'buildings': return <BuildingsPanelContainer />;
      case 'world': return <WorldPanel />;
      case 'activities': return <ActivitiesPanel />;
      case 'warehouse': return <WarehousePanel />;
      case null: return null;
      default: return null;
    }
  };

  if (showMainMenu) {
    return (
      <MainMenu
        onStartNew={(name) => newGame(name)}
        onContinue={(slotIndex) => {
          if (!loadFromSlot(slotIndex)) {
            startGame();
          }
        }}
      />
    );
  }

  if (!gameStarted) return null;

  return (
    <div className="h-full w-full sect-bg flex flex-col overflow-hidden overflow-x-hidden">
      <GameClock />
      {/* 常驻 HUD：顶栏 + 时间栏在所有游戏界面（含面板、任务浮层）之上保持可见 */}
      <div className="game-hud" ref={hudRef}>
        <TopBar />
        {/* 手机横屏：时间控件已并进顶栏一行，不再单独占一条 */}
        {!isCompact && <TimeControls />}
      </div>
      <SectInfoDrawer />

      {/* 核心内容区 */}
      <div className="flex-1 relative overflow-hidden min-h-0">
        {/* 山景：横屏铺满，竖屏占顶部 30% 并可横向拖动 */}
        <MountainScene
          buildings={buildings.filter(b => b.status !== 'locked')}
          onBuildingClick={(id) => { setSelectedBuildingId(id); setActivePanel('buildings'); }}
        />

        {/* 主界面速览（打开面板时隐藏） */}
        {activePanel === null && !isPortrait && <HomeHud />}

        {/* 左侧状态栏：任务 / 异闻 / 报告 / 事件 / 关注，点开才是弹窗
            竖屏时山景只占顶部 30%，竖排会压住建筑，改由 PortraitHome 接管 */}
        {activePanel === null && !isPortrait && <QuickRail />}

        {/* 竖屏：山景下方放资源、要务与快捷入口 */}
        {activePanel === null && isPortrait && <PortraitHome />}

        {/* 面板：横屏走右侧抽屉，竖屏走底部浮层，山景始终可见 */}
        {activePanel !== null && (
          <div
            ref={panelRef}
            className={`game-panel ${isPortrait ? 'game-panel-sheet' : 'game-panel-drawer'} ${panelAnim === 'enter' ? 'panel-enter' : ''}`}
          >
            {/* 面板头部：标题 + 关闭按钮 */}
            <div className="game-panel-head">
              <div className="flex items-center gap-2">
                <span className="h-3 w-[2px] rounded-full bg-[var(--gold-400)]/70" />
                <span className="font-display text-[13px] tracking-[1px] text-[var(--gold-200)]">
                  {activePanel === 'affairs' && '宗务'}
                  {activePanel === 'disciples' && '弟子'}
                  {activePanel === 'buildings' && '建造'}
                  {activePanel === 'world' && '世界'}
                  {activePanel === 'activities' && '活动'}
                  {activePanel === 'warehouse' && '库房'}
                </span>
              </div>
              <button
                className="game-panel-close"
                onClick={() => { playCancel(); setActivePanel(null); }}
                aria-label="关闭面板"
                title="关闭（ESC）"
              >
                <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
                  <path d="M2 2l10 10M12 2L2 12" />
                </svg>
              </button>
            </div>
            {/* 面板内容 */}
            <div className="flex-1 overflow-y-auto overflow-x-hidden min-h-0 panel-scrollbar pb-[58px]">
              {renderPanel()}
            </div>
          </div>
        )}
      </div>

      {/* 底部导航 */}
      <BottomNav />


      {/* 模态框 */}
      {reportView && <MonthlyReportModal />}

      {/* 随机事件弹窗 */}
      <EventModal />

      {/* 飞升胜利弹窗 */}
      <ShopPanel />
      <OpeningGuideModal />
      <SiegeReportModal />
      <ChoiceEventModal />
      <ExplorationEncounterModal />
      <EventHistoryModal />
      <SectCollapseModal />
      <ReturnToMenuConfirmModal />
    </div>
  );
};

/** 宗门灭亡弹窗 */
const SectCollapseModal: React.FC = () => {
  const { sectCollapsed, sectCollapseReason, sectName, newGame, returnToMenu } = useGameStore();
  useModalPause('sect-collapse', sectCollapsed);
  if (!sectCollapsed) return null;
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 px-4">
      <div className="scroll-panel-dark slide-in-up max-w-sm w-full p-6 flex flex-col gap-4 text-center">
        <div className="text-4xl">💀</div>
        <h2 className="font-display text-xl" style={{ color: 'var(--gold-200)' }}>道统断绝</h2>
        <div className="text-xs leading-relaxed" style={{ color: 'var(--ink-300)' }}>
          {sectCollapseReason}
        </div>
        <div className="flex gap-2">
          <button className="btn-ink flex-1 text-xs" onClick={() => newGame(sectName || '')}>
            重新开局
          </button>
          <button className="btn-ink flex-1 text-xs" onClick={returnToMenu}>
            返回主菜单
          </button>
        </div>
      </div>
    </div>
  );
};

/** 返回主菜单确认弹窗 */
const ReturnToMenuConfirmModal: React.FC = () => {
  const { returnToMenuConfirm, setReturnToMenuConfirm, returnToMenu } = useGameStore();

  useModalPause('return-to-menu', returnToMenuConfirm);

  if (!returnToMenuConfirm) return null;

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 px-4">
      <div className="scroll-panel-dark slide-in-up max-w-sm w-full p-6 flex flex-col gap-4 text-center">
        {/* 顶部装饰 */}
        <div className="flex items-center justify-center gap-2">
          <div className="w-12 h-px bg-gradient-to-r from-transparent to-[var(--gold-400)]/60" />
          <span className="text-[var(--gold-400)]/60 text-[10px]">◆</span>
          <div className="w-12 h-px bg-gradient-to-l from-transparent to-[var(--gold-400)]/60" />
        </div>

        {/* 图标 */}
        <div className="inline-flex items-center justify-center w-14 h-14 rounded-full mx-auto"
          style={{ background: 'rgba(212,168,87,0.12)', border: '1px solid rgba(212,168,87,0.2)' }}>
          <SectIcon name="mountain" size={24} strokeWidth={1.6} />
        </div>

        {/* 标题 */}
        <h2 className="font-display text-lg" style={{ color: 'var(--gold-200)' }}>
          返回主菜单
        </h2>

        {/* 提示文字 */}
        <div className="text-xs leading-relaxed px-3 py-3 rounded"
          style={{ background: 'rgba(13,17,23,0.6)', border: '1px solid rgba(212,168,87,0.1)', color: 'var(--ink-300)' }}>
          确定返回主菜单？当前进度不会自动保存。
        </div>

        {/* 按钮 */}
        <div className="flex gap-3 pt-1">
          <button
            className="flex-1 text-xs px-3 py-2.5 rounded-lg transition-all duration-200 hover:scale-[1.02] active:scale-[0.98]"
            style={{
              background: 'rgba(13,17,23,0.6)',
              border: '1px solid rgba(212,168,87,0.2)',
              color: 'var(--gold-300)',
            }}
            onMouseEnter={e => { e.currentTarget.style.borderColor = 'rgba(212,168,87,0.5)'; e.currentTarget.style.background = 'rgba(212,168,87,0.08)'; }}
            onMouseLeave={e => { e.currentTarget.style.borderColor = 'rgba(212,168,87,0.2)'; e.currentTarget.style.background = 'rgba(13,17,23,0.6)'; }}
            onClick={() => setReturnToMenuConfirm(false)}
          >
            取消
          </button>
          <button
            className="flex-1 text-xs px-3 py-2.5 rounded-lg transition-all duration-200 hover:scale-[1.02] active:scale-[0.98]"
            style={{
              background: 'rgba(180,60,50,0.15)',
              border: '1px solid rgba(180,60,50,0.3)',
              color: '#e8857a',
            }}
            onMouseEnter={e => { e.currentTarget.style.borderColor = 'rgba(180,60,50,0.6)'; e.currentTarget.style.background = 'rgba(180,60,50,0.25)'; }}
            onMouseLeave={e => { e.currentTarget.style.borderColor = 'rgba(180,60,50,0.3)'; e.currentTarget.style.background = 'rgba(180,60,50,0.15)'; }}
            onClick={() => {
              setReturnToMenuConfirm(false);
              returnToMenu();
            }}
          >
            确认返回
          </button>
        </div>

        {/* 底部装饰 */}
        <div className="flex items-center justify-center gap-2">
          <div className="w-12 h-px bg-gradient-to-r from-transparent to-[var(--gold-400)]/40" />
          <span className="text-[var(--gold-400)]/40 text-[8px]">◇</span>
          <div className="w-12 h-px bg-gradient-to-l from-transparent to-[var(--gold-400)]/40" />
        </div>
      </div>
    </div>
  );
};

export default GameLayout;