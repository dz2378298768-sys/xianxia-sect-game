import React, { useMemo, useState } from 'react';
import { useGameStore } from '@/store/gameStore';
import { useUIStore } from '@/store/uiStore';
import { getSectDuties } from '@/domain/sectDuties';
import { playClick } from '@/utils/sound';
import type { LedgerCategory, LedgerEntry, MonthlyLedger } from '@/types/ledger';
import { LedgerEventStatusNames } from '@/types/settlement';
import { eventLedgerText, ledgerReasonText } from '@/domain/ledgerPresentation';

/**
 * 批次 A 宗务账本面板：月报 / 事件账本 / 要务列表三段视图。
 * 月报可展开到资源/人口/设施/人物/事件分类，事件可追溯到稳定 ID。
 * 只展示解释结果，不替玩家行动。
 */

type View = 'report' | 'events' | 'duties';

const CATEGORY_LABELS: Record<LedgerCategory, string> = {
  population: '人口',
  facility: '设施',
  resource: '资源',
  character: '人物',
  diplomacy: '外交',
  event: '事件',
};

const RESOURCE_NAMES: Record<string, string> = {
  spiritStones: '灵石',
  food: '口粮',
  materials: '材料',
  herbInventory: '灵草',
  ironInventory: '玄铁',
  paperInventory: '灵纸',
};

const resourceName = (key?: string) => (key ? RESOURCE_NAMES[key] ?? '其他资源' : '');

const formatAmount = (entry: LedgerEntry) => {
  if (entry.amount === 0) return '';
  const sign = entry.amount >= 0 ? '+' : '';
  return `${sign}${entry.amount.toFixed(entry.amount % 1 === 0 ? 0 : 1)}`;
};

