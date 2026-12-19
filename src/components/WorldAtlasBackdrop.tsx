import React from 'react';
import {
  ATLAS_HEIGHT, ATLAS_NODES, ATLAS_WIDTH, SECT_SEATS, shorePath,
} from './worldAtlasLayout';

/**
 * 云外九州 · 手绘山河图（1000×430 虚拟画布）
 *
 * 画面是一张有地理逻辑的疆域图：西边云岫山麓（本宗地界、田垄村舍）、
 * 正北横亘北岭（远山层叠，山脊留出宗门与灵脉谷的台地）、
 * 大河南流隔开云岫与中部的万木妖林、东北是赭红的沉戟古原、东缘为东溟。
 * 十处重地与八处宗门席位的锚点来自 worldAtlasLayout，地貌会自动为图标
 * 让出“落脚地”，不会出现建筑悬在半空或压在山尖的情况。
 */

const H = ATLAS_NODES.home;
const O = ATLAS_NODES.outer;
const V = ATLAS_NODES.vein;
const F = ATLAS_NODES.forest;
const R = ATLAS_NODES.ruins;
const S = ATLAS_NODES.secret;
const SN = ATLAS_NODES.snow;
const MA = ATLAS_NODES.marsh;
const PADS = SECT_SEATS;
const SHORE = shorePath();
const SEA = `${SHORE} L 1000 430 L 1000 0 Z`;

/** 节点留白：山体/树木不能压住图标与题字 */
const ANCHORS = [
  ...Object.entries(ATLAS_NODES).map(([id, p]) => ({ id, x: p.x, y: p.y, pad: 46 })),
  ...SECT_SEATS.map(seat => ({ id: seat.id, x: seat.x, y: seat.y, pad: 36 })),
];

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

/** 山峰若像“房子盖在山腰上”一样压在节点脚下（基座低于锚点且横向重叠），就不画 */
const peakBlocked = (s: PeakSpec) =>
  ANCHORS.some(n => s.y > n.y + 4 && Math.abs(s.x - n.x) < s.w / 2 + n.pad);

/** 地形题字（北岭 / 沉戟古原 / 万木妖林 / 云岫山麓）的位置，树冠与小景要为字让路 */
const LABEL_BOXES = [
  { x: 580, y: 24, hw: 42, top: -20, bottom: 18 },
  { x: 748, y: 30, hw: 58, top: -22, bottom: 20 },
  { x: 644, y: 414, hw: 62, top: -22, bottom: 16 },
  { x: 44, y: 276, hw: 42, top: -20, bottom: 18 },
];
const labelBlocked = (x: number, y: number) =>
  LABEL_BOXES.some(b => Math.abs(x - b.x) < b.hw && y > b.y + b.top && y < b.y + b.bottom);

/** 树、枯木、小景不能落进图标、题字或地形题字的占位盒 */
const decorBlocked = (x: number, y: number, extra = 0) =>
  ANCHORS.some(n => Math.abs(x - n.x) < n.pad + extra && y > n.y - 46 && y < n.y + 44)
  || labelBlocked(x, y) || labelBlocked(x, y - 26);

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

/** 松：伞盖式水墨树。 */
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
  <g transform={`translate(${x} ${y}) scale(${flip ? -s : s} ${s})`} opacity="0.74">
    <path
      d="M-40 6 Q-48 6 -46 -1 Q-44 -8 -36 -5 Q-36 -15 -25 -15 Q-20 -23 -10 -19 Q-2 -27 8 -21 Q15 -26 22 -19 Q32 -20 34 -11 Q43 -10 41 0 Q46 4 40 6 Z"
      fill="rgba(249, 244, 230, .4)"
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

/** 插地断剑：古原上的残兵。 */
const BrokenSword: React.FC<{ x: number; y: number; s?: number; tilt?: number }> = ({ x, y, s = 1, tilt = -12 }) => (
  <g transform={`translate(${x} ${y}) rotate(${tilt}) scale(${s})`} stroke="#4a382b" strokeLinecap="round" fill="none">
    <path d="M0 3 L0 -24" strokeWidth="2.3" />
    <path d="M-4.5 -22 L4.5 -22" strokeWidth="1.8" />
    <path d="M0 -22 L0 -28" strokeWidth="2" />
    <circle cx="0" cy="-29" r="1.5" fill="#4a382b" stroke="none" />
    <path d="M2 -6 L4 -10" strokeWidth="1.4" />
  </g>
);

