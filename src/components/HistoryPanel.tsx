import React, { useState } from 'react';
import { describePowerChange } from '@/domain/worldYearReview';
import { useGameStore } from '@/store/gameStore';
import { playClick } from '@/utils/sound';
import { characterChronicle, majorEvents } from '@/domain/historySimulation';
import { defaultChainTemplates } from '@/types/eventChain';
import type { HistoryNode, PeriodHistory } from '@/types/history';
import { localizeFactionText } from '@/types/faction';

/**
 * 批次 E 宗门历史面板：大事记 / 年度与十年总结 / 事件链 / 结局四段视图。
 * 每条叙事都带 factRefs，可点开展示事实来源；缺数据的节点标注“据实记录”。
 */
type View = 'events' | 'periods' | 'chains' | 'endings';

const KIND_LABEL: Record<string, string> = {
  founding: '立宗', succession: '继任', death: '身故', politics: '政治', treaty: '契约',
  exploration: '探索', disaster: '灾劫', milestone: '里程碑',
};

/** 事件链阶段：模板内部用英文枚举做稳定 ID，展示时统一译为中文。 */
const STAGE_LABEL: Record<string, string> = {
  signed: '签订', strained: '紧张', breached: '破裂', renewed: '续签',
  candidate: '候选', faction_backed: '派系支持', installed: '就位',
  clue: '线索', expedition: '探险', relic: '遗物', disaster: '灾劫',
  // 弟子人生链
  joined: '入门', promoted: '晋升', breakthrough: '突破',
  ascended: '飞升', taught: '出师', 'student-breakthrough': '弟子突破',
  // 兴衰 / 外事 / 际遇链
  expanded: '扩建', clash: '冲突', victory: '战捷', defeat: '败绩',
  opened: '通商', prospered: '兴盛', disrupted: '中断',
  tournament: '演武', exploration: '游历', unrest: '暗涌', defected: '离心', petition: '进谏',
};
const stageLabel = (stage: string) => STAGE_LABEL[stage] ?? STAGE_LABEL[stage.toLowerCase()] ?? '相关阶段';

/** 技术标识只在点击后复制，不直接显示在叙事界面。 */
const TraceItem: React.FC<{ label: string; value: string }> = ({ label, value }) => {
  const [copied, setCopied] = useState(false);
  return (
    <button
      className="block text-left text-[10px] text-stone-400 hover:text-amber-200"
      title="点击复制追溯编号"
      onClick={() => {
        playClick();
        void navigator.clipboard?.writeText(value).catch(() => undefined);
        setCopied(true);
      }}
    >{copied ? `${label}（已复制）` : label}</button>
  );
};

const FactRefs: React.FC<{ refs: string[] }> = ({ refs }) => {
  const [open, setOpen] = useState(false);
  return (
    <div className="mt-1">
      <button
        className="text-[10px] text-sky-400/80 underline"
        onClick={() => { playClick(); setOpen(!open); }}
      >事实依据（{refs.length}）</button>
      {open && (
        <div className="mt-1 rounded bg-black/30 p-1.5 space-y-0.5">
          {refs.length === 0 && <div className="text-[10px] text-stone-500">无事实引用</div>}
          {refs.map((r, i) => <TraceItem key={`${r}:${i}`} label={`事实记录 ${i + 1}`} value={r} />)}
        </div>
      )}
    </div>
  );
};

const EventRow: React.FC<{ node: HistoryNode }> = ({ node }) => (
  <div className="rounded border border-stone-600 bg-stone-800/60 p-2 space-y-0.5">
    <div className="flex justify-between items-center">
      <span className="text-sm text-amber-200">{localizeFactionText(node.title)}</span>
      <span className="text-[10px] text-stone-500">{node.date.year} 年 {node.date.month} 月 · {KIND_LABEL[node.kind] ?? '其他事件'}</span>
    </div>
    <div className="text-[11px] text-stone-300">{localizeFactionText(node.narrative)}</div>
    {node.degraded && <div className="text-[10px] text-stone-500">据实记录（无叙事模板，仅列事实）</div>}
    <FactRefs refs={node.factRefs} />
  </div>
);

