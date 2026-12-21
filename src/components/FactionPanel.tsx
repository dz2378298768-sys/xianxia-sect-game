import React, { useMemo, useState } from 'react';
import { useGameStore } from '@/store/gameStore';
import { useReformStore } from '@/store/reformStore';
import { playClick } from '@/utils/sound';
import {
  deriveFactions, previewSuccession,
} from '@/store/politicsBridge';
import { buildFactionStanding } from '@/domain/factionPolitics';
import { activeDecree } from '@/domain/legislation';
import { RESOURCE_LABELS as RESOURCE_LABEL } from '@/domain/monthlySettlement';
import { LEVY_RESOURCES, buildLevyItems, type LevyItemDraft } from '@/domain/tribute';
import type { Faction } from '@/types/faction';
import { factionTargetText, localizeFactionText } from '@/types/faction';
import type { DecreeKind, ProposalStatus, DiplomacyPolicyId, GovernancePolicyId, GovernanceDomain } from '@/types/politics';
import { ProposalStatusNames } from '@/types/politics';
import { DiscipleStatusNames } from '@/types/disciple';

/** 身份中文名：applicableIdentities / character.identity 用的是身份或弟子状态键。 */
const identityText = (id: string): string =>
  DiscipleStatusNames[id as keyof typeof DiscipleStatusNames] ?? ({ migrant: '流民', commoner: '凡俗' } as Record<string, string>)[id] ?? '未明身份';
const proposalStatusText = (s: ProposalStatus): string => ProposalStatusNames[s] ?? '状态未知';

/**
 * 批次 C 派系政治面板：派系态势 / 继任预览 / 角色关系 / 立法议程。
 * 派系从具名角色实时派生（只读），政治事件与法案用已持久化状态。
 * 要务只展示需要行动的问题，数值细节放在这里，不弹宫斗窗口。
 */

type View = 'factions' | 'succession' | 'relations' | 'law' | 'diplomacy' | 'governance';

const STANCE_LABEL: Record<Faction['stance'], string> = {
  traditional: '守成', reform: '革新', martial: '武修', scholarly: '丹学', mercantile: '营商',
};
const DEMAND_KIND: Record<string, string> = { position: '岗位', resource: '资源', policy: '制度', facility: '设施' };

const useLiveFactions = () => {
  const organization = useReformStore(s => s.organization);
  const year = useGameStore(s => s.year);
  const month = useGameStore(s => s.month);
  return useMemo(() => deriveFactions(organization, { year, month }), [organization, year, month]);
};

