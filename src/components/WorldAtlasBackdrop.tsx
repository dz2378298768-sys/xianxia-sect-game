import React from 'react';
import { ATLAS_HEIGHT, ATLAS_WIDTH, atlasPoint } from './worldAtlasLayout';

/**
 * 云外九州 · 手绘山河图（1000×430 虚拟画布）
 *
 * 借鉴《觅长生》大地图的构图：整片大陆用不同色相的彩墨区分地貌
 * （青绿山岭、金色田垄、墨绿妖林、赭红古原、碧蓝东海），
 * 山、水、林、田、阵都锚定在 worldAtlasLayout 的地名坐标上。
 * 地名本身不画在这里，而由 RegionPanel 用插图 + 题字叠在地貌之上。
 */

const H = atlasPoint('home');
const O = atlasPoint('outer');
const V = atlasPoint('vein');
const F = atlasPoint('forest');
const R = atlasPoint('ruins');
const S = atlasPoint('secret');

type Tone = 'far' | 'mid' | 'near' | 'dune';

interface PeakSpec {
  x: number;
  y: number;
  w: number;
  h: number;
  lean?: number;
  tone?: Tone;
  dim?: boolean;
}

const PEAK_FILL: Record<Tone, string> = {
  far: 'url(#wa-mtn-far)',
  mid: 'url(#wa-mtn-mid)',
  near: 'url(#wa-mtn-near)',
  dune: 'url(#wa-dune)',
};

/** 圆润不对称的水墨山峰：左脚缓、右脚陡，峰顶略偏。 */
const peakPath = ({ x, y, w, h, lean = 0 }: PeakSpec) => {
  const topX = x + lean;
  return [
    `M ${(x - w / 2).toFixed(1)} ${y.toFixed(1)}`,
    `C ${(x - w * 0.36).toFixed(1)} ${(y - h * 0.26).toFixed(1)}, ${(x - w * 0.15 + lean * 0.4).toFixed(1)} ${(y - h * 0.72).toFixed(1)}, ${topX.toFixed(1)} ${(y - h).toFixed(1)}`,
    `C ${(x + w * 0.12 + lean * 0.5).toFixed(1)} ${(y - h * 0.62).toFixed(1)}, ${(x + w * 0.33).toFixed(1)} ${(y - h * 0.28).toFixed(1)}, ${(x + w / 2).toFixed(1)} ${y.toFixed(1)}`,
    'Z',
  ].join(' ');
};

/** 山脊高光，从峰顶沿右侧缓坡落下。 */
const ridgePath = ({ x, y, w, h, lean = 0 }: PeakSpec) => {
  const topX = x + lean;
  const topY = y - h;
  return `M ${topX.toFixed(1)} ${(topY + 3).toFixed(1)} C ${(topX - w * 0.08).toFixed(1)} ${(topY + h * 0.34).toFixed(1)}, ${(x + w * 0.02).toFixed(1)} ${(y - h * 0.32).toFixed(1)}, ${(x + w * 0.11).toFixed(1)} ${(y - 3).toFixed(1)}`;
};

const Peak: React.FC<{ s: PeakSpec }> = ({ s }) => (
  <g opacity={s.dim ? 0.72 : 1}>
    <path d={peakPath(s)} fill={PEAK_FILL[s.tone ?? 'mid']} stroke="rgba(34, 60, 50, .34)" strokeWidth="0.9" strokeLinejoin="round" />
    <path d={ridgePath(s)} fill="none" stroke="rgba(248, 244, 228, .42)" strokeWidth="1.2" strokeLinecap="round" />
  </g>
);

/** 松：三层伞盖，水墨“介”字树的简化版。 */
const Pine: React.FC<{ x: number; y: number; s?: number; pale?: boolean }> = ({ x, y, s = 1, pale }) => (
  <g transform={`translate(${x} ${y}) scale(${s})`} opacity={pale ? 0.62 : 1}>
    <path d="M0 0 L0 -6" stroke="#57452f" strokeWidth="1.7" strokeLinecap="round" />
    <path d="M0 -27 L9 -11 Q0 -14 -9 -11 Z" fill={pale ? '#7fa68b' : '#3f7159'} stroke="rgba(26,56,40,.5)" strokeWidth="0.5" />
    <path d="M0 -21 L12 -4 Q0 -7 -12 -4 Z" fill={pale ? '#70a086' : '#33634d'} stroke="rgba(26,56,40,.5)" strokeWidth="0.5" />
    <path d="M0 -28 L0 -26" stroke="#264a3b" strokeWidth="1.2" strokeLinecap="round" />
  </g>
);

/** 阔叶树：蓬松墨团树冠。 */
const Broadleaf: React.FC<{ x: number; y: number; s?: number; pale?: boolean; warm?: boolean }> = ({ x, y, s = 1, pale, warm }) => (
  <g transform={`translate(${x} ${y}) scale(${s})`} opacity={pale ? 0.62 : 1}>
    <path d="M0 0 L0 -9" stroke="#5d4a33" strokeWidth="1.8" strokeLinecap="round" />
    <path
      d="M0 -27 C 8 -29, 13 -21, 10 -15 C 14 -9, 6 -4, 1 -6 C -4 -3, -12 -6, -10 -13 C -15 -20, -8 -29, 0 -27 Z"
      fill={warm ? '#9aa85c' : pale ? '#7fa989' : '#4c8a60'}
      stroke="rgba(32, 62, 44, .42)"
      strokeWidth="0.8"
    />
    <path d="M-3 -22 C 1 -18, 1 -13, -1 -9" stroke="rgba(248, 242, 218, .38)" strokeWidth="1" fill="none" strokeLinecap="round" />
  </g>
);

