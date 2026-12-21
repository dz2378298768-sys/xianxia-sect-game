import React, { useEffect, useMemo, useState } from 'react';
import { useGameStore } from '@/store/gameStore';
import { playClick } from '@/utils/sound';
import { connected, resourceYield } from '@/domain/regionGraph';
import { proposalCatalog, expiringSoon } from '@/domain/treatySystem';
import { activeGoalsInRegion, powerGoalView } from '@/domain/powerGoals';
import type { PowerGoalView } from '@/domain/powerGoals';
import { MAX_REGION_DEV_LEVEL, nextRegionDevCost, regionDevEffectText, regionDevLevel, regionProject } from '@/domain/regionDevelopment';
import { intelText } from '@/domain/intelligence';
import { RESOURCE_LABELS as RESOURCE_LABEL } from '@/domain/monthlySettlement';
import { regionTagsText } from '@/domain/regionTags';
import { FACILITY_BLUEPRINTS } from '@/domain/spacePlanning';
import { EXPLORATION_REGIONS } from '@/data/exploration';
import { SectAlignmentNames, SectRelationNames, SectLevelNames } from '@/types/game';
import {
  ENVOY_COST, SECT_MEDIATION_COST, SECT_PAIR_STATUS_NAMES,
  sectPairStatus, sectProposalCatalog, sectProposalMinFavor, validateSectProposal,
} from '@/domain/worldSects';
import type { ExternalPower, RegionNode, SectPairRelation, WorldSect, WorldState } from '@/types/region';
import {
  ATLAS_HEIGHT, ATLAS_NODES, ATLAS_WIDTH, ROADS, assignSectSeats, atlasPoint,
  distanceBand, nodeLabel, pctOf, pixelPoint, travelRoute,
} from '@/components/worldAtlasLayout';
import type { AtlasPoint, TravelRoute } from '@/components/worldAtlasLayout';
import { WorldAtlasBackdrop } from '@/components/WorldAtlasBackdrop';
import { REGION_PLACE_KIND, sectPlaceKind, WorldPlaceIcon } from '@/components/WorldPlaceIcon';

/** 灵脉通路：两点之间画一条轻微弯曲的墨线，避免“点对点拉直线”的星图感 */
function routeArc(from: AtlasPoint, to: AtlasPoint, maxOffset = 32) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const len = Math.hypot(dx, dy) || 1;
  const off = Math.min(maxOffset, len * 0.16);
  const mx = (from.x + to.x) / 2 - (dy / len) * off;
  const my = (from.y + to.y) / 2 + (dx / len) * off;
  return `M ${from.x.toFixed(1)} ${from.y.toFixed(1)} Q ${mx.toFixed(1)} ${my.toFixed(1)} ${to.x.toFixed(1)} ${to.y.toFixed(1)}`;
}

/** 画布像素 → 容器百分比定位（地形题字用） */
const pin = (x: number, y: number) => ({
  left: `${(x / ATLAS_WIDTH) * 100}%`,
  top: `${(y / ATLAS_HEIGHT) * 100}%`,
});

/** 图上落墨的重地 id（商路若连到图外区域则不落墨） */
const MAP_NODE_IDS = new Set(Object.keys(ATLAS_NODES));

/** 去程路线条：从宗门山门到所选地点，逐站列出并注明沿哪条古道 */
const RouteStrip: React.FC<{ route: TravelRoute; title: string }> = ({ route, title }) => {
  const roads = Array.from(new Set(route.roadNames));
  return <div className="world-dossier-route">
    <b>{title} · {route.nodeIds.length - 1} 站</b>
    <span className="world-route-chain">{route.nodeIds.map(id => nodeLabel(id)).join(' → ')}</span>
    <small>沿 {roads.join('、')}</small>
  </div>;
};

/**
 * 批次 D 区域与势力面板：区域图 / 势力 / 契约 / 情报四段视图。
 * 情报层级决定披露程度——未知信息不直接显示真实数值。
 * 与 WorldPanel 的试炼/探索职责分离；外部势力与契约仅由本面板管理。
 */
type View = 'regions' | 'routes' | 'powers' | 'treaties' | 'intel';

const ARCHETYPE_LABEL: Record<ExternalPower['archetype'], string> = {
  merchant: '商贾', martial: '武修', arcane: '情报',
};
const CAP_LABEL: Record<string, string> = {
  trade: '通商', force: '武力', espionage: '刺探', refuge: '庇护', tribute: '纳贡', recruit: '招募',
};
const stateLabel: Record<string, string> = {
  unknown: '未知', rumor: '传闻', observed: '目击', verified: '已核实',
};

