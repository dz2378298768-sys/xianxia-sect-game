import React from 'react';
import { useGameStore } from '@/store/gameStore';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import {
  TrendingUp, TrendingDown, Gem,
  AlertTriangle, Wallet, PiggyBank
} from 'lucide-react';
import { calculateBuildingMaintenance, calculateBuildingOutput, getSchoolTalentBonuses } from '@/utils/gameLogic';
import { computeDiscipleStipend, computeGovernanceIncome, openingSubsidyAmount, openingSubsidyMonthsLeft, OPENING_SUBSIDY_TOTAL } from '@/domain/balance';
import { calculateIntegratedModifiers, buildingOutputMultiplier } from '@/domain/integratedModifiers';
import { SectIcon } from '@/components/icons/SectIcons';
import { useDevice } from '@/hooks/useDevice';
import { useReformStore } from '@/store/reformStore';
import { STARTING_FOOD_PER_FARMER } from '@/domain/reform/laborRules';
import { CEREMONY_COOLDOWN_MONTHS, CEREMONY_TIERS, checkCeremony } from '@/domain/grandCeremony';
import { AUCTION_BID_TIERS, auctionBidAmount, auctionQuarterKey, auctionQuarterLabel, createAuctionOffer } from '@/domain/auction';
import { RESIDENCE_TYPES_WITH_CAVE } from '@/types/building';
import { orderProgressPerMonth } from '@/domain/productionOrders';

