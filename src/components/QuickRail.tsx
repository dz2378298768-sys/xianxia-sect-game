import React, { useMemo, useState } from 'react';
import { useGameStore } from '@/store/gameStore';
import { useUIStore } from '@/store/uiStore';
import { SectIcon } from '@/components/icons/SectIcons';
import { RailModals, type RailModal } from '@/components/RailModals';
import { GAME_EVENT_MAP } from '@/data/events';
import { TASKS } from '@/data/tasks';
import { canClaimTask } from '@/domain/taskEngine';
import { getSectDuties, type SectDuty } from '@/domain/sectDuties';
import type { TaskStateView } from '@/types/task';

type FeedTab = 'duty' | 'omen' | 'chronicle';

const FEED_TABS: { key: FeedTab; label: string }[] = [
  { key: 'duty', label: '要务' },
  { key: 'omen', label: '异闻' },
  { key: 'chronicle', label: '纪事' },
];

const DUTY_TONE: Record<SectDuty['kind'], string> = {
  risk: '风险',
  opportunity: '机缘',
  disciple: '门人',
};

interface QuickRailProps {
  /** 紧凑横屏用窄栏；PC 用完整机要匣 */
  variant?: 'rail' | 'compact';
}

/**
 * 右侧机要匣：把原先散落的「任务 / 异闻 / 报告 / 事件 / 关注」收进同一块信息面。
 * 所有条目都来自权威状态，不做第二套账；点击直接跳到对应分区或打开原弹窗。
 */
