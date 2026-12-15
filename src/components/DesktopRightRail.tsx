import React from 'react';
import { TimeControls } from '@/components/TimeControls';
import { SystemMenu } from '@/components/SystemMenu';
import { QuickRail } from '@/components/QuickRail';
import { SectIcon } from '@/components/icons/SectIcons';

/**
 * 桌面右栏：上接天时与机关，下接机要房。
 * 时间、设置、事件共处一条纵向权力轴，避免三组悬浮小卡片各自为政。
 */
export const DesktopRightRail: React.FC = () => (
  <aside className="desktop-right-rail" aria-label="天时与机要">
    <section className="right-time-panel">
      <header className="right-time-head">
        <span className="right-time-title"><SectIcon name="nextMonth" size={14} strokeWidth={1.8} /> 天时</span>
        <span className="right-time-seal">时序</span>
      </header>
      <TimeControls />
      <SystemMenu variant="rail" />
    </section>
    <QuickRail />
  </aside>
);