/** 祥云：卷云头 + 拖尾。 */
const Cloud: React.FC<{ x: number; y: number; s?: number; flip?: boolean }> = ({ x, y, s = 1, flip }) => (
  <g transform={`translate(${x} ${y}) scale(${flip ? -s : s} ${s})`} opacity="0.75">
    <path
      d="M-40 6 Q-48 6 -46 -1 Q-44 -8 -36 -5 Q-36 -15 -25 -15 Q-20 -23 -10 -19 Q-2 -27 8 -21 Q15 -26 22 -19 Q32 -20 34 -11 Q43 -10 41 0 Q46 4 40 6 Z"
      fill="rgba(249, 244, 230, .38)"
    />
    <path
      d="M-40 6 Q-48 6 -46 -1 Q-44 -8 -36 -5 Q-36 -15 -25 -15 Q-20 -23 -10 -19 Q-2 -27 8 -21 Q15 -26 22 -19 Q32 -20 34 -11 Q43 -10 41 0 Q46 4 40 6"
      fill="none"
      stroke="rgba(250, 245, 232, .82)"
      strokeWidth="1.3"
      strokeLinecap="round"
    />
    <path d="M-24 3 Q-18 -3 -11 1 Q-6 -4 1 1 Q8 -4 15 2 Q22 -1 28 3" fill="none" stroke="rgba(250, 245, 232, .7)" strokeWidth="1.3" strokeLinecap="round" />
  </g>
);

/** 飞鸟：两笔“人”字。 */
const Bird: React.FC<{ x: number; y: number; s?: number }> = ({ x, y, s = 1 }) => (
  <path d={`M ${x} ${y} q ${3 * s} ${-3 * s} ${5 * s} 0 q ${2 * s} ${-3 * s} ${5 * s} 0`} fill="none" stroke="#46443a" strokeWidth="1.2" strokeLinecap="round" opacity="0.55" />
);

/** 山麓村舍：粉墙黛瓦的小屋。 */
const Hut: React.FC<{ x: number; y: number; s?: number; roof?: string }> = ({ x, y, s = 1, roof = '#7a5a3e' }) => (
  <g transform={`translate(${x} ${y}) scale(${s})`}>
    <rect x="-7" y="-8" width="14" height="8" fill="#f4e8cd" stroke="#5b4b37" strokeWidth="0.9" />
    <path d="M-11 -8 Q0 -17 11 -8 Z" fill={roof} stroke="#4b3a2a" strokeWidth="0.8" />
    <rect x="-2" y="-5" width="4" height="5" fill="#8a6e50" />
  </g>
);

/** 插地断剑：古战场与残阵的标记。 */
const BrokenSword: React.FC<{ x: number; y: number; s?: number; tilt?: number }> = ({ x, y, s = 1, tilt = -12 }) => (
  <g transform={`translate(${x} ${y}) rotate(${tilt}) scale(${s})`} stroke="#4a382b" strokeLinecap="round" fill="none">
    <path d="M0 3 L0 -24" strokeWidth="2.3" />
    <path d="M-4.5 -22 L4.5 -22" strokeWidth="1.8" />
    <path d="M0 -22 L0 -28" strokeWidth="2" />
    <circle cx="0" cy="-29" r="1.5" fill="#4a382b" stroke="none" />
    <path d="M2 -6 L4 -10" strokeWidth="1.4" />
  </g>
);

/** 浮空仙岛：倒锥山岩托着仙亭，连云气与灵光。 */
const FloatingIsle: React.FC<{ x: number; y: number; s?: number }> = ({ x, y, s = 1 }) => (
  <g transform={`translate(${x} ${y}) scale(${s})`}>
    <ellipse cx="0" cy="24" rx="30" ry="7" fill="rgba(247, 241, 224, .5)" />
    <path d="M-26 0 Q-15 -8 0 -8 Q15 -8 26 0 Q16 12 5 26 Q-2 20 -10 14 Q-19 9 -26 0 Z" fill="url(#wa-isle-rock)" stroke="rgba(74, 66, 48, .5)" strokeWidth="0.9" />
    <path d="M-24 0 Q0 -3 24 0 Q12 4 0 4 Q-12 4 -24 0 Z" fill="#7fa87c" />
    <rect x="-6" y="-9" width="12" height="7" fill="#f4ead1" stroke="#6b5a44" strokeWidth="0.7" />
    <rect x="-1.5" y="-6" width="3" height="4" fill="#8a6e50" />
    <path d="M-10 -9 Q0 -17 10 -9 Z" fill="#8a58a0" stroke="#4d2c5c" strokeWidth="0.6" />
    <path d="M-4 -14 Q0 -19 4 -14 Z" fill="#8a58a0" />
    <g stroke="#e2bd6c" strokeWidth="0.9" opacity="0.85" fill="none" strokeLinecap="round">
      <path d="M-36 5 Q-43 1 -40 -5" />
      <path d="M34 1 Q42 -3 39 -9" />
    </g>
    <g fill="#f0cf78" opacity="0.9">
      <circle cx="-16" cy="-16" r="1.2" />
      <circle cx="17" cy="-18" r="1" />
      <circle cx="2" cy="-23" r="0.9" />
    </g>
  </g>
);