const EventsView: React.FC = () => {
  const historyState = useGameStore(s => s.historyState);
  const disciples = useGameStore(s => s.disciples);
  const [characterId, setCharacterId] = useState('');
  const nodes = characterId ? characterChronicle(historyState, characterId) : majorEvents(historyState);
  const characters = Array.from(new Set(historyState.nodes.flatMap(n => n.characterIds)));
  const characterName = (id: string) => disciples.find(d => d.id === id || `character:${d.id}` === id)?.name ?? '历史人物';
  return (
    <div className="p-3 space-y-2">
      <div className="text-xs text-stone-300">宗门大事记 · 每条叙事可点回事实来源</div>
      {characters.length > 0 && (
        <select
          className="w-full text-[11px] bg-stone-800 border border-stone-600 rounded px-2 py-1 text-stone-200"
          value={characterId}
          onChange={e => setCharacterId(e.target.value)}
        >
          <option value="">全部（宗门大事记）</option>
          {characters.map(id => <option key={id} value={id}>人物：{characterName(id)}</option>)}
        </select>
      )}
      {nodes.length === 0 && <div className="text-[11px] text-stone-500">尚无历史记录。推进时间后，重大事件会在此累积。</div>}
      {nodes.map(node => <EventRow key={node.id} node={node} />)}
    </div>
  );
};

const PeriodsView: React.FC = () => {
  const periods = useGameStore(s => s.historyState.periods);
  const [selected, setSelected] = useState<string | null>(null);
  const current: PeriodHistory | undefined = periods.find(p => p.id === selected);
  return (
    <div className="p-3 space-y-2">
      <div className="text-xs text-stone-300">年度与十年总结 · 不同经营方式生成不同摘要</div>
      {periods.length === 0 && <div className="text-[11px] text-stone-500">尚未产生年度总结，推进到年末后生成。</div>}
      {[...periods].reverse().map(p => (
        <div key={p.id} className="rounded border border-stone-600 bg-stone-800/60 p-2 space-y-1">
          <div className="flex justify-between items-center">
            <span className="text-sm text-amber-200">{p.title}</span>
            <span className="text-[10px] text-stone-500">{p.kind === 'annual' ? '年度' : '十年'}</span>
          </div>
          <div className="text-[11px] text-stone-300">{p.summary}</div>
          {p.worldReview && <details className="mt-2 rounded border border-stone-600 px-2 py-1.5 text-xs text-stone-300">
            <summary className="cursor-pointer text-amber-200">天下兴衰</summary>
            <p className="my-1">年末山门：{p.worldReview.seat} · 有效盟约 {p.worldReview.treaties} · 通行商路 {p.worldReview.routes}</p>
            <ul className="space-y-1">
              {p.worldReview.powers.map(power => <li key={power.id}>
                <b>{power.name}</b> · {power.holdings.length ? power.holdings.join('、') : '未实控地区'}
                <div className="text-stone-400">{describePowerChange(power, periods.find(previous => previous.kind === 'annual' && previous.year === p.year - 1)?.worldReview?.powers.find(item => item.id === power.id))}</div>
              </li>)}
            </ul>
          </details>}
          <div className="text-[10px] text-stone-500">风格：{p.styleTags.join('、')}</div>
          <button
            className="text-[10px] text-sky-400/80 underline"
            onClick={() => { playClick(); setSelected(selected === p.id ? null : p.id); }}
          >{selected === p.id ? '收起依据' : `查看依据（${p.factRefs.length}）`}</button>
          {selected === p.id && current && (
            <div className="rounded bg-black/30 p-1.5 space-y-0.5">
              {current.factRefs.length === 0 && <div className="text-[10px] text-stone-500">无事实引用</div>}
              {current.factRefs.map((r, i) => <TraceItem key={`${r}:${i}`} label={`事实记录 ${i + 1}`} value={r} />)}
            </div>
          )}
        </div>
      ))}
    </div>
  );
};

