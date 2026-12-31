import React, { lazy, Suspense, useMemo, useState } from 'react';
import { useGameStore } from '@/store/gameStore';
import { useUIStore } from '@/store/uiStore';
import { playClick } from '@/utils/sound';
import { newId } from '@/utils/random';
import { FACILITY_BLUEPRINTS, blueprintById, previewPlacement, recommendPlots, spaceTagText, UNIQUE_FACILITY_TYPES,
  facilityTransportMultiplier, facilityRegionEfficiencyBonus, transportEntrances, validateRoad, REGION_GRID, ROAD_SUBDIV, parseRoadCell, decoratedPlotIds,
  roadsInRegion, roadPlanningSeed, roadDisplayName, facilitiesBesideRoad } from '@/domain/spacePlanning';
import { calculateIntegratedModifiers, buildingOutputMultiplier } from '@/domain/integratedModifiers';
import { DECORATION_DEFS, decorationAtCell, decorationById, decorationsOf, decorationsOnPlot } from '@/domain/decorations';
import { BUILDING_CONFIGS } from '@/data/buildings';
import { SectLevelNames, SectLevelOrder } from '@/types/game';
import type { SectLevel } from '@/types/game';
import type { Building, BuildingType } from '@/types/building';
import type { DecorationType, SectSpaceState } from '@/types/space';
import { buildCapacityReport } from '@/domain/capacity';
import { buildRequirementReason } from '@/domain/buildRequirements';
import { calculateBuildingOutput, calculateBuildingMaintenance, scaleBuildingOutput } from '@/utils/gameLogic';
import type { SectPlot } from '@/types/space';
import { getEnshrinementBonus, getSpiritMeritTier } from '@/domain/enshrinement';
import type { SpiritProjection } from './SectThreeScene';

import { buildingCapacity, buildingName } from '@/domain/buildingLookup';
const SectThreeScene = lazy(() => import('./SectThreeScene').then(m => ({ default: m.SectThreeScene })));
const views = { map: '总览', place: '建造', roads: '道路', decor: '装饰', production: '产出' };
type View = keyof typeof views;
const categories: Record<string, string> = { organization_hub: '中枢', residence_cultivation: '居修', basic_production: '生产', specialized_production: '工坊', defense_public: '守山' };
const coord = (plot: SectPlot) => `${plot.x + 1},${plot.y + 1}`;
const resources: Record<string, string> = { spiritStones: '灵石', herbs: '灵草', iron: '玄铁', paper: '灵纸', reputation: '声望', pills: '丹药', artifacts: '法器', talismans: '符箓', beasts: '灵兽' };

/** 唯一设施（山门/藏经阁/通天塔）与洞府全宗只可建一座：已有建筑即视为不可再建。 */
const isUniqueFacility = (id: string, buildings: Building[]) =>
  (UNIQUE_FACILITY_TYPES.has(id as BuildingType) || id === 'cave_mansion') && buildings.some(b => b.type === id);

/** 设施在本区是否可建：未重复占唯一名额、已解锁、且本区地形满足蓝图标签要求。 */
function blueprintUsableInRegion(
  space: SectSpaceState, buildings: Building[], regionId: string, blueprintId: string, sectLevel: SectLevel, reputation: number,
): boolean {
  const config = BUILDING_CONFIGS[blueprintId as BuildingType];
  if (!config || isUniqueFacility(blueprintId, buildings)) return false;
  if (buildRequirementReason(config.unlockRequirement, { sectLevel, reputation, buildings })) return false;
  const blueprint = blueprintById(blueprintId);
  if (!blueprint) return false;
  const region = space.regions.find(r => r.id === regionId);
  const tags = new Set([...(region?.tags ?? []), ...space.plots.filter(p => p.regionId === regionId).flatMap(p => p.tags)]);
  return blueprint.requiredTags.every(tag => tags.has(tag));
}

/**
 * 建造面板默认选中的设施：优先「本区可建且还没建过」的第一种，其次本区可建的任一种；
 * 避免一打开建造页就默认选中需要矿脉/未解锁的设施、把"本区无地可建"当成默认反馈。
 */
function defaultBlueprintFor(
  space: SectSpaceState, buildings: Building[], regionId: string, sectLevel: SectLevel, reputation: number,
): string {
  const usable = FACILITY_BLUEPRINTS.filter(b => blueprintUsableInRegion(space, buildings, regionId, b.id, sectLevel, reputation));
  return (usable.find(b => !buildings.some(item => item.type === b.id)) ?? usable[0]
    ?? FACILITY_BLUEPRINTS.find(b => !isUniqueFacility(b.id, buildings))
    ?? FACILITY_BLUEPRINTS[0]).id;
}