/** 海面小舟。 */
const Boat: React.FC<{ x: number; y: number; s?: number }> = ({ x, y, s = 1 }) => (
  <g transform={`translate(${x} ${y}) scale(${s})`} opacity="0.82">
    <path d="M-11 0 Q0 6 11 0 Z" fill="#6d5541" stroke="#4f3d2d" strokeWidth="0.7" />
    <path d="M0 0 L0 -17" stroke="#456461" strokeWidth="1.1" />
    <path d="M1 -16 Q10 -9 1 -2 Z" fill="#f6efdc" stroke="#456461" strokeWidth="0.7" />
    <path d="M-13 3 Q0 8 13 3" fill="none" stroke="rgba(248,243,228,.7)" strokeWidth="0.9" />
  </g>
);

/** 枯树：古原上的焦黑残木。 */
const DeadTree: React.FC<{ x: number; y: number; s?: number; flip?: boolean }> = ({ x, y, s = 1, flip }) => (
  <g transform={`translate(${x} ${y}) scale(${flip ? -s : s} ${s})`} stroke="#4a352a" strokeWidth="1.6" strokeLinecap="round" fill="none">
    <path d="M0 0 C-1 -6,-2 -10,-1 -15 C-4 -19,-6 -22,-9 -25 M-1 -15 C2 -18,4 -22,5 -28 M-2 -10 C-5 -12,-7 -13,-10 -14 M0 -18 C3 -20,5 -22,3 -26" />
  </g>
);

/** 田间梯垄：一圈套一圈的地块。 */
const FieldTerrace: React.FC<{ cx: number; cy: number; rx: number; ry: number }> = ({ cx, cy, rx, ry }) => (
  <g>
    <ellipse cx={cx} cy={cy} rx={rx} ry={ry} fill="rgba(222, 193, 112, .62)" stroke="#b08f4c" strokeWidth="1" />
    <ellipse cx={cx} cy={cy} rx={rx * 0.68} ry={ry * 0.64} fill="rgba(236, 211, 136, .66)" stroke="#b08f4c" strokeWidth="0.8" />
    <ellipse cx={cx} cy={cy} rx={rx * 0.36} ry={ry * 0.32} fill="rgba(196, 190, 104, .55)" stroke="#a08a4c" strokeWidth="0.7" />
    <g fill="none" stroke="#a58a48" strokeWidth="0.8" opacity="0.6" strokeLinecap="round">
      <path d={`M ${(cx - rx * 0.56).toFixed(1)} ${(cy + ry * 0.05).toFixed(1)} q ${(rx * 0.56).toFixed(1)} ${(ry * 0.36).toFixed(1)} ${(rx * 1.12).toFixed(1)} 0`} />
      <path d={`M ${(cx - rx * 0.34).toFixed(1)} ${(cy + ry * 0.42).toFixed(1)} q ${(rx * 0.34).toFixed(1)} ${(ry * 0.28).toFixed(1)} ${(rx * 0.68).toFixed(1)} 0`} />
    </g>
  </g>
);

/* ------------------------------------------------------------------ */
/* 地貌数据（像素坐标；基座 y 即山脚/树根所在）                        */
/* ------------------------------------------------------------------ */

/** 北岭 · 远山（淡色背景，可留在节点身后当山影） */
const RIDGE_FAR: PeakSpec[] = [
  { x: 186, y: 152, w: 62, h: 46, tone: 'far', dim: true },
  { x: 240, y: 154, w: 78, h: 62, tone: 'far' },
  { x: 300, y: 152, w: 88, h: 82, lean: -5, tone: 'far' },
  { x: 362, y: 154, w: 86, h: 70, lean: 6, tone: 'far' },
  { x: 424, y: 152, w: 92, h: 88, lean: -4, tone: 'far' },
  { x: 488, y: 154, w: 94, h: 76, lean: 5, tone: 'far' },
  { x: 550, y: 152, w: 84, h: 62, tone: 'far' },
  { x: 606, y: 146, w: 70, h: 56, tone: 'far' },
  { x: 660, y: 144, w: 72, h: 52, lean: 4, tone: 'far' },
  { x: 706, y: 134, w: 56, h: 40, tone: 'far', dim: true },
];