import { buildingCapacity, buildingName, lookupBuildingName } from '@/domain/buildingLookup';
export const EconomyPanel: React.FC = () => {
  const { isMobile, isCompact, isPortrait } = useDevice();
  const {
    spiritStones, buildings, disciples,
    herbInventory, foodInventory, ironInventory, paperInventory, spiritStoneHistory,
    sectSchool, unlockedTalents, expansionCount, activeEffects,
    expandSect, buyFood, factionState, productionOrders, acceptProductionOrder, cancelProductionOrder,
    year, month,
    lastCeremony, holdCeremony, auctionRecords, placeAuctionBid,
  } = useGameStore();
  const [ceremonyMsg, setCeremonyMsg] = React.useState('');
  const [auctionMsg, setAuctionMsg] = React.useState('');
  const currentEconomy = useReformStore(s => s.lastEconomy);
  // selector 内调用会返回新对象，导致 Zustand 无限重渲染；改为订阅稳定状态后再计算。
  const laborOverviewFn = useReformStore(s => s.laborOverview);
  const laborOverview = React.useMemo(
    () => laborOverviewFn(buildings),
    [laborOverviewFn, buildings],
  );
  const effectiveFarmWorkers = Math.min(laborOverview.farming, laborOverview.farmSlots);

  const activeBuildings = buildings.filter(b => b.status === 'active');
  // 与月结共用同一个修正层：预计值必须把设施等级与派系治理算进去，否则玩家看到的净收入永远偏高。
  const modifiers = calculateIntegratedModifiers({
    buildings,
    factionState,
    population: disciples.filter(d => d.status !== 'mortal').length,
  });

  // 与月末结算同一口径：建筑产出先乘流派加成，再乘宗门扩张加成
  const schoolBonuses = getSchoolTalentBonuses(sectSchool, unlockedTalents);
  const ssMul = 1 + (schoolBonuses.spiritStoneOutputBonus || 0) / 100;
  const expansionMul = 1 + expansionCount * 0.05;

  let buildingIncome = 0;
  let totalHerbIncome = 0;
  let totalIronIncome = 0;
  let totalPaperIncome = 0;

  const incomeDetails: { name: string; spiritStones: number }[] = [];
  const expenseDetails: { name: string; amount: number }[] = [];

  activeBuildings.forEach(building => {
    const assignedDisciples = disciples.filter(d => building.assignedDisciples.includes(d.id));
    const output = calculateBuildingOutput(building, assignedDisciples);
    const maintenance = Math.ceil(calculateBuildingMaintenance(building) * modifiers.maintenanceMultiplier);
    // 与月末结算共用统一修正链：变故/天灾 × 治理法案 × 设施等级
    const effectMul = buildingOutputMultiplier(building, {
      activeEffects,
      integratedModifiers: modifiers,
    });

    if (output.spiritStones > 0) {
      const amount = Math.floor(output.spiritStones * ssMul * effectMul);
      incomeDetails.push({
        name: buildingName(building),
        spiritStones: amount,
      });
      buildingIncome += amount;
    }

    if (output.herbs > 0) {
      totalHerbIncome += Math.floor(output.herbs * effectMul);
    }
    if (output.iron > 0) {
      totalIronIncome += Math.floor(output.iron * effectMul);
    }
    if (output.paper > 0) {
      totalPaperIncome += Math.floor(output.paper * effectMul);
    }

    expenseDetails.push({ name: `${buildingName(building)}维护`, amount: maintenance });
  });

  // 宗门扩张：每扩张一次全局产出 +5%（结算中对建筑产出总额统一放大）
  const expansionBonus = Math.floor(buildingIncome * expansionMul) - buildingIncome;
  if (expansionBonus > 0) {
    incomeDetails.push({ name: `宗门扩张加成（+${expansionCount * 5}%）`, spiritStones: expansionBonus });
  }

  // 高阶弟子治理收益：与月结同口径（月结在扩张乘区内结算，这里同样乘 expansionMul）
  const governanceIncome = Math.floor(computeGovernanceIncome(disciples) * expansionMul);
  if (governanceIncome > 0) incomeDetails.push({ name: '传承与治理收益', spiritStones: governanceIncome });

  // 开山贺仪：与月结同口径的独立收入行（不吃扩张乘区），预计月净必须把它算进去
  const openingSubsidy = openingSubsidyAmount(year, month);
  const openingSubsidyLeft = openingSubsidyMonthsLeft(year, month);
  if (openingSubsidy > 0) incomeDetails.push({ name: '开山贺仪', spiritStones: openingSubsidy });

  const totalSpiritStoneIncome = buildingIncome + expansionBonus + governanceIncome + openingSubsidy;

  // 灵田/灵矿已是正式建筑，产出统一在 activeBuildings 循环里计算，这里不再二次叠加空间产出。
  const totalSpiritStoneIncomeFinal = Math.max(0, totalSpiritStoneIncome);
  const totalHerbIncomeFinal = Math.max(0, Math.floor(totalHerbIncome * expansionMul));
  const totalIronIncomeFinal = Math.max(0, totalIronIncome);
  const totalPaperIncomeFinal = Math.max(0, totalPaperIncome);

  // 支出：建筑维护 + 弟子月俸
  const buildingAndLaborMaintenance = expenseDetails.reduce((sum, e) => sum + e.amount, 0);
  const discipleStipend = computeDiscipleStipend(disciples);
  if (discipleStipend > 0) {
    expenseDetails.push({ name: '弟子月俸', amount: discipleStipend });
  }
  // 汇总保留一位小数，避免界面上出现 1.2000000000000028 这类浮点尾数
  const totalMaintenance = Math.round((buildingAndLaborMaintenance + discipleStipend) * 10) / 10;
  const projectedNetIncome = Math.round((totalSpiritStoneIncomeFinal - totalMaintenance) * 10) / 10;
  // 入不敷出预警：无人驻守的堂口不产出却仍计维护费，是开局与中期亏空最常见的原因
  const unstaffedBuildings = activeBuildings.filter(b =>
    buildingCapacity(b) > 0
    && b.assignedDisciples.length === 0
    && !RESIDENCE_TYPES_WITH_CAVE.includes(b.type),
  );
  const deficitRunway = projectedNetIncome < 0 && spiritStones >= 0
    ? Math.floor(spiritStones / -projectedNetIncome)
    : 0;

  const servantCount = disciples.filter(d => d.status === 'servant').length;
  const netIncome = Math.round((totalSpiritStoneIncomeFinal - totalMaintenance) * 10) / 10;
  
  const getBankruptcyLevel = () => {
    if (spiritStones >= 0) return 0;
    if (spiritStones >= -50) return 1;
    if (spiritStones >= -200) return 2;
    return 3;
  };
  
  const bankruptcyLevel = getBankruptcyLevel();
  
  return (
    <div className="panel-sheet">
      {bankruptcyLevel > 0 && (
        <Card className="card-pad border-red-500/30 bg-red-500/5">
          <div className="flex items-center gap-3 text-red-400">
            <AlertTriangle size={24} />
            <div>
              <div className="font-display font-medium">灵石告急！</div>
              <div className="text-sm text-red-400/80">
                {bankruptcyLevel === 1 && '建筑效率降低50%，请尽快增加收入或减少开支。'}
                {bankruptcyLevel === 2 && '债主上门风险增加，声望可能受损。'}
                {bankruptcyLevel >= 3 && '宗门运转困难，非核心建筑已自动关闭。'}
              </div>
            </div>
          </div>
        </Card>
      )}
      
      {openingSubsidy > 0 && (
        <Card className="card-pad border-amber-400/25 bg-amber-400/5">
          <div className="flex items-start gap-3 text-amber-200/90">
            <Gem size={20} className="shrink-0 mt-0.5 text-[var(--gold-300)]" />
            <div className="min-w-0">
              <div className="font-display text-sm text-[var(--gold-200)]">
                开山贺仪 · 开山期还剩 {openingSubsidyLeft} 个月
              </div>
              <div className="mt-1 text-xs leading-relaxed">
                四方道友为贺新宗开山送来一年贺仪：前 6 个月每月 90 灵石，后 6 个月每月 50 灵石，第 13 个月起礼成停止（一年共 {OPENING_SUBSIDY_TOTAL} 灵石）。
                本月计入 <b className="text-[var(--gold-200)]">+{openingSubsidy}</b> 灵石，已算进下方的预计月收入与预计月净——趁这一年把产业跑顺，别把贺仪当长久收入。
              </div>
            </div>
          </div>
        </Card>
      )}

      {projectedNetIncome < 0 && bankruptcyLevel === 0 && (
        <Card className="card-pad border-amber-500/30 bg-amber-500/5">
          <div className="flex items-start gap-3 text-amber-300">
            <AlertTriangle size={20} className="shrink-0 mt-0.5" />
            <div className="min-w-0">
              <div className="font-display text-sm">入不敷出 · 预计每月净亏 {Math.abs(projectedNetIncome)} 灵石</div>
              <div className="mt-1 text-xs text-amber-200/80 leading-relaxed">
                预计月收入 {totalSpiritStoneIncomeFinal}、月支出 {totalMaintenance}。按当前余额 {Math.floor(spiritStones)} 估算，约可支撑 {deficitRunway} 个月{deficitRunway <= 6 ? '，请尽快开源节流。' : '。'}
                {unstaffedBuildings.length > 0 && (
                  <span className="block mt-1">
                    有 {unstaffedBuildings.length} 座堂口无人驻守（{unstaffedBuildings.slice(0, 3).map(b => buildingName(b)).join('、')}{unstaffedBuildings.length > 3 ? ' 等' : ''}）：月产为 0，却仍计维护费。可在堂口详情里派驻弟子，或到「领地」停用闲置建筑。
                  </span>
                )}
              </div>
            </div>
          </div>
        </Card>
      )}

      {activeEffects.length > 0 && (
        <Card className="card-pad border-amber-500/30 bg-amber-500/5">
          <div className="flex items-start gap-3 text-amber-300">
            <AlertTriangle size={20} />
            <div className="min-w-0">
              <div className="font-display text-sm">宗门异象 · 影响本月产出</div>
              <div className="mt-1 space-y-1">
                {activeEffects.map(e => (
                  <div key={e.id} className="text-xs text-sect-jade/75">
                    {e.title}：
                    {e.outputMultiplier !== 1 && `产出 ×${e.outputMultiplier}`}
                    {e.outputMultiplier !== 1 && e.cultivationBonus > 0 && '、'}
                    {e.cultivationBonus > 0 && `${e.cultivationScope === 'inner' ? '内门及以上' : '全宗'}修炼 +${e.cultivationBonus}%`}
                    <span className="text-amber-400/70 ml-1">（剩 {e.remainingMonths} 月）</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </Card>
      )}

      <Card>
        <div className="grid grid-cols-2 divide-y divide-[rgba(212,168,87,0.12)] sm:grid-cols-4 sm:divide-x sm:divide-y-0">
          <div className="flex items-center gap-3 px-3 first:pl-0">
            <div className="p-2 rounded-lg bg-purple-500/15">
              <Gem className="text-sect-spirit" size={22} />
            </div>
            <div>
              <div className="text-sect-jade/60 text-xs">灵石余额</div>
              <div className={`font-display text-xl ${spiritStones < 0 ? 'text-red-400' : 'text-sect-gold'}`}>
                {Math.floor(spiritStones)}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3 px-3">
            <div className="p-2 rounded-lg bg-green-500/15">
              <TrendingUp className="text-green-400" size={22} />
            </div>
            <div>
              <div className="text-sect-jade/60 text-xs">预计月收入</div>
              <div className="font-display text-xl text-green-400">
                +{totalSpiritStoneIncomeFinal}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3 px-3">
            <div className="p-2 rounded-lg bg-red-500/15">
              <TrendingDown className="text-red-400" size={22} />
            </div>
            <div>
              <div className="text-sect-jade/60 text-xs">预计月支出</div>
              <div className="font-display text-xl text-red-400">
                -{totalMaintenance}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3 px-3">
            <div className={`p-2 rounded-lg ${projectedNetIncome < 0 ? 'bg-red-500/15' : 'bg-amber-500/15'}`}>
              <PiggyBank className={projectedNetIncome < 0 ? 'text-red-400' : 'text-amber-300'} size={22} />
            </div>
            <div>
              <div className="text-sect-jade/60 text-xs">预计月净</div>
              <div className={`font-display text-xl ${projectedNetIncome < 0 ? 'text-red-400' : 'text-green-400'}`}>
                {projectedNetIncome >= 0 ? '+' : ''}{projectedNetIncome}
              </div>
              {openingSubsidy > 0 && (
                <div className="text-[10px] text-[var(--gold-200)] leading-tight">
                  含开山贺仪 +{openingSubsidy}（剩 {openingSubsidyLeft} 月）
                </div>
              )}
            </div>
          </div>
        </div>
      </Card>

      {/* 近12月灵石余额折线图 */}
      <Card title="近12月灵石余额">
        {(() => {
          const data = spiritStoneHistory.slice(-12);
          if (data.length < 2) {
            return (
              <div className="text-sect-jade/50 text-sm text-center py-8">
                至少需要2个月数据才能绘制趋势图（当前 {data.length} 个月）
              </div>
            );
          }
          // 手机横屏高度紧张：折线图降到 170px，一屏能同时看到余额与净变化
          const H = isCompact && !isPortrait ? 170 : isMobile ? (isPortrait ? 300 : 220) : 260;
          const fs = isMobile || isCompact ? 14 : 12;
          const fsX = isMobile || isCompact ? 13 : 11;
          const strokeW = isMobile || isCompact ? 3.5 : 2.5;
          const dotR = isMobile || isCompact ? 5 : 3.5;
          const padL = isMobile ? 72 : 64;
          const padB = isMobile ? 52 : 42;
          const W = 720;
          const padR = 20;
          const padT = 20;
          const innerW = W - padL - padR;
          const innerH = H - padT - padB;

          const allVals = data.map(d => d.spiritStones);
          const minV = Math.min(...allVals, 0);
          let maxV = Math.max(...allVals, 1);
          if (maxV === minV) maxV = minV + 1;
          const yOf = (v: number) => padT + innerH - ((v - minV) / (maxV - minV)) * innerH;
          const xOf = (i: number) => padL + (data.length === 1 ? 0 : (i / (data.length - 1)) * innerW);

          const path = data.map((d, i) => `${i === 0 ? 'M' : 'L'}${xOf(i).toFixed(1)},${yOf(d.spiritStones).toFixed(1)}`).join(' ');
          const ticks = [0, 1, 2, 3, 4].map(k => minV + (k / 4) * (maxV - minV));

          return (
            <div className="w-full overflow-x-auto">
              <svg viewBox={`0 0 ${W} ${H}`} className="w-full" style={{ minWidth: isMobile ? 380 : 480, height: H }} preserveAspectRatio="xMidYMid meet">
                {ticks.map((t, i) => (
                  <g key={i}>
                    <line x1={padL} y1={yOf(t)} x2={W - padR} y2={yOf(t)} stroke="rgba(212,175,55,0.1)" strokeWidth={1} />
                    <text x={padL - 8} y={yOf(t) + 4} textAnchor="end" fontSize={fs} fill="rgba(212,210,180,0.6)">
                      {Math.round(t)}
                    </text>
                  </g>
                ))}
                {data.map((d, i) => (
                  <text key={i} x={xOf(i)} y={H - padB + 26} textAnchor="middle" fontSize={fsX} fill="rgba(212,210,180,0.6)">
                    {d.year}.{d.month}月
                  </text>
                ))}
                <path d={path} fill="none" stroke="#d4af37" strokeWidth={strokeW} strokeLinejoin="round" strokeLinecap="round" />
                {data.map((d, i) => (
                  <circle key={i} cx={xOf(i)} cy={yOf(d.spiritStones)} r={dotR} fill="#d4af37" />
                ))}
              </svg>
              <div className="flex items-center justify-center gap-6 mt-2 text-xs text-sect-jade/70" style={{ fontSize: isMobile ? 13 : 12 }}>
                <span className="flex items-center gap-2">
                  <span style={{ display: 'inline-block', width: 20, height: 4, background: '#d4af37' }} />
                  灵石余额
                </span>
              </div>
            </div>
          );
        })()}
      </Card>

      {/* 近12月净收益折线图（单独一张，避免与余额数值差太大被压缩） */}
      <Card title="近12月灵石净变化">
        {(() => {
          const data = spiritStoneHistory.slice(-12);
          if (data.length < 2) {
            return (
              <div className="text-sect-jade/50 text-sm text-center py-8">
                至少需要2个月数据才能绘制趋势图（当前 {data.length} 个月）
              </div>
            );
          }
          // 直接取每月实际余额差，包含试炼、事件、外交等一次性收支
          const netOf = (i: number) => {
            const prev = i > 0 ? data[i - 1].spiritStones : data[i].spiritStones - data[i].netIncome;
            return Math.round(data[i].spiritStones - prev);
          };
          const H = isCompact && !isPortrait ? 160 : isMobile ? (isPortrait ? 280 : 200) : 240;
          const fs = isMobile || isCompact ? 14 : 12;
          const fsX = isMobile || isCompact ? 13 : 11;
          const strokeW = isMobile || isCompact ? 3.5 : 2.5;
          const dotR = isMobile || isCompact ? 5 : 3.5;
          const padL = isMobile ? 72 : 64;
          const padB = isMobile ? 52 : 42;
          const W = 720;
          const padR = 20;
          const padT = 20;
          const innerW = W - padL - padR;
          const innerH = H - padT - padB;

          const allVals = data.map((_, i) => netOf(i));
          const minV = Math.min(...allVals, 0);
          let maxV = Math.max(...allVals, 1);
          if (maxV === minV) maxV = minV + 1;
          const yOf = (v: number) => padT + innerH - ((v - minV) / (maxV - minV)) * innerH;
          const xOf = (i: number) => padL + (data.length === 1 ? 0 : (i / (data.length - 1)) * innerW);

          const path = data.map((_, i) => `${i === 0 ? 'M' : 'L'}${xOf(i).toFixed(1)},${yOf(netOf(i)).toFixed(1)}`).join(' ');
          const ticks = [0, 1, 2, 3, 4].map(k => minV + (k / 4) * (maxV - minV));
          const zeroY = yOf(0);

          return (
            <div className="w-full overflow-x-auto">
              <svg viewBox={`0 0 ${W} ${H}`} className="w-full" style={{ minWidth: isMobile ? 380 : 480, height: H }} preserveAspectRatio="xMidYMid meet">
                {ticks.map((t, i) => (
                  <g key={i}>
                    <line x1={padL} y1={yOf(t)} x2={W - padR} y2={yOf(t)} stroke="rgba(52,211,153,0.1)" strokeWidth={1} />
                    <text x={padL - 8} y={yOf(t) + 4} textAnchor="end" fontSize={fs} fill="rgba(212,210,180,0.6)">
                      {Math.round(t)}
                    </text>
                  </g>
                ))}
                {minV < 0 && maxV > 0 && (
                  <line x1={padL} y1={zeroY} x2={W - padR} y2={zeroY} stroke="rgba(212,210,180,0.45)" strokeWidth={1.2} strokeDasharray="5 4" />
                )}
                {data.map((d, i) => (
                  <text key={i} x={xOf(i)} y={H - padB + 26} textAnchor="middle" fontSize={fsX} fill="rgba(212,210,180,0.6)">
                    {d.year}.{d.month}月
                  </text>
                ))}
                <path d={path} fill="none" stroke="#34d399" strokeWidth={strokeW} strokeLinejoin="round" strokeLinecap="round" />
                {data.map((_, i) => (
                  <circle key={i} cx={xOf(i)} cy={yOf(netOf(i))} r={dotR} fill={netOf(i) >= 0 ? '#34d399' : '#f87171'} />
                ))}
              </svg>
              <div className="flex items-center justify-center gap-6 mt-2 text-xs text-sect-jade/70" style={{ fontSize: isMobile ? 13 : 12 }}>
                <span className="flex items-center gap-2">
                  <span style={{ display: 'inline-block', width: 20, height: 4, background: '#34d399' }} />
                  当月灵石净变化（含一次性收支）
                </span>
              </div>
            </div>
          );
        })()}
      </Card>

      {/* 收支明细：收入与支出并排一张表，底部给结余 */}
      <Card title="本月收支明细">
        <div className="grid grid-cols-2 gap-x-4">
          <div>
            <div className="flex items-center gap-1.5 pb-1.5 mb-1 border-b border-[rgba(212,168,87,0.1)]">
              <Wallet size={13} className="text-green-400/70" />
              <span className="text-xs text-[var(--ink-300)]">收入</span>
            </div>
            {incomeDetails.length === 0 ? (
              <div className="py-3 text-center text-xs text-[var(--ink-400)]">本月尚无进项。指派弟子到堂口劳作即可产生收入。</div>
            ) : (
              incomeDetails.map((item, i) => (
                <div key={i} className="flex items-baseline justify-between gap-2 py-1.5 border-b border-[rgba(212,168,87,0.06)] last:border-0">
                  <span className="text-xs text-[var(--ink-200)] truncate">{item.name}</span>
                  <span className="text-xs font-mono text-green-400 flex-shrink-0">+{item.spiritStones}</span>
                </div>
              ))
            )}
          </div>
          <div>
            <div className="flex items-center gap-1.5 pb-1.5 mb-1 border-b border-[rgba(212,168,87,0.1)]">
              <PiggyBank size={13} className="text-red-400/70" />
              <span className="text-xs text-[var(--ink-300)]">支出</span>
            </div>
            {expenseDetails.map((item, i) => (
              <div key={i} className="flex items-baseline justify-between gap-2 py-1.5 border-b border-[rgba(212,168,87,0.06)] last:border-0">
                <span className="text-xs text-[var(--ink-200)] truncate">{item.name}</span>
                <span className="text-xs font-mono text-red-400 flex-shrink-0">-{item.amount}</span>
              </div>
            ))}
          </div>
        </div>
        <div className="mt-3 pt-2 flex items-center justify-between border-t border-[rgba(212,168,87,0.16)]">
          <span className="text-xs text-[var(--ink-300)]">本月结余</span>
          <span className={`font-display text-sm ${netIncome >= 0 ? 'text-green-400' : 'text-red-400'}`}>
            {netIncome >= 0 ? '+' : ''}{netIncome} 灵石
          </span>
        </div>
      </Card>
      
      {/* 宗门投资：扩张从总览移到经济页，和收支放一起看才讲得通 */}
      <Card title="宗门投资">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-[12.5px] text-[var(--ink-200)]">已扩张 {expansionCount} 次</div>
            <div className="mt-0.5 text-[11.5px] text-[var(--ink-400)]">
              每次扩张全局产出 +5%，本次花费 {500 + expansionCount * 300} 灵石
            </div>
          </div>
          <button
            className="btn-ink shrink-0 px-3 text-xs"
            onClick={() => {
              const result = expandSect();
              if (!result.ok) alert(result.reason);
            }}
          >
            扩张宗门
          </button>
        </div>
      </Card>

      {/* 山门大典：中期的声望与人心出口（每 12 个月一次，三档规格） */}
      <Card title="山门大典">
        <div className="space-y-2">
          <div className="text-[11px] leading-relaxed text-[var(--ink-400)]">
            花灵石办一场典礼：涨声望、安人心，偶尔还有回礼。同一宗门 {CEREMONY_COOLDOWN_MONTHS} 个月只能办一次。
          </div>
          {CEREMONY_TIERS.map(tier => {
            const check = checkCeremony(lastCeremony, { year, month }, spiritStones, tier.id);
            return (
              <div key={tier.id} className="flex items-center justify-between gap-3 rounded-lg border border-[rgba(212,168,87,0.14)] bg-black/10 p-2.5">
                <div className="min-w-0">
                  <div className="text-[13px] text-[var(--ink-100)]">{tier.name} <span className="text-[var(--gold-200)]">· {tier.cost} 灵石</span></div>
                  <div className="text-[11px] text-[var(--ink-400)]">声望 +{tier.reputation} · 全体弟子满意度 +{tier.satisfaction}</div>
                  <div className="text-[10.5px] text-[var(--ink-500)]">{tier.giftHint}</div>
                  {!check.ok && check.reason && <div className="text-[10.5px] text-amber-300/80">{check.reason}</div>}
                </div>
                <button
                  type="button"
                  className="btn-ink shrink-0 px-3 text-xs disabled:opacity-40"
                  disabled={!check.ok}
                  onClick={() => { setCeremonyMsg(holdCeremony(tier.id).reason); }}
                >举办</button>
              </div>
            );
          })}
          {ceremonyMsg && <div role="status" className="text-[11.5px] text-[var(--gold-200)]">{ceremonyMsg}</div>}
        </div>
      </Card>

      <Card title="掌柜手札">
        <div className="space-y-1.5 text-[11.5px] text-[var(--ink-300)]">
          <p>先看月净与存粮：月净为负，先补劳力、清余货，别用拍卖吃掉下月开支。</p>
          <p>弟子离心，留够周转再办山门大典；商路已经开通，可去「四方」的地点档案兴修沿线。</p>
          <p>缺材料再看拍卖风声，不必每季追价。玄铁或灵纸储备足时，商会会改用开光稀材交割。</p>
        </div>
      </Card>

      {/* 万宝拍卖会：每季一件拍品，三档出价，流拍不扣灵石 */}
      <Card title="万宝拍卖会">
        {(() => {
          const date = { year, month };
          const lot = createAuctionOffer(date, { iron: ironInventory, paper: paperInventory });
          const key = auctionQuarterKey(date);
          const record = auctionRecords?.[key];
          return (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="text-[13px] text-[var(--ink-100)]">本季拍品 · {record?.lotName ?? lot.name}</div>
                <Badge variant="gold">{auctionQuarterLabel(date)}</Badge>
              </div>
              {!record && <>
                <div className="text-[11px] text-[var(--ink-400)]">{lot.description}</div>
                <div className="text-[11px] text-[var(--ink-300)]">
                  起拍价 <b className="text-[var(--gold-200)]">{lot.basePrice}</b> 灵石 · 可得：{lot.rewardText} · 风声：{lot.rivalHint}
                </div>
              </>}
              {record ? (
                <div className={`rounded-lg border p-2.5 text-[11.5px] ${record.win ? 'border-emerald-500/30 bg-emerald-500/5 text-emerald-300' : 'border-[rgba(212,168,87,0.18)] bg-black/10 text-[var(--ink-300)]'}`}>
                  {record.win
                    ? `本季已落槌：以 ${record.paid} 灵石拍下「${record.lotName}」（${record.rewardText}）。下季再来。`
                    : `本季「${record.lotName}」流拍，分文未出。下季再来。`}
                </div>
              ) : (
                <>
                  <div className="flex flex-wrap gap-1.5">
                    {AUCTION_BID_TIERS.map(tier => {
                      const bid = auctionBidAmount(lot, tier.id);
                      const affordable = spiritStones >= bid;
                      return (
                        <button
                          key={tier.id}
                          type="button"
                          className="btn-secondary !px-2.5 !py-1.5 text-[11px] disabled:opacity-40"
                          disabled={!affordable}
                          title={`${tier.hint}${affordable ? '' : '（灵石不足）'}`}
                          onClick={() => { const r = placeAuctionBid(tier.id); setAuctionMsg(r.reason); }}
                        >{tier.label} · {bid} 灵石</button>
                      );
                    })}
                  </div>
                  <div className="text-[10.5px] text-[var(--ink-500)]">保守按起拍价举牌，跟价 +30%，志在必得 +75%；价高者得，流拍不扣灵石。每季只能落槌一次。</div>
                </>
              )}
              {auctionMsg && <div role="status" className="text-[11.5px] text-[var(--gold-200)]">{auctionMsg}</div>}
            </div>
          );
        })()}
      </Card>

      <Card title="山门委托">
        <div className="space-y-2">
          {productionOrders.filter(o => o.status === 'offered' || o.status === 'active').map(order => {
            const candidates = buildings.filter(b => b.type === order.buildingType && b.status === 'active');
            const activeBuilding = order.buildingId ? buildings.find(b => b.id === order.buildingId) : undefined;
            const monthsLeft = (order.deadline.year * 12 + order.deadline.month) - (year * 12 + month);
            const remaining = Math.max(0, order.requiredUnits - order.progress);
            // 预计月数与月末结算共用 orderProgressPerMonth（契约 7 判定同源）
            const estimate = (rate: number) => rate > 0 ? Math.ceil(remaining / rate) : Infinity;
            const activeRate = activeBuilding ? orderProgressPerMonth(activeBuilding) : 0;
            const activeEta = estimate(activeRate);
            const activeLate = order.status === 'active' && activeEta > monthsLeft;
            return (
              <div key={order.id} className="rounded-lg border border-[rgba(212,168,87,0.14)] bg-black/10 p-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-sm text-[var(--ink-100)]">{order.title}</div>
                  <Badge variant={order.status === 'active' ? 'spirit' : 'gold'}>{order.status === 'active' ? '执行中' : '待接取'}</Badge>
                </div>
                <div className="mt-1 text-[11px] text-[var(--ink-400)]">{order.description}</div>
                <div className="mt-1 text-[10px] text-[var(--ink-500)]">进度 {order.progress.toFixed(1)}/{order.requiredUnits} · 截止第 {order.deadline.year} 年 {order.deadline.month} 月（余 {monthsLeft} 月） · 奖励 {order.rewardSpiritStones} 灵石 / {order.rewardReputation} 声望</div>
                {order.status === 'active' ? (
                  <>
                    <div className={`mt-1 text-[10px] ${activeLate ? 'text-red-400' : 'text-[var(--ink-400)]'}`}>
                      预计 {activeRate.toFixed(2)} 单位/月 · 约 {Number.isFinite(activeEta) ? activeEta : '—'} 月交付{activeLate ? '（预计逾期）' : ''}
                    </div>
                    <div className="mt-2 flex items-center justify-between gap-2">
                      <span className="text-[11px] text-[var(--ink-300)]">承接：{lookupBuildingName(activeBuilding?.type, '未知建筑')}</span>
                      <button className="btn-secondary !px-2 !py-1 text-[10px]" onClick={() => cancelProductionOrder(order.id)}>撤单</button>
                    </div>
                  </>
                ) : (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {candidates.length === 0
                      ? <span className="text-[10px] text-[var(--ink-500)]">暂无可用的同类生产建筑</span>
                      : candidates.map(b => {
                        const eta = estimate(orderProgressPerMonth(b));
                        const late = eta > monthsLeft;
                        return (
                          <button key={b.id} className={`btn-secondary !px-2 !py-1 text-[10px] ${late ? '!text-red-400 !border-red-400/40' : ''}`} onClick={() => { const result = acceptProductionOrder(order.id, b.id); if (!result.ok) alert(result.reason); }}>
                            {buildingName(b)} Lv{b.level} · {Number.isFinite(eta) ? `约${eta}月` : '无法交付'}{late ? '（逾期）' : ''}
                          </button>
                        );
                      })}
                  </div>
                )}
              </div>
            );
          })}
          {productionOrders.every(o => o.status !== 'offered' && o.status !== 'active') && <div className="py-3 text-center text-xs text-[var(--ink-500)]">暂时没有可接委托，下一月会有新商队经过。</div>}
        </div>
      </Card>

      <Card title="资源库存">
        <div className="grid grid-cols-3 gap-1.5">
          <div className="stat-tile flex items-center gap-2 !py-2">
            <span className="text-sect-gold flex-shrink-0"><SectIcon name="herb" size={20} strokeWidth={1.8} /></span>
            <div className="min-w-0">
              <div className="text-[10px] text-[var(--ink-400)]">口粮 · 预计农工 {effectiveFarmWorkers}</div>
              <div className="font-display text-sm text-sect-gold leading-tight">{Math.floor(foodInventory)} 份现存</div>
              <div className="text-[9px] text-[var(--ink-500)]">预计月产 {effectiveFarmWorkers * STARTING_FOOD_PER_FARMER} · 月需 {currentEconomy?.report.foodDemand ?? 100}</div>
              <div className={`text-[9px] mt-0.5 ${laborOverview.carryingCapacity >= (currentEconomy?.report.population ?? laborOverview.total) ? 'text-emerald-400/80' : 'text-amber-400/90'}`}>
                承载力 {laborOverview.carryingCapacity} 人 · 现有人口 {currentEconomy?.report.population ?? laborOverview.total} · 升灵田可多养
              </div>
              <button className="mt-1 btn-secondary !px-1.5 !py-0.5 text-[9px]" onClick={() => {
                const result = buyFood(100);
                if (!result.success) alert(result.reason);
              }}>采购 100 份（{Math.round(100 * 1 * 10) / 10} 灵石）</button>
            </div>
            <span className={`ml-auto text-[10px] font-mono flex-shrink-0 ${effectiveFarmWorkers * STARTING_FOOD_PER_FARMER - (currentEconomy?.report.foodDemand ?? 100) >= 0 ? 'text-green-400' : 'text-red-400'}`}>
              {effectiveFarmWorkers * STARTING_FOOD_PER_FARMER - (currentEconomy?.report.foodDemand ?? 100) >= 0 ? '+' : ''}{effectiveFarmWorkers * STARTING_FOOD_PER_FARMER - (currentEconomy?.report.foodDemand ?? 100)}
            </span>
          </div>
          <div className="stat-tile flex items-center gap-2 !py-2">
            <span className="text-sect-herb flex-shrink-0"><SectIcon name="herb" size={20} strokeWidth={1.8} /></span>
            <div className="min-w-0">
              <div className="text-[10px] text-[var(--ink-400)]">灵草</div>
              <div className="font-display text-sm text-sect-herb-light leading-tight">{herbInventory} 株</div>
            </div>
            <span className="ml-auto text-[10px] font-mono text-green-400 flex-shrink-0">+{totalHerbIncomeFinal}</span>
          </div>
          <div className="stat-tile flex items-center gap-2 !py-2">
            <span className="flex-shrink-0" style={{ color: 'var(--ink-200, #c8c8d0)' }}><SectIcon name="sword" size={20} strokeWidth={1.8} /></span>
            <div className="min-w-0">
              <div className="text-[10px] text-[var(--ink-400)]">玄铁</div>
              <div className="font-display text-sm leading-tight" style={{ color: 'var(--ink-100, #e0e0e8)' }}>{ironInventory} 块</div>
            </div>
            <span className="ml-auto text-[10px] font-mono text-green-400 flex-shrink-0">+{totalIronIncomeFinal}</span>
          </div>
          <div className="stat-tile flex items-center gap-2 !py-2">
            <span className="text-sect-gold flex-shrink-0"><SectIcon name="scrollText" size={20} strokeWidth={1.8} /></span>
            <div className="min-w-0">
              <div className="text-[10px] text-[var(--ink-400)]">灵纸</div>
              <div className="font-display text-sm text-sect-gold leading-tight">{paperInventory} 张</div>
            </div>
            <span className="ml-auto text-[10px] font-mono text-green-400 flex-shrink-0">+{totalPaperIncomeFinal}</span>
          </div>
          <div className="stat-tile flex items-center gap-2 !py-2">
            <span className="text-[var(--ink-300)] flex-shrink-0"><SectIcon name="group" size={20} strokeWidth={1.8} /></span>
            <div className="min-w-0">
              <div className="text-[10px] text-[var(--ink-400)]">杂役弟子</div>
              <div className="font-display text-sm text-[var(--ink-100)] leading-tight">{servantCount} 人</div>
            </div>
          </div>
          <div className="stat-tile flex items-center gap-2 !py-2">
            <span className="text-sect-spirit flex-shrink-0"><SectIcon name="building" size={20} strokeWidth={1.8} /></span>
            <div className="min-w-0">
              <div className="text-[10px] text-[var(--ink-400)]">启用建筑</div>
              <div className="font-display text-sm text-[var(--ink-100)] leading-tight">{activeBuildings.length} 座</div>
            </div>
          </div>
          <div className="stat-tile flex items-center gap-2 !py-2">
            <span className={`flex-shrink-0 ${projectedNetIncome >= 0 ? 'text-green-400' : 'text-red-400'}`}>
              <SectIcon name={projectedNetIncome >= 0 ? 'trendUp' : 'trendDown'} size={20} strokeWidth={1.8} />
            </span>
            <div className="min-w-0">
              <div className="text-[10px] text-[var(--ink-400)]">净收益（预估）</div>
              <div className={`font-display text-sm leading-tight ${projectedNetIncome >= 0 ? 'text-green-400' : 'text-red-400'}`}>
                {projectedNetIncome >= 0 ? '+' : ''}{projectedNetIncome}
              </div>
            </div>
          </div>
        </div>
      </Card>
    </div>
  );
};