/** 海面小舟。 */
const Boat: React.FC<{ x: number; y: number; s?: number }> = ({ x, y, s = 1 }) => (
  <g transform={`translate(${x} ${y}) scale(${s})`} opacity="0.8">
    <path d="M-11 0 Q0 6 11 0 Z" fill="#6d5541" stroke="#4f3d2d" strokeWidth="0.7" />
    <path d="M0 0 L0 -17" stroke="#456461" strokeWidth="1.1" />
    <path d="M1 -16 Q10 -9 1 -2 Z" fill="#f6efdc" stroke="#456461" strokeWidth="0.7" />
    <path d="M-13 3 Q0 8 13 3" fill="none" stroke="rgba(248,243,228,.7)" strokeWidth="0.9" />
  </g>
);

/** 枯树：古原上的焦黑残木，枝干弯折而非笔直。 */
const DeadTree: React.FC<{ x: number; y: number; s?: number; flip?: boolean }> = ({ x, y, s = 1, flip }) => (
  <g transform={`translate(${x} ${y}) scale(${flip ? -s : s} ${s})`} stroke="#4a352a" strokeWidth="1.6" strokeLinecap="round" fill="none">
    <path d="M0 0 C-1 -6,-2 -10,-1 -15 C-4 -19,-6 -22,-9 -25 M-1 -15 C2 -18,4 -22,5 -28 M-2 -10 C-5 -12,-7 -13,-10 -14 M0 -18 C3 -20,5 -22,3 -26" />
  </g>
);

/* ------------------------------------------------------------------ */
/* 山群数据：以地名锚点为基准的相对偏移，随地名一起移动              */
/* ------------------------------------------------------------------ */

const RIDGE_PEAKS: PeakSpec[] = [
  // 北岭 · 远山
  { x: V.x - 205, y: V.y + 46, w: 64, h: 38, tone: 'far', dim: true },
  { x: V.x - 152, y: V.y + 42, w: 78, h: 50, tone: 'far' },
  { x: V.x - 94, y: V.y + 44, w: 92, h: 66, lean: 6, tone: 'far' },
  { x: V.x - 30, y: V.y + 46, w: 96, h: 62, lean: -5, tone: 'far' },
  { x: V.x + 34, y: V.y + 46, w: 94, h: 70, lean: 5, tone: 'far' },
  { x: V.x + 96, y: V.y + 44, w: 100, h: 64, lean: -4, tone: 'far' },
  { x: V.x + 156, y: V.y + 44, w: 84, h: 52, tone: 'far' },
  { x: V.x + 212, y: V.y + 46, w: 62, h: 36, tone: 'far', dim: true },
  // 北岭 · 中景（中间留出峡谷口）
  { x: V.x - 164, y: V.y + 70, w: 92, h: 74, lean: -6, tone: 'mid' },
  { x: V.x - 98, y: V.y + 70, w: 108, h: 92, lean: 7, tone: 'mid' },
  { x: V.x + 64, y: V.y + 70, w: 112, h: 96, lean: -8, tone: 'mid' },
  { x: V.x + 132, y: V.y + 70, w: 100, h: 76, lean: 5, tone: 'mid' },
  { x: V.x + 194, y: V.y + 70, w: 82, h: 56, lean: -3, tone: 'mid' },
  // 北岭 · 近山
  { x: V.x - 122, y: V.y + 90, w: 86, h: 54, lean: 4, tone: 'near' },
  { x: V.x - 64, y: V.y + 90, w: 80, h: 46, lean: -3, tone: 'near' },
  { x: V.x + 60, y: V.y + 90, w: 84, h: 50, lean: 4, tone: 'near' },
  { x: V.x + 118, y: V.y + 90, w: 82, h: 56, lean: -5, tone: 'near' },
  { x: V.x + 174, y: V.y + 90, w: 68, h: 38, tone: 'near' },
];

const HOME_PEAKS: PeakSpec[] = [
  // 云岫山门 · 背后主峰与左右护山
  { x: H.x - 112, y: H.y + 6, w: 78, h: 56, lean: 5, tone: 'far' },
  { x: H.x - 56, y: H.y + 4, w: 86, h: 76, lean: -6, tone: 'far' },
  { x: H.x + 8, y: H.y + 2, w: 88, h: 104, lean: 6, tone: 'far' },
  { x: H.x + 68, y: H.y + 6, w: 82, h: 62, lean: 4, tone: 'far' },
  { x: H.x + 116, y: H.y + 10, w: 62, h: 44, lean: -3, tone: 'far' },
  { x: H.x - 92, y: H.y + 24, w: 82, h: 60, lean: -4, tone: 'mid' },
  { x: H.x - 34, y: H.y + 24, w: 92, h: 72, lean: 5, tone: 'mid' },
  { x: H.x + 30, y: H.y + 24, w: 78, h: 52, lean: 3, tone: 'mid' },
  { x: H.x + 78, y: H.y + 26, w: 68, h: 44, lean: -3, tone: 'mid' },
  { x: H.x - 74, y: H.y + 46, w: 74, h: 36, lean: 4, tone: 'near' },
  { x: H.x - 18, y: H.y + 46, w: 70, h: 32, tone: 'near' },
  { x: H.x + 40, y: H.y + 46, w: 62, h: 28, tone: 'near' },
];