function BuildingOutput() {
  const buildings = useGameStore(s => s.buildings);
  const disciples = useGameStore(s => s.disciples);
  const space = useGameStore(s => s.sectSpace);
  const activeEffects = useGameStore(s => s.activeEffects);
  const factionState = useGameStore(s => s.factionState);
  const politicalState = useGameStore(s => s.politicalState);
  const modifiers = calculateIntegratedModifiers({
    space, buildings, factionState,
    policies: politicalState?.governancePolicies,
    population: disciples.filter(d => d.status !== 'mortal').length,
  });
  return <>
    <p>按当前在岗弟子与落位区域估算月产（已计入运输、区域效率与治理修正；变故与天灾在月结时额外生效）。</p>
    {!buildings.length && <p>尚无建筑</p>}
    {buildings.map(b => {
      const crew = disciples.filter(d => b.assignedDisciples.includes(d.id));
      const mul = b.status === 'active'
        ? buildingOutputMultiplier(b, { activeEffects, space, integratedModifiers: modifiers })
        : 1;
      const output = Object.entries(scaleBuildingOutput(calculateBuildingOutput(b, crew), mul))
        .filter(([k, v]) => resources[k] && v)
        .map(([k, v]) => `${resources[k]} +${v}`).join('、');
      const placed = space.placements.some(p => p.facilityId === b.id);
      const regionBonus = placed ? facilityRegionEfficiencyBonus(space, b.id) : 0;
      return <article key={b.id}>
        <b>{buildingName(b)} · {b.level} 级</b>
        <p>{b.status === 'active' ? `在岗 ${crew.length}/${buildingCapacity(b)} · ${output || '无资源产出'}` : '已停运'}</p>
        <small>维护 {calculateBuildingMaintenance(b)} 灵石/月 · {placed ? `运输 ${facilityTransportMultiplier(space, b.id) * 100}%` : '尚未落位'}{regionBonus > 0 ? ` · 区域 +${regionBonus}%` : ''}</small>
      </article>;
    })}
  </>;
}

function SectMap({ inspect }: { inspect: (plot: SectPlot) => void }) {
  const space = useGameStore(s => s.sectSpace);
  const population = useGameStore(s => s.disciples.length);
  const buildings = useGameStore(s => s.buildings);
  const year = useGameStore(s => s.year);
  const month = useGameStore(s => s.month);
  const capacity = buildCapacityReport({ date: { year, month }, population, space, buildings });
  return <>
    <b>居所 {population} / {capacity.housingCapacity} 人</b>
    <p>岗位需求 {capacity.laborDemand} · 可用劳力 {capacity.laborSupply}</p>
    {capacity.warnings.map(w => <p className="sect-warning" key={w}>{w}</p>)}
    {space.regions.map(region => {
      const plots = space.plots.filter(plot => plot.regionId === region.id);
      const decorated = decoratedPlotIds(space);
      const decorCount = decorationsOf(space).filter(d => parseRoadCell(d.cellId)?.regionId === region.id).length;
      const free = plots.filter(p => !p.occupiedBy && !p.roadId && !decorated.has(p.id)).length;
      // 未开垦区域没有地块，明确标注避免玩家以为"空地 0 格"是 bug。
      if (region.locked) return <article key={region.id}>
        <b>{region.name}</b> · 未开垦
        <p>{spaceTagText(region.tags)} · 产出 +{region.efficiencyBonus}%</p>
        <p className="sect-warning">尚未开垦，无可用地块。可在下方「开垦新区域」中开垦。</p>
      </article>;
      return <article key={region.id}>
        <b>{region.name}</b> · 空地 {free} 格 · 路 {plots.filter(p => p.roadId).length} 格{decorCount > 0 && ` · 装饰 ${decorCount} 件`}
        <p>{spaceTagText(region.tags)}</p>
        {space.placements.filter(p => plots.some(plot => p.plotIds.includes(plot.id))).map(p => {
          const cell = plots.find(plot => p.plotIds.includes(plot.id))!;
          return <button type="button" className="sect-line" key={p.facilityId} onClick={() => inspect(cell)}>
            <span>{blueprintById(p.blueprintId)?.name} · {p.level} 级</span>
            <span>{!p.operational ? '已停用' : p.blueprintId === 'mountain_gate' ? '路网起点' : facilityTransportMultiplier(space, p.facilityId) === 1 ? '已通路' : '未通路'}</span>
          </button>;
        })}
      </article>;
    })}
  </>;
}

interface PlanProps {
  plots: SectPlot[];
  selected: string[];
  select: (ids: string[]) => void;
  complete: (message: string) => void;
}

function RoadPlanner({ plots, selected, select, complete, entrances }: PlanProps & { entrances: string[] }) {
  const space = useGameStore(s => s.sectSpace);
  const place = useGameStore(s => s.placeSectRoad);
  const remove = useGameStore(s => s.removeSectRoad);
  const gate = space.placements.find(p => p.blueprintId === 'mountain_gate');
  const local = plots.some(p => p.occupiedBy === gate?.facilityId && !!p.occupiedBy);
  const issues = validateRoad(space, selected);
  const entryCells = plots.filter(p => entrances.includes(p.id) && !p.occupiedBy);
  // 道路段存的是小格 id（valley:r11,12），必须按小格所属区域筛选；拿地块 id 比对会永远筛空、拆路按钮消失。
  const roads = roadsInRegion(space, plots[0]?.regionId ?? '');
  return <>
    <b>{!gate ? '请先建造山门' : local ? '从山门旁铺到设施旁' : `从${plots[0]?.regionId === 'north_ridge' ? '南' : '北'}缘驿道接入山门`}</b>
    <p>在图上点选连续小格，可转弯、分段铺设。每块地细分为 3×3 个小格（共 {REGION_GRID.cols * ROAD_SUBDIV}×{REGION_GRID.rows * ROAD_SUBDIV}），道路只占其中 1/9，铺路不必占整块地；只认共边，不认对角。未接通的设施运输系数为 50%。</p>
    <p>开局已铺好中轴神道、东西两巷与北岭驿道，全部初始建筑都已接入山门；新建设施请在它旁边接着路网铺，或拆改旧路。</p>
    {gate && <p>青色接驳格 · {entryCells.map(coord).join('　') || '入口被建筑占满'}</p>}
    <article>
      <b>已选 {selected.length} 小格</b>
      <p role="status">{issues[0] ?? '小格相连，可以铺路'}</p>
      <div className="sect-actions">
        <button type="button" className="primary" disabled={!!issues.length} onClick={() => {
          const result = place(newId('road'), selected);
          if (result.ok) select([]);
          complete(result.reason);
        }}>铺设道路</button>
        <button type="button" onClick={() => select([])}>清空选择</button>
      </div>
    </article>
    {roads.map((road) => {
      const name = roadDisplayName(space, road.id, roads);
      const beside = facilitiesBesideRoad(space, road.id);
      const warn = beside.length ? `拆除后「${beside.join('、')}」可能断路` : '此段未贴着任何堂口门口';
      return <article key={road.id}>
        <b>{name} · {road.plotIds.length} 格石板</b>
        <p>{beside.length ? `接通：${beside.join('、')}` : '尚未接通任何设施'}</p>
        <button type="button" onClick={() => { if (confirm(`拆除「${name}」？共 ${road.plotIds.length} 格，${warn}。`)) complete(remove(road.id).reason); }}>拆除此段</button>
      </article>;
    })}
  </>;
}