const WORLD_LORE: Record<string, { epithet: string; tale: string; sectRegion?: string; glyph: string }> = {
  home: { epithet: '云岫山门 · 道统根基', tale: '九州灵潮汇入山门脚下。钟楼、议事殿与弟子居所构成宗门日常，香火与人心都从这里延续。', sectRegion: 'valley', glyph: '门' },
  vein: { epithet: '青冥灵脉谷 · 地脉咽喉', tale: '灵泉沿青石峡谷奔流，矿脉与药田受灵潮滋养。北岭灵脉的经营状况，决定宗门能否把这条灵脉化为稳定产出。', sectRegion: 'north_ridge', glyph: '脉' },
  forest: { epithet: '万木妖林 · 百兽栖地', tale: '古木遮天，灵草藏于瘴雾之间。万宝灵商会在林缘收购药材，赤阳剑盟则不断向林中推进。', glyph: '林' },
  ruins: { epithet: '沉戟古原 · 破阵遗址', tale: '上古大战撕裂了山河，残存阵眼仍会在夜间发出剑鸣。危险最高，传闻也最接近失落的修行传承。', glyph: '墟' },
  outer: { epithet: '云岫山麓 · 入世门户', tale: '山门之外的村镇与驿道维系着凡俗香火。宗门在此安置的巡守、药圃与驿亭，构成修士踏入九州前的第一道经营线。', sectRegion: 'valley', glyph: '麓' },
  secret: { epithet: '天外秘境 · 灵潮裂隙', tale: '传说此境随灵潮显隐，入口并不常驻于山河之间。探索所得与宗门积累的情报、弟子修为和远征准备相互牵连。', glyph: '秘' },
  marsh: { epithet: '黑水泽 · 水网草泽', tale: '泽水如墨，芦苇深处藏着灵草与古渡。百草丹盟在此收药，听潮阁的舟船往来其间，泽畔小径是灵脉与妖林之间的捷径。', glyph: '泽' },
  snow: { epithet: '北岭雪原 · 冰封灵脉', tale: '北岭高处终年积雪，地底蕴着一条冰封灵脉。北岭寒刀门据雪线而守，寻常修士只敢在融雪时上山采药。', glyph: '雪' },
  canyon: { epithet: '赤砂矿谷 · 古原南麓', tale: '古原南麓赤砂漫野，崖壁间矿脉裸露，矿洞入口幽深。矿车辙印通向沉戟古原，也引来无数淘矿客。', glyph: '矿' },
  port: { epithet: '沧浪渡 · 大河要津', tale: '大河南畔的渡口，木栈桥横跨浑水，渡船载着行商与符纸南北往来。听潮阁在此设有牌楼，渡口泊资是宗门一笔活钱。', glyph: '渡' },
};
const RegionsView: React.FC<{ world: WorldState }> = ({ world }) => {
  const unlockedExplorationRegions = useGameStore(s => s.unlockedExplorationRegions);
  const otherSects = useMemo(() => world.sects ?? [], [world]);
  const year = useGameStore(s => s.year);
  const month = useGameStore(s => s.month);
  const sendEnvoy = useGameStore(s => s.sendEnvoy);
  const mediateSectRelation = useGameStore(s => s.mediateSectRelation);
  const [selectedId, setSelectedId] = useState(world.sectRegionId ?? 'home');
  const [sectId, setSectId] = useState<string | null>(null);
  const [envoyFeedback, setEnvoyFeedback] = useState('');
  const [mediationFeedback, setMediationFeedback] = useState('');
  const spiritStones = useGameStore(s => s.spiritStones);
  const investDev = useGameStore(s => s.investRegionDevelopment);
  const [devFeedback, setDevFeedback] = useState('');
  useEffect(() => { setDevFeedback(''); }, [selectedId]);
  useEffect(() => { setEnvoyFeedback(''); setMediationFeedback(''); }, [sectId]);
  // 其他宗门按里数升序落座：里数越小离山门越近，地图上的远近即数据里的远近
  const seated = useMemo(() => assignSectSeats(otherSects), [otherSects]);
  const seatBySectId = useMemo(() => new Map(seated.map(item => [item.sect.id, item.seat])), [seated]);
  const sect = otherSects.find(item => item.id === sectId);
  const relatedPairs = useMemo(() => {
    if (!sect) return [];
    return (world.sectRelations ?? [])
      .filter(pair => pair.a === sect.id || pair.b === sect.id)
      .map(pair => ({ pair, other: otherSects.find(item => item.id === (pair.a === sect.id ? pair.b : pair.a)) }))
      .filter((item): item is { pair: SectPairRelation; other: WorldSect } => !!item.other)
      .sort((x, y) => x.pair.favor - y.pair.favor)
      .slice(0, 5);
  }, [world.sectRelations, sect, otherSects]);
  const sectSeat = sectId ? seatBySectId.get(sectId) : undefined;
  const mapRegions = useMemo(() => {
    const existingIds = new Set(world.regions.map(region => region.id));
    const explorationNodes: RegionNode[] = EXPLORATION_REGIONS
      .filter(region => !existingIds.has(region.id))
      .map(region => ({
        id: region.id,
        name: region.name,
        tags: ['exploration'],
        resourceProfile: {},
        danger: Math.round(region.riskRate * 100),
        connectedRegionIds: [],
      }));
    return [...world.regions, ...explorationNodes];
  }, [world.regions]);
  useEffect(() => {
    if (!mapRegions.some(region => region.id === selectedId)) setSelectedId(world.sectRegionId ?? mapRegions[0]?.id ?? 'home');
  }, [mapRegions, world.sectRegionId, selectedId]);
  const space = useGameStore(s => s.sectSpace);
  const buildings = useGameStore(s => s.buildings);
  const selected = mapRegions.find(region => region.id === selectedId) ?? mapRegions[0];
  const lore = selected ? WORLD_LORE[selected.id] : undefined;
  const exploration = selected ? EXPLORATION_REGIONS.find(region => region.id === selected.id) : undefined;
  const explorationUnlocked = !!exploration && (unlockedExplorationRegions.includes(exploration.id) || exploration.initiallyUnlocked);
  const linked = selected ? mapRegions.filter(region => selected.connectedRegionIds.includes(region.id)) : [];
  const linkedSpaces = useMemo(() => lore?.sectRegion ? space.regions.filter(region => region.id === lore.sectRegion) : [], [lore?.sectRegion, space.regions]);
  const placed = useMemo(() => linkedSpaces.flatMap(region => space.placements.filter(p => p.plotIds.some(id => space.plots.find(plot => plot.id === id)?.regionId === region.id))), [linkedSpaces, space.placements, space.plots]);
  const powers = selected ? world.powers.filter(power => power.regionIds.includes(selected.id)) : [];
  const regionGoalViews = selected
    ? activeGoalsInRegion(world, selected.id)
      .map(def => powerGoalView(world, def.powerId))
      .filter((view): view is PowerGoalView => !!view)
    : [];
  const tradeRoutes = selected ? world.tradeRoutes.filter(route => route.fromRegionId === selected.id || route.toRegionId === selected.id) : [];
  // 当前选中的落位：选了宗门就指向它的席位，否则指向所选重地
  const targetId = sect ? sectSeat?.id ?? null : selectedId;
  const route = useMemo(() => (targetId && targetId !== 'home' ? travelRoute(targetId) : null), [targetId]);
  const routeRoadIds = useMemo(() => new Set(route?.roadIds ?? []), [route]);
  if (!selected) return <div className="world-atlas-empty">山海图尚无可标注的区域。</div>;

  return <div className="world-atlas-wrap">
    <header className="world-atlas-heading">
      <div><span className="world-atlas-overline">九州舆图 · 山河志</span><h2>云外九州</h2></div>
      <p>山河有界，道途有径——点选宗门或重地，即见去程。</p>
    </header>
    <div className="world-atlas-viewport">
    <section className="world-atlas" aria-label="可交互的九州世界地图">
      <WorldAtlasBackdrop />
      <div className="world-atlas-paper" aria-hidden="true" />
      <span className="world-atlas-land-label" aria-hidden="true" style={pin(580, 24)}>北岭</span>
      <span className="world-atlas-land-label is-ruins" aria-hidden="true" style={pin(748, 30)}>沉戟古原</span>
      <span className="world-atlas-land-label is-forest" aria-hidden="true" style={pin(648, 414)}>万木妖林</span>
      <span className="world-atlas-land-label is-home" aria-hidden="true" style={pin(44, 276)}>云岫山麓</span>
      <span className="world-atlas-land-label" aria-hidden="true" style={pin(502, 44)}>雪岭</span>
      <span className="world-atlas-land-label is-home" aria-hidden="true" style={pin(486, 212)}>泽乡</span>
      {/* 古道层：常驻显示九州古道（点线），选中宗门/重地后把自山门出发的去程高亮为朱砂；真实商路另以金褐/断红叠画 */}
      <svg className="world-atlas-routes" viewBox={`0 0 ${ATLAS_WIDTH} ${ATLAS_HEIGHT}`} preserveAspectRatio="none" aria-hidden="true">
        {ROADS.map(road => (
          <path
            key={road.id}
            d={road.d}
            className={`world-road ${road.sea ? 'is-sea' : ''} ${routeRoadIds.has(road.id) ? 'is-route' : ''}`}
          />
        ))}
        {world.tradeRoutes.map(trade => {
          if (!MAP_NODE_IDS.has(trade.fromRegionId) || !MAP_NODE_IDS.has(trade.toRegionId)) return null;
          const alongRoad = ROADS.find(road =>
            (road.from === trade.fromRegionId && road.to === trade.toRegionId)
            || (road.from === trade.toRegionId && road.to === trade.fromRegionId));
          const d = alongRoad ? alongRoad.d : routeArc(atlasPoint(trade.fromRegionId), atlasPoint(trade.toRegionId), 34);
          return <path
            key={trade.id}
            d={d}
            className={`world-route-line ${trade.status === 'active' ? 'is-trading' : 'is-disrupted'}`}
          />;
        })}
      </svg>
      <span className="world-atlas-sea-label">东溟</span>
      {mapRegions.map(region => {
        const home = region.id === (world.sectRegionId ?? 'home') && !world.sectExiled;
        const controller = region.controlledBy ? world.powers.find(power => power.id === region.controlledBy) : undefined;
        const explore = EXPLORATION_REGIONS.find(item => item.id === region.id);
        const isUnlocked = !!explore && (unlockedExplorationRegions.includes(explore.id) || explore.initiallyUnlocked);
        const isSelected = !sect && selectedId === region.id;
        const note = explore ? (isUnlocked ? '可派遣探索' : '探索未解锁') : controller ? `${controller.name}势力范围` : home ? '本宗山门' : `险度 ${region.danger}`;
        const pos = pctOf(pixelPoint(region.id));
        return <button
          key={region.id}
          type="button"
          className={`world-place ${explore ? 'is-exploration' : ''} ${isSelected ? 'is-selected' : ''} ${home ? 'is-home' : ''} ${region.danger >= 60 ? 'is-dangerous' : ''}`}
          style={{ left: `${pos.x}%`, top: `${pos.y}%` }}
          onClick={() => { playClick(); setSectId(null); setSelectedId(region.id); }}
          aria-pressed={isSelected}
          aria-label={`${region.name}${explore ? isUnlocked ? '，已解锁探索' : '，尚未解锁探索' : `，危险度${region.danger}`}${home ? '，本宗山门' : ''}`}
        >
          <span className="world-place-figure"><WorldPlaceIcon kind={REGION_PLACE_KIND[region.id] ?? 'valley'} /></span>
          <span className="world-place-name">{region.name}</span>
          <span className="world-place-note">{note}</span>
          {world.tradeRoutes.some(trade => (trade.fromRegionId === region.id || trade.toRegionId === region.id) && trade.status === 'active') && <i className="world-node-trade" title="有运行中的商路">商</i>}
          {activeGoalsInRegion(world, region.id).length > 0 && <i className="world-node-goal" title="此地有势力正在推进长期目标（详见地点档案与「势力」页）">愿</i>}
          {regionDevLevel(world, region.id) > 0 && <i className="world-node-dev" title={`已兴修 ${regionDevLevel(world, region.id)} 级：危险度下降，经此商路月运量提升`}>修{regionDevLevel(world, region.id)}</i>}
        </button>;
      })}
      {seated.map(({ sect: otherSect, seat }) => {
        const isSelected = otherSect.id === sectId;
        const pos = pctOf(seat);
        return <button
          key={otherSect.id}
          type="button"
          className={`world-place world-place-sect alignment-${otherSect.alignment} relation-${otherSect.relation} ${isSelected ? 'is-selected' : ''}`}
          style={{ left: `${pos.x}%`, top: `${pos.y}%` }}
          aria-pressed={isSelected}
          title={`${otherSect.name} · 坐落${seat.region}·${seat.name} · 距本宗 ${otherSect.distance.toLocaleString()} 里 · ${SectRelationNames[otherSect.relation]}`}
          aria-label={`${otherSect.name}，坐落${seat.region}${seat.name}，距本宗${otherSect.distance}里，${SectAlignmentNames[otherSect.alignment]}，${SectRelationNames[otherSect.relation]}`}
          onClick={() => { playClick(); setSectId(otherSect.id); }}
        >
          <span className="world-place-figure"><WorldPlaceIcon kind={sectPlaceKind(otherSect.alignment)} /></span>
          <span className="world-place-name">{otherSect.name}</span>
          <span className="world-place-region">{seat.region}</span>
        </button>;
      })}
      <div className="world-atlas-compass" aria-hidden="true"><span>北</span><b>✦</b></div>
    </section>
    </div>
    <div className="world-sect-index" aria-label="各宗名录">
      <span>各宗名录 · 由近及远</span>
      {seated.map(({ sect: item, seat }) => <button key={item.id} type="button" aria-pressed={item.id === sectId}
        title={`坐落${seat.region}·${seat.name} · 距本宗 ${item.distance.toLocaleString()} 里`}
        onClick={() => { playClick(); setSectId(item.id); }}>{item.name}<small>{item.distance.toLocaleString()}里</small></button>)}
    </div>
    {sect ? <section className="world-region-dossier" aria-live="polite">
      <div className="world-dossier-title"><span className="world-dossier-glyph">宗</span>
        <div><small>{SectAlignmentNames[sect.alignment]} · {SectLevelNames[sect.level]} · {sect.specialty}{sectSeat ? ` · 坐落${sectSeat.region}·${sectSeat.name}` : ''}</small><h3>{sect.name}</h3></div>
        <strong>{SectRelationNames[sect.relation]} · 好感 {sect.favorability}</strong>
      </div>
      <p className="world-dossier-tale">{sect.description}</p>
      <div className="world-dossier-facts">
        <div><small>宗门实力</small><b>弟子 {sect.discipleCount} 人 · 战力 {sect.combatPower.toLocaleString()} · 实力 {sect.strength}</b></div>
        <div><small>距本宗</small><b>{sect.distance.toLocaleString()} 里 · {distanceBand(sect.distance)}</b></div>
        <div><small>门中人口</small><b>幼 {sect.population.child} · 青 {sect.population.youth} · 壮 {sect.population.adult} · 晚 {sect.population.elder}</b></div>
        <div><small>往来记录</small><b>大比交手 {sect.encounters?.tournaments ?? 0} 次 · 曾负本宗 {sect.encounters?.lossesToSect ?? 0} 场 · 契约 {sect.treatyIds?.length ?? 0} 份</b></div>
      </div>
      <div className="world-dev-block">
        <div className="world-dev-head">
          <b>遣使修好 · {sect.name}</b>
          <span>好感 {Math.round(sect.favorability)}/100 · {SectRelationNames[sect.relation]}</span>
        </div>
        <p className="world-dev-theme">每年可遣使一次，携薄礼往访：耗 {ENVOY_COST} 灵石，好感 +8。好感 45 可议互不侵犯，65 可议互通门人；结盟/友好宗门每年开春会慕名来投。</p>
        <button
          type="button"
          className="world-dev-btn"
          disabled={sect.lastEnvoysYear === year || spiritStones < ENVOY_COST}
          onClick={() => { playClick(); const r = sendEnvoy(sect.id); setEnvoyFeedback(r.reason); }}
        >{sect.lastEnvoysYear === year ? '今年已遣使' : `遣使修好（${ENVOY_COST} 灵石）`}</button>
        {sect.lastEnvoysYear !== year && spiritStones < ENVOY_COST && <div className="world-dev-hint">灵石不足（需 {ENVOY_COST} 灵石，现有 {Math.floor(spiritStones)}）</div>}
        {envoyFeedback && <div role="status" className="world-dev-feedback">{envoyFeedback}</div>}
      </div>
      <div className="world-dev-block">
        <div className="world-dev-head">
          <b>天下往来 · {sect.name}</b>
          <span>供需 {Math.round(sect.supply ?? 50)}/100 · 实力 {sect.strength}（上月 {sect.previousStrength ?? sect.strength}）</span>
        </div>
        <p className="world-dev-theme">他宗每月自行增减门人、升降实力，也会与其他宗门互市、结盟或交兵。两家交兵或对峙时，本宗可出面调停；调停只改他们彼此的关系，不耗玩家好感。</p>
        <div className="world-dossier-facts">
          <div><small>门人走势</small><b>上月 {sect.previousPopulation ?? sect.discipleCount} → 本月 {sect.discipleCount} 人</b></div>
          <div><small>实力走势</small><b>{sect.previousStrength ?? sect.strength} → {sect.strength}</b></div>
          <div><small>近年纪要</small><b>{(sect.chronicle ?? []).slice(-2).reverse().map(entry => `${entry.year}年 ${entry.populationDelta >= 0 ? '+' : ''}${entry.populationDelta}人 · ${entry.note}`).join('；') || '暂无年报'}</b></div>
        </div>
        {relatedPairs.length === 0 ? (
          <p className="world-dev-theme">目前尚无往来记录。天下宗门会自行结盟、互市或交兵，过些月份再来看。</p>
        ) : (
          <div className="world-sect-pairs">
            {relatedPairs.map(({ pair, other }) => {
              const status = sectPairStatus(pair, { year, month });
              const canMediate = (status === 'war' || status === 'rivalry') && pair.lastMediatedYear !== year && spiritStones >= SECT_MEDIATION_COST;
              return <div key={`${pair.a}-${pair.b}`} className="world-sect-pair">
                <span>{other.name} · {SECT_PAIR_STATUS_NAMES[status]}（互视 {Math.round(pair.favor)}）</span>
                {(status === 'war' || status === 'rivalry') && <button
                  type="button"
                  className="world-dev-btn"
                  disabled={!canMediate}
                  onClick={() => { playClick(); const r = mediateSectRelation(sect.id, other.id); setMediationFeedback(r.reason); }}
                >{pair.lastMediatedYear === year ? '今年已调停' : `调停（${SECT_MEDIATION_COST} 灵石）`}</button>}
              </div>;
            })}
          </div>
        )}
        {spiritStones < SECT_MEDIATION_COST && relatedPairs.some(({ pair }) => {
          const status = sectPairStatus(pair, { year, month });
          return status === 'war' || status === 'rivalry';
        }) && <div className="world-dev-hint">灵石不足（调停需 {SECT_MEDIATION_COST} 灵石，现有 {Math.floor(spiritStones)}）</div>}
        {mediationFeedback && <div role="status" className="world-dev-feedback">{mediationFeedback}</div>}
      </div>
      {route ? <RouteStrip route={route} title="去程路线" /> : null}
      <button type="button" className="world-back-region" onClick={() => setSectId(null)}>返回{selected.name}</button>
    </section> : <section className="world-region-dossier" aria-live="polite">
      <div className="world-dossier-title"><span className="world-dossier-glyph">{lore?.glyph ?? '域'}</span><div><small>{lore?.epithet ?? '山河节点'}</small><h3>{selected.name}</h3></div><strong className={selected.danger >= 60 ? 'danger-high' : selected.danger >= 30 ? 'danger-mid' : 'danger-low'}>险度 {selected.danger}</strong></div>
      <p className="world-dossier-tale">{lore?.tale ?? `此地标签为${regionTagsText(selected.tags)}，风物仍待宗门查访。`}</p>
      <div className="world-dossier-facts">
        <div><small>{exploration ? '探索要求' : '灵脉所出'}</small><b>{exploration ? `建议战力 ${exploration.minPower} · ${exploration.baseDurationMonths} 月 · ${explorationUnlocked ? '已解锁' : exploration.unlockHint}` : Object.entries(selected.resourceProfile).map(([key]) => `${RESOURCE_LABEL[key] ?? '灵物'} ×${resourceYield(world, selected.id, key)}`).join('　') || '暂无记载'}</b></div>
        <div><small>{exploration ? '探索风险' : '相连山河'}</small><b>{exploration ? `风险 ${(exploration.riskRate * 100).toFixed(0)}% · 遭遇率 ${(exploration.encounterChance * 100).toFixed(0)}%` : linked.map(region => region.name).join(' · ') || '孤悬一隅'}</b></div>
        <div><small>此地势力</small><b>{powers.map(power => `${power.name}（${power.relation >= 10 ? '缓和' : power.relation <= -30 ? '敌对' : '戒备'}）`).join(' · ') || '尚无势力驻足'}</b></div>
      </div>
      {regionGoalViews.length > 0 && <div className="world-dossier-goals">
        <b>此地诉求</b>
        {regionGoalViews.map(view => {
          const powerName = world.powers.find(power => power.id === view.def.powerId)?.name ?? '';
          return <span key={view.def.id}>{powerName}「{view.def.title}」：{view.def.demand}{view.currentStage ? `（${view.current}/${view.need}）` : ''}</span>;
        })}
      </div>}
      {(() => {
        const project = regionProject(selected.id);
        if (!project) return null;
        const level = regionDevLevel(world, selected.id);
        const cost = nextRegionDevCost(world, selected.id);
        const affordable = cost !== null && spiritStones >= cost;
        return <div className="world-dev-block">
          <div className="world-dev-head">
            <b>兴修 · {project.name}</b>
            <span>等级 {level}/{MAX_REGION_DEV_LEVEL}</span>
          </div>
          <p className="world-dev-theme">{project.theme}</p>
          <div className="world-dev-effect">{regionDevEffectText(project, level)}</div>
          <div className="world-dev-meter" aria-hidden="true">{[1, 2, 3].map(n => <i key={n} className={n <= level ? 'is-on' : ''} />)}</div>
          {cost !== null ? (
            <>
              <button
                type="button"
                className="world-dev-btn"
                disabled={!affordable}
                onClick={() => { playClick(); const r = investDev(selected.id); setDevFeedback(r.reason); }}
              >拨款兴修（{cost} 灵石）→ {level + 1} 级</button>
              {!affordable && <div className="world-dev-hint">灵石不足（需 {cost} 灵石，现有 {Math.floor(spiritStones)}）</div>}
            </>
          ) : <div className="world-dev-done">已至满级，名产已入账</div>}
          {devFeedback && <div role="status" className="world-dev-feedback">{devFeedback}</div>}
        </div>;
      })()}
      {selected.id === 'home'
        ? <div className="world-dossier-route"><b>本宗山门所在</b><span>九州古道皆由此发端，出门即入云岫山麓。</span></div>
        : route ? <RouteStrip route={route} title="自宗门山门前往" /> : null}
      {exploration && <div className="world-exploration-link"><b>{explorationUnlocked ? '探索已开放' : '探索尚未开放'}</b><span>{exploration.description}</span><span>派遣与弟子选择请前往「历练·探索」面板，解锁进度和实际探索结果由现有探索系统管理。</span></div>}
      {selected.controlledBy && <div className="world-dossier-warning">此地由{world.powers.find(power => power.id === selected.controlledBy)?.name ?? selected.controlledBy}控制，资源收益已受影响。</div>}
      {lore?.sectRegion && <div className="world-sect-link"><b>宗门根基相连</b><span>{linkedSpaces[0]?.name ?? '宗门领地'} · 已建 {placed.length} 座设施 · {placed.map(item => FACILITY_BLUEPRINTS.find(blueprint => blueprint.id === item.blueprintId)?.name ?? item.blueprintId).slice(0, 3).join('、') || '尚无落位设施'}</span><span>宗门建筑总数 {buildings.length} · 区域经营数据来自实际宗门沙盘</span></div>}
      {tradeRoutes.length > 0 && <div className="world-dossier-warning">商路 {tradeRoutes.length} 条 · {tradeRoutes.map(trade => trade.status === 'active' ? '运行中' : '已中断').join('、')}</div>}
    </section>}
    <footer className="world-atlas-legend">
      <span><i className="legend-home" />本宗山门</span>
      <span><i className="legend-righteous" />正道宗门</span>
      <span><i className="legend-demonic" />魔道宗门</span>
      <span><i className="legend-neutral" />中立散修</span>
      <span><i className="legend-danger" />险地 · 古战场</span>
      <span><i className="legend-route" />九州古道</span>
      <span><i className="legend-trip" />选中后高亮去程</span>
      <span><i className="legend-trade" />商路</span>
    </footer>
  </div>;
};

