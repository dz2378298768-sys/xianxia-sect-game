import React, { useMemo, useState } from 'react';
import { useGameStore } from '@/store/gameStore';
import { SectIcon } from '@/components/icons/SectIcons';
import { RailModals, type RailModal } from '@/components/RailModals';
import { GAME_EVENT_MAP } from '@/data/events';
import { TASKS } from '@/data/tasks';
import { canClaimTask } from '@/domain/taskEngine';
import type { TaskStateView } from '@/types/task';

interface RailItemProps {
  icon: React.ReactNode;
  label: string;
  count?: number;
  dot?: boolean;
  tone?: 'gold' | 'amber' | 'jade';
  onClick: () => void;
}

/** 左侧状态入口：图标 + 名称 + 数量，30px 高 */
const RailItem: React.FC<RailItemProps> = ({ icon, label, count, dot, tone = 'gold', onClick }) => (
  <button
    type="button"
    onClick={onClick}
    className={`quick-rail-item quick-rail-item-${tone}`}
    title={label}
  >
    <span className="quick-rail-icon">{icon}</span>
    <span className="quick-rail-label">{label}</span>
    {typeof count === 'number' && count > 0 && (
      <span className="quick-rail-count">{count}</span>
    )}
    {dot && <span className="quick-rail-dot" />}
    <SectIcon name="arrowRight" size={11} strokeWidth={2} className="quick-rail-chevron" />
  </button>
);

/**
 * 主界面左侧状态栏：任务 / 异闻 / 报告 / 宗门事件 / 关注弟子
 * 全部收成 30px 小条，点开才是弹窗；面板打开时整栏隐藏。
 */
export const QuickRail: React.FC = () => {
  const {
    disciples, buildings, reputation, spiritStones, sectLevel, otherSects, beastInventory, gameWon,
    taskCounters, monthlyTaskCounters, claimedTasks, monthlyTaskIds,
    pendingEvents, openEvent,
    monthlyReport, quarterlyReport, annualReport, unreadReports,
    notifications,
    followedDiscipleIds,
  } = useGameStore();

  const [collapsed, setCollapsed] = useState(false);
  const [open, setOpen] = useState<RailModal>(null);

  // 与任务面板同一口径：可领取数量
  const view: TaskStateView = {
    sectLevel, reputation, spiritStones, disciples, buildings, otherSects, beastInventory, gameWon,
    taskCounters, monthlyTaskCounters, claimedTasks, monthlyTaskIds,
  };
  const claimableCount = useMemo(
    () => TASKS.filter(t => (t.type !== 'monthly' || monthlyTaskIds.includes(t.id)) && canClaimTask(t, view).ok).length,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [sectLevel, reputation, spiritStones, disciples, buildings, otherSects, beastInventory, gameWon, taskCounters, monthlyTaskCounters, claimedTasks, monthlyTaskIds],
  );

  const sectEvents = useMemo(() => {
    const PREFIXES = [
      '新弟子加入', '突破成功', '突破失败', '弟子晋升',
      '弟子分配', '弟子离去', '弟子不满', '宗门晋升',
      '山门', '宗门', '灵石告急', '异闻现世', '事件自行发展',
    ];
    return notifications.filter(n =>
      PREFIXES.some(p => n.title.startsWith(p))
      || Object.values(GAME_EVENT_MAP).some(e => e.title === n.title),
    ).slice(0, 40);
  }, [notifications]);
  const eventUnread = sectEvents.filter(n => !n.read).length;

  const reportKinds = useMemo(() => {
    const list: ('monthly' | 'quarterly' | 'annual')[] = [];
    if (monthlyReport) list.push('monthly');
    if (quarterlyReport) list.push('quarterly');
    if (annualReport) list.push('annual');
    return list;
  }, [monthlyReport, quarterlyReport, annualReport]);
  const hasUnreadReport = reportKinds.some(k => unreadReports[k]);

  return (
    <>
      <div className={`quick-rail ${collapsed ? 'quick-rail-collapsed' : ''}`}>
        <button
          type="button"
          className="quick-rail-toggle"
          onClick={() => setCollapsed(c => !c)}
          title={collapsed ? '展开状态栏' : '收起状态栏'}
        >
          <SectIcon name={collapsed ? 'arrowRight' : 'minus'} size={12} strokeWidth={2} />
          {collapsed && claimableCount + eventUnread + pendingEvents.length > 0 && (
            <span className="quick-rail-collapsed-dot" />
          )}
        </button>

        {collapsed ? (
          <button type="button" className="quick-rail-stub" onClick={() => setCollapsed(false)} title="展开状态栏">
            <span className="[writing-mode:vertical-rl] tracking-[2px] text-[11px] text-[var(--gold-200)]">状态</span>
          </button>
        ) : (
          <div className="quick-rail-list">
            <RailItem
              icon={<SectIcon name="scroll" size={13} strokeWidth={1.8} />}
              label="任务"
              count={claimableCount}
              onClick={() => setOpen('tasks')}
            />
            <RailItem
              icon={<SectIcon name="warning" size={13} strokeWidth={1.8} />}
              label="异闻"
              count={pendingEvents.length}
              tone="amber"
              onClick={() => {
                if (pendingEvents.length > 0) openEvent(pendingEvents[0].eventId);
                else setOpen('events');
              }}
            />
            <RailItem
              icon={<SectIcon name="scrollText" size={13} strokeWidth={1.8} />}
              label="报告"
              dot={hasUnreadReport}
              onClick={() => setOpen('reports')}
            />
            <RailItem
              icon={<SectIcon name="list" size={13} strokeWidth={1.8} />}
              label="事件"
              count={eventUnread}
              tone="jade"
              onClick={() => setOpen('events')}
            />
            <RailItem
              icon={<SectIcon name="disciple" size={13} strokeWidth={1.8} />}
              label="关注"
              count={followedDiscipleIds.length}
              tone="jade"
              onClick={() => setOpen('followed')}
            />
          </div>
        )}
      </div>

      <RailModals open={open} onClose={() => setOpen(null)} />
    </>
  );
};