function DecorPlanner({ paletteType, setPaletteType, eraser, setEraser }: {
  paletteType: DecorationType;
  setPaletteType: (type: DecorationType) => void;
  eraser: boolean;
  setEraser: (on: boolean) => void;
}) {
  const space = useGameStore(s => s.sectSpace);
  const funds = useGameStore(s => s.spiritStones);
  const active = decorationById(paletteType);
  const count = decorationsOf(space).length;
  return <>
    <b>点缀山门</b>
    <p>装饰只占 1/9 小格：同一块地可以「中间铺路、两侧栽树」，也能沿神道成排摆石灯与石碑。已有建筑占地或道路的小格不能摆；拆除不返还灵石。</p>
    <div className="sect-decor-palette" role="group" aria-label="选择装饰">
      {DECORATION_DEFS.map(d => {
        const on = !eraser && paletteType === d.id;
        return <button key={d.id} type="button" className={on ? 'is-active' : ''} aria-pressed={on}
          onClick={() => { setPaletteType(d.id); setEraser(false); }}>
          <span>{d.name}</span><small>{d.cost} 灵石</small>
        </button>;
      })}
      <button type="button" className={`sect-decor-erase${eraser ? ' is-active' : ''}`} aria-pressed={eraser}
        onClick={() => setEraser(!eraser)}>
        <span>拆除</span><small>点装饰即拆</small>
      </button>
    </div>
    <article>
      <b>{eraser ? '拆除模式' : `${active?.name ?? '装饰'} · ${active?.cost ?? 0} 灵石`} · 库存 {Math.floor(funds)} 灵石</b>
      <p>{eraser ? '在图上点已摆好的装饰即可拆除（不返还灵石）。' : active?.description}</p>
      <p>全宗已点缀 {count} 件 · 在图上点小格即可摆放，可连续点选。</p>
    </article>
  </>;
}

function FacilityPlacer({ plots, selected, select, complete, blueprintId, change }: PlanProps & { blueprintId: string; change: (id: string) => void }) {
  const space = useGameStore(s => s.sectSpace);
  const buildings = useGameStore(s => s.buildings);
  const funds = useGameStore(s => s.spiritStones);
  const place = useGameStore(s => s.placeSectFacility);
  const sectLevel = useGameStore(s => s.sectLevel);
  const reputation = useGameStore(s => s.reputation);
  const blueprint = blueprintById(blueprintId) ?? FACILITY_BLUEPRINTS[0];
  const config = BUILDING_CONFIGS[blueprint.id as BuildingType];
  const cost = config.buildCost?.spiritStones ?? 0;
  const uniqueBuilt = (id: string) => isUniqueFacility(id, buildings);
  const locked = (id: string) => buildRequirementReason(BUILDING_CONFIGS[id as BuildingType].unlockRequirement, { sectLevel, reputation, buildings });
  const reason = uniqueBuilt(blueprint.id) ? '全宗仅可建造一座，已建成' : locked(blueprint.id) || (funds < cost ? `还差 ${Math.ceil(cost - funds)} 灵石` : '');
  const preview = previewPlacement(space, blueprint.id, selected);
  const options = useMemo(() => recommendPlots({ ...space, plots }, blueprint.id, 3), [space, plots, blueprint.id]);
  // 推荐为空时区分"地形不符"与"真的没空地"，别让玩家以为地图满了。
  const missingTags = blueprint.requiredTags.filter(tag => !plots.some(p => p.tags.includes(tag)));
  const regionBonus = space.regions.find(r => r.id === plots[0]?.regionId)?.efficiencyBonus ?? 0;
  const emptyHint = missingTags.length
    ? `本区地形不符（需 ${spaceTagText(missingTags)}），请切换区域选址`
    : '本区无符合条件的连片空地，可切换区域、调整道路或拆除装饰';
  return <>
    <select aria-label="选择设施" value={blueprintId} onChange={e => change(e.target.value)}>
      {FACILITY_BLUEPRINTS.map(b => <option key={b.id} value={b.id}>{categories[b.category]} · {b.name}{uniqueBuilt(b.id) ? '（已建）' : locked(b.id) ? '（未解锁）' : ''}</option>)}
    </select>
    <p>{config.description}</p>
    <article className="sect-map-recommendations">
      <b>本区推荐位置</b>
      {!options.length && <p>{emptyHint}</p>}
      {options.map((ids, i) => <button type="button" className="sect-line" key={ids.join('|')} onClick={() => select(ids)}>
        <span>方案 {i + 1}</span><span>{plots.filter(p => ids.includes(p.id)).map(coord).join('　')}</span>
      </button>)}
    </article>
    <article>
      <b>建造 {cost} 灵石 · 库存 {Math.floor(funds)}</b>
      <p>每月维护 {preview.maintenance} 灵石 · {preview.housing ? `可住 ${preview.housing} 人` : `岗位 ${preview.laborSlots} 个`}</p>
      {blueprint.outputNote && <p>基础月产 · {blueprint.outputNote}{regionBonus > 0 ? `（落位本区再 +${regionBonus}%）` : ''}</p>}
      <p>需 {spaceTagText(blueprint.requiredTags) || '任意地形'} · 已选 {selected.length} / {blueprint.plotCount} 格</p>
      <p className={reason || !preview.ok ? 'sect-warning' : ''} role="status">{reason || (!selected.length ? '点击地图空地，或采用下方推荐位置' : preview.reason)}</p>
      <div className="sect-actions">
        <button type="button" className="primary" disabled={!preview.ok || !!reason} onClick={() => {
          const result = place({ facilityId: newId(`facility:${blueprint.id}`), blueprintId: blueprint.id, plotIds: selected });
          if (result.ok) select([]);
          complete(result.ok ? `${blueprint.name}已落成` : result.reason);
        }}>确认建造</button>
        <button type="button" onClick={() => select([])}>清空选择</button>
      </div>
    </article>
    {!reason && !options.length && <p>{emptyHint}</p>}
  </>;
}

