import { create } from 'zustand';

/**
 * 场景化主导航（第六轮 UI 重整理）。
 * 旧版 6 个导航把全部新系统塞进「宗务」抽屉，现按玩家场景分为 5 个一等分区：
 * sect=宗门经营 / territory=领地空间 / people=门人 / diplomacy=对外 / chronicle=纪事。
 * 每个分区内部的二级标签由各容器自行管理，跳转统一走 requestView。
 */
export type PanelType = 'sect' | 'territory' | 'people' | 'diplomacy' | 'chronicle';

/**
 * 跳转目标：分区 + 可选二级标签 + 可选聚焦弟子。
 * 替代旧版 destination 字符串，避免「要务/任务/引导」各自维护一套跨分区映射。
 */
export interface PanelView {
  panel: PanelType;
  tab?: string;
  discipleId?: string;
}

// 移动端任务与异闻浮层开关
export type MobileSidePanel = 'stats' | 'tasks' | null;

// 宗门信息抽屉的标签页
export type SectInfoTab = 'overview' | 'elders';

interface UIState {
  activePanel: PanelType | null;  // null 代表山景主视图
  selectedDiscipleId: string | null;
  selectedBuildingId: string | null;
  showNotifications: boolean;
  sidebarCollapsed: boolean;
  mobileSidePanel: MobileSidePanel;
  // 左上角"修仙宗门"抽屉
  sectInfoOpen: boolean;
  sectInfoTab: SectInfoTab;
  showShop: boolean;
  showOpeningGuide: boolean;
  eventHistoryOpen: boolean;
  siegeReport: import('./siegeReport').SiegeReportData | null;
  requestedView: PanelView | null;
  /** 首页地图 → 领地地图的聚焦请求：打开领地时定位到指定区域并选中这些地块，消费后清空。 */
  mapFocus: { regionId: string; plotIds: string[] } | null;

  setActivePanel: (panel: PanelType | null) => void;
  setSelectedDiscipleId: (id: string | null) => void;
  setSelectedBuildingId: (id: string | null) => void;
  toggleNotifications: () => void;
  toggleSidebar: () => void;
  setMobileSidePanel: (panel: MobileSidePanel) => void;
  setSectInfoOpen: (open: boolean) => void;
  toggleSectInfo: () => void;
  setSectInfoTab: (tab: SectInfoTab) => void;
  toggleShop: () => void;
  setShopOpen: (open: boolean) => void;
  setShowOpeningGuide: (open: boolean) => void;
  setEventHistoryOpen: (open: boolean) => void;
  setSiegeReport: (report: import('./siegeReport').SiegeReportData | null) => void;
  requestView: (view: PanelView | null) => void;
  setMapFocus: (focus: { regionId: string; plotIds: string[] } | null) => void;
}

export const useUIStore = create<UIState>((set) => ({
  activePanel: null,
  selectedDiscipleId: null,
  selectedBuildingId: null,
  showNotifications: false,
  sidebarCollapsed: false,
  mobileSidePanel: null,
  sectInfoOpen: false,
  sectInfoTab: 'overview',
  showShop: false,
  showOpeningGuide: false,
  eventHistoryOpen: false,
  siegeReport: null,
  requestedView: null,
  mapFocus: null,

  setActivePanel: (panel) => set({ activePanel: panel }),
  setSelectedDiscipleId: (id) => set({ selectedDiscipleId: id }),
  setSelectedBuildingId: (id) => set({ selectedBuildingId: id }),
  toggleNotifications: () => set(state => ({ showNotifications: !state.showNotifications })),
  toggleSidebar: () => set(state => ({ sidebarCollapsed: !state.sidebarCollapsed })),
  setMobileSidePanel: (panel) => set(state => ({ mobileSidePanel: state.mobileSidePanel === panel ? null : panel })),
  setSectInfoOpen: (open) => set({ sectInfoOpen: open }),
  toggleSectInfo: () => set({ sectInfoOpen: !useUIStore.getState().sectInfoOpen }),
  setSectInfoTab: (tab) => set({ sectInfoTab: tab }),
  toggleShop: () => set({ showShop: !useUIStore.getState().showShop }),
  setShopOpen: (open) => set({ showShop: open }),
  setShowOpeningGuide: (open) => set({ showOpeningGuide: open }),
  setEventHistoryOpen: (open) => set({ eventHistoryOpen: open }),
  setSiegeReport: (report) => set({ siegeReport: report }),
  requestView: (view) => set({ requestedView: view }),
  setMapFocus: (focus) => set({ mapFocus: focus }),
}));