const RouteView: React.FC<{ world: WorldState }> = ({ world }) => {
  const state = useGameStore();
  const [from, setFrom] = useState(world.sectRegionId ?? 'home');
  const [to, setTo] = useState(() => world.regions.find(region => region.id === (world.sectRegionId ?? 'home'))?.connectedRegionIds[0] ?? 'vein');
  const [resourceId, setResourceId] = useState<'spiritStones' | 'herbs' | 'iron' | 'paper'>('herbs');
  const [monthlyAmount, setMonthlyAmount] = useState(3);
  const [partnerPowerId, setPartnerPowerId] = useState('');
  const [feedback, setFeedback] = useState('');
  const canTravel = from !== to && connected(world, from, to);
  const routeName = (id: string) => world.regions.find(region => region.id === id)?.name ?? '未知区域';

  return (
    <div className="p-3 space-y-3">
      <section className="rounded border border-stone-500 bg-amber-50/5 p-3 space-y-2">
        <div className="text-sm text-amber-200">开辟商路</div>
        <div className="text-[11px] text-stone-400">沿已连通的区域节点运送资源；危险、被占领或关系恶化会令商路中断。最多每条路线 50 单位/月。</div>
        <div className="flex flex-wrap gap-2 items-center text-xs">
          <select value={from} onChange={event => setFrom(event.target.value)} aria-label="起点区域" className="rounded border border-stone-500 bg-stone-900 px-2 py-1 text-stone-200">
            {world.regions.map(region => <option key={region.id} value={region.id}>{region.name}</option>)}
          </select>
          <span className="text-amber-300">→</span>
          <select value={to} onChange={event => setTo(event.target.value)} aria-label="终点区域" className="rounded border border-stone-500 bg-stone-900 px-2 py-1 text-stone-200">
            {world.regions.map(region => <option key={region.id} value={region.id}>{region.name}</option>)}
          </select>
          <select value={resourceId} onChange={event => setResourceId(event.target.value as typeof resourceId)} aria-label="运送资源" className="rounded border border-stone-500 bg-stone-900 px-2 py-1 text-stone-200">
            <option value="spiritStones">灵石</option><option value="herbs">灵草</option><option value="iron">灵铁</option><option value="paper">符纸</option>
          </select>
          <label className="text-stone-300">月运量 <input type="number" min={1} max={50} value={monthlyAmount} onChange={event => setMonthlyAmount(Number(event.target.value))} className="w-14 rounded border border-stone-500 bg-stone-900 px-1 py-1 text-stone-100" /></label>
          <select value={partnerPowerId} onChange={event => setPartnerPowerId(event.target.value)} aria-label="贸易伙伴" className="rounded border border-stone-500 bg-stone-900 px-2 py-1 text-stone-200">
            <option value="">宗门自营</option>{world.powers.filter(power => power.capabilities.includes('trade')).map(power => <option key={power.id} value={power.id}>{power.name}</option>)}
          </select>
          <button disabled={!canTravel} className="rounded border border-amber-400/60 px-3 py-1 text-amber-200 disabled:opacity-40 hover:bg-amber-500/20 active:scale-95 transition" onClick={() => {
            playClick(); const result = state.establishTradeRoute({ fromRegionId: from, toRegionId: to, resourceId, monthlyAmount, partnerPowerId: partnerPowerId || undefined }); setFeedback(result.reason);
          }}>开通商路</button>
        </div>
        {!canTravel && <div className="text-[11px] text-rose-300">起终点相同或未连通，无法开路。</div>}
        {feedback && <div role="status" className="text-xs text-emerald-300">{feedback}</div>}
      </section>
      <div className="text-xs text-stone-300">现有商路 · 每月结算后写入资源库存与账本</div>
      {world.tradeRoutes.length === 0 && <div className="text-xs text-stone-500">尚无商路。先选两处相连节点，开通第一条运送线。</div>}
      {world.tradeRoutes.map(route => {
        const partner = world.powers.find(power => power.id === route.partnerPowerId);
        const disrupted = route.status === 'disrupted';
        return <div key={route.id} className="flex flex-wrap items-center gap-2 rounded border border-stone-600 bg-stone-800/60 p-2">
          <span className="text-sm text-amber-200">{routeName(route.fromRegionId)} → {routeName(route.toRegionId)}</span>
          <span className="text-xs text-stone-300">{RESOURCE_LABEL[route.resourceId] ?? route.resourceId} ×{route.monthlyAmount}/月</span>
          <span className="text-[11px] text-stone-400">{partner ? `与${partner.name}通商` : '宗门自营'}</span>
          <span className={`text-[11px] ${disrupted ? 'text-rose-300' : 'text-emerald-300'}`}>{disrupted ? `中断：${route.disruptedReason ?? '待修复'}` : '运行中'}</span>
          <button className="ml-auto rounded border border-stone-500 px-2 py-1 text-[11px] text-stone-300 hover:bg-white/10" onClick={() => { playClick(); setFeedback(state.cancelTradeRoute(route.id).reason); }}>撤销</button>
        </div>;
      })}
    </div>
  );
};

