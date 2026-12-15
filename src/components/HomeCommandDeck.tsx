import React from 'react';
import { useGameStore } from '@/store/gameStore';
import { useUIStore } from '@/store/uiStore';
import { SectIcon } from '@/components/icons/SectIcons';
import { AnimatedNumber } from '@/components/AnimatedNumber';
import { getSectDuties } from '@/domain/sectDuties';
import { playClick } from '@/utils/sound';
import { useReformStore } from '@/store/reformStore';
import { populationTotal } from '@/domain/reform/population';

/**
 * 山景主视图下方的「执政案」：把漂亮的背景变成可操作的统治台。
 * 左侧是当下该做的事，右侧是家底与建造入口；所有入口都走统一 requestView。
 */
export const HomeCommandDeck: React.FC = () => {
  const {
    disciples, buildings, spiritStones, reputation, spiritStoneHistory,
    pendingEncounters, canPromoteSect,
  } = useGameStore();
  const requestView = useUIStore(s => s.requestView);
  const population = useReformStore(s => s.population);
  const economy = useReformStore(s => s.lastEconomy);
  // 避免在 selector 中返回新对象：Zustand 会因此不断重渲染，最终把界面整棵树卸载。
  const laborOverviewFn = useReformStore(s => s.laborOverview);
  const labor = React.useMemo(
    () => laborOverviewFn(buildings),
    [laborOverviewFn, buildings, population],
  );
  const ordinaryPopulation = population.reduce((sum, group) => sum + populationTotal(group), 0);
  const totalPopulation = ordinaryPopulation + disciples.length;

  const lastNet = spiritStoneHistory.length > 0
    ? spiritStoneHistory[spiritStoneHistory.length - 1].netIncome
    : null;
  const { canPromote } = canPromoteSect();
  const duties = getSectDuties({
    spiritStones, disciples, buildings, pendingEncounters,
    canPromote, lastNetIncome: lastNet,
  });
  const activeBuildings = buildings.filter(b => b.status === 'active').length;
  const topDuty = duties[0];

  const go = (panel: 'sect' | 'territory' | 'people' | 'chronicle', tab: string) => {
    playClick();
    requestView({ panel, tab });
  };

  return (
    <section className="command-deck" aria-label="执政案">
      <div className="command-deck-duty">
        <div className="deck-section-head">
          <span className="deck-kicker">执政案</span>
          <span className="deck-title">本月要务</span>
          <span className="deck-count">{duties.length ? `${duties.length} 项待理` : '诸事顺遂'}</span>
        </div>
        {topDuty ? (
          <button className="deck-duty-main" onClick={() => {
            playClick();
            if (topDuty.target) requestView(topDuty.target);
          }}>
            <span className={`deck-duty-mark ${topDuty.kind}`}>
              <SectIcon name={topDuty.kind === 'risk' ? 'warning' : topDuty.kind === 'disciple' ? 'disciple' : 'lantern'} size={15} strokeWidth={1.8} />
            </span>
            <span className="deck-duty-copy">
              <b>{topDuty.title}</b>
              <small>{topDuty.reason}</small>
            </span>
            <span className="deck-duty-action">{topDuty.actionLabel ?? '前往'} <SectIcon name="arrowRight" size={12} /></span>
          </button>
        ) : (
          <div className="deck-duty-empty">山门清静，可放心推进时序或巡视领地。</div>
        )}
      </div>

      <div className="command-deck-metrics">
        <button className="deck-metric" onClick={() => go('people', 'reform')}>
          <SectIcon name="disciple" size={17} strokeWidth={1.7} />
          <span>全宗人口</span>
          <b><AnimatedNumber value={totalPopulation} /></b>
        </button>
        <button className="deck-metric" onClick={() => go('territory', 'buildings')}>
          <SectIcon name="building" size={17} strokeWidth={1.7} />
          <span>殿宇</span>
          <b>{activeBuildings}<i>/{buildings.length}</i></b>
        </button>
        <button className="deck-metric" onClick={() => go('sect', 'economy')}>
          <SectIcon name={lastNet !== null && lastNet < 0 ? 'trendDown' : 'trendUp'} size={17} strokeWidth={1.7} />
          <span>月净</span>
          <b className={(lastNet ?? 0) < 0 ? 'is-danger' : 'is-good'}>
            {lastNet === null ? '—' : (
              <AnimatedNumber value={lastNet} format={v => `${v >= 0 ? '+' : ''}${Math.round(v)}`} />
            )}
          </b>
        </button>
      </div>

      <div className="command-deck-cta">
        <div className="deck-cta-copy">
          <span>全宗 {totalPopulation} 人 · 田 {Math.min(labor.farming, labor.farmSlots)} · 接工 {Math.min(labor.servantWork, labor.servantSlots)} · 待安排 {labor.idle}</span>
          <small>存粮 {Math.floor(economy?.stock.food ?? 600)} · 月净 {lastNet === null ? '待结算' : `${lastNet >= 0 ? '+' : ''}${Math.round(lastNet)} 灵石`}</small>
        </div>
        <button onClick={() => go('people', 'reform')}>岗位分配</button>
        <button onClick={() => go('territory', 'space')}>
          <SectIcon name="mountain" size={16} strokeWidth={1.7} />
          开辟山门
        </button>
      </div>
    </section>
  );
};