/**
 * 首页宗门沙盘：只读总览。
 * 保留与「领地」相同的 3D 沙盘与区域切换，点建筑弹出详情卡（等级、运转、通路、维护、月产），
 * 建造 / 铺路 / 装饰 / 拆改全部收进「领地」，首页不再重复一套管理面板。
 */
export function SectHomeMap() {
  const space = useGameStore(s => s.sectSpace);
  const disciples = useGameStore(s => s.disciples);
  const buildings = useGameStore(s => s.buildings);
  const fallenDisciples = useGameStore(s => s.fallenDisciples);
  const activeEffects = useGameStore(s => s.activeEffects);
  const factionState = useGameStore(s => s.factionState);
  const politicalState = useGameStore(s => s.politicalState);
  const [regionId, setRegionId] = useState(space.regions[0]?.id ?? 'valley');
  const [selected, setSelected] = useState<string[]>([]);
  const region = space.regions.find(r => r.id === regionId);
  const plots = useMemo(() => space.plots.filter(p => p.regionId === regionId), [space.plots, regionId]);
  const working = disciples.filter(d => d.assignedBuilding || d.managingBuilding).length;
  const spirits = useMemo<SpiritProjection[]>(() => {
    const hall = buildings.find(b => b.type === 'enshrinement_hall');
    if (!hall || hall.status !== 'active') return [];
    const bonus = getEnshrinementBonus(fallenDisciples, hall.level, hall.status === 'active');
    return bonus.activeSpirits.map(f => ({ id: f.id, name: f.name, tier: getSpiritMeritTier(f.contribution) }));
  }, [buildings, fallenDisciples]);
  const neighborRegions = useMemo(() => space.regions
    .filter(r => r.id !== regionId)
    .map(r => {
      const regionPlotIds = new Set(space.plots.filter(p => p.regionId === r.id).map(p => p.id));
      const list = space.placements
        .filter(p => p.plotIds.some(id => regionPlotIds.has(id)))
        .map(p => blueprintById(p.blueprintId)?.name ?? p.blueprintId);
      return { regionName: r.name, buildings: list };
    })
    .filter(r => r.buildings.length > 0), [space, regionId]);
  const connected = space.placements.filter(p => p.blueprintId === 'mountain_gate' || facilityTransportMultiplier(space, p.facilityId) === 1).length;
  const focus = plots.find(p => p.id === selected[0]);
  const facility = focus?.occupiedBy ? space.placements.find(p => p.facilityId === focus.occupiedBy) : undefined;
  const building = facility ? buildings.find(b => b.id === facility.facilityId) : undefined;
  const blueprint = facility ? blueprintById(facility.blueprintId) : undefined;
  const config = facility ? BUILDING_CONFIGS[facility.blueprintId as BuildingType] : undefined;
  const focusDecor = focus ? decorationsOnPlot(space, focus.id) : [];
  const crew = building ? disciples.filter(d => building.assignedDisciples.includes(d.id)) : [];
  const homeModifiers = calculateIntegratedModifiers({
    space, buildings, factionState,
    policies: politicalState?.governancePolicies,
    population: disciples.filter(d => d.status !== 'mortal').length,
  });
  const outputMul = building && building.status === 'active'
    ? buildingOutputMultiplier(building, { activeEffects, space, integratedModifiers: homeModifiers })
    : 1;
  const output = building && building.status === 'active'
    ? Object.entries(scaleBuildingOutput(calculateBuildingOutput(building, crew), outputMul))
      .filter(([k, v]) => resources[k] && v)
      .map(([k, v]) => `${resources[k]} +${v}`).join('、')
    : '';
  const focusRegionBonus = facility ? facilityRegionEfficiencyBonus(space, facility.facilityId) : 0;
  const inspect = (id: string) => {
    if (parseRoadCell(id)) return;
    const plot = plots.find(p => p.id === id);
    if (!plot) return;
    playClick();
    if (plot.occupiedBy) {
      const placement = space.placements.find(p => p.facilityId === plot.occupiedBy);
      setSelected(placement?.plotIds ?? [plot.id]);
    } else {
      setSelected(prev => prev[0] === plot.id ? [] : [plot.id]);
    }
  };
  // 交给「领地」地图接力：定位到同一区域并选中对应地块，玩家落地即可继续建造或规划。
  const goTerritory = (plotIds: string[]) => {
    playClick();
    const ui = useUIStore.getState();
    ui.setMapFocus({ regionId, plotIds });
    ui.requestView({ panel: 'territory', tab: 'space' });
  };
  const transportOk = facility ? facilityTransportMultiplier(space, facility.facilityId) === 1 : false;
  return <div className="sect-map-workspace is-home">
    <section className="settlement-view" aria-label="宗门聚落地图">
      <div className="settlement-toolbar">
        <div><h2>{region?.name}</h2><small>{spaceTagText(region?.tags ?? [])}</small></div>
        <div className="settlement-toolbar-actions">
          <select aria-label="选择区域" value={regionId} onChange={e => { setRegionId(e.target.value); setSelected([]); }}>
            {space.regions.map(r => <option key={r.id} value={r.id} disabled={r.locked}>{r.name}{r.locked ? '（未开垦）' : ''}</option>)}
          </select>
        </div>
      </div>
      <div className="settlement-canvas">
        <Suspense fallback={<p>正在展开山景…</p>}>
          <SectThreeScene plots={plots} placements={space.placements} roads={space.roads} decorations={space.decorations} discipleCount={disciples.length} workingCount={working}
            spirits={spirits} selected={selected} entrances={[]} planning={false} neighborRegions={neighborRegions} onSelectPlot={inspect} />
        </Suspense>
        {focus && <section className="sect-home-card" role="status" aria-label="建筑详情">
          <button type="button" className="sect-home-card-close" aria-label="关闭详情" onClick={() => { playClick(); setSelected([]); }}>×</button>
          <span className="sect-home-card-kicker">{coord(focus)} · {region?.name}</span>
          {facility && blueprint && config ? <>
            <h3>{blueprint.name}<em>{facility.level} 级</em></h3>
            <div className="sect-home-card-tags">
              <span className={facility.operational ? 'is-ok' : 'is-off'}>{facility.operational ? '运转中' : '已停用'}</span>
              <span className={transportOk ? 'is-ok' : 'is-warn'}>{transportOk ? '已通路 · 运输 100%' : '未通路 · 运输 50%'}</span>
              {focusRegionBonus > 0 && <span className="is-ok">区域产出 +{focusRegionBonus}%</span>}
            </div>
            <p className="sect-home-card-desc">{config.description}</p>
            <dl className="sect-home-card-facts">
              {blueprint.housing > 0
                ? <div><dt>居所</dt><dd>可住 {(building ? buildingCapacity(building) : undefined) ?? blueprint.housing} 人</dd></div>
                : <div><dt>岗位</dt><dd>在岗 {crew.length}/{(building ? buildingCapacity(building) : undefined) ?? blueprint.laborSlots}</dd></div>}
              <div><dt>维护</dt><dd>{building ? calculateBuildingMaintenance(building) : blueprint.maintenance} 灵石/月</dd></div>
              {output && <div><dt>月产</dt><dd>{output}</dd></div>}
              {focusDecor.length > 0 && <div><dt>点缀</dt><dd>{focusDecor.map(d => decorationById(d.type)?.name ?? d.type).join('、')}</dd></div>}
            </dl>
            <div className="sect-home-card-actions">
              <button type="button" className="primary" onClick={() => goTerritory(facility.plotIds)}>前往领地管理</button>
              <button type="button" onClick={() => { playClick(); const ui = useUIStore.getState(); ui.setSelectedBuildingId(facility.facilityId); ui.requestView({ panel: 'territory', tab: 'buildings' }); }}>建筑详情</button>
            </div>
          </> : <>
            <h3>{focus.roadId ? '石板路' : '空地'}</h3>
            {focusDecor.length > 0 && <p className="sect-home-card-desc">点缀：{focusDecor.map(d => decorationById(d.type)?.name ?? d.type).join('、')}</p>}
            <p className="sect-home-card-desc">
              {focus.roadId ? '已接入宗门路网的石板路，弟子沿路往来各院。' : `可规划的空地（${spaceTagText(focus.tags)}），建造设施、铺路与点缀都在「领地」里进行。`}
            </p>
            <div className="sect-home-card-actions">
              <button type="button" className="primary" onClick={() => goTerritory(focus.roadId ? [] : [focus.id])}>前往领地规划</button>
            </div>
          </>}
        </section>}
      </div>
      <div className="settlement-footer">
        <span>门下 {disciples.length} 人 · 在岗 {working} 人 · 路网已通 {connected}/{space.placements.length} 座{spirits.length > 0 && ` · 祠中英灵 ${spirits.length} 位`}</span>
        <span>点击建筑查看详情 · 拖动旋转 · 滚轮缩放</span>
      </div>
    </section>
  </div>;
}