const ChainsView: React.FC = () => {
  const chains = useGameStore(s => s.eventChains.chains);
  const templates = defaultChainTemplates();
  return (
    <div className="p-3 space-y-2">
      <div className="text-xs text-stone-300">事件链 · 前置、后续窗口与因果结果</div>
      {templates.map(template => {
        const chain = chains.find(c => c.chainId === template.id);
        return (
          <div key={template.id} className="rounded border border-stone-600 bg-stone-800/60 p-2 space-y-1">
            <div className="flex justify-between items-center">
              <span className="text-sm text-amber-200">{template.title}</span>
              <span className={`text-[10px] ${chain?.status === 'resolved' ? 'text-emerald-400' : chain?.status === 'missed' ? 'text-rose-400' : chain ? 'text-sky-400' : 'text-stone-500'}`}>
                {chain ? (chain.status === 'active' ? '进行中' : chain.status === 'resolved' ? '已了结' : '已错过') : '未触发'}
              </span>
            </div>
            <div className="text-[10px] text-stone-500">
              阶段：{stageLabel(chain?.stage ?? template.stages[0].stage)} / {template.stages.map(s => stageLabel(s.stage)).join(' → ')}
            </div>
            {chain?.outcome && <div className="text-[11px] text-stone-300">结果：{chain.outcome}</div>}
            {chain && <FactRefs refs={chain.factRefs} />}
          </div>
        );
      })}
    </div>
  );
};

const EndingsView: React.FC = () => {
  const endings = useGameStore(s => s.historyState.endings);
  return (
    <div className="p-3 space-y-2">
      <div className="text-xs text-stone-300">宗门结局摘要 · 胜利不是唯一结局</div>
      {endings.length === 0 && <div className="text-[11px] text-stone-500">结局由十年史归纳，推进到十年节点后生成。</div>}
      {[...endings].reverse().map(ending => (
        <div key={ending.id} className="rounded border border-stone-600 bg-stone-800/60 p-2.5 space-y-1">
          <div className="text-sm text-amber-200">{ending.title}</div>
          <div className="text-[11px] text-stone-300">{ending.description}</div>
          <div className="text-[10px] text-stone-500">触发条件：{ending.conditionTags.join('、') || '暂无足够事实'}</div>
          <FactRefs refs={ending.factRefs} />
        </div>
      ))}
    </div>
  );
};

export const HistoryPanel: React.FC = () => {
  const [view, setView] = useState<View>('events');
  const tabs: { key: View; label: string }[] = [
    { key: 'events', label: '大事记' },
    { key: 'periods', label: '年度/十年' },
    { key: 'chains', label: '事件链' },
    { key: 'endings', label: '结局' },
  ];
  // 二级视图统一走 panel-segmented：内层自动降级为下划线式，
  // 与外层分区的实心金胶囊拉开层级，避免"两排一样的标签"。
  return (
    <div className="flex flex-col h-full">
      <div className="panel-segmented" role="tablist">
        {tabs.map(t => (
          <button
            key={t.key}
            role="tab"
            aria-selected={view === t.key}
            className={`panel-segment ${view === t.key ? 'panel-segment-active' : ''}`}
            onClick={() => { playClick(); setView(t.key); }}
          >{t.label}</button>
        ))}
      </div>
      <div className="flex-1 overflow-y-auto overflow-x-hidden min-h-0">
        {view === 'events' && <EventsView />}
        {view === 'periods' && <PeriodsView />}
        {view === 'chains' && <ChainsView />}
        {view === 'endings' && <EndingsView />}
      </div>
    </div>
  );
};

export default HistoryPanel;