/** 北岭 · 中景与近景（会为节点让出落脚台地） */
const RIDGE_NEAR: PeakSpec[] = [
  // 西麓（云岫北面的山肩）
  { x: 16, y: 268, w: 56, h: 38, tone: 'mid' },
  { x: 58, y: 260, w: 76, h: 56, tone: 'mid' },
  { x: 108, y: 262, w: 84, h: 64, lean: 4, tone: 'mid' },
  { x: 164, y: 260, w: 76, h: 52, lean: -3, tone: 'mid' },
  { x: 82, y: 258, w: 64, h: 38, tone: 'near' },
  { x: 140, y: 258, w: 66, h: 36, tone: 'near' },
  { x: 194, y: 254, w: 52, h: 30, tone: 'near' },
  // 西岭北侧山肩（略偏西，给登岭的北麓樵径让出走廊）
  { x: 94, y: 176, w: 76, h: 56, tone: 'mid' },
  { x: 100, y: 200, w: 56, h: 36, tone: 'near' },
  // 东段山肩
  { x: 540, y: 160, w: 66, h: 40, tone: 'near' },
  { x: 556, y: 148, w: 84, h: 62, tone: 'mid' },
  { x: 604, y: 164, w: 66, h: 42, tone: 'near' },
  { x: 612, y: 142, w: 60, h: 48, tone: 'mid' },
];

/** 沉戟古原的荒丘 */
const RUIN_HILLS: PeakSpec[] = [
  { x: 636, y: 128, w: 60, h: 24, lean: -4, tone: 'dune' },
  { x: 690, y: 150, w: 86, h: 30, lean: -4, tone: 'dune' },
  { x: 660, y: 176, w: 70, h: 18, lean: -3, tone: 'dune' },
  { x: 788, y: 146, w: 74, h: 26, lean: 4, tone: 'dune' },
  { x: 846, y: 112, w: 50, h: 18, lean: 3, tone: 'dune' },
  { x: 800, y: 170, w: 62, h: 16, tone: 'dune' },
];

/** 北岭雪原的冰峰：为雪原节点让出落脚台地，冰帽用浅色山体表现 */
const SNOW_PEAKS: PeakSpec[] = [
  { x: 470, y: 172, w: 64, h: 52, tone: 'far' },
  { x: 512, y: 166, w: 70, h: 68, lean: 4, tone: 'far' },
  { x: 622, y: 174, w: 74, h: 58, lean: -5, tone: 'far' },
  { x: 664, y: 170, w: 58, h: 44, tone: 'far' },
];

/** 万木妖林的树群（相对森林中心的偏移） */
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
  { x: 150, y: 70, s: 0.6, kind: 'leaf' },
];

/** 大河南流：自北岭灵泉谷口注入，沿云岫与妖林之间南下，出画布南缘 */
const RIVER = `M ${V.x} ${V.y + 46} C ${V.x - 18} ${V.y + 80}, ${V.x - 42} ${V.y + 114}, ${V.x - 42} ${V.y + 152} C 310 316, 320 356, 334 394 C 342 412, 350 422, 358 430`;

/** 觅长生式区域虚线界：北岭南界与古原—妖林之间的坡界 */
const BOUNDARIES = [
  'M 374 196 C 450 184 520 178 580 170 C 604 167 618 172 628 178',
  'M 640 242 C 660 288 690 330 730 360 C 744 372 740 396 724 412',
];