export function SectMapPanel({ embedded = false }: { embedded?: boolean }) {
  const space = useGameStore(s => s.sectSpace);
  const disciples = useGameStore(s => s.disciples);
  const buildings = useGameStore(s => s.buildings);
  const fallenDisciples = useGameStore(s => s.fallenDisciples);
  const [regionId, setRegionId] = useState(space.regions[0]?.id ?? 'valley');
  const [view, setView] = useState<View>('map');
  const [selected, setSelected] = useState<string[]>([]);
  const [message, setMessage] = useState('');
  const sectLevel = useGameStore(s => s.sectLevel);
  const reputation = useGameStore(s => s.reputation);
  const [blueprintId, setBlueprint] = useState(() => defaultBlueprintFor(space, buildings, space.regions[0]?.id ?? 'valley', sectLevel, reputation));
  const [decorType, setDecorType] = useState<DecorationType>('spirit_pine');
  const [decorEraser, setDecorEraser] = useState(false);
  // 从首页地图点「前往领地」过来时，接力定位区域与选中地块（消费后清空，避免下次打开仍被拉回）。
  const mapFocus = useUIStore(s => s.mapFocus);
  const setMapFocus = useUIStore(s => s.setMapFocus);
  React.useEffect(() => {
    if (!mapFocus) return;
    setRegionId(mapFocus.regionId);
    setView('map');
    setMessage('');
    setSelected(mapFocus.plotIds);
    setMapFocus(null);
  }, [mapFocus, setMapFocus]);
  const placeDecor = useGameStore(s => s.placeSectDecoration);
  const removeDecor = useGameStore(s => s.removeSectDecoration);
  const region = space.regions.find(r => r.id === regionId);
  const plots = useMemo(() => space.plots.filter(p => p.regionId === regionId), [space.plots, regionId]);
  const entrances = useMemo(() => transportEntrances(space, regionId), [space, regionId]);
  const working = disciples.filter(d => d.assignedBuilding || d.managingBuilding).length;
  const spirits = useMemo<SpiritProjection[]>(() => {
    const hall = buildings.find(b => b.type === 'enshrinement_hall');
    if (!hall || hall.status !== 'active') return [];
    const bonus = getEnshrinementBonus(fallenDisciples, hall.level, hall.status === 'active');
    return bonus.activeSpirits.map(f => ({ id: f.id, name: f.name, tier: getSpiritMeritTier(f.contribution) }));
  }, [buildings, fallenDisciples]);
  const focus = plots.find(p => p.id === selected[0]);
  const facility = focus?.occupiedBy ? space.placements.find(p => p.facilityId === focus.occupiedBy) : undefined;
  const focusDecor = focus ? decorationsOnPlot(space, focus.id) : [];
  // 可建造的空地：没建筑、没铺路、也没有装饰占着
  const focusVacant = !!focus && !focus.occupiedBy && !focus.roadId && !focusDecor.length;
  // 邻区建筑摘要：3D 场景一次只画当前区域，别区的建筑不在画面内，
  // 若不提示，玩家会以为建筑凭空消失（实测开局 9 座有 1 座在北岭看不到）。
  const neighborRegions = useMemo(() => space.regions
    .filter(r => r.id !== regionId)
    .map(r => {
      const regionPlotIds = new Set(space.plots.filter(p => p.regionId === r.id).map(p => p.id));
      const buildings = space.placements
        .filter(p => p.plotIds.some(id => regionPlotIds.has(id)))
        .map(p => blueprintById(p.blueprintId)?.name ?? p.blueprintId);
      return { regionName: r.name, buildings };
    })
    .filter(r => r.buildings.length > 0), [space, regionId]);
  const planning = view === 'place' || view === 'roads';
  const select = (ids: string[]) => { playClick(); setMessage(''); setSelected(ids); };
  const mode = (next: View, ids: string[] = []) => { setView(next); select(ids); };
  const inspect = (plot: SectPlot) => {
    setRegionId(plot.regionId);
    mode('map', space.placements.find(p => p.facilityId === plot.occupiedBy)?.plotIds ?? [plot.id]);
  };
  const pick = (id: string) => {
    // 道路 / 装饰选址：选中的是 3×3 细分小格，一个地块里可以只铺其中几小格、或只摆一两件装饰
    const cell = parseRoadCell(id);
    if (cell) {
      if (view === 'decor') {
        const existing = decorationAtCell(space, id);
        if (decorEraser) {
          if (!existing) { setMessage('此处没有可拆的装饰'); return; }
          setMessage(removeDecor(existing.id).reason);
          return;
        }
        const result = placeDecor({ type: decorType, cellId: id });
        if (result.ok) setSelected([id]);
        setMessage(result.reason);
        return;
      }
      if (view !== 'roads') return;
      if (space.roads.some(road => road.plotIds.includes(id))) { setMessage('此处已有道路'); return; }
      const host = plots.find(p => p.x === Math.floor(cell.sx / ROAD_SUBDIV) && p.y === Math.floor(cell.sy / ROAD_SUBDIV));
      if (host?.occupiedBy) { setMessage('此处已有建筑'); return; }
      select(selected.includes(id) ? selected.filter(item => item !== id) : [...selected, id]);
      return;
    }
    const plot = plots.find(p => p.id === id);
    if (!plot) return;
    // 地块图（二维降级视图）只给出整块地 id：道路/装饰按 3×3 小格操作，不能把地块 id 塞进小格选区。
    if (view === 'roads') { setMessage('道路按 3×3 小格铺设，请切回山景点选小格'); return; }
    if (view === 'decor') {
      if (decorEraser) { setMessage('拆除装饰请在三维地图上点已摆的装饰'); return; }
      const seed = roadPlanningSeed(space, plot.id);
      if (!seed) { setMessage(plot.occupiedBy ? '不能摆在建筑占地上' : plot.roadId ? '此处已有道路' : '这块地没有空余小格了'); return; }
      const result = placeDecor({ type: decorType, cellId: seed });
      if (result.ok) setSelected([seed]);
      setMessage(result.reason);
      return;
    }
    if (!planning) return inspect(plot);
    if (plot.occupiedBy || plot.roadId) { setMessage(plot.roadId ? '此处已有道路' : '此处已有建筑'); return; }
    if (view === 'place' && decorationsOnPlot(space, plot.id).length) { setMessage('此处已有装饰，先拆除再建造'); return; }
    const limit = blueprintById(blueprintId)?.plotCount ?? 1;
    if (selected.includes(id)) {
      select(selected.filter(item => item !== id));
      return;
    }
    const next = [...selected, id];
    if (next.length > limit) { select(next.slice(-limit)); return; }
    if (next.length > 1 && view === 'place') {
      const added = plots.find(item => item.id === id)!;
      const adjacent = next.some(otherId => {
        const other = plots.find(item => item.id === otherId);
        return other && other.id !== id && Math.abs(other.x - added.x) + Math.abs(other.y - added.y) === 1;
      });
      if (!adjacent) { setMessage('多格设施需逐块选择共边相邻的空地'); return; }
    }
    select(next);
  };
  const plan = { plots, selected, select, complete: setMessage };
  const openBuild = (id?: string) => {
    // 有装饰的整块地不能再建楼：双击/详情入口先拦住并给出原因，避免选址后只看到一句泛泛的"已被占用"。
    if (id && decorationsOnPlot(space, id).length) { setMessage('此处已有装饰，先拆除再建造'); return; }
    mode('place', id ? [id] : []);
  };
  // 切到「建造 / 道路」时顺手预选当前焦点地块：建造选整块地，道路只选 1 个合法小格（不能塞地块 id）。
  const seedForView = (key: View): string[] => {
    if (planning || !focus) return [];
    if (key === 'place') return focusVacant ? [focus.id] : [];
    if (key === 'roads') {
      const seed = roadPlanningSeed(space, focus.id);
      return seed ? [seed] : [];
    }
    return [];
  };
  // 可开垦区域：登记在空间里但尚未开垦（无地块）。
  const lockedRegions = space.regions.filter(r => r.locked);
  const unlockRegion = useGameStore(s => s.unlockSectRegion);
  const funds = useGameStore(s => s.spiritStones);
  return <div className={`sect-map-workspace${embedded ? ' is-embedded' : ''}`} onKeyDown={e => {
    if (e.key === 'Escape' && planning) { e.stopPropagation(); mode('map'); }
  }}>
    <section className="settlement-view" aria-label="宗门聚落地图">
      <div className="settlement-toolbar">
        <div><h2>{region?.name}</h2><small>{spaceTagText(region?.tags ?? [])}</small></div>
        <div className="settlement-toolbar-actions">
          <select aria-label="选择区域" value={regionId} onChange={e => {
            const next = e.target.value;
            setRegionId(next);
            select([]);
            // 换区后原先选中的设施可能未解锁或地形不符（如灵矿只在北岭），自动换成该区可建的第一种。
            if (view === 'place' && !blueprintUsableInRegion(space, buildings, next, blueprintId, sectLevel, reputation)) {
              setBlueprint(defaultBlueprintFor(space, buildings, next, sectLevel, reputation));
            }
          }}>
            {space.regions.map(r => <option key={r.id} value={r.id} disabled={r.locked}>{r.name}{r.locked ? '（未开垦）' : ''}</option>)}
          </select>
          <button type="button" className="settlement-build-button" onClick={() => openBuild(focusVacant ? focus.id : undefined)}>建造设施</button>
        </div>
      </div>
      <div className="settlement-canvas">
        <Suspense fallback={<p>正在展开山景…</p>}>
          <SectThreeScene plots={plots} placements={space.placements} roads={space.roads} decorations={space.decorations} discipleCount={disciples.length} workingCount={working}
            spirits={spirits} selected={selected} entrances={view === 'roads' ? entrances : []} planning={planning} roadPlanning={view === 'roads'} decorPlanning={view === 'decor'}
            neighborRegions={neighborRegions} onSelectPlot={pick} onBuild={planning || view === 'decor' ? undefined : openBuild} />
        </Suspense>
      </div>
      <div className="settlement-footer">
        <span>门下 {disciples.length} 人 · 在岗 {working} 人{spirits.length > 0 && ` · 祠中英灵 ${spirits.length} 位`}</span>
        <span>{planning ? `${views[view]}选址 · 已选 ${selected.length} 格`
          : view === 'decor' ? `${decorEraser ? '拆除装饰' : `${decorationById(decorType)?.name ?? '装饰'}点缀`} · 点小格${decorEraser ? '拆除' : '摆放'}`
          : '拖动旋转 · 滚轮缩放 · 双击空地建造'}</span>
      </div>
    </section>
    <aside className="settlement-management">
      <div className="settlement-mode-tabs" aria-label="领地管理">
        {(Object.keys(views) as View[]).map(key => <button key={key} type="button" aria-pressed={view === key} className={view === key ? 'is-active' : ''}
          onClick={() => {
            if (key === 'place' && !blueprintUsableInRegion(space, buildings, regionId, blueprintId, sectLevel, reputation)) {
              setBlueprint(defaultBlueprintFor(space, buildings, regionId, sectLevel, reputation));
            }
            mode(key, seedForView(key));
          }}>{views[key]}</button>)}
      </div>
      <div className="settlement-management-body" key={`${regionId}-${view}`}>
        {message && <p className="sect-feedback" role="status">{message}</p>}
        {view === 'map' && focus && <section className="sect-focus" role="status">
          <b>{coord(focus)} · {facility ? blueprintById(facility.blueprintId)?.name : focus.roadId ? '已铺道路' : focusDecor.length ? '空地 · 有装饰' : '空地'}</b>
          {focusDecor.length > 0 && <p>点缀：{focusDecor.map(d => decorationById(d.type)?.name ?? d.type).join('、')}</p>}
          {facility && <>
            <p>{BUILDING_CONFIGS[facility.blueprintId as BuildingType]?.description}</p>
            {(() => {
              const regionBonus = facilityRegionEfficiencyBonus(space, facility.facilityId);
              return <p>{facility.level} 级 · {facility.operational ? '运转中' : '已停用'} · 运输 {facilityTransportMultiplier(space, facility.facilityId) * 100}%{regionBonus > 0 ? ` · 区域产出 +${regionBonus}%` : ''}</p>;
            })()}
            <div className="sect-actions">
              <button type="button" onClick={() => { const ui = useUIStore.getState(); ui.setSelectedBuildingId(facility.facilityId); ui.requestView({ panel: 'territory', tab: 'buildings' }); }}>查看设施</button>
              <button type="button" onClick={() => useGameStore.getState().toggleSectFacility(facility.facilityId)}>{facility.operational ? '停用' : '启用'}</button>
              {facility.blueprintId !== 'mountain_gate' && <button type="button" onClick={() => {
                if (!confirm(`拆除${blueprintById(facility.blueprintId)?.name}？建筑将同步销毁，建造成本不返还。`)) return;
                useGameStore.getState().removeSectFacility(facility.facilityId);
                select([]);
              }}>拆除</button>}
            </div>
          </>}
          {focusVacant && <button type="button" onClick={() => openBuild(focus.id)}>在这里建造</button>}
          {!focus.occupiedBy && <button type="button" onClick={() => { const seed = roadPlanningSeed(space, focus.id); mode('roads', seed ? [seed] : []); }}>规划道路</button>}
          {!focus.occupiedBy && <button type="button" onClick={() => mode('decor', [])}>布置装饰</button>}
        </section>}
        {view === 'map' && <SectMap inspect={inspect} />}
        {view === 'map' && lockedRegions.length > 0 && <section className="sect-unlock-panel">
          <b>开垦新区域</b>
          <p>宗门声名渐盛，可开垦新的山头扩建宗门。</p>
          {lockedRegions.map(r => {
            const req = r.unlockRequirement;
            if (!req) return null;
            const levelOk = SectLevelOrder.indexOf(sectLevel) >= SectLevelOrder.indexOf(req.sectLevel);
            const repOk = reputation >= req.reputation;
            const fundOk = funds >= req.cost;
            const ready = levelOk && repOk && fundOk;
            const reason = !levelOk ? `需宗门晋升至「${SectLevelNames[req.sectLevel]}」`
              : !repOk ? `声望不足（需 ${req.reputation}，现有 ${Math.floor(reputation)}）`
              : !fundOk ? `灵石不足（需 ${req.cost}，现有 ${Math.floor(funds)}）`
              : `开垦后可获 ${REGION_GRID.cols * REGION_GRID.rows} 格新地（${spaceTagText(r.tags)}）`;
            return <article key={r.id} className="sect-unlock-item">
              <div><b>{r.name}</b> <span>{spaceTagText(r.tags)} · 产出 +{r.efficiencyBonus}%</span></div>
              <p className={ready ? '' : 'sect-warning'} role="status">{reason}</p>
              <button type="button" className="primary" disabled={!ready}
                onClick={() => { const res = unlockRegion(r.id); setMessage(res.ok ? res.reason : res.reason); }}>
                花费 {req.cost} 灵石开垦
              </button>
            </article>;
          })}
        </section>}
        {view === 'place' && <FacilityPlacer {...plan} blueprintId={blueprintId} change={id => { setBlueprint(id); select(selected.slice(0, blueprintById(id)?.plotCount ?? 1)); }} />}
        {view === 'roads' && <RoadPlanner {...plan} entrances={entrances} />}
        {view === 'decor' && <DecorPlanner paletteType={decorType} setPaletteType={setDecorType} eraser={decorEraser} setEraser={setDecorEraser} />}
        {view === 'production' && <BuildingOutput />}
      </div>
    </aside>
  </div>;
}
