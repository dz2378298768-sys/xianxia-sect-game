import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useGameStore } from '@/store/gameStore';
import { useUIStore } from '@/store/uiStore';
import { playClick } from '@/utils/sound';
import { BUILDING_CONFIGS } from '@/data/buildings';
import { SECT_DISTRICTS, districtOfBuilding, type SectDistrict, type SectDistrictId } from '@/domain/sectDistricts';
import { getBuildEligibility } from '@/domain/buildEligibility';
import { SectLevelNames, type SectLevel } from '@/types/game';
import { anchorOf, SECT_BASE_MAP_SRC } from './sectBaseMapLayout';
import { EMPTY_PLOT_SRC, buildingSpriteTier, resolveBuildingSpriteSrc, SECT_BUILDING_SLOTS } from './sectBuildingSlots';
import { auraOf } from './sectAura';
import type { Building, BuildingType } from '@/types/building';

/**
 * 宗门 2D 活宗卷地图（阶段 12 立绘 + 阶段 13 气象）：
 *
 * 分层（由下到上，全部绝对定位叠在画框里）：
 *   ① 底图（/maps/sect-base.webp，空镜山水）
 *   ② 虚位层（已解锁未建 → 淡墨空台基 + 名牌，可点建造）
 *   ③ 立绘层（24 座立绘，位置来自 sectBuildingSlots 画位表，纵深 zIndex 由 top 自动推导）
 *     ①–③ 统一裹在 .sect-hearth-scene 里，吃同一个 saturate（气象饱和度）
 *   ④ 接气层（脚下薄雾，压住建筑脚）
 *   ⑤ 光色层（四时调色 + 气象暖金 / 紫气）
 *   ⑥ 灯火与天象（脚下暖光池 / 峰顶灵光 / 片区旗幡 / 飞鸟）——随 auraOf(sectLevel) 开关
 *   ⑦ 片区印 + 气象牌
 *
 * 边界：建筑在玩法层没有坐标（契约 10 画位属美术）；立绘/虚位的建造、启停、拆除
 * 全部走 store 唯一入口，按钮可用性与判定共用 getBuildEligibility。
 */

const SEASON_BY_MONTH = (month: number): { id: 'spring' | 'summer' | 'autumn' | 'winter'; label: string } => {
  if (month >= 2 && month <= 4) return { id: 'spring', label: '春' };
  if (month >= 5 && month <= 7) return { id: 'summer', label: '夏' };
  if (month >= 8 && month <= 10) return { id: 'autumn', label: '秋' };
  return { id: 'winter', label: '冬' };
};

const DISTRICT_GLYPH: Record<SectDistrictId, string> = {
  gate: '门',
  scholar: '文',
  craft: '器',
  nature: '灵',
  living: '居',
};

/** 24 座建筑按片区顺序铺平（画面按 top 自动排序，顺序无关）。 */
const ALL_BUILDING_TYPES: BuildingType[] = SECT_DISTRICTS.flatMap(d => d.buildings);

interface MapSelectHandlers {
  selected: SectDistrictId | null;
  picked: BuildingType | null;
  onSelect: (id: SectDistrictId) => void;
  onPick: (type: BuildingType) => void;
}

/** 画位 → 绝对定位样式：left/top 是地基底线中点，width 是图块宽度；z 由 top 自动推（南压北）。 */
function slotBox(type: BuildingType, raised = false): React.CSSProperties {
  const slot = SECT_BUILDING_SLOTS[type];
  return {
    left: `${slot.left}%`,
    top: `${slot.top}%`,
    width: `${slot.width}%`,
    zIndex: raised ? 999 : Math.round(slot.top),
  };
}

const BirdGlyph: React.FC = () => (
  <svg viewBox="0 0 26 10" aria-hidden="true">
    <path d="M1 6 Q6.5 1 13 6 Q19.5 1 25 6" fill="none" stroke="rgba(42,52,48,0.78)" strokeWidth="1.5" strokeLinecap="round" />
  </svg>
);

