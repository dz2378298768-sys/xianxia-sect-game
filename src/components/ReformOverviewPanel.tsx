import { calculateRecruitCost } from '@/utils/gameLogic';
import React from 'react';
import { useGameStore } from '@/store/gameStore';
import { useReformStore } from '@/store/reformStore';
import { useDevice } from '@/hooks/useDevice';
import { evaluateLeadershipRisk, styleLabel } from '@/domain/reform/governance';
import { positionScopeLabel, traceMentorshipLine } from '@/domain/reform/authority';
import { canDemoteCharacter } from '@/domain/reform/candidates';
import { sectHousingCapacity, sectJobSlots, sectWorkers } from '@/domain/capacity';
import { STARTING_FOOD_PER_FARMER } from '@/domain/reform/laborRules';
import { SectIdentityNames } from '@/types/disciple';

import { buildingCapacity, lookupBuildingName } from '@/domain/buildingLookup';
// 与 Realm 枚举一一对应：缺键会导致面板直接渲染出 foundation / golden 这类英文枚举值
const realmLabels: Record<'mortal' | 'qi' | 'foundation' | 'golden' | 'nascent' | 'spirit', string> = { mortal: '凡俗', qi: '引气/炼气', foundation: '筑基', golden: '金丹', nascent: '元婴', spirit: '化神' };
const sourceLabels = { spirit_test: '年度测灵', work_performance: '劳作表现', lecture: '讲学成绩', steward_recommendation: '管事举荐', exploration: '探索表现', chance_encounter: '偶发机缘' } as const;
const ageLabels = { child: '幼年', youth: '青年', adult: '壮年', elder: '晚年' } as const;