export const QuickRail: React.FC<QuickRailProps> = ({ variant = 'rail' }) => {
  const {
    disciples, buildings, reputation, spiritStones, sectLevel, worldState,
    beastInventory, gameWon, taskCounters, monthlyTaskCounters, claimedTasks, monthlyTaskIds,
    pendingEvents, openEvent, monthlyReport, quarterlyReport, annualReport, unreadReports,
    notifications, markNotificationRead, followedDiscipleIds,
  } = useGameStore();
  const { requestView, setSelectedDiscipleId } = useUIStore();
  // 天下宗门名册由 worldState.sects 派生，不再维护独立副本
  const otherSects = worldState?.sects ?? [];

  const [tab, setTab] = useState<FeedTab>('duty');
  const [modal, setModal] = useState<RailModal>(null);

  const view: TaskStateView = {
    sectLevel, reputation, spiritStones, disciples, buildings, otherSects,
    treaties: worldState?.treaties ?? [], beastInventory, gameWon,
    taskCounters, monthlyTaskCounters, claimedTasks, monthlyTaskIds,
  };
  const claimableCount = useMemo(
    () => TASKS.filter(t => (t.type !== 'monthly' || monthlyTaskIds.includes(t.id)) && canClaimTask(t, view).ok).length,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [sectLevel, reputation, spiritStones, disciples, buildings, otherSects, worldState, beastInventory, gameWon, taskCounters, monthlyTaskCounters, claimedTasks, monthlyTaskIds],
  );

  const lastNet = useGameStore(s => {
    const last = s.spiritStoneHistory[s.spiritStoneHistory.length - 1];
    return last ? last.netIncome : null;
  });
  const canPromoteSect = useGameStore(s => s.canPromoteSect);
  const { canPromote } = canPromoteSect();

  const duties = useMemo(() => getSectDuties({
    spiritStones,
    disciples,
    buildings,
    pendingEncounters: useGameStore.getState().pendingEncounters,
    canPromote,
    nextLevelName: undefined,
    lastNetIncome: lastNet,
  }), [spiritStones, disciples, buildings, canPromote, lastNet]);

  const unreadChronicle = notifications.filter(n => !n.read).length;
  const hasReport = [monthlyReport, quarterlyReport, annualReport].some(Boolean)
    && Object.values(unreadReports).some(Boolean);

  const counts: Record<FeedTab, number> = {
    duty: duties.length + claimableCount,
    omen: pendingEvents.length,
    chronicle: unreadChronicle,
  };

  const openDuty = (duty: SectDuty) => {
    if (!duty.target) return;
    requestView(duty.target);
    if (duty.target.discipleId) setSelectedDiscipleId(duty.target.discipleId);
  };

  return (
    <>
      <section className={`event-feed ${variant === 'compact' ? 'event-feed-compact' : ''}`} aria-label="机要房">
        <header className="event-feed-head">
          <div>
            <div className="event-feed-title">机要房</div>
            <div className="event-feed-sub">本月待决 · 异闻 · 纪事</div>
          </div>
          <div className="event-feed-seal">
            <SectIcon name="scrollText" size={16} strokeWidth={1.7} />
          </div>
        </header>

        <div className="event-feed-tabs" role="tablist">
          {FEED_TABS.map(item => (
            <button
              key={item.key}
              role="tab"
              aria-selected={tab === item.key}
              className={`event-feed-tab ${tab === item.key ? 'is-active' : ''}`}
              onClick={() => setTab(item.key)}
            >
              {item.label}
              {counts[item.key] > 0 && <i>{counts[item.key]}</i>}
            </button>
          ))}
        </div>

        <div className="event-feed-list" role="tabpanel">
          {tab === 'duty' && (
            <>
              {duties.length === 0 && claimableCount === 0 ? (
                <div className="event-feed-empty">
                  <span>诸事顺遂</span>
                  <small>当前没有需要掌门定夺的要务。</small>
                </div>
              ) : (
                <>
                  {duties.map(duty => (
                    <button key={duty.id} className="event-feed-item" onClick={() => openDuty(duty)}>
                      <span className={`event-feed-kind kind-${duty.kind}`}>{DUTY_TONE[duty.kind]}</span>
                      <span className="event-feed-item-title">{duty.title}</span>
                      <span className="event-feed-item-desc">{duty.reason}</span>
                      <span className="event-feed-go">{duty.actionLabel ?? '前往'} <SectIcon name="arrowRight" size={11} /></span>
                    </button>
                  ))}
                  {claimableCount > 0 && (
                    <button className="event-feed-item event-feed-item-compact" onClick={() => setModal('tasks')}>
                      <span className="event-feed-kind kind-opportunity">任务</span>
                      <span className="event-feed-item-title">{claimableCount} 项奖励可领取</span>
                      <span className="event-feed-go">前往领取 <SectIcon name="arrowRight" size={11} /></span>
                    </button>
                  )}
                  {notifications.length > 0 && (
                    <div className="event-feed-subsection">
                      <div className="feed-subsection-head">
                        <span>山门近况</span>
                        <button onClick={() => setTab('chronicle')}>全部纪事</button>
                      </div>
                      {notifications.slice(0, 4).map(n => (
                        <button
                          key={n.id}
                          className={`feed-mini-log ${n.read ? '' : 'is-unread'}`}
                          onClick={() => { markNotificationRead(n.id); setTab('chronicle'); }}
                        >
                          <i className={`log-${n.type}`} />
                          <span>{n.title}</span>
                          <small>{n.timestamp.month}月</small>
                        </button>
                      ))}
                    </div>
                  )}
                </>
              )}
            </>
          )}

          {tab === 'omen' && (
            <>
              {pendingEvents.length === 0 ? (
                <div className="event-feed-empty">
                  <span>风平浪静</span>
                  <small>暂无等待决断的异闻。</small>
                </div>
              ) : pendingEvents.map(pending => (
                <button
                  key={pending.eventId}
                  className="event-feed-item event-feed-item-omen"
                  onClick={() => openEvent(pending.eventId)}
                >
                  <span className="event-feed-kind kind-risk">待决</span>
                  <span className="event-feed-item-title">
                    {GAME_EVENT_MAP[pending.eventId as keyof typeof GAME_EVENT_MAP]?.title ?? '异闻现世'}
                  </span>
                  <span className="event-feed-item-desc">事件已入山门，推进时间前请先定夺。</span>
                  <span className="event-feed-go">立即处理 <SectIcon name="arrowRight" size={11} /></span>
                </button>
              ))}
            </>
          )}

          {tab === 'chronicle' && (
            <>
              {notifications.length === 0 ? (
                <div className="event-feed-empty">
                  <span>纪事未启</span>
                  <small>推进月份后，山门动态会记录在此。</small>
                </div>
              ) : notifications.slice(0, 12).map(n => (
                <button
                  key={n.id}
                  className={`event-feed-log ${n.read ? '' : 'is-unread'}`}
                  onClick={() => markNotificationRead(n.id)}
                >
                  <span className={`event-log-dot log-${n.type}`} />
                  <span className="event-log-body">
                    <b>{n.title}</b>
                    <small>{n.content}</small>
                  </span>
                  <span className="event-log-date">{n.timestamp.year}年{n.timestamp.month}月</span>
                </button>
              ))}
            </>
          )}
        </div>

        <footer className="event-feed-foot">
          <button onClick={() => setModal('tasks')} title="任务">任务</button>
          <button onClick={() => setModal('reports')} title="报告">
            报告{hasReport && <i />}
          </button>
          <button onClick={() => setModal('followed')} title="关注">关注 {followedDiscipleIds.length}</button>
        </footer>
      </section>

      <RailModals open={modal} onClose={() => setModal(null)} />
    </>
  );
};