export const WorldAtlasBackdrop: React.FC = () => {
  const ridgeNear = RIDGE_NEAR.filter(s => !peakBlocked(s));
  const ruinHills = RUIN_HILLS.filter(s => !peakBlocked(s));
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
          <stop offset="0" stopColor="#ffe9a8" stopOpacity="0.66" />
          <stop offset="0.6" stopColor="#f6d27a" stopOpacity="0.26" />
          <stop offset="1" stopColor="#f6d27a" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="wa-pad" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="#fbf4e0" stopOpacity="0.62" />
          <stop offset="0.7" stopColor="#f8efd8" stopOpacity="0.3" />
          <stop offset="1" stopColor="#f8efd8" stopOpacity="0" />
        </radialGradient>

        {/* 五片地貌的色彩晕染 */}
        <radialGradient id="wa-tint-ridge">
          <stop offset="0" stopColor="#5fa397" stopOpacity="0.56" />
          <stop offset="0.62" stopColor="#7fb3a4" stopOpacity="0.32" />
          <stop offset="1" stopColor="#8ab8a8" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="wa-tint-home">
          <stop offset="0" stopColor="#6fa47c" stopOpacity="0.54" />
          <stop offset="0.7" stopColor="#8fb68c" stopOpacity="0.28" />
          <stop offset="1" stopColor="#8fb68c" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="wa-tint-farm">
          <stop offset="0" stopColor="#d9b968" stopOpacity="0.62" />
          <stop offset="0.7" stopColor="#d9c07a" stopOpacity="0.32" />
          <stop offset="1" stopColor="#d9c07a" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="wa-tint-forest">
          <stop offset="0" stopColor="#3f8a5c" stopOpacity="0.54" />
          <stop offset="0.62" stopColor="#5f9c6c" stopOpacity="0.32" />
          <stop offset="1" stopColor="#6f9f78" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="wa-tint-ruins">
          <stop offset="0" stopColor="#c46a4d" stopOpacity="0.68" />
          <stop offset="0.6" stopColor="#cf8a5f" stopOpacity="0.4" />
          <stop offset="1" stopColor="#cf8a5f" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="wa-tint-blight">
          <stop offset="0" stopColor="#7a3f52" stopOpacity="0.32" />
          <stop offset="0.7" stopColor="#8a4a56" stopOpacity="0.15" />
          <stop offset="1" stopColor="#8a4a56" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="wa-tint-snow">
          <stop offset="0" stopColor="#cfe2ec" stopOpacity="0.62" />
          <stop offset="0.65" stopColor="#b9d2de" stopOpacity="0.34" />
          <stop offset="1" stopColor="#b9d2de" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="wa-tint-marsh">
          <stop offset="0" stopColor="#5f9e94" stopOpacity="0.46" />
          <stop offset="0.65" stopColor="#7fb3a4" stopOpacity="0.26" />
          <stop offset="1" stopColor="#7fb3a4" stopOpacity="0" />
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

      {/* 2. 五片地貌色晕 */}
      <ellipse cx={V.x + 20} cy={V.y + 14} rx="292" ry="112" fill="url(#wa-tint-ridge)" />
      <ellipse cx={H.x - 6} cy={H.y + 44} rx="196" ry="150" fill="url(#wa-tint-home)" />
      <ellipse cx={O.x + 6} cy={O.y + 24} rx="146" ry="60" fill="url(#wa-tint-farm)" />
      <ellipse cx={F.x + 6} cy={F.y + 10} rx="200" ry="112" fill="url(#wa-tint-forest)" />
      <ellipse cx={R.x} cy={R.y + 46} rx="140" ry="96" fill="url(#wa-tint-ruins)" />
      <ellipse cx={R.x - 6} cy={R.y + 40} rx="94" ry="66" fill="url(#wa-tint-blight)" />
      <ellipse cx={SN.x} cy={SN.y + 18} rx="126" ry="86" fill="url(#wa-tint-snow)" />
      <ellipse cx={MA.x} cy={MA.y + 14} rx="96" ry="66" fill="url(#wa-tint-marsh)" />

      {/* 3. 东溟：海面、青海波、海岸白浪与墨线 */}
      <path d={SEA} fill="url(#wa-sea)" />
      <path d={SEA} fill="url(#wa-waves)" />
      <g fill="none" strokeLinecap="round">
        <path d={SHORE} stroke="rgba(246, 242, 226, .82)" strokeWidth="5.5" strokeDasharray="26 10 8 12" />
        <path d={SHORE} stroke="rgba(38, 80, 78, .62)" strokeWidth="1.8" />
      </g>

      {/* 4. 北岭群山：远山垫底，中近景为席位与灵脉谷让出落脚处 */}
      <g>
        {RIDGE_FAR.map((peak, index) => <Peak key={`ridge-far-${index}`} s={peak} />)}
        {ridgeNear.map((peak, index) => <Peak key={`ridge-near-${index}`} s={peak} />)}
        {SNOW_PEAKS.filter(s => !peakBlocked(s)).map((peak, index) => <Peak key={`snow-peak-${index}`} s={peak} />)}
        {/* 雪峰白帽 */}
        {SNOW_PEAKS.filter(s => !peakBlocked(s)).map((peak, index) => (
          <path
            key={`snow-cap-${index}`}
            d={`M ${peak.x - peak.w * 0.16} ${peak.y - peak.h * 0.62} Q ${peak.x} ${peak.y - peak.h * 0.86} ${peak.x + peak.w * 0.16} ${peak.y - peak.h * 0.62} Q ${peak.x} ${peak.y - peak.h * 0.52} ${peak.x - peak.w * 0.16} ${peak.y - peak.h * 0.62} Z`}
            fill="rgba(248, 252, 255, .82)"
          />
        ))}
        <ellipse cx={V.x + 20} cy={V.y + 26} rx="236" ry="22" fill="url(#wa-mist)" opacity="0.55" />
        <ellipse cx={V.x - 150} cy={V.y + 40} rx="82" ry="15" fill="url(#wa-mist)" opacity="0.5" />
        {/* 灵泉谷口的泉眼（在大河南源） */}
        <ellipse cx={V.x} cy={V.y + 46} rx="26" ry="7.5" fill="rgba(160, 232, 224, .55)" />
        <ellipse cx={V.x} cy={V.y + 46} rx="13" ry="4" fill="rgba(224, 250, 246, .7)" />
      </g>

      {/* 5. 云岫山麓：主峰环抱山门，山脚田垄村舍往南铺开 */}
      <g>
        {[
          { x: 26, y: 250, w: 66, h: 62, lean: 4, tone: 'far' },
          { x: 74, y: 256, w: 84, h: 86, lean: -4, tone: 'far' },
          { x: 126, y: 260, w: 86, h: 78, lean: 5, tone: 'far' },
          { x: 172, y: 254, w: 72, h: 58, lean: 3, tone: 'far' },
          { x: 210, y: 246, w: 58, h: 44, tone: 'far' },
        ].map((peak, index) => <Peak key={`home-far-${index}`} s={peak as PeakSpec} />)}
        <ellipse cx={H.x} cy={H.y + 40} rx="130" ry="26" fill="url(#wa-mist)" opacity="0.74" />
        <Broadleaf x={H.x - 100} y={H.y - 4} s={0.72} />
        <Pine x={H.x + 94} y={H.y - 2} s={0.74} />
        <Broadleaf x={H.x + 106} y={H.y + 8} s={0.68} warm />
        {/* 田垄与村舍 */}
        <FieldTerrace cx={84} cy={398} rx={52} ry={16} />
        <FieldTerrace cx={226} cy={396} rx={54} ry={16} />
        <FieldTerrace cx={160} cy={414} rx={42} ry={9} />
        <Hut x={206} y={398} s={0.95} roof="#a2583b" />
        <Hut x={92} y={392} s={0.9} />
        <Pine x={236} y={392} s={0.62} />
        <Broadleaf x={74} y={388} s={0.6} />
        <Broadleaf x={272} y={398} s={0.62} />
      </g>

      {/* 6. 大河南流，石桥在妖林西道渡口 */}
      <g fill="none" strokeLinecap="round" strokeLinejoin="round">
        <path d={RIVER} stroke="rgba(238, 246, 240, .7)" strokeWidth="9" />
        <path d={RIVER} stroke="#7db6b4" strokeWidth="5" opacity="0.9" />
        <path d={RIVER} stroke="rgba(244, 250, 246, .78)" strokeWidth="1.6" />
      </g>
      <g fill="none" strokeLinecap="round">
        <path d="M 320 391 Q 333 381 346 391" stroke="#8a6a48" strokeWidth="2.6" />
        <path d="M 321 394 L 345 394" stroke="#6b5138" strokeWidth="1.2" />
        <path d="M 326 382 L 326 391 M 340 382 L 340 391" stroke="#8a6a48" strokeWidth="1.1" />
      </g>

      {/* 7. 万木妖林：林间为席位与森林节点留出空地 */}
      <g>
        {/* 黑水泽：泽畔水洼与芦苇（为沼泽节点让出图标位） */}
        <ellipse cx={MA.x + 62} cy={MA.y + 30} rx="30" ry="8" fill="rgba(146, 200, 196, .42)" />
        <ellipse cx={MA.x + 62} cy={MA.y + 28} rx="18" ry="4.5" fill="rgba(214, 240, 234, .5)" />
        <g stroke="#5c7a3e" strokeWidth="1.6" strokeLinecap="round" fill="none">
          <path d={`M ${MA.x + 48} ${MA.y + 30} q -3 -12 1 -22`} />
          <path d={`M ${MA.x + 54} ${MA.y + 32} q 2 -11 -1 -20`} />
          <path d={`M ${MA.x + 74} ${MA.y + 30} q 3 -12 -1 -21`} />
          <path d={`M ${MA.x + 80} ${MA.y + 32} q -2 -10 2 -18`} />
        </g>
        {FOREST_PALE.filter(tree => !decorBlocked(F.x + tree.x, F.y + tree.y, 6)).map((tree, index) => tree.kind === 'pine'
          ? <Pine key={`fp-${index}`} x={F.x + tree.x} y={F.y + tree.y} s={tree.s} pale />
          : <Broadleaf key={`fp-${index}`} x={F.x + tree.x} y={F.y + tree.y} s={tree.s} pale />)}
        <ellipse cx={F.x} cy={F.y - 84} rx="128" ry="16" fill="url(#wa-mist)" opacity="0.55" />
        {FOREST_BACK.filter(tree => !decorBlocked(F.x + tree.x, F.y + tree.y, 8)).map((tree, index) => tree.kind === 'pine'
          ? <Pine key={`ft-${index}`} x={F.x + tree.x} y={F.y + tree.y} s={tree.s} />
          : <Broadleaf key={`ft-${index}`} x={F.x + tree.x} y={F.y + tree.y} s={tree.s} warm={tree.warm} />)}
        <ellipse cx={F.x} cy={F.y + 78} rx="126" ry="16" fill="url(#wa-mist)" opacity="0.46" />
      </g>

      {/* 8. 沉戟古原：荒丘、残阵、断剑、枯木 */}
      <g>
        {ruinHills.map((peak, index) => <Peak key={`ruin-${index}`} s={peak} />)}
        <ellipse cx={R.x} cy={R.y + 46} rx="116" ry="56" fill="url(#wa-dust)" opacity="0.68" />
        {/* 残破法阵（贴地透视，在遗迹题字下方） */}
        <g transform={`translate(${R.x} ${R.y + 48})`} fill="none" stroke="#a24a36" opacity="0.72">
          <ellipse rx="38" ry="10" strokeWidth="1.5" strokeDasharray="8 4 2 4 12 5" />
          <ellipse rx="26" ry="6.6" strokeWidth="1.1" />
          <ellipse rx="13" ry="3.2" strokeWidth="1" strokeDasharray="3 3" />
          <path d="M-26 0 L0 -6.6 L26 0 L0 6.6 Z" strokeWidth="0.9" />
        </g>
        <BrokenSword x={706} y={162} s={1.4} tilt={-14} />
        <BrokenSword x={786} y={142} s={1.1} tilt={14} />
        <BrokenSword x={650} y={152} s={0.95} tilt={-20} />
        <BrokenSword x={824} y={198} s={0.85} tilt={8} />
        <DeadTree x={688} y={96} s={0.96} />
        <DeadTree x={806} y={124} s={0.9} flip />
        <DeadTree x={640} y={72} s={0.72} />
        <g fill="none" stroke="#7b5136" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" opacity="0.66">
          <path d={`M ${R.x - 96} ${R.y + 34} l 10 6 l -5 8 l 12 5`} />
          <path d={`M ${R.x + 56} ${R.y + 58} l 8 7 l -4 7 l 10 4`} />
          <path d={`M ${R.x - 34} ${R.y - 36} l 8 5 l 4 -4`} />
        </g>
        <g fill="#e8903a">
          <circle cx={R.x - 76} cy={R.y + 20} r="1.5" />
          <circle cx={R.x - 30} cy={R.y + 8} r="1.2" />
          <circle cx={R.x + 62} cy={R.y + 22} r="1.4" />
          <circle cx={R.x + 26} cy={R.y + 64} r="1.1" />
          <circle cx={R.x - 104} cy={R.y + 54} r="1.1" />
        </g>
      </g>

      {/* 9. 东溟：秘境灵光、舟楫、礁屿 */}
      <g>
        <ellipse cx={S.x - 4} cy={S.y - 6} rx="84" ry="78" fill="url(#wa-halo-secret)" />
        <Boat x={886} y={326} s={0.9} />
        <Boat x={952} y={168} s={0.78} />
        <g opacity="0.92">
          <ellipse cx={884} cy={395} rx="17" ry="6.5" fill="rgba(240, 247, 243, .42)" />
          <ellipse cx={884} cy={392} rx="12" ry="4.6" fill="#9c8f72" stroke="#5c5340" strokeWidth="0.8" />
          <ellipse cx={881} cy={390} rx="6" ry="2.2" fill="#8fae8e" />
          <ellipse cx={966} cy={353} rx="13" ry="5" fill="rgba(240, 247, 243, .38)" />
          <ellipse cx={966} cy={350} rx="9" ry="3.6" fill="#9c8f72" stroke="#5c5340" strokeWidth="0.8" />
          <ellipse cx={964} cy={349} rx="4.5" ry="1.8" fill="#8fae8e" />
        </g>
        <Cloud x={872} y={236} s={0.58} />
        <Cloud x={968} y={302} s={0.46} flip />
        <Cloud x={896} y={182} s={0.4} />
        <g fill="#f0cf78" opacity="0.9">
          <circle cx={S.x - 46} cy={S.y - 40} r="1.4" />
          <circle cx={S.x - 60} cy={S.y + 6} r="1" />
          <circle cx={S.x + 38} cy={S.y - 30} r="1.2" />
          <circle cx={S.x + 44} cy={S.y + 24} r="1" />
          <circle cx={S.x - 24} cy={S.y - 52} r="0.9" />
        </g>
      </g>

      {/* 10. 区域虚线界（觅长生式白色点线） */}
      <g fill="none" strokeLinecap="round">
        {BOUNDARIES.map((d, index) => (
          <g key={`boundary-${index}`}>
            <path d={d} stroke="rgba(70, 56, 36, .16)" strokeWidth="3.4" />
            <path d={d} stroke="rgba(250, 244, 226, .88)" strokeWidth="2" strokeDasharray="0.5 7" />
          </g>
        ))}
      </g>

      {/* 11. 宗门席位的落脚台地：先画一座矮丘，再叠浅色地面与草芽，让山门像立在平地上 */}
      <g>
        {PADS.map(seat => (
          <g key={`pad-${seat.id}`}>
            <path
              d={`M ${seat.x - 34} ${seat.y + 5} Q ${seat.x} ${seat.y - 11} ${seat.x + 34} ${seat.y + 5} Q ${seat.x} ${seat.y + 9} ${seat.x - 34} ${seat.y + 5} Z`}
              fill="rgba(240, 232, 210, .8)" stroke="rgba(104, 92, 66, .38)" strokeWidth="0.8"
            />
            <ellipse cx={seat.x} cy={seat.y + 4} rx="31" ry="8" fill="url(#wa-pad)" />
            <path
              d={`M ${seat.x - 22} ${seat.y + 6} q 3 -3 6 0 M ${seat.x + 16} ${seat.y + 7} q 3 -3 6 0`}
              fill="none" stroke="rgba(86, 100, 66, .5)" strokeWidth="1" strokeLinecap="round"
            />
          </g>
        ))}
      </g>

      {/* 12. 全图云气、飞鸟、草石点景 */}
      <g>
        <Cloud x={300} y={34} s={0.46} />
        <Cloud x={96} y={122} s={0.44} />
        <Cloud x={478} y={214} s={0.42} />
        <Cloud x={774} y={298} s={0.38} flip />
        <Bird x={420} y={32} s={1} />
        <Bird x={438} y={42} s={0.85} />
        <Bird x={404} y={44} s={0.72} />
        <Bird x={636} y={206} s={0.8} />
        <Bird x={652} y={214} s={0.68} />
        <Bird x={230} y={304} s={0.72} />
        <g fill="none" stroke="#5b8a60" strokeWidth="1.2" strokeLinecap="round" opacity="0.7">
          <path d="M 286 330 q 3 -7 6 0 M 296 334 q 3 -6 6 0 M 386 356 q 3 -7 6 0 M 470 418 q 3 -7 6 0 M 422 300 q 3 -6 6 0 M 590 146 q 3 -6 6 0 M 776 334 q 3 -6 6 0 M 540 250 q 3 -6 6 0" />
        </g>
        <g fill="rgba(104, 96, 78, .45)">
          <ellipse cx={462} cy={262} rx="7" ry="3" />
          <ellipse cx={392} cy={414} rx="6" ry="2.6" />
          <ellipse cx={248} cy={212} rx="5" ry="2.4" />
        </g>
      </g>

      {/* 13. 纸纹颗粒与暗角 */}
      <rect width={ATLAS_WIDTH} height={ATLAS_HEIGHT} filter="url(#wa-grain)" opacity="0.3" />
      <rect width={ATLAS_WIDTH} height={ATLAS_HEIGHT} fill="url(#wa-vignette)" opacity="0.6" />
    </svg>
  );
};

export default WorldAtlasBackdrop;
