import React, { useMemo, useState } from 'react';
import { useGameStore } from '@/store/gameStore';
import { useUIStore } from '@/store/uiStore';
import { playClick } from '@/utils/sound';
import { BUILDING_CONFIGS } from '@/data/buildings';
import { SECT_DISTRICTS, type SectDistrict, type SectDistrictId } from '@/domain/sectDistricts';
import { getBuildEligibility } from '@/domain/buildEligibility';
import { anchorOf, SECT_BASE_MAP_SRC } from './sectBaseMapLayout';
import type { Building, BuildingType } from '@/types/building';

/**
 * 宗门 2D 长卷地图（阶段 11）：AI 底图 + 活气调色 + 五枚片区印。
 *
 * 设计边界：
 * - 底图只是固定的山水空镜（public/maps/sect-base.webp），不承载任何建筑落位；
 * - 建筑不再有坐标/地块/道路/装饰：按职责归入五片区，点开片区印展开该区建筑清单；
 * - 活气层只做四时调色 + 轻量山岚漂移（纯 CSS，尊重 prefers-reduced-motion）；
 * - 建造/启停/拆除全部走 store 的唯一入口（constructBuilding / toggleBuilding / demolishBuilding），
 *   按钮可用性与 store 判定共用 getBuildEligibility。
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

interface MapSelectHandlers {
  interactive: boolean;
  selected: SectDistrictId | null;
  onSelect: (id: SectDistrictId) => void;
}

/** 底图 + 四季调色 + 片区印（首页与领地共用）。 */
const SectHearthCanvas: React.FC<MapSelectHandlers> = ({ interactive, selected, onSelect }) => {
  const buildings = useGameStore(s => s.buildings);
  const month = useGameStore(s => s.month);
  const season = SEASON_BY_MONTH(month);
  const countOf = (district: SectDistrict) =>
    district.buildings.filter(type => buildings.some(b => b.type === type)).length;

  return (
    <div className={`sect-hearth-frame is-${season.id} ${interactive ? 'is-interactive' : 'is-landing'}`}>
      <img className="sect-hearth-base" src={SECT_BASE_MAP_SRC} alt="宗门山水底图" draggable={false} />
      <div className="sect-hearth-tint" aria-hidden="true" />
      <div className="sect-hearth-mist" aria-hidden="true" />
      {SECT_DISTRICTS.map(district => {
        const anchor = anchorOf(district.id);
        const built = countOf(district);
        const active = interactive && selected === district.id;
        return (
          <button
            key={district.id}
            type="button"
            className={`sect-district-seal ${active ? 'is-active' : ''} ${built === district.buildings.length ? 'is-complete' : ''}`}
            style={{ left: `${anchor.left}%`, top: `${anchor.top}%` }}
            aria-pressed={interactive ? active : undefined}
            aria-label={`${district.name}，已建 ${built}/${district.buildings.length} 座`}
            onClick={() => { playClick(); onSelect(district.id); }}
          >
            <span className="seal-glyph font-display" aria-hidden="true">{DISTRICT_GLYPH[district.id]}</span>
            <span className="seal-name font-display">{district.name}</span>
            <span className="seal-count">{built}/{district.buildings.length}</span>
          </button>
        );
      })}
      <div className="sect-hearth-season" aria-hidden="true">{season.label}</div>
    </div>
  );
};

/** 单座建筑在片区清单里的一行：已建显示等级与操作，未建显示门槛/造价与建造按钮。 */
const BuildingRow: React.FC<{
  type: BuildingType;
  building: Building | undefined;
  onHint: (text: string) => void;
}> = ({ type, building, onHint }) => {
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
    <div className={`sect-building-row ${building ? 'is-built' : ''} ${building?.status === 'closed' ? 'is-closed' : ''}`}>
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

/** 领地 → 宗门地图：可交互长卷 + 选中片区清单。 */
export const SectMapPanel: React.FC<{ embedded?: boolean }> = ({ embedded = false }) => {
  const [selected, setSelected] = useState<SectDistrictId | null>(null);
  const [hint, setHint] = useState<string | null>(null);
  const year = useGameStore(s => s.year);
  const month = useGameStore(s => s.month);
  const sectName = useGameStore(s => s.sectName);
  const season = SEASON_BY_MONTH(month);
  const district = useMemo(() => SECT_DISTRICTS.find(d => d.id === selected) ?? null, [selected]);

  return (
    <div className={`sect-hearth ${embedded ? 'is-embedded' : ''}`}>
      <div className="sect-hearth-header">
        <span className="font-display text-[13px] text-[var(--gold-100)]">{sectName} · 山门长卷</span>
        <span className="text-[10.5px] text-[var(--ink-300)]/75">{year} 年 {month} 月 · {season.label}景</span>
      </div>
      <SectHearthCanvas
        interactive
        selected={selected}
        onSelect={id => { setSelected(prev => (prev === id ? null : id)); setHint(null); }}
      />
      {hint && <div className="sect-hearth-hint" role="status">{hint}</div>}
      {district ? (
        <DistrictDetail district={district} onHint={setHint} />
      ) : (
        <p className="sect-hearth-empty">点底图上的片区印，展开该区建筑：查看、建造、启停或拆除。</p>
      )}
    </div>
  );
};

/** 主界面首页的宗门一览：静帧长卷 + 点击片区直达领地地图。 */
export const SectHomeMap: React.FC = () => {
  const { requestView } = useUIStore();
  const sectName = useGameStore(s => s.sectName);
  const year = useGameStore(s => s.year);
  const month = useGameStore(s => s.month);
  const season = SEASON_BY_MONTH(month);
  return (
    <div className="sect-hearth is-home">
      <div className="sect-hearth-header">
        <span className="font-display text-[13px] text-[var(--gold-100)]">{sectName} · 山水长卷</span>
        <span className="text-[10.5px] text-[var(--ink-300)]/75">{year} 年 {month} 月 · {season.label}景</span>
      </div>
      <SectHearthCanvas
        interactive={false}
        selected={null}
        onSelect={() => { requestView({ panel: 'territory', tab: 'space' }); }}
      />
      <p className="sect-hearth-empty">点片区印进入「领地 → 宗门地图」，展开该区建筑。</p>
    </div>
  );
};

export default SectMapPanel;