const RUIN_HILLS: PeakSpec[] = [
  { x: R.x - 52, y: R.y + 42, w: 86, h: 30, lean: -4, tone: 'dune' },
  { x: R.x + 46, y: R.y + 40, w: 74, h: 26, lean: 4, tone: 'dune' },
  { x: R.x - 104, y: R.y + 8, w: 60, h: 22, lean: -4, tone: 'dune' },
  { x: R.x + 104, y: R.y + 2, w: 56, h: 20, lean: 3, tone: 'dune' },
  { x: R.x - 82, y: R.y + 72, w: 70, h: 18, lean: -3, tone: 'dune' },
  { x: R.x + 80, y: R.y + 70, w: 62, h: 16, tone: 'dune' },
];

/** 东溟：东侧不规则海岸线 */
const EAST_COAST = `M 884 0 C 900 30, 876 66, 886 100 C 896 132, 868 164, 878 198 C 886 226, 908 246, 900 278 C 892 308, 866 328, 876 360 C 884 386, 866 410, 870 430`;
const EAST_SEA = `${EAST_COAST} L 1000 430 L 1000 0 Z`;

/** 主河：自北岭峡谷口流出，绕过妖林西缘与南缘，向东南入海。 */
const RIVER = `M ${V.x} ${V.y + 84} C ${V.x + 16} ${V.y + 105}, ${V.x + 32} ${V.y + 121}, ${V.x + 60} ${V.y + 135} C ${V.x + 90} ${V.y + 149}, ${V.x + 86} ${V.y + 179}, ${V.x + 112} ${V.y + 203} C ${V.x + 142} ${V.y + 229}, ${V.x + 170} ${V.y + 253}, ${V.x + 230} ${V.y + 259} C ${V.x + 294} ${V.y + 265}, ${V.x + 360} ${V.y + 261}, ${V.x + 420} ${V.y + 271} C ${V.x + 442} ${V.y + 275}, ${V.x + 458} ${V.y + 277}, ${V.x + 474} ${V.y + 281}`;

/** 山麓小溪：从云岫山门脚下流向宗门周边的田垄。 */
const BROOK = `M ${H.x + 18} ${H.y + 52} C ${H.x + 42} ${H.y + 64}, ${O.x - 74} ${O.y - 10}, ${O.x - 40} ${O.y + 16}`;

/** 觅长生式区域虚线边界：浅色圆点虚线 + 淡墨垫底 */
const BOUNDARIES = [
  // 北岭与沉戟古原之间
  `M 696 24 C 690 66, 712 124, 744 158 C 768 184, 800 196, 828 204`,
  // 万木妖林外围
  `M 520 214 C 536 178, 596 162, 656 166 C 724 170, 792 194, 812 250 C 828 298, 802 348, 746 378 C 696 402, 616 404, 568 378 C 540 360, 528 330, 522 300`,
  // 西部山麓与南部平原之间
  `M 250 268 C 300 274, 346 288, 386 314 C 410 330, 434 356, 448 392`,
];

/* 妖兽森林的树群：以 F 为基准，避开正中图标与下方题字区域 */
const FOREST_BACK: { x: number; y: number; s: number; kind: 'pine' | 'leaf'; warm?: boolean }[] = [
  { x: -124, y: -52, s: 0.72, kind: 'pine' },
  { x: -84, y: -68, s: 0.7, kind: 'leaf' },
  { x: -44, y: -74, s: 0.78, kind: 'pine' },
  { x: 0, y: -82, s: 0.84, kind: 'leaf' },
  { x: 40, y: -78, s: 0.8, kind: 'pine' },
  { x: 88, y: -66, s: 0.75, kind: 'leaf' },
  { x: 120, y: -50, s: 0.72, kind: 'pine' },
  { x: -112, y: -14, s: 0.95, kind: 'pine' },
  { x: -76, y: -34, s: 0.95, kind: 'leaf' },
  { x: -38, y: -42, s: 1, kind: 'pine' },
  { x: 0, y: -46, s: 1.04, kind: 'leaf', warm: true },
  { x: 42, y: -42, s: 0.98, kind: 'pine' },
  { x: 80, y: -34, s: 0.96, kind: 'leaf' },
  { x: 112, y: -8, s: 0.94, kind: 'pine' },
  { x: -128, y: 24, s: 0.98, kind: 'leaf' },
  { x: -106, y: 52, s: 1, kind: 'pine' },
  { x: -86, y: 76, s: 0.92, kind: 'leaf' },
  { x: 118, y: 24, s: 0.98, kind: 'pine' },
  { x: 136, y: 54, s: 0.96, kind: 'leaf' },
  { x: 110, y: 82, s: 1.02, kind: 'pine' },
  { x: -66, y: 94, s: 0.88, kind: 'leaf' },
  { x: -30, y: 102, s: 0.94, kind: 'pine' },
  { x: 12, y: 100, s: 0.9, kind: 'leaf' },
  { x: 52, y: 96, s: 0.92, kind: 'pine' },
  { x: 86, y: 104, s: 0.86, kind: 'leaf' },
];