const FlagGlyph: React.FC = () => (
  <svg viewBox="0 0 14 22" aria-hidden="true">
    <line x1="1.2" y1="1" x2="1.2" y2="21" stroke="rgba(60,40,20,0.85)" strokeWidth="1.4" strokeLinecap="round" />
    <path d="M1.8 2 L12.5 5.4 L1.8 9.2 Z" fill="#c24a36" stroke="rgba(255,220,170,0.55)" strokeWidth="0.6" />
  </svg>
);

/** ①–⑦ 整幅活宗卷画布（首页与领地共用）。 */
const SectHearthCanvas: React.FC<MapSelectHandlers & { interactive: boolean }> = ({
  interactive, selected, picked, onSelect, onPick,
}) => {
  const buildings = useGameStore(s => s.buildings);
  const month = useGameStore(s => s.month);
  const sectLevel = useGameStore(s => s.sectLevel);
  const reputation = useGameStore(s => s.reputation);
  const spiritStones = useGameStore(s => s.spiritStones);
  const season = SEASON_BY_MONTH(month);
  const aura = auraOf(sectLevel);

  const byType = useMemo(() => {
    const m = new Map<string, Building>();
    for (const b of buildings) {
      if (!m.has(b.type)) m.set(b.type, b);
    }
    return m;
  }, [buildings]);

  const eligibilityCtx = { sectLevel, reputation, buildings, spiritStones };
  /** 已解锁但未建 → 虚位台基（未解锁的不画，避免一屏工地） */
  const ghostTypes = ALL_BUILDING_TYPES.filter(
    t => !byType.has(t) && getBuildEligibility(t, eligibilityCtx).unlocked,
  );
  const builtTypes = ALL_BUILDING_TYPES.filter(t => byType.has(t));

  // —— 新建动效：本次渲染新出现的建筑播 1.3s「落地生根」 ——
  const prevBuilt = useRef<Set<string> | null>(null);
  const [newTypes, setNewTypes] = useState<Set<string>>(new Set());
  const builtKey = builtTypes.join('|');
  useEffect(() => {
    const cur = new Set(builtKey ? builtKey.split('|') : []);
    const prev = prevBuilt.current;
    prevBuilt.current = cur;
    if (!prev) return;
    const added = [...cur].filter(t => !prev.has(t));
    if (added.length === 0) return;
    setNewTypes(new Set(added));
    const timer = setTimeout(() => setNewTypes(new Set()), 1300);
    return () => clearTimeout(timer);
  }, [builtKey]);

  // —— 跨档换相：立绘档位跃升（如山门 Lv3→Lv4 换 T2）时播 0.95s「焕然一新」，只改样式不落库 ——
  const tierMapNow = useMemo(() => {
    const m = new Map<string, number>();
    for (const t of builtTypes) {
      m.set(t, buildingSpriteTier(BUILDING_CONFIGS[t].maxLevel, byType.get(t)!.level));
    }
    return m;
  }, [builtTypes, byType]);
  const prevTiers = useRef<Map<string, number> | null>(null);
  const [tierUpTypes, setTierUpTypes] = useState<Set<string>>(new Set());
  const tierKey = builtTypes.map(t => `${t}:${tierMapNow.get(t) ?? 1}`).join('|');
  useEffect(() => {
    const next = new Map<string, number>();
    for (const seg of tierKey ? tierKey.split('|') : []) {
      const [k, v] = seg.split(':');
      next.set(k, Number(v));
    }
    const prev = prevTiers.current;
    prevTiers.current = next;
    if (!prev) return;
    const risen = [...next.entries()].filter(([k, v]) => v > (prev.get(k) ?? v)).map(([k]) => k);
    if (risen.length === 0) return;
    setTierUpTypes(new Set(risen));
    const timer = setTimeout(() => setTierUpTypes(new Set()), 950);
    return () => clearTimeout(timer);
  }, [tierKey]);

  // —— 晋阶换气：宗门等级变化时整幅画闪一层暖光（2.6s），不落库 ——
  const prevLevel = useRef<SectLevel | null>(null);
  const [rising, setRising] = useState(false);
  useEffect(() => {
    const prev = prevLevel.current;
    prevLevel.current = sectLevel;
    if (!prev || prev === sectLevel) return;
    setRising(true);
    const timer = setTimeout(() => setRising(false), 2600);
    return () => clearTimeout(timer);
  }, [sectLevel]);

  const frameVars = {
    '--aura-lamp': aura.lamps,
    '--aura-mist': aura.mist,
    '--aura-warm': aura.warm,
    '--aura-sat': aura.sat,
  } as React.CSSProperties;

  return (
    <div
      className={`sect-hearth-frame is-${season.id} ${interactive ? 'is-interactive' : 'is-landing'}${rising ? ' is-aura-rising' : ''}`}
      style={frameVars}
      data-aura={sectLevel}
    >
      {/* ① 底图 ② 虚位 ③ 立绘（同一 layer 组，共吃一个 saturate） */}
      <div className="sect-hearth-scene">
        <img className="sect-hearth-base" src={SECT_BASE_MAP_SRC} alt="宗门山水底图" draggable={false} />

        {ghostTypes.length > 0 && (
          <div className="sect-slot-layer is-ghost">
            {ghostTypes.map(type => {
              const config = BUILDING_CONFIGS[type];
              return (
                <button
                  key={type}
                  type="button"
                  className={`sect-slot is-ghost ${picked === type ? 'is-picked' : ''}`}
                  style={slotBox(type, picked === type)}
                  aria-label={`${config.name}（待建），点击查看造价与解锁要求`}
                  onClick={() => { playClick(); onPick(type); }}
                >
                  <img className="sect-slot-art" src={EMPTY_PLOT_SRC} alt="" loading="lazy" decoding="async" draggable={false} />
                  <span className="sect-slot-tag is-wait">{config.name}</span>
                </button>
              );
            })}
          </div>
        )}

        <div className="sect-slot-layer is-built">
          {builtTypes.map(type => {
            const building = byType.get(type)!;
            const config = BUILDING_CONFIGS[type];
            if (!config) return null;
            const closed = building.status === 'closed';
            const isNew = newTypes.has(type);
            const isTierUp = tierUpTypes.has(type);
            const sameTypeCount = buildings.filter(b => b.type === type).length;
            return (
              <button
                key={type}
                type="button"
                className={`sect-slot is-built ${closed ? 'is-closed' : ''} ${picked === type ? 'is-picked' : ''} ${isNew ? 'is-new' : ''} ${isTierUp ? 'is-tier-up' : ''}`}
                style={slotBox(type, picked === type)}
                aria-label={`${config.name}，${building.level} 级，${closed ? '已停用' : '运转中'}，点击查看`}
                onClick={() => { playClick(); onPick(type); }}
              >
                <img className="sect-slot-art" src={resolveBuildingSpriteSrc(type, building.level, config.maxLevel)} alt="" loading="lazy" decoding="async" draggable={false} />
                <span className="sect-slot-tag">
                  <span className="font-display">{config.name}</span>
                  <em>Lv{building.level}{sameTypeCount > 1 ? ` ×${sameTypeCount}` : ''}{closed ? ' · 停用' : ''}</em>
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* ④ 接气层：脚下薄雾，压住建筑脚 */}
      <div className="sect-hearth-mist" aria-hidden="true" />
      {/* ⑤ 光色层：四时调色（盖在立绘之上，让立绘与底图吃同一层光） */}
      <div className="sect-hearth-tint" aria-hidden="true" />
      {/* ⑤ 气象暖金 / 紫气 */}
      <div className="sect-hearth-warm" aria-hidden="true" />
      {aura.purple && <div className="sect-hearth-purple" aria-hidden="true" />}

      {/* ⑥ 灯火：每座运转中的建筑脚下暖光池（强度随宗门等级） */}
      <div className="sect-lamp-layer" aria-hidden="true">
        {builtTypes.map(type => {
          const b = byType.get(type)!;
          if (b.status === 'closed') return null;
          const slot = SECT_BUILDING_SLOTS[type];
          return (
            <span
              key={type}
              className="sect-lamp-pool"
              style={{ left: `${slot.left}%`, top: `${slot.top}%`, width: `${slot.width * 1.15}%` }}
            />
          );
        })}
      </div>
      {/* ⑥ 灵脉灵光（一方霸主起） */}
      {aura.glow && <div className="sect-hearth-glow" aria-hidden="true" />}
      {/* ⑥ 片区旗幡（声名鹊起起） */}
      {aura.flags && (
        <div className="sect-flag-layer" aria-hidden="true">
          {SECT_DISTRICTS.map(d => {
            const a = anchorOf(d.id);
            return <span key={d.id} className="sect-flag" style={{ left: `${a.left}%`, top: `${a.top - 5.4}%` }}><FlagGlyph /></span>;
          })}
        </div>
      )}
      {/* ⑥ 飞鸟（声名鹊起起） */}
      {aura.birds && (
        <div className="sect-bird-layer" aria-hidden="true">
          <span className="sect-bird is-a"><BirdGlyph /></span>
          <span className="sect-bird is-b"><BirdGlyph /></span>
          <span className="sect-bird is-c"><BirdGlyph /></span>
        </div>
      )}
      {/* 晋阶换气：一次性暖光铺开 */}
      {rising && <div className="sect-hearth-rise" aria-hidden="true" />}

      {/* ⑦ 片区印（改小退居次位） */}
      {SECT_DISTRICTS.map(district => {
        const a = anchorOf(district.id);
        const built = district.buildings.filter(t => byType.has(t)).length;
        const active = interactive && selected === district.id && picked === null;
        return (
          <button
            key={district.id}
            type="button"
            className={`sect-district-seal ${active ? 'is-active' : ''} ${built === district.buildings.length ? 'is-complete' : ''}`}
            style={{ left: `${a.left}%`, top: `${a.top}%` }}
            aria-pressed={interactive ? active : undefined}
            aria-label={`${district.name}，已建 ${built}/${district.buildings.length} 座，点击展开片区清单`}
            onClick={() => { playClick(); onSelect(district.id); }}
          >
            <span className="seal-glyph font-display" aria-hidden="true">{DISTRICT_GLYPH[district.id]}</span>
            <span className="seal-name font-display">{district.name}</span>
            <span className="seal-count">{built}/{district.buildings.length}</span>
          </button>
        );
      })}
      <div className="sect-hearth-aura" aria-hidden="true">{SectLevelNames[sectLevel]}</div>
      <div className="sect-hearth-season" aria-hidden="true">{season.label}</div>
    </div>
  );
};

/** 单座建筑在片区清单/点选卡里的一行：已建显示等级与操作，未建显示门槛/造价与建造按钮。 */
const BuildingRow: React.FC<{
  type: BuildingType;
  building: Building | undefined;
  highlight?: boolean;
  onHint: (text: string) => void;
}> = ({ type, building, highlight = false, onHint }) => {
  const [confirmDemolish, setConfirmDemolish] = useState(false);
  const constructBuilding = useGameStore(s => s.constructBuilding);
  const toggleBuilding = useGameStore(s => s.toggleBuilding);
  const demolishBuilding = useGameStore(s => s.demolishBuilding);
  const sectLevel = useGameStore(s => s.sectLevel);
  const reputation = useGameStore(s => s.reputation);
  const spiritStones = useGameStore(s => s.spiritStones);
  const buildings = useGameStore(s => s.buildings);
  const { setSelectedBuildingId, requestView } = useUIStore();
  const config = BUILDING_CONFIGS[type];
  if (!config) return null;

  const eligibility = getBuildEligibility(type, { sectLevel, reputation, buildings, spiritStones });

  const handleBuild = () => {
    playClick();
    const result = constructBuilding({ blueprintId: type });
    onHint(result.reason);
  };

  return (
    <div className={`sect-building-row ${building ? 'is-built' : ''} ${building?.status === 'closed' ? 'is-closed' : ''} ${highlight ? 'is-highlight' : ''}`}>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <span className={`sect-building-dot ${building ? (building.status === 'closed' ? 'is-closed' : 'is-active') : 'is-empty'}`} aria-hidden="true" />
          <span className="font-display text-[13px] text-[var(--gold-100)] truncate">{config.name}</span>
          {building && <span className="text-[10px] text-[var(--gold-300)] shrink-0">{building.level} 级 · {building.status === 'closed' ? '已停用' : '运转中'}</span>}
        </div>
        {building ? (
          <div className="text-[10.5px] text-[var(--ink-300)]/80 leading-snug mt-0.5 line-clamp-1">{config.description}</div>
        ) : (
          <div className={`text-[10.5px] leading-snug mt-0.5 ${eligibility.ok ? 'text-[var(--ink-300)]/80' : 'text-amber-300/75'}`}>
            {eligibility.ok ? `造价 ${eligibility.cost} 灵石` : eligibility.reason}
          </div>
        )}
      </div>
      <div className="flex items-center gap-1 shrink-0">
        {building ? (
          <>
            <button
              type="button"
              className="sect-mini-btn"
              onClick={() => { playClick(); setSelectedBuildingId(building.id); requestView({ panel: 'territory', tab: 'buildings' }); }}
            >详情</button>
            <button
              type="button"
              className="sect-mini-btn"
              onClick={() => { playClick(); toggleBuilding(building.id); }}
            >{building.status === 'closed' ? '启用' : '停用'}</button>
            {building.type !== 'mountain_gate' && (
              confirmDemolish ? (
                <button
                  type="button"
                  className="sect-mini-btn is-danger"
                  onClick={() => { playClick(); demolishBuilding(building.id); setConfirmDemolish(false); onHint(`${config.name}已拆除`); }}
                >确认拆</button>
              ) : (
                <button
                  type="button"
                  className="sect-mini-btn"
                  onClick={() => { playClick(); setConfirmDemolish(true); }}
                >拆除</button>
              )
            )}
          </>
        ) : (
          <button
            type="button"
            className="sect-mini-btn is-gold"
            disabled={!eligibility.ok}
            title={eligibility.ok ? `花费 ${eligibility.cost} 灵石建造${config.name}` : eligibility.reason}
            onClick={handleBuild}
          >建造{eligibility.ok ? `·${eligibility.cost}` : ''}</button>
        )}
      </div>
    </div>
  );
};

/** 片区清单：标题 + 气质短句 + 该区建筑逐行。 */
const DistrictDetail: React.FC<{ district: SectDistrict; onHint: (text: string) => void }> = ({ district, onHint }) => {
  const buildings = useGameStore(s => s.buildings);
  const built = district.buildings.filter(type => buildings.some(b => b.type === type)).length;
  return (
    <section className="sect-district-detail" aria-label={`${district.name}片区`}>
      <header className="flex items-baseline gap-2 mb-1.5">
        <span className="font-display text-[15px] text-[var(--gold-100)]">{district.name}</span>
        <span className="text-[10.5px] text-[var(--gold-300)]">已建 {built}/{district.buildings.length}</span>
        <span className="text-[10.5px] text-[var(--ink-300)]/75 ml-auto truncate hidden sm:inline">{district.motto}</span>
      </header>
      <div className="space-y-1">
        {district.buildings.map(type => (
          <BuildingRow
            key={type}
            type={type}
            building={buildings.find(b => b.type === type)}
            onHint={onHint}
          />
        ))}
      </div>
    </section>
  );
};

/** 点选卡：点地图上的立绘/虚位后，只展开这一座建筑的卡片。 */
const BuildingFocusCard: React.FC<{
  type: BuildingType;
  onHint: (text: string) => void;
  onBackToDistrict: () => void;
}> = ({ type, onHint, onBackToDistrict }) => {
  const buildings = useGameStore(s => s.buildings);
  const district = districtOfBuilding(type);
  const config = BUILDING_CONFIGS[type];
  return (
    <section className="sect-district-detail is-focus" aria-label={`${config?.name ?? ''}建筑卡`}>
      <header className="flex items-baseline gap-2 mb-1.5">
        <span className="font-display text-[15px] text-[var(--gold-100)]">{config?.name}</span>
        <span className="text-[10.5px] text-[var(--gold-300)]">{district?.name}</span>
        <button type="button" className="sect-mini-btn ml-auto" onClick={() => { playClick(); onBackToDistrict(); }}>本区全部</button>
      </header>
      <BuildingRow type={type} building={buildings.find(b => b.type === type)} highlight onHint={onHint} />
    </section>
  );
};

/** 领地 → 宗门地图：可交互活宗卷 + 点选建筑卡 / 片区清单。 */
export const SectMapPanel: React.FC<{ embedded?: boolean }> = ({ embedded = false }) => {
  const [selected, setSelected] = useState<SectDistrictId | null>(null);
  const [picked, setPicked] = useState<BuildingType | null>(null);
  const [hint, setHint] = useState<string | null>(null);
  const year = useGameStore(s => s.year);
  const month = useGameStore(s => s.month);
  const sectName = useGameStore(s => s.sectName);
  const season = SEASON_BY_MONTH(month);
  const district = useMemo(() => SECT_DISTRICTS.find(d => d.id === selected) ?? null, [selected]);

  const handlePick = (type: BuildingType) => {
    setPicked(prev => (prev === type ? null : type));
    const d = districtOfBuilding(type);
    if (d) setSelected(d.id);
    setHint(null);
  };
  const handleSelect = (id: SectDistrictId) => {
    setPicked(null);
    setSelected(prev => (prev === id ? null : id));
    setHint(null);
  };

  return (
    <div className={`sect-hearth ${embedded ? 'is-embedded' : ''}`}>
      <div className="sect-hearth-header">
        <span className="font-display text-[13px] text-[var(--gold-100)]">{sectName} · 山门长卷</span>
        <span className="text-[10.5px] text-[var(--ink-300)]/75">{year} 年 {month} 月 · {season.label}景</span>
      </div>
      <SectHearthCanvas
        interactive
        selected={selected}
        picked={picked}
        onSelect={handleSelect}
        onPick={handlePick}
      />
      {hint && <div className="sect-hearth-hint" role="status">{hint}</div>}
      {picked ? (
        <BuildingFocusCard
          type={picked}
          onHint={setHint}
          onBackToDistrict={() => setPicked(null)}
        />
      ) : district ? (
        <DistrictDetail district={district} onHint={setHint} />
      ) : (
        <p className="sect-hearth-empty">点画上的建筑或淡墨台基：查看、建造、启停或拆除；点片区印展开该区全部建筑。</p>
      )}
    </div>
  );
};

/**
 * D8 双沙盘归一：非桌面视口首页与抽屉背景共用的纯活宗卷画框（无标题/底部说明，不占文档流）。
 * 外层容器用 CSS 容器查询算 16:9 cover 画框尺寸，保持 .sect-hearth-frame 严格 16:9，底图与立绘永不错位。
 */
export const SectHomeStage: React.FC<{ portrait?: boolean }> = ({ portrait = false }) => {
  const { requestView } = useUIStore();
  const jump = () => requestView({ panel: 'territory', tab: 'space' });
  return (
    <div className={`sect-home-stage ${portrait ? 'is-portrait' : ''}`}>
      <div className="sect-home-stage-fit">
        <div className="sect-hearth is-home is-stage">
          <SectHearthCanvas
            interactive={false}
            selected={null}
            picked={null}
            onSelect={jump}
            onPick={jump}
          />
        </div>
      </div>
    </div>
  );
};

/** 主界面首页的宗门一览：静帧活宗卷 + 点击进入领地地图。 */
export const SectHomeMap: React.FC = () => {
  const { requestView } = useUIStore();
  const sectName = useGameStore(s => s.sectName);
  const year = useGameStore(s => s.year);
  const month = useGameStore(s => s.month);
  const season = SEASON_BY_MONTH(month);
  const jump = () => requestView({ panel: 'territory', tab: 'space' });
  return (
    <div className="sect-hearth is-home">
      <div className="sect-hearth-header">
        <span className="font-display text-[13px] text-[var(--gold-100)]">{sectName} · 山水长卷</span>
        <span className="text-[10.5px] text-[var(--ink-300)]/75">{year} 年 {month} 月 · {season.label}景</span>
      </div>
      <SectHearthCanvas
        interactive={false}
        selected={null}
        picked={null}
        onSelect={jump}
        onPick={jump}
      />
      <p className="sect-hearth-empty">点画上的建筑或片区印，进入「领地 → 宗门地图」查看与建造。</p>
    </div>
  );
};

export default SectMapPanel;
