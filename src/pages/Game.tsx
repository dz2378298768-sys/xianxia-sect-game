import React, { useState } from 'react';
import { useGameStore } from '@/store/gameStore';
import { useUIStore } from '@/store/uiStore';
import { MountainScene } from '@/components/MountainScene';
import { TopBar } from '@/components/TopBar';
import { QuickRail } from '@/components/QuickRail';
import { RailModals, type RailModal } from '@/components/RailModals';
import { BottomNav } from '@/components/BottomNav';
import { MainMenu } from '@/components/MainMenu';
import { MonthlyReportModal } from '@/components/MonthlyReportModal';
import { BuildingsPanel, BuildingCodexPanel } from '@/components/BuildingsPanel';
import { DisciplesPanel } from '@/components/DisciplesPanel';
import { WarehousePanel } from '@/components/WarehousePanel';
import { OverviewPanel } from '@/components/OverviewPanel';
import { RulesPanel } from '@/components/RulesPanel';
import { WorldPanel } from '@/components/WorldPanel';
import { ActivitiesPanel } from '@/components/ActivitiesPanel';
import { EventHistoryModal } from '@/components/EventHistoryModal';
import { useDevice } from '@/hooks/useDevice';
import { useModalPause } from '@/hooks/useModalPause';
import { hasOpenOverlay } from '@/utils/overlayStack';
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
import { ReformOverviewPanel } from '@/components/ReformOverviewPanel';
import { SectLedgerPanel } from '@/components/SectLedgerPanel';
import { SectHomeMap, SectMapPanel } from '@/components/SectMapPanel';
import { FactionPanel } from '@/components/FactionPanel';
import { RegionPanel } from '@/components/RegionPanel';
import { HistoryPanel } from '@/components/HistoryPanel';
import { DesktopRightRail } from '@/components/DesktopRightRail';
import { SectIcon } from '@/components/icons/SectIcons';
import type { IconName } from '@/components/icons/SectIcons';
import { AnimatedNumber } from '@/components/AnimatedNumber';
import { playClick, playCancel } from '@/utils/sound';
import { playBGM, hasBGMStarted } from '@/utils/audio';
import { getSectDuties } from '@/domain/sectDuties';
import { availableRefugeRegions } from '@/domain/regionGraph';
import { SectLevelNames } from '@/types/game';
import type { PanelType, PanelView } from '@/store/uiStore';
import { SectLevelRequirementsMap } from '@/data/sectLevels';

/**
 * 场景分区通用容器（第六轮 UI 重整理）。
 * 每个主导航是一个场景分区，内部用分段控件切换二级视图；
 * 跳转统一走 requestedView——App 层切分区，容器层切二级标签并消费后清空。
 */
type SceneTab = { key: string; label: string; node: React.ReactNode };

const ScenePanel: React.FC<{ panel: PanelType; tabs: SceneTab[] }> = ({ panel, tabs }) => {
  const requestedView = useUIStore(s => s.requestedView);
  const requestView = useUIStore(s => s.requestView);
  const [tab, setTab] = React.useState(tabs[0]?.key ?? '');
  React.useEffect(() => {
    if (requestedView?.panel === panel) {
      if (requestedView.tab && tabs.some(t => t.key === requestedView.tab)) {
        setTab(requestedView.tab);
      }
      requestView(null);
    }
  }, [requestedView, panel, tabs, requestView]);
  const active = tabs.find(t => t.key === tab) ?? tabs[0];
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
      <div className="flex-1 overflow-y-auto overflow-x-hidden min-h-0">{active?.node}</div>
    </div>
  );
};

const SectPanel: React.FC = () => (
  <ScenePanel panel="sect" tabs={[
    { key: 'overview', label: '总览', node: <OverviewPanel /> },
    { key: 'economy', label: '经济', node: <EconomyPanel /> },
    { key: 'rules', label: '门规', node: <RulesPanel /> },
    { key: 'warehouse', label: '库房', node: <WarehousePanel /> },
  ]} />
);