const FOREST_PALE: { x: number; y: number; s: number; kind: 'pine' | 'leaf' }[] = [
  { x: -146, y: -40, s: 0.6, kind: 'pine' },
  { x: 0, y: -110, s: 0.7, kind: 'pine' },
  { x: 60, y: -106, s: 0.66, kind: 'leaf' },
  { x: 146, y: -32, s: 0.62, kind: 'leaf' },
  { x: -138, y: 68, s: 0.58, kind: 'pine' },
  { x: 154, y: 70, s: 0.6, kind: 'leaf' },
];

/** 田间梯垄：一圈套一圈的地块，再压几道弧形犁沟 */
const FieldTerrace: React.FC<{ cx: number; cy: number; rx: number; ry: number }> = ({ cx, cy, rx, ry }) => (
  <g>
    <ellipse cx={cx} cy={cy} rx={rx} ry={ry} fill="rgba(222, 193, 112, .62)" stroke="#b08f4c" strokeWidth="1" />
    <ellipse cx={cx} cy={cy} rx={rx * 0.68} ry={ry * 0.64} fill="rgba(236, 211, 136, .66)" stroke="#b08f4c" strokeWidth="0.8" />
    <ellipse cx={cx} cy={cy} rx={rx * 0.36} ry={ry * 0.32} fill="rgba(196, 190, 104, .55)" stroke="#a08a4c" strokeWidth="0.7" />
    <g fill="none" stroke="#a58a48" strokeWidth="0.8" opacity="0.6" strokeLinecap="round">
      <path d={`M ${(cx - rx * 0.56).toFixed(1)} ${(cy + ry * 0.05).toFixed(1)} q ${(rx * 0.56).toFixed(1)} ${(ry * 0.36).toFixed(1)} ${(rx * 1.12).toFixed(1)} 0`} />
      <path d={`M ${(cx - rx * 0.34).toFixed(1)} ${(cy + ry * 0.42).toFixed(1)} q ${(rx * 0.34).toFixed(1)} ${(ry * 0.28).toFixed(1)} ${(rx * 0.68).toFixed(1)} 0`} />
      <path d={`M ${(cx - rx * 0.28).toFixed(1)} ${(cy - ry * 0.44).toFixed(1)} q ${(rx * 0.28).toFixed(1)} ${(-ry * 0.24).toFixed(1)} ${(rx * 0.56).toFixed(1)} 0`} />
    </g>
  </g>
);