const PowersView: React.FC<{ world: WorldState }> = ({ world }) => (
  <div className="p-3 space-y-2">
    <div className="text-xs text-stone-300">外部势力 · 利益与能力决定其行动（态度以决策口径显示，真实数值需核实）</div>
    {world.powers.map(power => {
      const knownIntel = world.intel.find(i => i.subjectId === power.id);
      const attitude = power.relation >= 40 ? '友善' : power.relation >= 10 ? '缓和' : power.relation >= -20 ? '戒备' : '敌意';
      return (
        <div key={power.id} className="rounded border border-stone-600 bg-stone-800/60 p-2.5 space-y-1">
          <div className="flex justify-between items-center">
            <span className="text-sm text-amber-200">{power.name}</span>
            <span className={`text-[10px] ${power.relation >= 10 ? 'text-emerald-400' : power.relation <= -30 ? 'text-red-400' : 'text-stone-400'}`}>
              {ARCHETYPE_LABEL[power.archetype]} · 态度：{attitude}
            </span>
          </div>
          <div className="text-[11px] text-stone-400">利益：{regionTagsText(power.interests)}</div>
          <div className="text-[11px] text-stone-400">能力：{power.capabilities.map(c => CAP_LABEL[c] ?? c).join('、')}</div>
          <div className="text-[10px] text-stone-500">活动区域：{power.regionIds.map(id => world.regions.find(r => r.id === id)?.name ?? '未知区域').join('、')}</div>
          {knownIntel
            ? <div className="text-[10px] text-sky-400/80">情报：{intelText(knownIntel)}</div>
            : <div className="text-[10px] text-stone-600">尚无该势力情报</div>}
          {power.lastActionBasis && <div className="text-[10px] text-stone-500">依据：{power.lastActionBasis}</div>}
          {(() => {
            const goal = powerGoalView(world, power.id);
            if (!goal) return null;
            return <div className={`power-goal ${goal.status === 'completed' ? 'is-completed' : goal.status === 'failed' ? 'is-failed' : ''}`}>
              <div className="power-goal-head">
                <b>长期目标 · {goal.def.title}</b>
                <span className="power-goal-status">{goal.status === 'completed' ? '已达成' : goal.status === 'failed' ? '已破裂' : `进行中 ${goal.stage}/${goal.def.stages.length}`}</span>
              </div>
              <p className="power-goal-premise">{goal.def.premise}</p>
              {goal.currentStage && <>
                <div className="power-goal-bar" role="progressbar" aria-label={`${goal.def.title}进度`} aria-valuenow={goal.current} aria-valuemin={0} aria-valuemax={goal.need}>
                  <i style={{ width: `${goal.percent}%` }} />
                </div>
                <div className="power-goal-next">{goal.currentStage.label}（{goal.current}/{goal.need}）</div>
              </>}
              <div className="power-goal-reward">
                {goal.status === 'completed' ? `已获回礼：${goal.def.reward.text}`
                  : goal.status === 'failed' ? `破裂：${goal.def.failure.text}`
                    : `功成回礼：${goal.def.reward.text} · 破裂条件：${goal.def.failure.text}`}
              </div>
            </div>;
          })()}
        </div>
      );
    })}
  </div>
);