export const ReformOverviewPanel: React.FC = () => {
  const { isPortrait } = useDevice();
  const year = useGameStore(s => s.year);
  const month = useGameStore(s => s.month);
  const disciples = useGameStore(s => s.disciples);
  const recruits = useGameStore(s => s.recruitCandidates);
  const spiritStones = useGameStore(s => s.spiritStones);
  const sectName = useGameStore(s => s.sectName);
  const buildings = useGameStore(s => s.buildings);
  const reform = useReformStore();
  const [namingId, setNamingId] = React.useState<string | null>(null);
  const [name, setName] = React.useState('');
  const [message, setMessage] = React.useState('');
  const [selectedCharacterId, setSelectedCharacterId] = React.useState<string | null>(null);
  const [demoteConfirmId, setDemoteConfirmId] = React.useState<string | null>(null);
  const [laborMessage, setLaborMessage] = React.useState('');
  const [convertName, setConvertName] = React.useState('');
  // 必须在 namingId 已初始化之后再计算：此前写在状态声明之前，渲染时直接触发 TDZ 崩溃。
  const quotedRecruit = namingId ? recruits.find(entry => entry.id === namingId) : undefined;

  React.useEffect(() => {
    reform.hydrateFromGame({ year, month, spiritStones, disciples });
    // hydrateFromGame 为 reform store 的稳定方法；仅在主线关键事实变化时同步。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reform.hydrateFromGame, year, month, spiritStones, disciples]);
  if (isPortrait) return null;

  const population = reform.population;
  // 住房/岗位一律按建筑事实计算，不再用重构经济里的硬编码示范设施。
  const housing = sectHousingCapacity(buildings);
  const jobSlots = sectJobSlots(buildings);
  const workers = sectWorkers(buildings);
  const transitions = reform.organization.leadership.transitions ?? [];
  const candidates = Object.values(reform.roster.candidates).filter(candidate => ['observing', 'focused'].includes(candidate.status));
  const masterId = reform.organization.leadership.currentMasterCharacterId;
  const master = masterId ? reform.organization.characters[masterId] : null;
  const leadershipRisk = master ? evaluateLeadershipRisk(master, year) : null;
  const ageBands = population.reduce((total, group) => ({
    child: total.child + group.ageBands.child,
    youth: total.youth + group.ageBands.youth,
    adult: total.adult + group.ageBands.adult,
    elder: total.elder + group.ageBands.elder,
  }), { child: 0, youth: 0, adult: 0, elder: 0 });
  const realmBands = population.reduce((total, group) => ({
    mortal: total.mortal + group.realmBands.mortal,
    qi: total.qi + group.realmBands.qi,
    foundation: total.foundation + group.realmBands.foundation,
    goldenPlus: total.goldenPlus + group.realmBands.goldenPlus,
  }), { mortal: 0, qi: 0, foundation: 0, goldenPlus: 0 });
  const totalPopulation = Object.values(ageBands).reduce((sum, value) => sum + value, 0);
  // 普通成员组与具名苗子分别由人口组和gameStore表示，构成同一百人名册。
  const sectTotalPopulation = totalPopulation + disciples.length;
  const labor = reform.laborOverview(buildings);
  const laborByGroup = new Map<string, number>();
  for (const group of population) {
    const eligible = group.ageBands.adult + Math.floor(group.ageBands.youth / 2);
    const requestedFacilityId = group.assignedFacilityId ?? (group.assignedJobType === 'farming' ? 'farm:main' : group.assignedJobType === 'servant_work' ? 'workshop:main' : undefined);
    const expectedType = group.assignedJobType === 'farming' ? 'spirit_farm' : group.assignedJobType === 'servant_work' ? 'servant_hall' : undefined;
    // 旧档用 farm:main/workshop:main，新建筑用真实实例 ID；两者都映射到当前第一座同类建筑。
    const building = requestedFacilityId ? (buildings.find(entry => entry.id === requestedFacilityId && entry.status === 'active')
      ?? (expectedType ? buildings.find(entry => entry.type === expectedType && entry.status === 'active') : undefined)) : undefined;
    const capacity = building ? Math.max(0, building.laborSlots ?? buildingCapacity(building) ?? 0) : 0;
    laborByGroup.set(group.id, group.assignedJobType && building ? Math.min(eligible, capacity) : 0);
  }
  const economyText = sectTotalPopulation > housing ? '居所告急' : '居所充足';
  const canInspect = reform.lastCandidateYear !== year && month === 12;
  const doNameCandidate = (candidateId: string) => {
    const result = useGameStore.getState().nameReformCandidate(candidateId, name);
    if (result.ok) {
      setMessage(`${name.trim()} 已入门，花费 ${result.cost ?? 0} 灵石，普通人口 −1。`);
      setNamingId(null);
      setName('');
    } else setMessage(result.reason ?? '具名化失败');
  };

  return (
    <div className="panel-sheet space-y-3">
      <section className="panel-section border-[var(--gold-dark)]/40 bg-[rgba(212,168,87,0.04)]">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="panel-section-title mb-1">人口治理 · 挂机也能跑</h3>
            <p className="text-[10px] leading-relaxed text-[var(--ink-400)]">这里管的是“普通人口怎么种粮、怎么上工”。每月自动排班，你只在想调整时手动调班。具名弟子会自动计入总人口，但不占用普通人口岗位。</p>
          </div>
          <span className="seal-badge shrink-0">第{year}年</span>
        </div>
        <div className="mt-2 grid gap-1.5 text-[10px] md:grid-cols-3">
          <div className={`rounded border px-2 py-1.5 ${labor.farming >= Math.min(labor.farmSlots, Math.max(1, Math.ceil(totalPopulation * .6))) ? 'border-[var(--jade-dark)]/40 bg-[rgba(96,176,133,0.08)]' : 'border-[var(--gold-dark)]/35 bg-black/10'}`}>
            <b className="text-[var(--ink-100)]">1 · 农田自动保口粮</b><br /><span className="text-[var(--ink-400)]">每月自动把人补到“农田”，口粮够吃，其他经营才跑得动。</span>
          </div>
          <div className="rounded border border-[var(--gold-dark)]/35 bg-black/10 px-2 py-1.5">
            <b className="text-[var(--ink-100)]">2 · 其余自动上工</b><br /><span className="text-[var(--ink-400)]">剩下的人月底自动补进“杂役堂”等岗位；手动调过班的人不会被覆盖。</span>
          </div>
          <div className="rounded border border-[var(--gold-dark)]/35 bg-black/10 px-2 py-1.5">
            <b className="text-[var(--ink-100)]">3 · 只操心容量</b><br /><span className="text-[var(--ink-400)]">人口超过居所或岗位上限，就去升级建筑，不必反复点人。</span>
          </div>
        </div>
        <p className="mt-2 text-[10px] text-[var(--gold-100)]">当前一句话：{labor.idle > 0 ? `还有 ${labor.idle} 人待安排，月底会自动补岗；想提前安排也可以手动调班。` : labor.farming < Math.min(labor.farmSlots, Math.max(1, Math.ceil(totalPopulation * .6))) ? '农田人手偏少，月底会自动补人，也可以手动调去务农。' : sectTotalPopulation > housing ? '人口已超过居所容量，先升级或新建居所。' : '人口安排正常，可以去看生产与弟子培养。'}</p>
      </section>

      <section className="panel-section">
        <div className="flex items-center justify-between mb-2">
          <h3 className="panel-section-title mb-0">全宗名册</h3>
          <span className="text-[10px] text-[var(--ink-400)]">普通 {totalPopulation} 人 + 苗子 {disciples.length} 人 = 全宗 {sectTotalPopulation}</span>
        </div>
        <div className="grid grid-cols-4 gap-1.5 text-center">
          {Object.entries(ageBands).map(([key, value]) => <div key={key} className="stat-tile !px-1"><div className="font-display text-base text-[var(--gold-100)]">{value}</div><div className="text-[10px] text-[var(--ink-400)]">{ageLabels[key as keyof typeof ageLabels]}</div></div>)}
        </div>
        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[10px] text-[var(--ink-400)]">
          {Object.entries(realmBands).map(([key, value]) => <span key={key}>{realmLabels[key as keyof typeof realmLabels]} <b className="text-[var(--ink-200)]">{value}</b></span>)}
        </div>
      </section>

      <section className="panel-section">
        <div className="mb-2 flex items-center justify-between gap-2">
          <div>
            <h3 className="panel-section-title mb-0">岗位与经营</h3>
            <p className="mt-1 text-[10px] text-[var(--ink-400)]">同一组成员只在一处上工。未手动调整的人会在月底自动补到农田与杂役堂。</p>
          </div>
          <div className="text-right text-[10px] text-[var(--ink-400)]">
            <div>农田 {labor.farming}/{labor.farmSlots}</div>
            <div>杂役堂 {labor.servantWork}/{labor.servantSlots} · 待安排 {labor.idle}</div>
          </div>
        </div>
        <div className="space-y-1.5">
          {population.map(group => {
            const size = Object.values(group.ageBands).reduce((sum, value) => sum + value, 0);
            const workers = group.ageBands.adult + Math.floor(group.ageBands.youth / 2);
            const job = group.assignedJobType ?? 'unassigned';
            const jobName = job === 'farming' ? '农田' : job === 'servant_work' ? '杂役堂' : job === 'unassigned' ? '待安排' : '其他岗位';
            const groupLabor = laborByGroup.get(group.id) ?? 0;
            const move = (target: 'farming' | 'servant_work' | 'unassigned') => {
              const result = reform.movePopulationJob(group.id, target, Math.min(1, size));
              if (result.ok) setLaborMessage(`已调派 ${result.moved} 人至${target === 'farming' ? '农田' : target === 'servant_work' ? '杂役堂' : '待安排'}`);
              else setLaborMessage(result.reason ?? '调班未完成');
            };
            const moveAll = (target: 'farming' | 'servant_work' | 'unassigned') => {
              const result = reform.movePopulationJob(group.id, target, size);
              if (result.ok) setLaborMessage(`已整组调派 ${result.moved} 人至${target === 'farming' ? '农田' : target === 'servant_work' ? '杂役堂' : '待安排'}`);
              else setLaborMessage(result.reason ?? '调班未完成');
            };
            return (
              <div key={group.id} className="rounded border border-[var(--gold-dark)]/20 bg-[rgba(212,168,87,0.025)] px-2 py-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-[11px]">
                    <b className="text-[var(--ink-100)]">{group.identity === 'mortal' ? '凡民' : group.identity === 'servant' ? '普通杂役' : group.identity === 'outer' ? '普通外门' : '普通成员'}</b>
                    <span className="ml-2 text-[var(--ink-400)]">{size}人 · {workers}名可工作 · {groupLabor}名在岗 · {jobName}</span>
                    {job === 'farming' && <span className="ml-2 text-[var(--jade-light)]">自动产粮 +{groupLabor * STARTING_FOOD_PER_FARMER}/月</span>}
                    {job === 'servant_work' && <span className="ml-2 text-[var(--ink-400)]">在岗 {groupLabor} 人</span>}
                  </div>
                  <div className="flex items-center gap-1">
                    {job !== 'farming' && <button className="btn-secondary !px-1.5 !py-0.5 text-[9px]" onClick={() => move('farming')}>调1人务农</button>}
                    {job !== 'servant_work' && <button className="btn-secondary !px-1.5 !py-0.5 text-[9px]" onClick={() => move('servant_work')}>调1人接工</button>}
                    {job === 'unassigned' && <button className="btn-secondary !px-1.5 !py-0.5 text-[9px]" onClick={() => moveAll('servant_work')}>整组接工</button>}
                    {job === 'servant_work' && <button className="btn-secondary !px-1.5 !py-0.5 text-[9px]" onClick={() => moveAll('farming')}>整组务农</button>}
                    {group.realmBands.mortal > 0 && <>
                      <input className="w-20 rounded border border-[var(--gold-dark)]/30 bg-black/20 px-1 py-0.5 text-[9px] text-[var(--ink-100)]" value={convertName} onChange={event => setConvertName(event.target.value)} placeholder="转修姓名" />
                      <button className="btn-secondary !px-1.5 !py-0.5 text-[9px]" disabled={!convertName.trim()} onClick={() => { const result = useGameStore.getState().convertMortalToDisciple(group.id, convertName); setLaborMessage(result.ok ? `${convertName.trim()} 已转修入门，人口 −1，来源已记入履历。` : (result.reason ?? '转修失败')); if (result.ok) setConvertName(''); }}>凡人转修</button>
                    </>}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
        {laborMessage && <p role="status" className="mt-2 text-[10px] text-[var(--jade-light)]">{laborMessage}</p>}
      </section>

      <section className="panel-section">
        <div className="flex items-center justify-between mb-2">
          <h3 className="panel-section-title mb-0">山门容纳（按建筑实算）</h3>
          <span className="text-[10px] text-[var(--ink-400)]">{economyText}</span>
        </div>
        <div className="grid grid-cols-1 gap-2 text-xs sm:grid-cols-3">
          <div>
            <span className="text-[var(--ink-400)]">全宗/居所</span><strong className="ml-1 text-[var(--ink-100)]">{sectTotalPopulation}/{housing}</strong>
            <div className="mt-0.5 text-[10px] text-[var(--ink-500)]">普通 {totalPopulation} + 具名 {disciples.length}，共用建筑床位</div>
          </div>
          <div>
            <span className="text-[var(--ink-400)]">普通岗位</span><strong className="ml-1 text-[var(--ink-100)]">{labor.farming + labor.servantWork}/{labor.farmSlots + labor.servantSlots}</strong>
            <div className="mt-0.5 text-[10px] text-[var(--ink-500)]">农田 {labor.farming}/{labor.farmSlots} · 杂役堂 {labor.servantWork}/{labor.servantSlots}</div>
          </div>
          <div>
            <span className="text-[var(--ink-400)]">具名弟子岗位</span><strong className="ml-1 text-[var(--ink-100)]">{workers}/{jobSlots}</strong>
            <div className="mt-0.5 text-[10px] text-[var(--ink-500)]">各堂口席位，不含居所住宿</div>
          </div>
        </div>
        {sectTotalPopulation > housing && <p className="mt-1.5 text-[10px] text-amber-300/80">◆ 居所不足 {sectTotalPopulation - housing} 人：请在地图上新建或升级居所；长期超员会先降低效率与健康，继而造成人口流失。</p>}
        {(() => {
          const annual = reform.lastAnnualPopulationReport;
          if (!annual) return null;
          return (
            <p className="mt-1.5 text-[10px] text-[var(--ink-400)]">
              {annual.date.year} 年普通人口年度更替：出生 <b className="text-[var(--jade-light)]">{annual.births}</b> · 死亡 <b className="text-amber-300">{annual.deaths}</b> · 迁入 {annual.migrationIn} · 迁出 {annual.migrationOut}
            </p>
          );
        })()}
      </section>

      <section className="panel-section">
        <div className="mb-2 flex items-center justify-between gap-2">
          <div><h3 className="panel-section-title mb-0">候选名册</h3><span className="text-[10px] text-[var(--ink-400)]">{candidates.length} 名观察中 · 重点关注 {reform.roster.focusedIds.length}/24</span></div>
          <button className="btn-secondary !px-2 !py-1 text-[10px]" disabled={!canInspect} title={month !== 12 ? '每年年末进行测灵' : '本年度已完成测灵'} onClick={() => { reform.inspectCandidates({ year, month }); setMessage('年度测灵完成，候选已加入可保存名册。'); }}>{reform.lastCandidateYear === year ? '本年已测' : '年度测灵'}</button>
        </div>
        <div className="space-y-2">
          {candidates.length ? candidates.map(candidate => (
            <div key={candidate.id} className="border-b border-[rgba(212,168,87,0.08)] pb-2 last:border-0">
              <div className="flex items-start gap-2">
                <span className="pt-0.5 text-[var(--gold-400)]">◇</span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2"><button className="text-left text-xs text-[var(--ink-100)] hover:text-[var(--gold-100)]" onClick={() => { setNamingId(candidate.id); setName(''); }}>{candidate.displayName}</button><span className="shrink-0 text-[10px] text-[var(--jade-light)]">{sourceLabels[candidate.discoverySource]}</span></div>
                  <div className="text-[10px] text-[var(--ink-400)]">{candidate.discoveryReason}</div>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-[10px] text-[var(--ink-400)]"><span>{ageLabels[candidate.ageBand]} · {realmLabels[candidate.realmBand]}</span><span>估计上限：{realmLabels[candidate.estimatedCeiling] ?? candidate.estimatedCeiling}</span>
                    {candidate.status === 'observing' ? <button className="text-[var(--jade-light)] hover:underline" onClick={() => { try { reform.focusCandidate(candidate.id); setMessage(`${candidate.displayName} 已列为重点关注。`); } catch (error) { setMessage(error instanceof Error ? error.message : '操作失败'); } }}>重点关注</button> : <button className="text-[var(--ink-300)] hover:underline" onClick={() => { useGameStore.getState().dismissReformCandidate(candidate.id); setMessage(`${candidate.displayName} 已退回普通名册。`); }}>退回人口组</button>}
                    <button className="text-[var(--gold-100)] hover:underline" onClick={() => { setNamingId(candidate.id); setName(''); }}>具名化</button>
                  </div>
                </div>
              </div>
              {namingId === candidate.id && <div className="mt-2 ml-5 flex flex-wrap items-center gap-2">
                <input autoFocus value={name} onChange={event => setName(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') doNameCandidate(candidate.id); if (event.key === 'Escape') { event.stopPropagation(); setNamingId(null); } }} maxLength={12} placeholder="输入正式角色姓名" className="min-w-0 flex-1 rounded border border-[var(--gold-dark)]/40 bg-black/20 px-2 py-1 text-xs text-[var(--ink-100)]" />
                <button className="btn-primary !px-2 !py-1 text-[10px]" disabled={!name.trim()} onClick={() => doNameCandidate(candidate.id)}>{quotedRecruit ? `招收（${calculateRecruitCost(quotedRecruit)} 灵石）` : '具名入门（按资质收费）'}</button>
                <button className="btn-secondary !px-2 !py-1 text-[10px]" onClick={() => setNamingId(null)}>取消</button>
              </div>}
            </div>
          )) : <p className="text-xs text-[var(--ink-400)]">尚无候选。每年十二月可执行一次年度测灵。</p>}
        </div>
        {message && <p role="status" className="mt-2 text-[10px] text-[var(--jade-light)]">{message}</p>}
      </section>

      <section className="panel-section">
        <div className="mb-2 flex items-center justify-between gap-2"><div><h3 className="panel-section-title mb-0">重构角色名册</h3><span className="text-[10px] text-[var(--ink-400)]">{Object.values(reform.organization.characters).filter(character => character.status === 'active').length} 名在册</span></div></div>
        <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
          {Object.values(reform.organization.characters).filter(character => character.status === 'active').map(character => <button key={character.id} className="flex min-w-0 items-center justify-between gap-2 border border-[rgba(212,168,87,0.12)] bg-black/10 px-2 py-1.5 text-left hover:border-[var(--gold-dark)]" onClick={() => setSelectedCharacterId(selectedCharacterId === character.id ? null : character.id)}><span className="truncate text-xs text-[var(--ink-100)]">{character.name}</span><span className="shrink-0 text-[10px] text-[var(--ink-400)]">{Math.floor(character.age)}岁 · {realmLabels[character.realm] ?? character.realm}</span></button>)}
        </div>
        {selectedCharacterId && (() => {
          const character = reform.organization.characters[selectedCharacterId];
          if (!character) return null;
          const guard = canDemoteCharacter({ character, leadership: reform.organization.leadership });
          return <div className="mt-2 border-l-2 border-[var(--gold-dark)] pl-2 text-[10px] text-[var(--ink-300)]">
            <div>{character.name} · {SectIdentityNames[character.identity] ?? character.identity} · {character.health}</div>
            <div className="mt-1">修炼 {character.attributes.cultivation} · 管理 {character.attributes.management} · 教习 {character.attributes.teaching} · 忠诚 {character.attributes.loyalty}</div>
            <div className="mt-1">履历 {character.history.length} 条 · 来源 {character.originGroupId ? '人口组转修/筛选' : '旧档角色映射'}</div>
            <div className="mt-1">职位权限：{character.id === reform.organization.leadership.currentMasterCharacterId ? '掌门 · 全宗决策' : (character.positionIds.map(id => reform.organization.positions[id]).filter(position => position && !position.endedAt).map(position => `${positionScopeLabel(position.positionType)}${position.facilityId ? `(${lookupBuildingName(buildings.find(building => building.id === position.facilityId)?.type, position.facilityId)})` : ''}`).join('、') || '无在任职位')}。掌门交接由玩家确认，不授予堂主/管事全宗权限。</div>
            {character.mentorId && <div className="mt-1">师承上溯：{traceMentorshipLine(character.id, reform.organization.characters).map(item => item.name).join(' ← ')}</div>}
            {Object.values(reform.organization.characters).some(item => item.mentorId === character.id && item.status === 'active') && <div className="mt-1">门下弟子：{Object.values(reform.organization.characters).filter(item => item.mentorId === character.id && item.status === 'active').map(item => item.name).join('、')}</div>}
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <span className="text-[var(--ink-400)]">培养：</span>
              {(['roster', 'focused', 'core'] as const).map(level => <button key={level} className={`btn-secondary !px-1.5 !py-0.5 text-[9px] ${character.attention === level ? '!border-[var(--gold-100)] !text-[var(--gold-100)]' : ''}`} onClick={() => { const result = reform.setCharacterAttention(character.id, level); setMessage(result.ok ? `${character.name} 已调整为${level === 'core' ? '核心培养' : level === 'focused' ? '重点培养' : '普通关注'}。` : (result.reason ?? '培养调整失败')); }}>{level === 'core' ? '核心' : level === 'focused' ? '重点' : '普通'}</button>)}
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <label className="flex min-w-0 items-center gap-1 text-[10px] text-[var(--ink-400)]">师承<select className="max-w-[170px] border border-[var(--gold-dark)]/30 bg-black/20 px-1 py-0.5 text-[var(--ink-100)]" value={character.mentorId ?? ''} onChange={event => { const mentorId = event.target.value; const result = mentorId ? reform.appointMentor(character.id, mentorId, { year, month }) : reform.clearMentor(character.id, { year, month }); setMessage(result.ok ? (mentorId ? `已为 ${character.name} 立下师承。` : `已解除 ${character.name} 的师承。`) : (result.reason ?? '师承调整失败')); }}><option value="">无</option>{Object.values(reform.organization.characters).filter(candidate => candidate.status === 'active' && candidate.id !== character.id && candidate.realm !== 'mortal' && candidate.attributes.teaching >= 20).map(candidate => <option key={candidate.id} value={candidate.id}>{candidate.name} · 教习 {candidate.attributes.teaching}</option>)}</select></label>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              {demoteConfirmId === character.id ? (
                <>
                  <span className="text-[var(--ui-cinnabar)]">确认让 {character.name} 退居名册？履历保留、可再次具名。</span>
                  <button className="btn-secondary !px-2 !py-0.5 text-[10px]" onClick={() => setDemoteConfirmId(null)}>取消</button>
                  <button className="btn-primary !px-2 !py-0.5 text-[10px]" onClick={() => {
                    const result = useGameStore.getState().demoteReformCharacter(character.id);
                    setMessage(result.ok ? `${character.name} 已退居候选名册，履历与尊严保留，可再次具名。` : (result.reason ?? '降层失败'));
                    setDemoteConfirmId(null);
                    if (result.ok) setSelectedCharacterId(null);
                  }}>确认降层</button>
                </>
              ) : (
                <button
                  className="text-[var(--ink-400)] hover:text-[var(--ui-cinnabar)] disabled:cursor-not-allowed disabled:text-[var(--ink-500)] disabled:opacity-50"
                  title={guard.ok ? '退居轻量名册，保留履历与尊严' : guard.reason}
                  disabled={!guard.ok}
                  onClick={() => setDemoteConfirmId(character.id)}
                >降层为名册{!guard.ok && <span className="ml-1">· {guard.reason}</span>}</button>
              )}
            </div>
          </div>;
        })()}
        {Object.values(reform.organization.characters).every(character => character.status !== 'active') && <p className="text-xs text-[var(--ink-400)]">尚无重构角色；完成候选具名化后会显示在此处。</p>}
        <p className="mt-2 text-[10px] text-[var(--ink-500)]">本名册中的角色事实会映射到宗门弟子；战斗与生产仍以宗门弟子和建筑的统一事实为准。</p>
      </section>

      <section className="panel-section">
        <div className="flex items-center justify-between mb-2"><h3 className="panel-section-title mb-0">掌门状态</h3>{reform.governance && <span className="seal-badge">{styleLabel(reform.governance.style)}</span>}</div>
        {master && leadershipRisk ? <div className="text-xs"><div className="flex items-center justify-between"><span className="text-[var(--ink-200)]">{master.name}</span><span className="text-[var(--ink-400)]">支持度 {Math.round(reform.governance?.support ?? 0)}</span></div><p className={`mt-1 text-[10px] ${leadershipRisk.yearsToRetirementRisk <= 5 || leadershipRisk.healthRisk ? 'text-amber-300' : 'text-[var(--ink-400)]'}`}>{leadershipRisk.warning}</p>
          <label className="mt-2 flex items-center gap-2 text-[10px] text-[var(--ink-400)]">继任人<select className="min-w-0 flex-1 border border-[var(--gold-dark)]/30 bg-black/20 px-2 py-1 text-[var(--ink-100)]" value={reform.organization.leadership.successionCandidateIds[0] ?? ''} onChange={event => { if (!event.target.value) return; try { reform.setSuccessionCandidate(event.target.value, year); setMessage('继任候选已记录；掌门交接仍需玩家确认。'); } catch (error) { setMessage(error instanceof Error ? error.message : '设置失败'); } }}><option value="">尚未指定</option>{Object.values(reform.organization.characters).filter(character => character.status === 'active' && character.id !== master.id).map(character => <option key={character.id} value={character.id}>{character.name} · {realmLabels[character.realm as keyof typeof realmLabels] ?? character.realm}</option>)}</select></label>
          {reform.organization.leadership.successionCandidateIds[0] && <button className="btn-primary mt-2 !px-2 !py-1 text-[10px]" onClick={() => {
            const successorId = reform.organization.leadership.successionCandidateIds[0];
            const result = reform.confirmSuccession(successorId, { year, month }, 'voluntary');
            if (result.ok) {
              // 掌门单一权威桥：治理层交接后回写主线身份（主线桥会因治理层已更新而幂等跳过，不重复交接）
              useGameStore.getState().appointDiscipleIdentity(successorId, 'master');
              if (master?.id && master.id !== successorId) {
                useGameStore.getState().appointDiscipleIdentity(master.id, null);
              }
              setMessage('掌门交接完成，治理风格与门人身份已同步。');
            } else setMessage(result.reason ?? '交接失败');
          }}>{leadershipRisk.yearsToRetirementRisk <= 5 || leadershipRisk.healthRisk ? '确认交接' : '提前交接'}</button>}
        </div> : <p className="text-xs text-[var(--ink-400)]">当前尚未识别首任掌门，需在角色事实层完成任命。</p>}
        {reform.governance && <div className="mt-2 border-t border-[rgba(176,138,74,0.25)] pt-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] text-[var(--ink-400)]">下达人才方针</span>
            <button className="btn-secondary !px-2 !py-1 text-[10px]" onClick={() => {
              const outcome = reform.issueGovernanceDirective('normal', { year, month });
              if (!outcome) { setMessage('当前无掌门，无法下达方针。'); return; }
              setMessage(outcome.accepted
                ? `掌门${styleLabel(reform.governance!.style)}依方针执行：${outcome.reason}。`
                : `掌门${styleLabel(reform.governance!.style)}偏离了方针：${outcome.reason}。`);
            }}>颁行方针</button>
          </div>
          {reform.lastGovernanceOutcome && <p className="mt-1 text-[10px] leading-relaxed text-[var(--ink-500)]">
            最近执行：{reform.lastGovernanceOutcome.accepted ? '遵行' : '调整'} ·
            人才偏好 {reform.lastGovernanceOutcome.talentPreference === 'highPotential' ? '广纳天才' : reform.lastGovernanceOutcome.talentPreference === 'steady' ? '稳妥取才' : '持平'} ·
            偏差 {reform.lastGovernanceOutcome.deviation}
          </p>}
          <p className="mt-1 text-[10px] text-[var(--ink-500)]">方针会影响下一次年度测灵的人才取向；掌门可能按自身风格偏离。</p>
        </div>}
      </section>
      {transitions.length > 0 && <section className="panel-section"><div className="flex items-center justify-between mb-2"><h3 className="panel-section-title mb-0">掌门交接记录</h3><span className="text-[10px] text-[var(--ink-400)]">{transitions.length} 次</span></div><div className="space-y-1.5">{transitions.slice(-3).reverse().map(transition => <div key={transition.id} className="flex items-center justify-between gap-2 text-[10px]"><span className="text-[var(--ink-200)]">{reform.organization.characters[transition.fromCharacterId ?? '']?.name ?? '前任'} → {reform.organization.characters[transition.toCharacterId]?.name ?? '新任'}</span><span className="shrink-0 text-[var(--ink-400)]">{transition.date.year}年{transition.date.month}月 · 支持度 {Math.round(transition.supportAfter)}</span></div>)}</div></section>}
      <p className="px-1 text-[10px] leading-relaxed text-[var(--ink-500)]">{sectName} 的弟子、建筑与资源由核心经营系统统一结算；候选具名化会登记并映射为宗门弟子，治理与派系读取同一角色事实。</p>
    </div>
  );
};