const SectMonthlyReport: React.FC = () => {
  const sectLedger = useGameStore(s => s.sectLedger);
  const disciples = useGameStore(s => s.disciples);
  const [expanded, setExpanded] = useState<LedgerCategory | 'all'>('all');
  const characterNames = useMemo(() => {
    const names = new Map<string, string>();
    for (const disciple of disciples) {
      names.set(disciple.id, disciple.name);
      names.set(`character:${disciple.id}`, disciple.name);
    }
    return names;
  }, [disciples]);
  const ledger: MonthlyLedger | null = sectLedger.currentMonth;

  const byCategory = useMemo(() => {
    const map = new Map<LedgerCategory, LedgerEntry[]>();
    for (const e of ledger?.entries ?? []) {
      const list = map.get(e.category) ?? [];
      list.push(e);
      map.set(e.category, list);
    }
    return map;
  }, [ledger]);

  if (!ledger) {
    return <div className="text-xs text-stone-400 p-4">尚未产生月报。时间推进满一个月后，这里会显示可解释的月结摘要。</div>;
  }

  const contribution = sectLedger.contribution;

  return (
    <div className="space-y-3 p-3">
      <div className="flex items-center justify-between">
        <div>
          <div className="text-sm font-semibold text-amber-200">第 {ledger.date.year} 年 {ledger.date.month} 月 · 月报</div>
          <button
            className="text-[10px] text-stone-500 underline"
            title="点击复制结算编号"
            onClick={() => { playClick(); void navigator.clipboard?.writeText(ledger.settlementId).catch(() => undefined); }}
          >复制结算编号</button>
        </div>
        {sectLedger.summary && (
          <div className="text-right text-[11px] text-stone-400">
            <div title="此处只统计门下弟子；顶栏「宗门人口」另含普通劳力与家眷，两者口径不同">人口（弟子） <b className="text-stone-200">{sectLedger.summary.population}</b></div>
            <div>灵石 <b className="text-stone-200">{Math.floor(sectLedger.summary.spiritStones)}</b></div>
          </div>
        )}
      </div>

      {sectLedger.summary && sectLedger.summary.risks.length > 0 && (
        <div className="rounded border border-amber-700/50 bg-amber-950/30 p-2 space-y-1">
          {sectLedger.summary.risks.map((risk, i) => (
            <div key={i} className="text-[11px] text-amber-300">· {risk}</div>
          ))}
        </div>
      )}

      {contribution && (
        <div className="rounded border border-stone-700/60 bg-stone-900/40 p-2">
          <div className="text-xs text-stone-300 mb-1">贡献点月账</div>
          <div className="grid grid-cols-2 gap-1 text-[11px] text-stone-400">
            <div>发行 <b className="text-emerald-300">+{contribution.issued}</b></div>
            <div>消耗 <b className="text-rose-300">-{contribution.consumed}</b></div>
            <div>缺货 {contribution.shortageCount} 人</div>
            <div>余额不足 {contribution.insufficientCount} 人</div>
            <div>主动留点 {contribution.savingCount} 人</div>
            <div>等候晋升 {contribution.waitingPromotion} 人</div>
          </div>
        </div>
      )}

      <div className="flex flex-wrap gap-1">
        <button
          className={`text-[10px] px-2 py-0.5 rounded ${expanded === 'all' ? 'bg-amber-600/40 text-amber-200' : 'bg-stone-800 text-stone-400'}`}
          onClick={() => { playClick(); setExpanded('all'); }}
        >全部</button>
        {([...byCategory.keys()] as LedgerCategory[]).map(cat => (
          <button
            key={cat}
            className={`text-[10px] px-2 py-0.5 rounded ${expanded === cat ? 'bg-amber-600/40 text-amber-200' : 'bg-stone-800 text-stone-400'}`}
            onClick={() => { playClick(); setExpanded(cat); }}
          >{CATEGORY_LABELS[cat]} ({byCategory.get(cat)?.length ?? 0})</button>
        ))}
      </div>

      <div className="space-y-1">
        {ledger.entries
          .filter(e => expanded === 'all' || e.category === expanded)
          .map(entry => (
            <div key={entry.id} className="flex items-start gap-2 rounded bg-stone-900/40 px-2 py-1">
              <span className="text-[10px] text-stone-500 w-16 shrink-0">
                {CATEGORY_LABELS[entry.category]}{entry.resourceId ? `·${resourceName(entry.resourceId)}` : ''}
              </span>
              <span className="text-[11px] text-stone-300 flex-1">{ledgerReasonText(entry, characterNames)}</span>
              {entry.amount !== 0 && (
                <span className={`text-[11px] font-mono ${entry.amount >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                  {formatAmount(entry)}
                </span>
              )}
            </div>
          ))}
      </div>
    </div>
  );
};

const EventLedgerPanel: React.FC = () => {
  const events = useGameStore(s => s.sectLedger.events.events);
  const [filter, setFilter] = useState<'all' | 'pending' | 'resolved' | 'expired'>('all');
  const list = events
    .filter(e => filter === 'all' || e.status === filter)
    .slice()
    .reverse();

  if (events.length === 0) {
    return <div className="text-xs text-stone-400 p-4">事件账本为空。世界节拍产生的事件会记录在这里，并可追溯到稳定 ID。</div>;
  }

  const statusColor = (status: string) =>
    status === 'pending' ? 'text-amber-300' : status === 'resolved' ? 'text-emerald-400' : 'text-stone-500';

  return (
    <div className="space-y-3 p-3">
      <div className="flex flex-wrap gap-1">
        {(['all', 'pending', 'resolved', 'expired'] as const).map(f => (
          <button
            key={f}
            className={`text-[10px] px-2 py-0.5 rounded ${filter === f ? 'bg-amber-600/40 text-amber-200' : 'bg-stone-800 text-stone-400'}`}
            onClick={() => { playClick(); setFilter(f); }}
          >{f === 'all' ? '全部' : f === 'pending' ? '待处理' : f === 'resolved' ? '已处理' : '已过期'}</button>
        ))}
      </div>
      <div className="space-y-2">
        {list.map((event, index) => {
          const text = eventLedgerText(event);
          return (
            <div key={event.id} className="rounded border border-stone-700/60 bg-stone-900/40 p-2">
              <div className="flex justify-between items-center gap-2">
                <span className="text-xs text-stone-200">第 {index + 1} 条 · {text.title}</span>
                <span className={`text-[10px] shrink-0 ${statusColor(event.status)}`}>{LedgerEventStatusNames[event.status] ?? '状态未知'}</span>
              </div>
              {text.description && <div className="text-[10px] text-stone-400 mt-1 leading-relaxed">{text.description}</div>}
              <div className="text-[10px] text-stone-400 mt-1">
                第 {event.createdAt.year} 年 {event.createdAt.month} 月
                {event.choices.length > 0 && ` · ${event.choices.length} 个选项`}
              </div>
              <div className="mt-1 flex gap-2 text-[10px] text-stone-500">
                <button
                  className="underline"
                  title="点击复制事件编号"
                  onClick={() => { playClick(); void navigator.clipboard?.writeText(event.id).catch(() => undefined); }}
                >复制事件编号</button>
                <button
                  className="underline"
                  title="点击复制模板编号"
                  onClick={() => { playClick(); void navigator.clipboard?.writeText(event.templateId).catch(() => undefined); }}
                >复制模板编号</button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

const SectDutyList: React.FC = () => {
  // 全部改为原子 selector：直接在 selector 内返回新对象会触发 getSnapshot 无限循环并白屏。
  // 组装逻辑放进 useMemo，依赖这些稳定引用，避免每次渲染重建派生对象。
  const spiritStones = useGameStore(s => s.spiritStones);
  const disciplesRaw = useGameStore(s => s.disciples);
  const buildingsRaw = useGameStore(s => s.buildings);
  const pendingEncounters = useGameStore(s => s.pendingEncounters);
  const sects = useGameStore(s => s.worldState?.sects);
  const canPromote = useGameStore(s => s.canPromoteSect().canPromote);
  const lastNetIncome = useGameStore(s => {
    const last = s.spiritStoneHistory[s.spiritStoneHistory.length - 1];
    return last ? last.netIncome : null;
  });
  const otherSects = useMemo(() => sects ?? [], [sects]);
  const dutyView = useMemo(() => ({
    spiritStones,
    disciples: disciplesRaw.map(d => ({
      id: d.id, name: d.name, realm: d.realm, realmStage: d.realmStage,
      realmProgress: d.realmProgress, satisfaction: d.satisfaction,
      age: d.age, maxAge: d.maxAge,
      assignedBuilding: d.assignedBuilding, managingBuilding: d.managingBuilding,
    })),
    buildings: buildingsRaw.map(b => ({ id: b.id, type: b.type, status: b.status, assignedDisciples: b.assignedDisciples })),
    pendingEncounters,
    otherSects,
    canPromote,
    lastNetIncome,
  }), [spiritStones, disciplesRaw, buildingsRaw, pendingEncounters, otherSects, canPromote, lastNetIncome]);
  const duties = useMemo(() => getSectDuties(dutyView), [dutyView]);
  const requestView = useUIStore(s => s.requestView);
  const setSelectedDiscipleId = useUIStore(s => s.setSelectedDiscipleId);

  if (duties.length === 0) {
    return <div className="text-xs text-stone-400 p-4">当前没有需要优先处理的要务。</div>;
  }

  return (
    <div className="space-y-2 p-3">
      {duties.map(duty => (
        <button
          key={duty.id}
          className="w-full text-left rounded border border-stone-700/60 bg-stone-900/40 p-2 hover:border-amber-600/50"
          onClick={() => {
            playClick();
            if (duty.target) requestView(duty.target);
            if (duty.target?.discipleId) setSelectedDiscipleId(duty.target.discipleId);
          }}
        >
          <div className="flex justify-between items-center">
            <span className="text-xs text-amber-200">{duty.title}</span>
            <span className="text-[10px] text-stone-500">
              {duty.kind === 'risk' ? '风险' : duty.kind === 'opportunity' ? '机会' : '弟子'}
            </span>
          </div>
          <div className="text-[11px] text-stone-400 mt-1">{duty.reason}</div>
          {duty.actionLabel && <div className="text-[10px] text-amber-400 mt-1">{duty.actionLabel} →</div>}
        </button>
      ))}
    </div>
  );
};

export const SectLedgerPanel: React.FC = () => {
  const [view, setView] = useState<View>('report');
  const pendingCount = useGameStore(s => s.sectLedger.events.events.filter(e => e.status === 'pending').length);

  return (
    <div className="flex flex-col h-full">
      <div className="panel-segmented" role="tablist">
        <button
          role="tab" aria-selected={view === 'report'}
          className={`panel-segment ${view === 'report' ? 'panel-segment-active' : ''}`}
          onClick={() => { playClick(); setView('report'); }}
        >月报</button>
        <button
          role="tab" aria-selected={view === 'events'}
          className={`panel-segment ${view === 'events' ? 'panel-segment-active' : ''}`}
          onClick={() => { playClick(); setView('events'); }}
        >事件账本{pendingCount > 0 ? ` (${pendingCount})` : ''}</button>
        <button
          role="tab" aria-selected={view === 'duties'}
          className={`panel-segment ${view === 'duties' ? 'panel-segment-active' : ''}`}
          onClick={() => { playClick(); setView('duties'); }}
        >要务</button>
      </div>
      <div className="flex-1 overflow-y-auto overflow-x-hidden min-h-0">
        {view === 'report' && <SectMonthlyReport />}
        {view === 'events' && <EventLedgerPanel />}
        {view === 'duties' && <SectDutyList />}
      </div>
    </div>
  );
};
