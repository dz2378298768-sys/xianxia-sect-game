import React, { useRef, useState, useEffect, useCallback } from 'react';
import { BuildingTypeNames } from '@/types/building';
import { BUILDING_IMAGE_MAP } from '@/data/buildingImages';
import { assetUrl } from '@/utils/assetUrl';
import { useDevice } from '@/hooks/useDevice';

// 建筑在山脉上的位置（百分比坐标）+ 缩放 + 分层
const BUILDING_POSITIONS: Record<string, { x: number; y: number; scale?: number; layer?: 1 | 2 | 3 }> = {
  // 顶层（最高峰）
  skyscraper_tower: { x: 50, y: 22, scale: 1.1, layer: 1 },
  // 中上层（核心建筑）
  cave_mansion: { x: 80, y: 34, scale: 0.85, layer: 2 },
  secret_library: { x: 74, y: 42, scale: 0.95, layer: 2 },
  array_hall: { x: 50, y: 44, scale: 0.9, layer: 2 },
  // 中层（主殿）
  lecture_hall: { x: 33, y: 48, scale: 0.95, layer: 2 },
  pill_hall: { x: 20, y: 50, scale: 0.85, layer: 2 },
  talisman_hall: { x: 87, y: 50, scale: 0.85, layer: 2 },
  forge_hall: { x: 13, y: 56, scale: 0.8, layer: 3 },
  mountain_gate: { x: 50, y: 56, scale: 1.15, layer: 2 },
  servant_hall: { x: 67, y: 56, scale: 0.9, layer: 3 },
  spirit_beast_garden: { x: 90, y: 62, scale: 0.85, layer: 3 },
  enshrinement_hall: { x: 27, y: 60, scale: 0.8, layer: 3 },
  // 前层（居所群）
  outer_residence: { x: 41, y: 68, scale: 0.8, layer: 3 },
  inner_residence: { x: 60, y: 68, scale: 0.8, layer: 3 },
  core_residence: { x: 73, y: 64, scale: 0.85, layer: 3 },
};

// 灵气光点（中景飘动）。规范 4.2 背景降噪：16 → 7，让山门建筑成为焦点。
const SPIRIT_PARTICLES = Array.from({ length: 7 }, (_, i) => {
  const seed = i * 7919 + 104729;
  const rand = (n: number) => ((seed * (n + 1)) % 10000) / 10000;
  return {
    x: rand(1) * 100,
    y: 35 + rand(2) * 50,
    size: 2 + rand(3) * 3,
    delay: rand(4) * 8,
    duration: 6 + rand(5) * 6,
  };
});

// 顶部少量星辰（叠加在全景图上方）。规范 4.2 背景降噪：30 → 12。
const STARS = Array.from({ length: 12 }, (_, i) => {
  const seed = i * 9301 + 49297;
  const rand = (n: number) => ((seed * (n + 1)) % 10000) / 10000;
  return {
    x: rand(1) * 100,
    y: rand(2) * 30,
    size: 0.8 + rand(3) * 1.6,
    delay: rand(4) * 5,
    duration: 2.5 + rand(5) * 3,
    opacity: 0.3 + rand(6) * 0.5,
  };
});

/** 全景图原始宽高比（2560×1440），用于竖屏下按高度换算滚动宽度 */
const PANORAMA_RATIO = 2560 / 1440;

interface Props {
  buildings: { id: string; type: string; name?: string; level: number; status: string }[];
  onBuildingClick: (id: string) => void;
}

/**
 * 宗门山景。
 *
 * 横屏（PC / 平板）：铺满整个内容区，全景图按 cover 居中，建筑坐标即画面坐标。
 * 竖屏（手机）：视窗只占顶部约 30%，全景图按视窗高度换算宽度后可横向拖动，
 *               玩家左右滑动巡视全部 17 座建筑，下方留给要务与操作。
 *
 * 两种形态共用同一套 BUILDING_POSITIONS 百分比坐标，切换方向不改布局数据。
 */
