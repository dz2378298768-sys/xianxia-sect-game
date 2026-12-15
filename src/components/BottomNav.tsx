import React, { useCallback } from 'react';
import { useUIStore, PanelType } from '@/store/uiStore';
import { SectIcon, IconName } from '@/components/icons/SectIcons';
import { useDevice } from '@/hooks/useDevice';

interface NavItem {
  key: PanelType;
  icon: IconName;
  label: string;
  note: string;
}

// 五个一等分区。PC 上读作左侧「五岳令」，紧凑屏退化为底部导航。
const NAV_ITEMS: NavItem[] = [
  { key: 'sect',      icon: 'chart',    label: '宗门', note: '总览 · 经济 · 门规 · 库房' },
  { key: 'territory', icon: 'building', label: '领地', note: '地图 · 建筑 · 弟子分配' },
  { key: 'people',    icon: 'disciple', label: '门人', note: '弟子 · 长老 · 治理 · 派系' },
  { key: 'diplomacy', icon: 'world',    label: '四方', note: '区域 · 世界 · 试炼活动' },
  { key: 'chronicle', icon: 'scroll',   label: '纪事', note: '账本 · 历史 · 战力' },
];

export const BottomNav: React.FC = () => {
  const { activePanel, setActivePanel } = useUIStore();
  const { isCompact } = useDevice();

  const handleNavClick = useCallback((key: PanelType) => {
    setActivePanel(activePanel === key ? null : key);
  }, [activePanel, setActivePanel]);

  if (!isCompact) {
    return (
      <nav className="command-nav" aria-label="宗门五岳令">
        <div className="command-nav-head">
          <span className="command-nav-seal">令</span>
          <span>
            <b>五岳令</b>
            <small>宗门诸司</small>
          </span>
        </div>
        <div className="command-nav-list">
          {NAV_ITEMS.map((item, i) => {
            const isActive = activePanel === item.key;
            return (
              <button
                key={item.key}
                className={`command-nav-item btn-press ${isActive ? 'is-active' : ''}`}
                onClick={() => handleNavClick(item.key)}
                style={{ animationDelay: `${i * 60}ms` }}
                aria-pressed={isActive}
              >
                <span className="command-nav-icon"><SectIcon name={item.icon} size={18} strokeWidth={1.7} /></span>
                <span className="command-nav-copy">
                  <b>{item.label}</b>
                  <small>{item.note}</small>
                </span>
                {isActive && <span className="command-nav-flare" />}
              </button>
            );
          })}
        </div>
        <div className="command-nav-foot">
          <span className="command-nav-foot-mark">◆</span>
          按退出键收起卷宗
        </div>
      </nav>
    );
  }

  return (
    <div className="absolute bottom-0 left-0 right-0 z-30 bottom-nav-wrap">
      <div className="bottom-nav-inner">
        {NAV_ITEMS.map((item, i) => {
          const isActive = activePanel === item.key;
          return (
            <button
              key={item.key}
              className={`nav-pill nav-pill-compact btn-press ${isActive ? 'nav-pill-active' : ''}`}
              onClick={() => handleNavClick(item.key)}
              title={item.label}
              style={{ animationDelay: `${i * 30}ms` }}
            >
              <span className={`nav-pill-icon ${isActive ? 'nav-pill-icon-active' : ''}`}>
                <SectIcon name={item.icon} size={18} strokeWidth={1.8} />
              </span>
              <span className={`nav-pill-label ${isActive ? 'nav-pill-label-active' : ''}`}>
                {item.label}
              </span>
              {isActive && <span className="nav-pill-glow" />}
            </button>
          );
        })}
      </div>
    </div>
  );
};