const TerritoryPanel: React.FC = () => (
  <ScenePanel panel="territory" tabs={[
    { key: 'space', label: '宗门地图', node: <SectMapPanel embedded /> },
    { key: 'buildings', label: '建筑清单', node: <BuildingsPanel /> },
    { key: 'codex', label: '建筑图鉴', node: <BuildingCodexPanel /> },
    { key: 'allocation', label: '弟子分配', node: <AllocationPanel /> },
  ]} />
);

const PeoplePanel: React.FC = () => (
  <ScenePanel panel="people" tabs={[
    { key: 'disciples', label: '弟子', node: <DisciplesPanel /> },
    { key: 'elders', label: '长老', node: <EldersPanel /> },
    { key: 'reform', label: '人口治理', node: <ReformOverviewPanel /> },
    { key: 'faction', label: '派系', node: <FactionPanel /> },
  ]} />
);

const DiplomacyPanel: React.FC = () => (
  <ScenePanel panel="diplomacy" tabs={[
    { key: 'region', label: '区域', node: <RegionPanel /> },
    { key: 'world', label: '世界', node: <WorldPanel /> },
    { key: 'activities', label: '试炼活动', node: <ActivitiesPanel /> },
  ]} />
);

const ChroniclePanel: React.FC = () => (
  <ScenePanel panel="chronicle" tabs={[
    { key: 'ledger', label: '账本', node: <SectLedgerPanel /> },
    { key: 'history', label: '宗门历史', node: <HistoryPanel /> },
    { key: 'combat', label: '战力', node: <SectCombatPanel /> },
  ]} />
);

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
  const requestView = useUIStore(s => s.requestView);

  const activeBuildings = buildings.filter(b => b.status === 'active').length;
  const inDanger = spiritStones < 0;

  return (
    <>
      {/* 灵石赤字：边缘红晕，危险在余光中可见 */}
      {inDanger && <div className="hud-danger-vignette" aria-hidden="true" />}
      <div className="home-hud">
        <button className="home-hud-chip" onClick={() => { playClick(); requestView({ panel: 'people', tab: 'disciples' }); }} title="查看弟子">
          <SectIcon name="disciple" size={13} strokeWidth={1.8} />
          <span className="home-hud-label">弟子</span>
          <b className="home-hud-value"><AnimatedNumber value={disciples.length} /></b>
        </button>
        <button className="home-hud-chip" onClick={() => { playClick(); requestView({ panel: 'territory', tab: 'buildings' }); }} title="查看建筑">
          <SectIcon name="building" size={13} strokeWidth={1.8} />
          <span className="home-hud-label">建筑</span>
          <b className="home-hud-value">{activeBuildings}/{buildings.length}</b>
        </button>
        <button className={`home-hud-chip${lastNet !== null && lastNet < 0 ? ' is-deficit' : ''}`} onClick={() => { playClick(); requestView({ panel: 'sect', tab: 'economy' }); }} title={lastNet !== null && lastNet < 0 ? `上月净亏 ${Math.abs(Math.round(lastNet))} 灵石，点击查看经济明细` : '查看经济'}>
          <SectIcon name={lastNet !== null && lastNet < 0 ? 'trendDown' : 'trendUp'} size={13} strokeWidth={1.8} />
          <span className="home-hud-label">月净</span>
          <b className={`home-hud-value${lastNet !== null && lastNet < 0 ? ' is-danger' : ''}`}>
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
  const canPromote = useGameStore(s => s.canPromoteSect);
  const lastNetIncome = useGameStore(s => s.spiritStoneHistory.at(-1)?.netIncome ?? null);
  const requestView = useUIStore(s => s.requestView);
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
    canPromote: promotable,
    nextLevelName: nextLevel ? SectLevelNames[nextLevel] : undefined,
    lastNetIncome,
  });

  const openDuty = (target?: PanelView) => {
    playClick();
    if (!target) { requestView({ panel: 'sect', tab: 'overview' }); return; }
    requestView(target);
    if (target.discipleId) setSelectedDiscipleId(target.discipleId);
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
          <b className={`portrait-stat-value${lastNetIncome !== null && lastNetIncome < 0 ? ' is-danger' : ''}`}>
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
              onClick={() => { playClick(); requestView({ panel: 'sect', tab: 'overview' }); }}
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
  const { buildings, gameStarted, showMainMenu, newGame, reportView, loadFromSlot, saveToSlot, continueAutoSave, unsupportedSaveNotice, acknowledgeUnsupportedSave } = useGameStore();
  const { activePanel, setActivePanel, setSelectedBuildingId, requestView } = useUIStore();
  const device = useDevice();
  const isCompact = device.isCompact;
  const isPortrait = device.isPortrait;
  const isDesktop = !isCompact && !isPortrait;

  // ESC 关闭当前面板；模态层由浮层栈顶弹窗处理，hasOpenOverlay() 为真时底层 activePanel 让位
  React.useEffect(() => {
    if (!activePanel) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (hasOpenOverlay()) return;
      e.preventDefault();
      playCancel();
      setActivePanel(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activePanel, setActivePanel]);

  // 要务/任务/引导的跨分区跳转：App 层只负责切到目标分区，
  // 二级标签由目标分区容器消费 requestedView 后清空，二者不重复消费。
  const requestedView = useUIStore(s => s.requestedView);
  React.useEffect(() => {
    if (requestedView && requestedView.panel !== activePanel) {
      setActivePanel(requestedView.panel);
    }
  }, [requestedView, activePanel, setActivePanel]);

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
      case 'sect': return <SectPanel />;
      case 'territory': return <TerritoryPanel />;
      case 'people': return <PeoplePanel />;
      case 'diplomacy': return <DiplomacyPanel />;
      case 'chronicle': return <ChroniclePanel />;
      case null: return null;
      default: return null;
    }
  };

  if (showMainMenu) {
    return (
      <>
      <MainMenu
        onStartNew={(name, slotIndex) => {
          newGame(name);
          // 玩家在「开辟新宗」弹窗里选定的槽位必须真正落盘，不能只留在界面 state 里
          if (typeof slotIndex === 'number') saveToSlot(slotIndex);
        }}
        onContinue={(slotIndex) => {
          const loaded = loadFromSlot(slotIndex);
          if (!loaded) return;
        }}
        hasAutoSave={gameStarted}
        onContinueAutoSave={() => {
          continueAutoSave();
        }}
      />
      {unsupportedSaveNotice && (
        <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/80 px-4">
          <div className="scroll-panel-dark max-w-sm w-full p-5 text-center">
            <h2 className="font-display text-lg text-[var(--gold-200)]">存档版本不支持</h2>
            <p className="mt-2 text-xs leading-relaxed text-[var(--ink-300)]">当前读取到的是旧版本存档，无法迁移。请重开新档开始游戏。</p>
            <button className="btn-ink mt-4 w-full text-xs" onClick={acknowledgeUnsupportedSave}>知道了</button>
          </div>
        </div>
      )}
      </>
    );
  }

  if (!gameStarted) return null;

  return (
    <div className={`h-full w-full sect-bg game-layout flex flex-col overflow-hidden overflow-x-hidden ${isDesktop ? 'game-layout-desktop' : ''}`}>
      <GameClock />
      {/* 顶栏资源条常驻；PC 的天时与机关匣移至右侧纵轴 */}
      <div className="game-hud" ref={hudRef}>
        <TopBar />
      </div>

      {/* 核心内容区 */}
      <div className="flex-1 relative overflow-hidden min-h-0">
        {/* 自由经营时，桌面中心只呈现只读的宗门沙盘：点建筑看详情，建造与规划统一收进「领地」分区。 */}
        {isDesktop && activePanel === null ? (
          <SectHomeMap />
        ) : (
          <MountainScene
            buildings={buildings.filter(b => b.status !== 'locked')}
            onBuildingClick={(id) => { setSelectedBuildingId(id); requestView({ panel: 'territory', tab: 'buildings' }); }}
          />
        )}

        {/* 桌面右纵轴：天时 / 机关 / 机要房，始终与人一同在屏上 */}
        {isDesktop && <DesktopRightRail />}

        {/* 中央沙盘已包含建造入口，桌面首页不再叠加旧执政案。 */}

        {/* 紧凑横屏保留轻量速览；竖屏由 PortraitHome 接管 */}
        {activePanel === null && isCompact && !isPortrait && <HomeHud />}
        {activePanel === null && isCompact && !isPortrait && <QuickRail variant="compact" />}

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
                  {activePanel === 'sect' && '宗门'}
                  {activePanel === 'territory' && '领地'}
                  {activePanel === 'people' && '门人'}
                  {activePanel === 'diplomacy' && '四方'}
                  {activePanel === 'chronicle' && '纪事'}
                </span>
              </div>
              <button
                className="game-panel-close"
                onClick={() => { playCancel(); setActivePanel(null); }}
                aria-label="关闭面板"
                title="关闭面板"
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
  const { sectCollapsed, sectCollapseReason, sectName, newGame, returnToMenu, rebuildSect, disciples, worldState } = useGameStore();
  const [selectedHeirId, setSelectedHeirId] = React.useState('');
  const [selectedRefugeId, setSelectedRefugeId] = React.useState('');
  const [result, setResult] = React.useState('');
  const candidates = disciples.filter(d => d.status !== 'mortal' && d.identity !== 'deceased' && d.identity !== 'departed');
  const refuge = availableRefugeRegions(worldState)[0];
  const refuges = availableRefugeRegions(worldState);
  const canRebuild = worldState.sectExiled === true && candidates.length > 0 && !!refuge;
  const rebuildBlockReason = worldState.sectExiled !== true
    ? '当前终局并非山门失守，不能以流亡重建续局。'
    : candidates.length === 0
      ? '无仍在册的修行传人，道统无法延续。'
      : refuges.length === 0
        ? '周边没有危险度低于 70 且未被占领的安全落脚地。'
        : '';
  useModalPause('sect-collapse', sectCollapsed);
  if (!sectCollapsed) return null;
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 px-4">
      <div className="scroll-panel-dark slide-in-up max-w-sm w-full p-6 flex flex-col gap-4 text-center">
        <div className="text-4xl">💀</div>
        <h2 className="font-display text-xl" style={{ color: 'var(--gold-200)' }}>{canRebuild ? '山门失守' : '道统断绝'}</h2>
        <div className="text-xs leading-relaxed" style={{ color: 'var(--ink-300)' }}>
          {sectCollapseReason}
        </div>
        {worldState.sectExiled === true && <div className="space-y-2 text-left">
          {canRebuild ? <>
            <label className="text-xs" style={{ color: 'var(--ink-300)' }}>选择携带道统的传人（其余弟子失散；保留十分之一资源；普通人口暂留原地安置）</label>
            <select className="w-full rounded border border-stone-500 bg-stone-100 p-2 text-sm text-stone-900" value={selectedHeirId || candidates[0]?.id || ''} onChange={e => setSelectedHeirId(e.target.value)}>
              {candidates.map(d => <option key={d.id} value={d.id}>{d.name} · {d.realm} · {d.status}</option>)}
            </select>
            <label className="text-xs" style={{ color: 'var(--ink-300)' }}>选择避难落点（仅显示未被占领且险度低于 70 的区域）</label>
            <select className="w-full rounded border border-stone-500 bg-stone-100 p-2 text-sm text-stone-900" value={selectedRefugeId || refuge?.id || ''} onChange={e => setSelectedRefugeId(e.target.value)}>
              {refuges.map(region => <option key={region.id} value={region.id}>{region.name} · 险度 {region.danger}</option>)}
            </select>
            <div className="text-[11px]" style={{ color: 'var(--ink-300)' }}>旧山门仍留在地图上。重建后可从新山门重新开辟商路。</div>
            {result && <div role="status" className="text-xs text-emerald-700">{result}</div>}
            <button className="btn-primary w-full text-xs" onClick={() => { const r = rebuildSect(selectedHeirId || candidates[0].id, selectedRefugeId || refuge?.id); setResult(r.reason); }}>{'携传人流亡重建'}</button>
          </> : <div role="status" className="rounded border border-rose-700/60 bg-rose-950/30 p-3 text-xs text-rose-200">{rebuildBlockReason} 可重新开局或返回主菜单。</div>}
        </div>}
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