export const MountainScene: React.FC<Props> = ({ buildings, onBuildingClick }) => {
  const { isPortrait } = useDevice();
  const viewportRef = useRef<HTMLDivElement>(null);
  const [panoramaWidth, setPanoramaWidth] = useState<number | null>(null);
  const [offsetX, setOffsetX] = useState(0);
  const dragRef = useRef<{ startX: number; startOffset: number; moved: boolean } | null>(null);

  // 竖屏：全景图宽度按视窗宽度换算（而非高度），保证建筑图标有足够间距，
  // 超出视窗的部分靠横向拖动查看。
  useEffect(() => {
    if (!isPortrait) {
      setPanoramaWidth(null);
      setOffsetX(0);
      return;
    }
    const el = viewportRef.current;
    if (!el) return;
    const measure = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      if (w <= 0 || h <= 0) return;
      // 全景宽度至少为视窗宽的 2.2 倍，让 17 座建筑在竖屏下有合理间距
      const byWidth = w * 2.2;
      // 同时保证高度方向不出现空白：宽度不能小于 高度 × 宽高比
      const minByHeight = h * PANORAMA_RATIO;
      setPanoramaWidth(Math.round(Math.max(byWidth, minByHeight)));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [isPortrait]);

  // 拖动范围限制在 [视窗宽 - 全景宽, 0]，初始居中
  const clampOffset = useCallback((next: number) => {
    const el = viewportRef.current;
    if (!el || panoramaWidth === null) return 0;
    const min = Math.min(0, el.clientWidth - panoramaWidth);
    return Math.max(min, Math.min(0, next));
  }, [panoramaWidth]);

  useEffect(() => {
    if (panoramaWidth === null) return;
    const el = viewportRef.current;
    if (!el) return;
    setOffsetX(clampOffset((el.clientWidth - panoramaWidth) / 2));
  }, [panoramaWidth, clampOffset]);

  const onPointerDown = (e: React.PointerEvent) => {
    if (!isPortrait || panoramaWidth === null) return;
    dragRef.current = { startX: e.clientX, startOffset: offsetX, moved: false };
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const drag = dragRef.current;
    if (!drag) return;
    const delta = e.clientX - drag.startX;
    if (Math.abs(delta) > 4) drag.moved = true;
    if (drag.moved) setOffsetX(clampOffset(drag.startOffset + delta));
  };

  const onPointerUp = () => {
    // 拖动过就不触发建筑点击，避免滑动时误触
    const drag = dragRef.current;
    dragRef.current = null;
    return drag?.moved ?? false;
  };

  const handleBuildingClick = (id: string) => {
    if (dragRef.current?.moved) return;
    onBuildingClick(id);
  };

  const sceneStyle: React.CSSProperties = panoramaWidth !== null
    ? { width: `${panoramaWidth}px`, transform: `translateX(${offsetX}px)` }
    : {};

  return (
    <div
      ref={viewportRef}
      className={`mountain-viewport ${isPortrait ? 'mountain-viewport-portrait' : 'mountain-viewport-landscape'}`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
    >
      <div className="mountain-scene-inner" style={sceneStyle}>
        {/* ===== 全景背景图（核心视觉锚点） ===== */}
        <div
          className="absolute inset-0 sect-panorama-bg"
          style={{ backgroundImage: `url(${assetUrl('/scenes/sect-panorama.jpg')})` }}
        />
        {/* 顶部渐变压暗，让星辰和 UI 更清晰 */}
        <div className="absolute inset-0 panorama-vignette" />

        {/* ===== 叠加星辰（增强夜空感） ===== */}
        {STARS.map((s, i) => (
          <div
            key={`star-${i}`}
            className="star-twinkle"
            style={{
              left: `${s.x}%`,
              top: `${s.y}%`,
              width: `${s.size}px`,
              height: `${s.size}px`,
              opacity: s.opacity,
              animationDelay: `${s.delay}s`,
              animationDuration: `${s.duration}s`,
            }}
          />
        ))}

        {/* ===== 灵气粒子层 ===== */}
        {SPIRIT_PARTICLES.map((p, i) => (
          <div
            key={`spirit-${i}`}
            className="spirit-particle"
            style={{
              left: `${p.x}%`,
              top: `${p.y}%`,
              width: `${p.size}px`,
              height: `${p.size}px`,
              animationDelay: `${p.delay}s`,
              animationDuration: `${p.duration}s`,
            }}
          />
        ))}

        {/* ===== 流星 ===== */}
        <div className="shooting-star" style={{ animationDelay: '4s' }} />

        {/* ===== 建筑节点层（使用生成的建筑图片） ===== */}
        {buildings.map(b => {
          const pos = BUILDING_POSITIONS[b.type] || { x: 50, y: 50, scale: 1, layer: 2 };
          const img = BUILDING_IMAGE_MAP[b.type];
          const scale = pos.scale || 1;
          const isActive = b.status === 'active';
          const layerClass = `building-layer-${pos.layer || 2}`;

          return (
            <div
              key={b.id}
              className={`building-node building-img-node ${isActive ? 'building-active' : ''} ${layerClass}`}
              style={{
                left: `${pos.x}%`,
                top: `${pos.y}%`,
                transform: `translate(-50%, -100%) scale(${scale})`,
              }}
              onClick={() => handleBuildingClick(b.id)}
            >
              <div className="building-pedestal" />
              <div className="building-glow" />
              <div className="building-img-wrap">
                {img ? (
                  <img src={img} alt={BuildingTypeNames[b.type] || b.name || ''} className="building-img" draggable={false} />
                ) : (
                  <div className="building-img-fallback">{BuildingTypeNames[b.type]?.[0] || '建'}</div>
                )}
              </div>
              <div className="building-label">{BuildingTypeNames[b.type] || b.name}</div>
              <div className="building-level">{b.level} 级</div>
            </div>
          );
        })}

        {/* ===== 前景：地面雾气 ===== */}
        <div className="foreground-mist" />
      </div>

      {/* 竖屏拖动提示：首次滑动后淡出，不挡操作 */}
      {isPortrait && panoramaWidth !== null && (
        <div className="mountain-pan-hint" aria-hidden="true">
          <span className="mountain-pan-arrow">‹</span>
          <span>左右滑动巡视宗门</span>
          <span className="mountain-pan-arrow">›</span>
        </div>
      )}
    </div>
  );
};