const FactionStandings: React.FC = () => {
  const organization = useReformStore(s => s.organization);
  const year = useGameStore(s => s.year);
  const month = useGameStore(s => s.month);
  const factionState = useGameStore(s => s.factionState);
  const factions = useLiveFactions();

  if (factions.length === 0) {
    return <div className="p-4 text-xs text-stone-400">尚未形成派系。为具名角色安排岗位后，立场相近者会逐步聚成可识别的派系。</div>;
  }
  return (
    <div className="p-3 space-y-3">
      {factions.map(faction => {
        const persisted = factionState.factions.find(f => f.id === faction.id);
        const standing = buildFactionStanding({
          state: organization, faction, date: { year, month },
          satisfiedDemandIds: [],
        });
        const influence = persisted?.influence ?? standing.influence;
        const satisfaction = persisted?.satisfaction ?? standing.satisfaction;
        return (
          <div key={faction.id} className="rounded border border-stone-700/60 bg-stone-900/40 p-2.5 space-y-1.5">
            <div className="flex justify-between items-center">
              <span className="text-sm text-amber-200">{faction.name} <span className="text-[10px] text-stone-500">[{STANCE_LABEL[faction.stance]}]</span></span>
              <span className="text-[10px] text-stone-400">{faction.memberIds.length} 名成员</span>
            </div>
            <div className="grid grid-cols-2 gap-2 text-[11px]">
              <div>影响力 <b className="text-amber-100">{influence}</b>/100</div>
              <div>满意度 <b className={satisfaction < 45 ? 'text-red-300' : 'text-emerald-300'}>{satisfaction}</b>/100</div>
            </div>
            <div className="text-[11px] text-stone-400">掌握岗位：{standing.heldPositions.length ? standing.heldPositions.map(factionTargetText).join('、') : '无关键席位'}</div>
            <div className="text-[11px] text-stone-400">
              成员：{faction.memberIds.map(id => organization.characters[id]?.name ?? '无名弟子').join('、')}
            </div>
            <div className="space-y-0.5">
              <div className="text-[10px] text-stone-500">当前诉求：</div>
              {standing.topDemands.map(d => (
                <div key={d.id} className="text-[11px] text-stone-300">
                  · [{DEMAND_KIND[d.kind]}] {factionTargetText(d.targetId)}（权重 {d.weight}）
                </div>
              ))}
            </div>
          </div>
        );
      })}
      {factionState.incidents.length > 0 && (
        <div className="pt-1">
          <div className="text-[10px] text-stone-500 mb-1">近期政治冲突</div>
          {factionState.incidents.slice(-3).reverse().map(i => (
            <div key={i.id} className="text-[11px] text-stone-400 border-l-2 border-amber-700/50 pl-2 mb-1">
              {localizeFactionText(i.cause)} → {localizeFactionText(i.outcome)}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

const Succession: React.FC = () => {
  const organization = useReformStore(s => s.organization);
  const year = useGameStore(s => s.year);
  const month = useGameStore(s => s.month);
  const factions = useLiveFactions();
  const candidates = (organization.leadership.successionCandidateIds ?? []).filter(id => !!organization.characters[id]);
  const pool = candidates.length ? candidates : Object.values(organization.characters).filter(c => c.status === 'active' && c.identity !== 'guest').map(c => c.id).slice(0, 5);
  const poolKey = pool.join(',');
  const ranked = useMemo(() => previewSuccession({
    organization, factions, candidateIds: poolKey ? poolKey.split(',') : [], date: { year, month },
  }), [organization, factions, poolKey, year, month]);

  if (pool.length === 0) return <div className="p-4 text-xs text-stone-400">尚无具名角色可作为继任候选。</div>;
  return (
    <div className="p-3 space-y-2">
      <div className="text-[11px] text-stone-400">继任预览：综合角色能力、岗位与派系支持。实际继任在掌门离任时按此结果交接。</div>
      {ranked.map((r, i) => {
        const char = organization.characters[r.characterId];
        return (
          <div key={r.characterId} className={`rounded border p-2.5 text-[11px] space-y-1 ${r.winner ? 'border-amber-600/70 bg-amber-900/20' : 'border-stone-700/60 bg-stone-900/40'}`}>
            <div className="flex justify-between">
              <span className="text-amber-200">{i + 1}. {char?.name ?? r.characterId} {r.winner && <span className="text-[10px] text-emerald-300">（当前领先）</span>}</span>
              <span>支持 <b className="text-amber-100">{r.totalSupport}</b></span>
            </div>
            {r.byFaction.map(s => {
              const f = factions.find(x => x.id === s.factionId);
              return <div key={s.factionId} className="text-stone-400 pl-2">· {f?.name ?? '未知派系'}：{s.support} — {localizeFactionText(s.reason)}</div>;
            })}
          </div>
        );
      })}
    </div>
  );
};

const Relations: React.FC = () => {
  const organization = useReformStore(s => s.organization);
  const activeChars = Object.values(organization.characters).filter(c => c.status === 'active');
  if (activeChars.length === 0) return <div className="p-4 text-xs text-stone-400">尚无具名角色关系可展示。</div>;
  return (
    <div className="p-3 space-y-2">
      <div className="text-[11px] text-stone-400">同派系的师承与好友会加固派系凝聚力，直接计入影响力。立场则来自天赋体魄、性格与出身。</div>
      {activeChars.map(c => (
        <div key={c.id} className="rounded border border-stone-700/60 bg-stone-900/40 p-2 text-[11px]">
          <div className="text-amber-200">{c.name} <span className="text-stone-500">[{identityText(c.identity)}]</span></div>
          <div className="text-stone-400">忠诚 {c.attributes.loyalty} · 威望 {c.attributes.prestige} · 野心 {c.attributes.ambition}</div>
          {c.mentorId && <div className="text-stone-500">师承：{organization.characters[c.mentorId]?.name ?? c.mentorId}</div>}
          {!!c.friendIds?.length && <div className="text-stone-500">同门：{c.friendIds.map(id => organization.characters[id]?.name ?? id).join('、')}</div>}
        </div>
      ))}
    </div>
  );
};

const DIPLOMACY_POLICY_LABEL: Record<DiplomacyPolicyId, string> = {
  isolation: '闭门自守', allies: '广交盟友', trade_first: '商路优先',
};

const DiplomacyPolicyAgenda: React.FC = () => {
  const political = useGameStore(s => s.politicalState);
  const world = useGameStore(s => s.worldState);
  const propose = useGameStore(s => s.proposeDiplomacyPolicy);
  const cancel = useGameStore(s => s.cancelDiplomacyPolicyProposal);
  const current = political.diplomacyPolicy ?? 'isolation';
  const proposal = political.diplomacyProposal;
  const [feedback, setFeedback] = useState('');
  const canTradeFirst = world.tradeRoutes.some(route => route.status === 'active');
  return <div className="p-3 space-y-3">
    <div className="rounded border border-amber-700/50 bg-amber-950/20 p-3 space-y-1">
      <div className="text-sm text-amber-200">现行外交方针：{DIPLOMACY_POLICY_LABEL[current]}</div>
      <div className="text-[11px] text-stone-400">这是持续政策，会长期改变世界行动倾向；只有提出新议案并完成议事后才会更改。</div>
    </div>
    <div className="space-y-2">
      {(Object.keys(DIPLOMACY_POLICY_LABEL) as DiplomacyPolicyId[]).filter(id => id !== current).map(id => <div key={id} className="rounded border border-stone-700/60 bg-stone-900/40 p-2.5 space-y-1">
        <div className="text-sm text-stone-200">{DIPLOMACY_POLICY_LABEL[id]}</div>
        <div className="text-[11px] text-stone-400">{id === 'isolation' ? '减少主动外交与卷入冲突，盟友和商路会逐步冷却。' : id === 'allies' ? '提高友好势力互动倾向，争取盟友情报与援助，但更易承担外部义务。' : '提高贸易势力行动与商路经营优先度；需要至少一条有效商路作为社会基础。'}</div>
        <button className="btn-secondary mt-1 text-xs" disabled={!!proposal && proposal.status === 'debating' || id === 'trade_first' && !canTradeFirst} onClick={() => { playClick(); const result = propose(id); setFeedback(result.reason); }}>{id === 'trade_first' && !canTradeFirst ? '先开通一条商路' : '提出方针议案'}</button>
      </div>)}
    </div>
    {proposal && <div className="rounded border border-stone-700 p-3 space-y-2 text-xs">
      <div className="text-amber-200">议案：转向「{DIPLOMACY_POLICY_LABEL[proposal.target]}」· {proposal.status === 'debating' ? '议事中' : proposal.status === 'passed' ? '已通过' : '已搁置'}</div>
      <div className="text-stone-400">议事进度 {proposal.progress}/{proposal.requiredProgress} · 支持 {proposal.supportScore} · 阻力 {proposal.blockerScore} · 掌门偏向 {proposal.leaderAffinity >= 0 ? '+' : ''}{proposal.leaderAffinity}</div>
      {proposal.status === 'debating' && <button className="text-amber-300" onClick={() => { playClick(); cancel(); }}>暂缓议案</button>}
    </div>}
    {feedback && <div role="status" className="council-feedback">{feedback}</div>}
    <div className="text-[11px] text-stone-500">派系力量来自具名成员、关键职位与现行方针；世界行动每月按该方针调整。议案进度每月推进，通过后写入宗门历史。</div>
  </div>;
};

const GOVERNANCE_POLICY_META: Record<GovernancePolicyId, { domain: GovernanceDomain; label: string; description: string }> = {
  production_growth: { domain: 'production', label: '产业扩张', description: '生产建筑产出提高 12%，维护费提高 8%。' },
  production_efficiency: { domain: 'production', label: '精益生产', description: '建筑维护费降低 6%，产出保持常态。' },
  cultivation_talent: { domain: 'cultivation', label: '广育英才', description: '具名弟子月度修炼速度提高 12%。' },
  cultivation_reserve: { domain: 'cultivation', label: '稳健修行', description: '具名弟子月度修炼速度提高 6%，避免激进投入。' },
  construction_expansion: { domain: 'construction', label: '积极营建', description: '建筑维护费提高 10%，鼓励扩建与设施运转投入。' },
  construction_conservation: { domain: 'construction', label: '量入为出', description: '建筑维护费降低 5%，以现有设施和财力为先。' },
  defense_readiness: { domain: 'defense', label: '戒备自强', description: '提高宗门戒备。完整防务结果将在世界势力冲突结算中体现，不挪用生产建筑产出作替代。' },
  defense_diplomacy: { domain: 'defense', label: '外交缓冲', description: '优先维持外交缓冲，降低主动卷入外部冲突的倾向。' },
  welfare_protection: { domain: 'welfare', label: '民生优先', description: '维护投入提高 4%，支持组织稳定与公共供给。' },
  welfare_austerity: { domain: 'welfare', label: '节用度日', description: '维护投入降低 2%，以节约开支换取短期余裕。' },
};
const GOVERNANCE_DOMAIN_LABEL: Record<GovernanceDomain, string> = {
  production: '产业与资源', cultivation: '修行与人才', construction: '建设与维护', defense: '防务与外交', welfare: '民生与稳定',
};

/** 议案每月推进：与 legislation.ts 的 advanceGovernanceProposal 同口径。 */
const proposalMonthlyGain = (support: number, blocker: number, leaderAffinity: number): number =>
  Math.max(1, Math.min(2, 1 + Math.floor((support - blocker + Math.max(-20, Math.min(20, leaderAffinity))) / 40)));

const GovernancePolicyAgenda: React.FC = () => {
  const political = useGameStore(s => s.politicalState);
  const propose = useGameStore(s => s.proposeGovernancePolicy);
  const cancelGovernance = useGameStore(s => s.cancelGovernancePolicyProposal);
  const policies = political.governancePolicies ?? { production: 'production_efficiency', cultivation: 'cultivation_talent', construction: 'construction_conservation', defense: 'defense_diplomacy', welfare: 'welfare_protection' };
  const proposal = political.governanceProposal;
  const [feedback, setFeedback] = useState('');
  const byDomain: Record<GovernanceDomain, GovernancePolicyId[]> = {
    production: ['production_growth', 'production_efficiency'],
    cultivation: ['cultivation_talent', 'cultivation_reserve'],
    construction: ['construction_expansion', 'construction_conservation'],
    defense: ['defense_readiness', 'defense_diplomacy'],
    welfare: ['welfare_protection', 'welfare_austerity'],
  };
  const currentFor = (domain: GovernanceDomain) => policies[domain];
  const busy = proposal?.status === 'debating' || political.diplomacyProposal?.status === 'debating';
  const debatingTarget = proposal?.status === 'debating' ? proposal.target : null;
  const gain = proposal ? proposalMonthlyGain(proposal.supportScore, proposal.blockerScore, proposal.leaderAffinity) : 1;
  const monthsLeft = proposal ? Math.ceil(Math.max(0, proposal.requiredProgress - proposal.progress) / gain) : 0;
  const progressPct = proposal ? Math.min(100, Math.round(proposal.progress / proposal.requiredProgress * 100)) : 0;

  return <div className="p-3 space-y-3">
    <div className="rounded border border-amber-700/50 bg-amber-950/20 p-3 text-[11px] text-stone-300">
      政策长期生效，修改需要议事。点「提出议案」后，议案每月自动推进，通常 3～8 个月通过，通过后自动生效并记入宗门历史。同一时间只能推进一项议案。
    </div>
    {(Object.keys(byDomain) as GovernanceDomain[]).map(domain => <section key={domain} className="space-y-1.5">
      <div className="text-[11px] text-amber-200">{GOVERNANCE_DOMAIN_LABEL[domain]} · 现行：{GOVERNANCE_POLICY_META[currentFor(domain)].label}</div>
      <div className="grid gap-1.5">
        {byDomain[domain].filter(id => id !== currentFor(domain)).map(id => {
          const isThis = debatingTarget === id;
          return <div key={id} className={`rounded border p-2 ${isThis ? 'border-amber-500/70 bg-amber-900/25' : 'border-stone-700/60 bg-stone-900/40'}`}>
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-stone-200">{GOVERNANCE_POLICY_META[id].label}</span>
              <button
                className="btn-secondary text-[10px]"
                disabled={busy}
                onClick={() => { playClick(); const result = propose(id); setFeedback(result.reason); }}
              >
                {isThis ? '议事中' : busy ? '待前案结束' : '提出议案'}
              </button>
            </div>
            <div className="mt-1 text-[10px] text-stone-400">{GOVERNANCE_POLICY_META[id].description}</div>
          </div>;
        })}
      </div>
    </section>)}

    {proposal && <div className="rounded border border-amber-600/60 bg-stone-900/50 p-2.5 text-[11px] space-y-1.5 council-proposal-card">
      <div className="flex items-center justify-between gap-2">
        <span className="text-amber-200 font-semibold">正在议事：{GOVERNANCE_POLICY_META[proposal.target].label}</span>
        <span className="text-[10px] text-stone-300">{proposal.status === 'debating' ? '推进中' : proposal.status === 'passed' ? '已通过' : '已搁置'}</span>
      </div>
      {/* 进度条：实测 DOM 用内联宽度，避免主题覆盖导致进度不可见 */}
      <div className="council-progress-track" role="progressbar" aria-valuenow={proposal.progress} aria-valuemin={0} aria-valuemax={proposal.requiredProgress}>
        <div className="council-progress-fill" style={{ width: `${progressPct}%` }} />
      </div>
      <div className="text-stone-300">进度 <b className="text-amber-200">{proposal.progress} / {proposal.requiredProgress}</b>（{progressPct}%）</div>
      <div className="text-stone-400">
        支持 {proposal.supportScore} · 阻力 {proposal.blockerScore} · 掌门偏向 {proposal.leaderAffinity >= 0 ? '+' : ''}{proposal.leaderAffinity}
      </div>
      {proposal.status === 'debating' && (
        <div className="text-stone-300">
          每月推进 <b className="text-emerald-300">+{gain}</b> 点 · 预计还需 <b className="text-amber-200">{monthsLeft} 个月</b>通过
          {proposal.blockerScore > proposal.supportScore + proposal.leaderAffinity
            && <span className="text-stone-400">（阻力大于支持，推进较慢；可提升对应派系影响力或掌门偏向来加速）</span>}
        </div>
      )}
      {proposal.status === 'debating' && <button className="mt-1 text-amber-300 underline" onClick={() => { playClick(); cancelGovernance(); setFeedback('已暂缓该议案，可改提其他方针。'); }}>暂缓议案</button>}
    </div>}

    {feedback && <div role="status" className="council-feedback">{feedback}</div>}
  </div>;
};

const LawAgenda: React.FC = () => {
  const political = useGameStore(s => s.politicalState);
  const [kind, setKind] = useState<DecreeKind>('private_tribute');
  const [title, setTitle] = useState('限期征药');
  const [mode, setMode] = useState<'on_demand' | 'open_treasury'>('on_demand');
  const [drafts, setDrafts] = useState<LevyItemDraft[]>([
    { resourceId: 'herbs', pricePerContribution: 2, quota: 60 },
  ]);
  const [formError, setFormError] = useState('');
  const decree = activeDecree(political, kind);
  const proposals = political.proposals;

  const patchDraft = (index: number, patch: Partial<LevyItemDraft>) => {
    setDrafts(prev => prev.map((d, i) => (i === index ? { ...d, ...patch } : d)));
  };
  const addDraft = () => {
    const used = new Set(drafts.map(d => d.resourceId));
    const next = LEVY_RESOURCES.find(r => !used.has(r.resourceId));
    if (!next) return;
    setDrafts(prev => [...prev, { resourceId: next.resourceId, pricePerContribution: 2, quota: 40 }]);
  };
  const removeDraft = (index: number) => setDrafts(prev => prev.filter((_, i) => i !== index));

  const submit = () => {
    playClick();
    if (kind === 'private_tribute') {
      const items = buildLevyItems(drafts);
      if (items.length === 0) {
        setFormError('请至少配置一种可征物资，且配额大于 0');
        return;
      }
      setFormError('');
      const clause = {
        kind: 'private_tribute', mode, items,
        issuanceCap: mode === 'open_treasury' ? 100 : undefined,
      } as never;
      useGameStore.getState().proposeDecree({ title: title.trim() || '限期征调令', kind, clause, rationale: '玩家提案' });
      return;
    }
    useGameStore.getState().proposeDecree({
      title: title.trim() || '晋升法', kind,
      clause: { kind: 'promotion', tributeCountsForSeniority: true, applicableIdentities: ['outer', 'inner'] } as never,
      rationale: '玩家提案',
    });
  };

  return (
    <div className="p-3 space-y-3">
      <div>
        <div className="text-[11px] text-stone-400 mb-1">现行法令（换届持续有效）</div>
        {(['private_tribute', 'promotion'] as DecreeKind[]).map(k => {
          const d = activeDecree(political, k);
          return (
            <div key={k} className="rounded border border-stone-700/60 bg-stone-900/40 p-2 mb-1.5 text-[11px]">
              <div className="text-amber-200">{d?.title ?? (k === 'private_tribute' ? '私产纳贡令' : '晋升法')}</div>
              <div className="text-stone-400">
                {!d ? '无法令' : d.clause.kind === 'private_tribute'
                  ? `模式：${d.clause.mode === 'on_demand' ? '按需征集' : d.clause.mode === 'open_treasury' ? '开库纳资' : '劳役取功'} · `
                    + (d.clause.items.length === 0
                      ? '未列品类'
                      : d.clause.items.map(i => `${RESOURCE_LABEL[i.resourceId] ?? i.resourceId} ${i.collected}/${i.quota}（每 ${i.pricePerContribution} 份折 1 贡献点）`).join('、'))
                  : `纳贡计资历：${d.clause.tributeCountsForSeniority ? '是' : '否'} · 适用 ${d.clause.applicableIdentities.map(identityText).join('、')}`}
              </div>
              {d?.clause.kind === 'private_tribute' && (
                <div className="text-stone-500 mt-0.5">每月从公库收取，按报价折发弟子贡献点；收满或超出授权额度即停。</div>
              )}
            </div>
          );
        })}
      </div>

      <div className="rounded border border-stone-700/60 bg-stone-900/40 p-2.5 space-y-2">
        <div className="text-[11px] text-stone-300">发起修法提案</div>
        <div className="flex gap-2">
          <select value={kind} onChange={e => { playClick(); setKind(e.target.value as DecreeKind); }} className="rounded border border-stone-700 bg-stone-900 text-stone-200 text-xs p-1">
            <option value="private_tribute">私产纳贡令</option>
            <option value="promotion">晋升法</option>
          </select>
          <input value={title} onChange={e => setTitle(e.target.value)} className="flex-1 rounded border border-stone-700 bg-stone-900 text-stone-200 text-xs p-1" />
        </div>
        {kind === 'private_tribute' && (
          <select value={mode} onChange={e => { playClick(); setMode(e.target.value as 'on_demand' | 'open_treasury'); }} className="w-full rounded border border-stone-700 bg-stone-900 text-stone-200 text-xs p-1">
            <option value="on_demand">按需征集</option>
            <option value="open_treasury">开库纳资（需临时授权）</option>
          </select>
        )}
        {kind === 'private_tribute' && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <div className="text-[11px] text-stone-300">征集物资 · 报价 · 配额</div>
              <button
                onClick={() => { playClick(); addDraft(); }}
                disabled={drafts.length >= LEVY_RESOURCES.length}
                className="text-[10px] text-amber-300 hover:text-amber-200 disabled:text-stone-600 disabled:cursor-not-allowed"
              >
                ＋ 添加品类
              </button>
            </div>
            <div className="text-[10px] text-stone-500">报价＝每折 1 贡献点需交纳的份数；配额＝本法令累计最多收取份数。仅可征集公库实际入库的物资。</div>
            {drafts.map((d, index) => {
              const option = LEVY_RESOURCES.find(r => r.resourceId === d.resourceId);
              return (
                <div key={`${d.resourceId}-${index}`} className="grid grid-cols-[3.5rem_1fr_1fr_1.5rem] items-center gap-1.5 rounded border border-stone-700/50 bg-stone-900/30 p-1.5">
                  <span className="text-[11px] text-amber-100">{option?.label ?? '其他物资'}</span>
                  <label className="flex items-center gap-1 text-[10px] text-stone-400">
                    价
                    <input
                      type="number" min={1} step={1}
                      value={d.pricePerContribution}
                      onChange={e => patchDraft(index, { pricePerContribution: Number(e.target.value) })}
                      className="w-full min-w-0 rounded border border-stone-700 bg-stone-900 text-stone-200 text-xs p-0.5"
                    />
                  </label>
                  <label className="flex items-center gap-1 text-[10px] text-stone-400">
                    额
                    <input
                      type="number" min={1} step={10}
                      value={d.quota}
                      onChange={e => patchDraft(index, { quota: Number(e.target.value) })}
                      className="w-full min-w-0 rounded border border-stone-700 bg-stone-900 text-stone-200 text-xs p-0.5"
                    />
                  </label>
                  <button
                    onClick={() => { playClick(); removeDraft(index); }}
                    aria-label={`移除${option?.label ?? '其他物资'}`}
                    className="text-stone-500 hover:text-red-300 text-xs"
                  >
                    ×
                  </button>
                </div>
              );
            })}
            {mode === 'open_treasury' && (
              <div className="text-[10px] text-amber-200/70">开库纳资需要有效临时授权，否则收不到任何物资。</div>
            )}
            {formError && <div className="text-[10px] text-red-300">{formError}</div>}
          </div>
        )}
        <button onClick={submit} className="rounded border border-amber-700/60 bg-amber-900/20 px-3 py-1 text-xs text-amber-200">提交提案</button>
      </div>

      <div>
        <div className="text-[11px] text-stone-400 mb-1">提案与议程（掌门一席一票）</div>
        {proposals.length === 0 && <div className="text-[10px] text-stone-500">暂无提案</div>}
        {proposals.map(p => (
          <div key={p.id} className="rounded border border-stone-700/60 bg-stone-900/40 p-2 mb-1.5 text-[11px] space-y-1">
            <div className="flex justify-between">
              <span className="text-amber-200">{p.title}</span>
              <span className="text-[10px] text-stone-500">{proposalStatusText(p.status)}</span>
            </div>
            <div className="text-stone-400">{p.rationale}</div>
            {p.vote && <div className="text-stone-300">赞成 {p.vote.forVotes}/在任 {p.vote.seats.length} 席 — {p.vote.reason}</div>}
            <div className="flex gap-1.5">
              {p.status === 'draft' && <button onClick={() => { playClick(); useGameStore.getState().setProposalAgenda(p.id); }} className="text-[10px] text-amber-300 hover:text-amber-200">列入议程</button>}
              {(p.status === 'agenda' || p.status === 'negotiating') && (
                <button onClick={() => {
                  playClick();
                  const seats = useGameStore.getState().politicalState.councilSeats;
                  const positions: Record<string, 'for' | 'against' | 'absent'> = {};
                  seats.forEach(s => { positions[s.characterId] = 'for'; });
                  const r = useGameStore.getState().voteOnProposal(p.id, positions);
                  if (!r.ok) return;
                }} className="text-[10px] text-emerald-300 hover:text-emerald-200">表决</button>
              )}
            </div>
          </div>
        ))}
      </div>
      <div className="rounded border border-stone-700/60 bg-stone-900/40 p-2 text-[10px] text-stone-500">
        议事席位：{political.councilSeats.length} 席（一席一票，空缺不计入分母，缺席不算赞成，平票维持现行法）。
        {political.authorizations.length > 0 && ` 有效授权 ${political.authorizations.filter(a => a.active).length} 项。`}
        现行私产纳贡令：{decree ? '已授权征集' : '未授权'}。
      </div>
    </div>
  );
};

export const FactionPanel: React.FC = () => {
  const [view, setView] = useState<View>('factions');
  const views: { id: View; label: string; shortLabel: string; hint: string }[] = [
    { id: 'factions', label: '派系势态', shortLabel: '派系', hint: '成员、席位与现实诉求' },
    { id: 'succession', label: '掌门继任', shortLabel: '继任', hint: '候选支持与交接预览' },
    { id: 'relations', label: '人物关系', shortLabel: '人物', hint: '师承、威望与角色关系' },
    { id: 'law', label: '门规议事', shortLabel: '门规', hint: '法令提案与表决' },
    { id: 'diplomacy', label: '外交方针', shortLabel: '外交', hint: '对外往来与世界行动' },
    { id: 'governance', label: '宗门施政', shortLabel: '施政', hint: '五大领域的长期政策' },
  ];
  const activeView = views.find(item => item.id === view)!;
  return (
    <div className="flex flex-col h-full faction-command-panel">
      <div className="faction-panel-heading">
        <div className="faction-panel-mark" aria-hidden="true">议</div>
        <div className="min-w-0">
          <div className="faction-panel-kicker">宗门议事堂</div>
          <h2 className="faction-panel-title">{activeView.label}</h2>
          <p className="faction-panel-hint">{activeView.hint}</p>
        </div>
        <span className="faction-panel-seal">山门章程</span>
      </div>
      <div className="panel-segmented faction-panel-tabs" role="tablist" aria-label="宗门议事分区">
        {views.map(item => <button key={item.id} role="tab" aria-selected={view === item.id} aria-controls="faction-panel-content" className={`panel-segment ${view === item.id ? 'panel-segment-active' : ''}`} onClick={() => { playClick(); setView(item.id); }}><span className="faction-tab-full">{item.label}</span><span className="faction-tab-short">{item.shortLabel}</span></button>)}
      </div>
      <div id="faction-panel-content" role="tabpanel" aria-label={activeView.label} className="flex-1 overflow-y-auto overflow-x-hidden min-h-0 faction-panel-content">
        {view === 'factions' && <FactionStandings />}
        {view === 'succession' && <Succession />}
        {view === 'relations' && <Relations />}
        {view === 'law' && <LawAgenda />}
        {view === 'diplomacy' && <DiplomacyPolicyAgenda />}
        {view === 'governance' && <GovernancePolicyAgenda />}
      </div>
    </div>
  );
};