const TreatiesView: React.FC<{ world: WorldState }> = ({ world }) => {
  const year = useGameStore(s => s.year);
  const month = useGameStore(s => s.month);
  const signTreaty = useGameStore(s => s.signTreaty);
  const renewTreaty = useGameStore(s => s.renewTreaty);
  const [feedback, setFeedback] = useState('');
  const notablePairs = (world.sectRelations ?? [])
    .map(pair => ({ pair, status: sectPairStatus(pair, { year, month }) }))
    .filter(item => item.status === 'war' || item.status === 'alliance' || item.status === 'rivalry')
    .sort((x, y) => Math.abs(y.pair.favor) - Math.abs(x.pair.favor))
    .slice(0, 6);

  return (
    <div className="p-3 space-y-3">
      <div className="text-xs text-stone-300">契约 · 收益、成本、期限与风险</div>
      <div className="border-t border-stone-700 pt-2 space-y-1">
        <div className="text-[11px] text-stone-400">天下大势 · 宗门之间的结盟与交兵（在「区域」点开宗门档案可调停）</div>
        {notablePairs.length === 0
          ? <div className="text-[11px] text-stone-500">暂无显著往来；各家宗门各自修行。</div>
          : notablePairs.map(({ pair, status }) => {
            const a = (world.sects ?? []).find(sect => sect.id === pair.a)?.name ?? pair.a;
            const b = (world.sects ?? []).find(sect => sect.id === pair.b)?.name ?? pair.b;
            return <div key={`${pair.a}-${pair.b}`} className="text-[11px] text-stone-300">
              {a} ↔ {b}：{SECT_PAIR_STATUS_NAMES[status]}（互视 {Math.round(pair.favor)}）
              {pair.lastEvent?.text && <span className="text-stone-500"> · {pair.lastEvent.text}</span>}
            </div>;
          })}
      </div>
      {world.treaties.length === 0 && <div className="text-[11px] text-stone-500">尚无契约。可在下方提案中选择签订。</div>}
      {world.treaties.map(treaty => {
        const partnerName = world.powers.find(p => p.id === treaty.parties[1])?.name
          ?? (world.sects ?? []).find(s => s.id === treaty.parties[1])?.name
          ?? treaty.parties[1];
        return (
          <div key={treaty.id} className="rounded border border-stone-600 bg-stone-800/60 p-2.5 space-y-1">
            <div className="flex justify-between items-center">
              <span className="text-sm text-amber-200">{partnerName} 契约</span>
              <span className={`text-[10px] ${treaty.breachState === 'valid' ? 'text-emerald-400' : 'text-rose-400'}`}>
                {treaty.breachState === 'valid' ? '有效' : treaty.breachState === 'strained' ? '紧张' : treaty.breachState === 'breached' ? '破裂' : '到期'}
              </span>
            </div>
            {treaty.terms.map(t => (
              <div key={t.id} className="text-[11px] text-stone-400">
                · {t.obligation} → {t.benefit}
                {t.resourceEffect && <span className="text-sky-400">（{RESOURCE_LABEL[t.resourceEffect.resourceId] ?? t.resourceEffect.resourceId} {t.resourceEffect.amount > 0 ? '+' : ''}{t.resourceEffect.amount}/月）</span>}
              </div>
            ))}
            <div className="text-[10px] text-stone-500">期限：{treaty.endDate ? `${treaty.endDate.year}年${treaty.endDate.month}月` : '长期'} · 已履约 {treaty.fulfilledMonths} 月</div>
            {expiringSoon(treaty, { year, month }) && <div className="text-[10px] text-amber-400">即将到期，可续签</div>}
            <button
              className="mt-1 px-2 py-0.5 text-[11px] rounded bg-amber-700/60 hover:bg-amber-600 text-stone-100"
              onClick={() => { playClick(); const r = renewTreaty(treaty.id); setFeedback(r.reason); }}
            >续签</button>
          </div>
        );
      })}
      <div className="border-t border-stone-700 pt-2 space-y-2">
        <div className="text-[11px] text-stone-400">可谈判提案</div>
        {world.powers.map(power => proposalCatalog(power.id, power.regionIds[0]).map(proposal => (
          <div key={proposal.id} className="rounded border border-stone-700 bg-stone-900/40 p-2 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-[11px] text-stone-300">{power.name}：{proposal.rationale}</div>
              <div className="text-[10px] text-stone-500">
                {proposal.upfrontCost.map(c => `${RESOURCE_LABEL[c.resourceId] ?? c.resourceId} ${c.amount}`).join('、') || '无签约费'} · 期限 {proposal.durationMonths} 月
              </div>
            </div>
            <button
              className="shrink-0 px-2 py-0.5 text-[11px] rounded bg-emerald-700/60 hover:bg-emerald-600 text-stone-100"
              onClick={() => { playClick(); const r = signTreaty(proposal); setFeedback(r.reason); }}
            >签订</button>
          </div>
        )))}
      </div>
      <div className="border-t border-stone-700 pt-2 space-y-2">
        <div className="text-[11px] text-stone-400">天下宗门契约 · 需先遣使修好攒好感（互不侵犯 ≥45，互通门人 ≥65；敌对宗门拒谈）</div>
        {(world.sects ?? []).map(sect => {
          const proposals = sectProposalCatalog(sect);
          return (
            <div key={sect.id} className="space-y-1">
              <div className="text-[11px] text-stone-400">
                {sect.name} · 好感 {Math.round(sect.favorability)} · {SectRelationNames[sect.relation]}
              </div>
              {proposals.map(proposal => {
                const verdict = validateSectProposal(sect, proposal);
                const need = sectProposalMinFavor(proposal.id);
                return (
                  <div key={proposal.id} className="rounded border border-stone-700 bg-stone-900/40 p-2 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[11px] text-stone-300">{proposal.rationale}</div>
                      <div className="text-[10px] text-stone-500">
                        签约费 {proposal.upfrontCost.map(c => `${RESOURCE_LABEL[c.resourceId] ?? c.resourceId} ${c.amount}`).join('、') || '无'} · 期限 {proposal.durationMonths} 月 · 好感门槛 {need}
                        {!verdict.ok && <span className="text-rose-300"> · {verdict.reason}</span>}
                      </div>
                    </div>
                    <button
                      className="shrink-0 px-2 py-0.5 text-[11px] rounded bg-emerald-700/60 hover:bg-emerald-600 text-stone-100 disabled:opacity-40"
                      disabled={!verdict.ok}
                      onClick={() => { playClick(); const r = signTreaty(proposal); setFeedback(r.reason); }}
                    >签订</button>
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>
      {feedback && <div className="text-[11px] text-amber-300">{feedback}</div>}
    </div>
  );
};

const IntelView: React.FC<{ world: WorldState }> = ({ world }) => {
  const verifyIntel = useGameStore(s => s.verifyIntel);
  const [feedback, setFeedback] = useState('');
  return (
    <div className="p-3 space-y-2">
      <div className="text-xs text-stone-300">情报 · 传闻不披露真实数值，核实后可见（每次 20 灵石）</div>
      {world.intel.length === 0 && <div className="text-[11px] text-stone-500">暂无情报，外部势力行动后会留下线索。</div>}
      {world.intel.map(record => {
        const power = world.powers.find(p => p.id === record.subjectId);
        return (
          <div key={record.id} className="rounded border border-stone-600 bg-stone-800/60 p-2.5 space-y-1">
            <div className="flex justify-between items-center">
              <span className="text-sm text-amber-200">{power?.name ?? record.subjectId}</span>
              <span className="text-[10px] text-stone-400">{stateLabel[record.level]}</span>
            </div>
            <div className="text-[11px] text-stone-300">{intelText(record)}</div>
            {record.level !== 'verified' && (
              <button
                className="px-2 py-0.5 text-[11px] rounded bg-sky-700/60 hover:bg-sky-600 text-stone-100"
                onClick={() => {
                  playClick();
                  const r = verifyIntel(record.id, power?.strength ?? 50);
                  setFeedback(r.reason);
                }}
              >核实（20 灵石）</button>
            )}
          </div>
        );
      })}
      {feedback && <div className="text-[11px] text-amber-300">{feedback}</div>}
    </div>
  );
};

export const RegionPanel: React.FC = () => {
  const world = useGameStore(s => s.worldState);
  const [view, setView] = useState<View>('regions');
  const tabs: { key: View; label: string }[] = [
    { key: 'regions', label: '区域图' },
    { key: 'routes', label: '商路' },
    { key: 'powers', label: '势力' },
    { key: 'treaties', label: '契约' },
    { key: 'intel', label: '情报' },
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
        {view === 'regions' && <RegionsView world={world} />}
        {view === 'routes' && <RouteView world={world} />}
        {view === 'powers' && <PowersView world={world} />}
        {view === 'treaties' && <TreatiesView world={world} />}
        {view === 'intel' && <IntelView world={world} />}
      </div>
    </div>
  );
};

export default RegionPanel;