export const WorldAtlasBackdrop: React.FC = () => {
  return (
    <svg
      className="world-atlas-terrain"
      viewBox={`0 0 ${ATLAS_WIDTH} ${ATLAS_HEIGHT}`}
      preserveAspectRatio="none"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        {/* 纸与海 */}
        <linearGradient id="wa-paper" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#f3e9cf" />
          <stop offset="0.55" stopColor="#ecdfc0" />
          <stop offset="1" stopColor="#dfd0ac" />
        </linearGradient>
        <linearGradient id="wa-sea" x1="0" y1="0" x2="1" y2="0.6">
          <stop offset="0" stopColor="#a8d0c6" />
          <stop offset="0.5" stopColor="#7fb5b0" />
          <stop offset="1" stopColor="#5f97a0" />
        </linearGradient>
        <pattern id="wa-waves" width="34" height="34" patternUnits="userSpaceOnUse">
          <g fill="none" stroke="#2f6368" strokeWidth="0.85" opacity="0.32">
            <path d="M0 17 A17 17 0 0 1 34 17" />
            <path d="M9 17 A8 8 0 0 1 25 17" />
            <path d="M-17 34 A17 17 0 0 1 17 34" />
            <path d="M17 34 A17 17 0 0 1 51 34" />
            <path d="M-8 34 A8 8 0 0 1 8 34" />
            <path d="M26 34 A8 8 0 0 1 42 34" />
          </g>
        </pattern>
        <radialGradient id="wa-halo-secret" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="#ffe9a8" stopOpacity="0.65" />
          <stop offset="0.6" stopColor="#f6d27a" stopOpacity="0.25" />
          <stop offset="1" stopColor="#f6d27a" stopOpacity="0" />
        </radialGradient>

        {/* 五片地貌的色彩晕染 */}
        <radialGradient id="wa-tint-ridge">
          <stop offset="0" stopColor="#5fa397" stopOpacity="0.58" />
          <stop offset="0.62" stopColor="#7fb3a4" stopOpacity="0.34" />
          <stop offset="1" stopColor="#8ab8a8" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="wa-tint-home">
          <stop offset="0" stopColor="#6fa47c" stopOpacity="0.56" />
          <stop offset="0.7" stopColor="#8fb68c" stopOpacity="0.3" />
          <stop offset="1" stopColor="#8fb68c" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="wa-tint-farm">
          <stop offset="0" stopColor="#d9b968" stopOpacity="0.66" />
          <stop offset="0.7" stopColor="#d9c07a" stopOpacity="0.34" />
          <stop offset="1" stopColor="#d9c07a" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="wa-tint-forest">
          <stop offset="0" stopColor="#3f8a5c" stopOpacity="0.56" />
          <stop offset="0.62" stopColor="#5f9c6c" stopOpacity="0.34" />
          <stop offset="1" stopColor="#6f9f78" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="wa-tint-ruins">
          <stop offset="0" stopColor="#c46a4d" stopOpacity="0.68" />
          <stop offset="0.6" stopColor="#cf8a5f" stopOpacity="0.4" />
          <stop offset="1" stopColor="#cf8a5f" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="wa-tint-blight">
          <stop offset="0" stopColor="#7a3f52" stopOpacity="0.34" />
          <stop offset="0.7" stopColor="#8a4a56" stopOpacity="0.16" />
          <stop offset="1" stopColor="#8a4a56" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="wa-mist">
          <stop offset="0" stopColor="#fbf6e6" stopOpacity="0.92" />
          <stop offset="0.6" stopColor="#f6f0de" stopOpacity="0.48" />
          <stop offset="1" stopColor="#f5efdd" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="wa-dust">
          <stop offset="0" stopColor="#e7b48f" stopOpacity="0.66" />
          <stop offset="1" stopColor="#e7b48f" stopOpacity="0" />
        </radialGradient>

        {/* 山体渐变（光源统一来自左上） */}
        <linearGradient id="wa-mtn-far" x1="0" y1="0" x2="0.8" y2="1">
          <stop offset="0" stopColor="#bfd6c8" />
          <stop offset="1" stopColor="#82b3a4" />
        </linearGradient>
        <linearGradient id="wa-mtn-mid" x1="0" y1="0" x2="0.8" y2="1">
          <stop offset="0" stopColor="#7fb3a0" />
          <stop offset="1" stopColor="#3d7a6b" />
        </linearGradient>
        <linearGradient id="wa-mtn-near" x1="0" y1="0" x2="0.8" y2="1">
          <stop offset="0" stopColor="#5a9080" />
          <stop offset="1" stopColor="#2b5c50" />
        </linearGradient>
        <linearGradient id="wa-dune" x1="0" y1="0" x2="0.8" y2="1">
          <stop offset="0" stopColor="#d9a678" />
          <stop offset="1" stopColor="#a8624c" />
        </linearGradient>
        <linearGradient id="wa-isle-rock" x1="0" y1="0" x2="0.6" y2="1">
          <stop offset="0" stopColor="#b8aa86" />
          <stop offset="1" stopColor="#6b6250" />
        </linearGradient>

        {/* 纸张颗粒与暗角 */}
        <filter id="wa-grain" x="0" y="0" width="100%" height="100%">
          <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed="11" stitchTiles="stitch" result="noise" />
          <feColorMatrix in="noise" type="matrix" values="0 0 0 0 0.42  0 0 0 0 0.33  0 0 0 0 0.2  0 0 0 0.55 0" />
        </filter>
        <radialGradient id="wa-vignette" cx="0.5" cy="0.46" r="0.75">
          <stop offset="0.58" stopColor="rgba(90, 70, 40, 0)" />
          <stop offset="1" stopColor="rgba(90, 70, 40, 0.22)" />
        </radialGradient>
      </defs>

      {/* 1. 宣纸底 */}
      <rect width={ATLAS_WIDTH} height={ATLAS_HEIGHT} fill="url(#wa-paper)" />

      {/* 2. 五片地貌色晕：山岭青、山门翠、田垄金、妖林墨绿、古原赭红 */}
      <ellipse cx={V.x + 10} cy={V.y + 34} rx="262" ry="116" fill="url(#wa-tint-ridge)" />
      <ellipse cx={H.x - 6} cy={H.y - 22} rx="172" ry="112" fill="url(#wa-tint-home)" />
      <ellipse cx={O.x - 4} cy={O.y + 6} rx="138" ry="66" fill="url(#wa-tint-farm)" />
      <ellipse cx={F.x + 10} cy={F.y + 8} rx="182" ry="118" fill="url(#wa-tint-forest)" />
      <ellipse cx={R.x} cy={R.y + 10} rx="142" ry="98" fill="url(#wa-tint-ruins)" />
      <ellipse cx={R.x - 6} cy={R.y + 6} rx="96" ry="68" fill="url(#wa-tint-blight)" />

      {/* 3. 东溟：海面、青海波、海岸白浪与墨线 */}
      <path d={EAST_SEA} fill="url(#wa-sea)" />
      <path d={EAST_SEA} fill="url(#wa-waves)" />
      <g fill="none" strokeLinecap="round">
        <path d={EAST_COAST} stroke="rgba(246, 242, 226, .82)" strokeWidth="5.5" strokeDasharray="26 10 8 12" />
        <path d={EAST_COAST} stroke="rgba(38, 80, 78, .62)" strokeWidth="1.8" />
      </g>

      {/* 4. 云岫山门群峰 */}
      <g>
        {HOME_PEAKS.map((peak, index) => <Peak key={`home-${index}`} s={peak} />)}
        <ellipse cx={H.x} cy={H.y + 40} rx="120" ry="26" fill="url(#wa-mist)" opacity="0.72" />
        <Broadleaf x={H.x - 108} y={H.y + 40} s={0.76} />
        <Pine x={H.x - 92} y={H.y + 54} s={0.78} />
        <Pine x={H.x + 96} y={H.y + 32} s={0.74} />
        <Broadleaf x={H.x + 108} y={H.y + 46} s={0.7} warm />
      </g>

      {/* 5. 北岭群山（青冥灵脉） */}
      <g>
        {RIDGE_PEAKS.map((peak, index) => <Peak key={`ridge-${index}`} s={peak} />)}
        {/* 峡谷中的灵泉光晕 */}
        <ellipse cx={V.x} cy={V.y + 82} rx="42" ry="14" fill="rgba(160, 232, 224, .5)" />
        <ellipse cx={V.x} cy={V.y + 82} rx="22" ry="7" fill="rgba(220, 250, 245, .65)" />
        <ellipse cx={V.x + 4} cy={V.y + 58} rx="196" ry="24" fill="url(#wa-mist)" opacity="0.58" />
        <ellipse cx={V.x - 110} cy={V.y + 20} rx="76" ry="15" fill="url(#wa-mist)" opacity="0.5" />
      </g>

      {/* 6. 宗门周边：梯田、村舍、乡道、小溪与池塘 */}
      <g>
        {/* 小溪与池塘 */}
        <g fill="none" strokeLinecap="round">
          <path d={BROOK} stroke="rgba(236, 246, 240, .65)" strokeWidth="5" />
          <path d={BROOK} stroke="#86bdb4" strokeWidth="2.4" />
        </g>
        <ellipse cx={O.x - 48} cy={O.y + 22} rx="21" ry="7.5" fill="#8fc2b8" stroke="#5b8e88" strokeWidth="1" opacity="0.9" />
        <ellipse cx={O.x - 52} cy={O.y + 20} rx="10" ry="2.8" fill="rgba(240, 250, 246, .6)" />
        {/* 梯田 */}
        <FieldTerrace cx={O.x - 64} cy={O.y + 12} rx={64} ry={22} />
        <FieldTerrace cx={O.x + 56} cy={O.y + 24} rx={56} ry={19} />
        <FieldTerrace cx={O.x + 4} cy={O.y + 50} rx={92} ry={18} />
        {/* 乡道 */}
        <path
          d={`M ${H.x + 6} ${H.y + 38} C ${H.x + 26} ${H.y + 62}, ${O.x - 54} ${O.y - 36}, ${O.x - 26} ${O.y - 8}`}
          fill="none"
          stroke="rgba(240, 230, 204, .85)"
          strokeWidth="2.6"
          strokeDasharray="5 4"
          strokeLinecap="round"
        />
        {/* 村舍 */}
        <Hut x={O.x - 76} y={O.y - 4} s={0.95} />
        <Hut x={O.x + 66} y={O.y + 2} s={1.02} roof="#a2583b" />
        <Hut x={O.x + 86} y={O.y + 40} s={0.82} />
        <Pine x={O.x - 100} y={O.y + 18} s={0.62} />
        <Broadleaf x={O.x - 40} y={O.y - 20} s={0.6} />
      </g>

      {/* 7. 妖兽森林（万木妖林） */}
      <g>
        {FOREST_PALE.map((tree, index) => tree.kind === 'pine'
          ? <Pine key={`fp-${index}`} x={F.x + tree.x} y={F.y + tree.y} s={tree.s} pale />
          : <Broadleaf key={`fp-${index}`} x={F.x + tree.x} y={F.y + tree.y} s={tree.s} pale />)}
        <ellipse cx={F.x} cy={F.y - 84} rx="128" ry="16" fill="url(#wa-mist)" opacity="0.55" />
        {FOREST_BACK.map((tree, index) => tree.kind === 'pine'
          ? <Pine key={`ft-${index}`} x={F.x + tree.x} y={F.y + tree.y} s={tree.s} />
          : <Broadleaf key={`ft-${index}`} x={F.x + tree.x} y={F.y + tree.y} s={tree.s} warm={tree.warm} />)}
        <ellipse cx={F.x} cy={F.y + 74} rx="132" ry="18" fill="url(#wa-mist)" opacity="0.5" />
      </g>

      {/* 8. 上古战场（沉戟古原）：荒丘、残阵、断剑、枯木、余烬 */}
      <g>
        {RUIN_HILLS.map((peak, index) => <Peak key={`ruin-${index}`} s={peak} />)}
        <ellipse cx={R.x} cy={R.y + 40} rx="118" ry="60" fill="url(#wa-dust)" opacity="0.7" />
        {/* 残破法阵（贴地透视） */}
        <g transform={`translate(${R.x - 8} ${R.y + 54})`} fill="none" stroke="#a24a36" opacity="0.75">
          <ellipse rx="38" ry="11" strokeWidth="1.5" strokeDasharray="8 4 2 4 12 5" />
          <ellipse rx="26" ry="7.5" strokeWidth="1.1" />
          <ellipse rx="13" ry="3.6" strokeWidth="1" strokeDasharray="3 3" />
          <path d="M-26 0 L0 -7.5 L26 0 L0 7.5 Z" strokeWidth="0.9" />
        </g>
        <BrokenSword x={R.x - 44} y={R.y + 50} s={1.55} tilt={-14} />
        <BrokenSword x={R.x + 34} y={R.y + 48} s={1.1} tilt={16} />
        <BrokenSword x={R.x - 94} y={R.y + 28} s={0.95} tilt={-20} />
        <BrokenSword x={R.x - 66} y={R.y + 58} s={0.82} tilt={10} />
        <DeadTree x={R.x - 72} y={R.y - 30} s={1.02} />
        <DeadTree x={R.x + 6} y={R.y - 38} s={0.86} flip />
        <g fill="none" stroke="#7b5136" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" opacity="0.66">
          <path d={`M ${R.x - 86} ${R.y + 34} l 10 6 l -5 8 l 12 5`} />
          <path d={`M ${R.x + 62} ${R.y + 58} l 8 7 l -4 7 l 10 4`} />
          <path d={`M ${R.x + 34} ${R.y - 40} l 8 5 l 4 -4`} />
        </g>
        <g fill="#e8903a">
          <circle cx={R.x - 70} cy={R.y + 2} r="1.5" />
          <circle cx={R.x - 24} cy={R.y - 18} r="1.2" />
          <circle cx={R.x + 66} cy={R.y - 6} r="1.4" />
          <circle cx={R.x + 22} cy={R.y + 62} r="1.1" />
          <circle cx={R.x - 102} cy={R.y + 50} r="1.1" />
        </g>
        <ellipse cx={R.x} cy={R.y + 30} rx="106" ry="22" fill="url(#wa-mist)" opacity="0.32" />
      </g>

      {/* 9. 主河：先宽后窄，三道笔触叠出水色 */}
      <g fill="none" strokeLinecap="round" strokeLinejoin="round">
        <path d={RIVER} stroke="rgba(238, 246, 240, .7)" strokeWidth="9" />
        <path d={RIVER} stroke="#7db6b4" strokeWidth="5" opacity="0.9" />
        <path d={RIVER} stroke="rgba(244, 250, 246, .78)" strokeWidth="1.6" />
      </g>

      {/* 10. 天外秘境：浮空仙岛、云气、灵光、小舟 */}
      <g>
        <ellipse cx={S.x - 4} cy={S.y - 8} rx="76" ry="72" fill="url(#wa-halo-secret)" />
        <FloatingIsle x={S.x - 4} y={S.y - 36} s={1.08} />
        <FloatingIsle x={S.x + 40} y={S.y + 58} s={0.56} />
        <FloatingIsle x={S.x + 42} y={S.y - 104} s={0.46} />
        <Cloud x={S.x - 54} y={S.y - 6} s={0.62} />
        <Cloud x={S.x + 34} y={S.y + 26} s={0.46} flip />
        <Cloud x={S.x - 34} y={S.y + 56} s={0.5} />
        <Boat x={S.x + 18} y={S.y + 120} s={0.95} />
        <Boat x={S.x + 22} y={S.y - 132} s={0.8} />
        <g fill="#f0cf78" opacity="0.9">
          <circle cx={S.x - 46} cy={S.y - 64} r="1.5" />
          <circle cx={S.x - 30} cy={S.y - 80} r="1.1" />
          <circle cx={S.x + 30} cy={S.y - 62} r="1.2" />
          <circle cx={S.x - 52} cy={S.y + 18} r="1" />
          <circle cx={S.x + 46} cy={S.y + 34} r="1.1" />
        </g>
      </g>

      {/* 11. 区域虚线边界（觅长生式白色点线） */}
      <g fill="none" strokeLinecap="round">
        {BOUNDARIES.map((d, index) => (
          <g key={`boundary-${index}`}>
            <path d={d} stroke="rgba(70, 56, 36, .16)" strokeWidth="3.4" />
            <path d={d} stroke="rgba(250, 244, 226, .88)" strokeWidth="2" strokeDasharray="0.5 7" />
          </g>
        ))}
      </g>

      {/* 12. 全图云气、飞鸟、草石点景 */}
      <g>
        <Cloud x={318} y={96} s={0.52} />
        <Cloud x={610} y={54} s={0.58} />
        <Cloud x={408} y={318} s={0.48} flip />
        <Cloud x={96} y={124} s={0.46} />
        <Cloud x={690} y={332} s={0.42} flip />
        <Cloud x={768} y={338} s={0.36} />
        <Bird x={594} y={74} s={1} />
        <Bird x={612} y={84} s={0.85} />
        <Bird x={628} y={68} s={0.9} />
        <Bird x={300} y={160} s={0.8} />
        <Bird x={316} y={150} s={0.7} />
        <Bird x={756} y={184} s={0.7} />
        <g fill="none" stroke="#5b8a60" strokeWidth="1.2" strokeLinecap="round" opacity="0.7">
          <path d="M 336 330 q 3 -7 6 0 M 346 334 q 3 -6 6 0 M 470 356 q 3 -7 6 0 M 486 362 q 3 -6 6 0 M 372 404 q 3 -7 6 0 M 606 150 q 3 -6 6 0 M 188 302 q 3 -6 6 0" />
        </g>
        <g fill="rgba(104, 96, 78, .45)">
          <ellipse cx="520" cy="196" rx="7" ry="3" />
          <ellipse cx="402" cy="386" rx="6" ry="2.6" />
          <ellipse cx="782" cy="244" rx="5" ry="2.4" />
        </g>
      </g>

      {/* 13. 纸纹颗粒与暗角 */}
      <rect width={ATLAS_WIDTH} height={ATLAS_HEIGHT} filter="url(#wa-grain)" opacity="0.3" />
      <rect width={ATLAS_WIDTH} height={ATLAS_HEIGHT} fill="url(#wa-vignette)" opacity="0.6" />
    </svg>
  );
};

export default WorldAtlasBackdrop;
