import React from 'react';
import { ATLAS_HEIGHT, ATLAS_WIDTH, atlasPoint } from './worldAtlasLayout';

/**
 * 云外九州 · 手绘山河图
 *
 * 整张背景是一幅纯矢量墨水山河：宣纸底、青绿山峦、河流、林木、荒原残阵、海上浮岛。
 * 所有地形都锚定在 worldAtlasLayout 的地名坐标上（atlasPoint），
 * 挪动地名后山与水会跟着走；改动风格只需改这里的 path 数据，不必重新生图。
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
  <g opacity={s.dim ? 0.62 : 1}>
    <path d={peakPath(s)} fill={PEAK_FILL[s.tone ?? 'mid']} stroke="rgba(47, 66, 55, .22)" strokeWidth="0.8" strokeLinejoin="round" />
    <path d={ridgePath(s)} fill="none" stroke="rgba(247, 243, 226, .38)" strokeWidth="1.1" strokeLinecap="round" />
  </g>
);

/** 松：三层伞盖，水墨“介”字树的简化版。 */
const Pine: React.FC<{ x: number; y: number; s?: number; pale?: boolean }> = ({ x, y, s = 1, pale }) => (
  <g transform={`translate(${x} ${y}) scale(${s})`} opacity={pale ? 0.55 : 1}>
    <path d="M0 0 L0 -6" stroke="#5d4c36" strokeWidth="1.6" strokeLinecap="round" />
    <path d="M0 -27 L9 -11 Q0 -14 -9 -11 Z" fill={pale ? '#8baa92' : '#4d705c'} />
    <path d="M0 -21 L12 -4 Q0 -7 -12 -4 Z" fill={pale ? '#80a189' : '#426652'} />
    <path d="M0 -28 L0 -26" stroke="#36574a" strokeWidth="1.2" strokeLinecap="round" />
  </g>
);

/** 阔叶树：蓬松墨团树冠。 */
const Broadleaf: React.FC<{ x: number; y: number; s?: number; pale?: boolean; warm?: boolean }> = ({ x, y, s = 1, pale, warm }) => (
  <g transform={`translate(${x} ${y}) scale(${s})`} opacity={pale ? 0.55 : 1}>
    <path d="M0 0 L0 -9" stroke="#5d4c36" strokeWidth="1.8" strokeLinecap="round" />
    <path
      d="M0 -27 C 8 -29, 13 -21, 10 -15 C 14 -9, 6 -4, 1 -6 C -4 -3, -12 -6, -10 -13 C -15 -20, -8 -29, 0 -27 Z"
      fill={warm ? '#84966a' : pale ? '#83a389' : '#5f8466'}
      stroke="rgba(42, 66, 48, .32)"
      strokeWidth="0.8"
    />
    <path d="M-3 -22 C 1 -18, 1 -13, -1 -9" stroke="rgba(246, 240, 216, .34)" strokeWidth="1" fill="none" strokeLinecap="round" />
  </g>
);

/** 祥云：卷云头 + 拖尾，淡到只作云气，不抢地名与山势。 */
const Cloud: React.FC<{ x: number; y: number; s?: number; flip?: boolean }> = ({ x, y, s = 1, flip }) => (
  <g transform={`translate(${x} ${y}) scale(${flip ? -s : s} ${s})`} opacity="0.72">
    <path
      d="M-40 6 Q-48 6 -46 -1 Q-44 -8 -36 -5 Q-36 -15 -25 -15 Q-20 -23 -10 -19 Q-2 -27 8 -21 Q15 -26 22 -19 Q32 -20 34 -11 Q43 -10 41 0 Q46 4 40 6 Z"
      fill="rgba(248, 243, 228, .34)"
    />
    <path
      d="M-40 6 Q-48 6 -46 -1 Q-44 -8 -36 -5 Q-36 -15 -25 -15 Q-20 -23 -10 -19 Q-2 -27 8 -21 Q15 -26 22 -19 Q32 -20 34 -11 Q43 -10 41 0 Q46 4 40 6"
      fill="none"
      stroke="rgba(248, 243, 228, .78)"
      strokeWidth="1.3"
      strokeLinecap="round"
    />
    <path d="M-24 3 Q-18 -3 -11 1 Q-6 -4 1 1 Q8 -4 15 2 Q22 -1 28 3" fill="none" stroke="rgba(248, 243, 228, .68)" strokeWidth="1.3" strokeLinecap="round" />
    <path d="M-3 2 Q0 -2 4 1" fill="none" stroke="rgba(248, 243, 228, .6)" strokeWidth="1.1" strokeLinecap="round" />
  </g>
);

/** 飞鸟：两笔“人”字。 */
const Bird: React.FC<{ x: number; y: number; s?: number }> = ({ x, y, s = 1 }) => (
  <path d={`M ${x} ${y} q ${3 * s} ${-3 * s} ${5 * s} 0 q ${2 * s} ${-3 * s} ${5 * s} 0`} fill="none" stroke="#4d4b3f" strokeWidth="1.1" strokeLinecap="round" opacity="0.5" />
);

/** 山麓村舍：粉墙黛瓦的小屋。 */
const Hut: React.FC<{ x: number; y: number; s?: number }> = ({ x, y, s = 1 }) => (
  <g transform={`translate(${x} ${y}) scale(${s})`}>
    <rect x="-7" y="-8" width="14" height="8" fill="#f1e7cf" stroke="#5b4b37" strokeWidth="0.9" />
    <path d="M-11 -8 Q0 -17 11 -8 Z" fill="#6c5641" stroke="#4b3a2a" strokeWidth="0.8" />
    <rect x="-2" y="-5" width="4" height="5" fill="#8a6e50" />
  </g>
);

/** 插地断剑：古战场与残阵的标记。 */
const BrokenSword: React.FC<{ x: number; y: number; s?: number; tilt?: number }> = ({ x, y, s = 1, tilt = -12 }) => (
  <g transform={`translate(${x} ${y}) rotate(${tilt}) scale(${s})`} stroke="#4a382b" strokeLinecap="round" fill="none">
    <path d="M0 3 L0 -24" strokeWidth="2.3" />
    <path d="M-6 -22 L6 -22" strokeWidth="2" />
    <path d="M0 -22 L0 -32" strokeWidth="2" />
    <circle cx="0" cy="-33" r="1.6" fill="#4a382b" stroke="none" />
    <path d="M2 -6 L4 -10" strokeWidth="1.4" />
  </g>
);

/** 浮空仙岛：倒锥山岩托着亭台，连云气与灵光。 */
const FloatingIsle: React.FC<{ x: number; y: number; s?: number }> = ({ x, y, s = 1 }) => (
  <g transform={`translate(${x} ${y}) scale(${s})`}>
    <ellipse cx="0" cy="24" rx="30" ry="7" fill="rgba(247, 241, 224, .55)" />
    <path d="M-26 0 Q-15 -8 0 -8 Q15 -8 26 0 Q16 12 5 26 Q-2 20 -10 14 Q-19 9 -26 0 Z" fill="url(#wa-isle-rock)" stroke="rgba(74, 66, 48, .45)" strokeWidth="0.9" />
    <path d="M-24 0 Q0 -3 24 0 Q12 4 0 4 Q-12 4 -24 0 Z" fill="#7d9b74" />
    <rect x="-6" y="-9" width="12" height="7" fill="#f2e8cf" stroke="#6b5a44" strokeWidth="0.7" />
    <rect x="-1.5" y="-6" width="3" height="4" fill="#8a6e50" />
    <path d="M-10 -9 Q0 -17 10 -9 Z" fill="#9c4a35" stroke="#7a3628" strokeWidth="0.6" />
    <path d="M-4 -14 Q0 -19 4 -14 Z" fill="#9c4a35" />
    <g stroke="#e2bd6c" strokeWidth="0.9" opacity="0.8" fill="none" strokeLinecap="round">
      <path d="M-36 5 Q-43 1 -40 -5" />
      <path d="M34 1 Q42 -3 39 -9" />
    </g>
    <g fill="#e6c16a" opacity="0.85">
      <circle cx="-16" cy="-16" r="1.2" />
      <circle cx="17" cy="-18" r="1" />
      <circle cx="2" cy="-23" r="0.9" />
    </g>
  </g>
);

/** 海面上的小舟。 */
const Boat: React.FC<{ x: number; y: number; s?: number }> = ({ x, y, s = 1 }) => (
  <g transform={`translate(${x} ${y}) scale(${s})`} opacity="0.72">
    <path d="M-11 0 Q0 6 11 0 Z" fill="#6d5541" stroke="#4f3d2d" strokeWidth="0.7" />
    <path d="M0 0 L0 -17" stroke="#4f6c68" strokeWidth="1.1" />
    <path d="M1 -16 Q10 -9 1 -2 Z" fill="#f3ecd8" stroke="#4f6c68" strokeWidth="0.7" />
    <path d="M-13 3 Q0 8 13 3" fill="none" stroke="rgba(248,243,228,.7)" strokeWidth="0.9" />
  </g>
);

/* ------------------------------------------------------------------ */
/* 山群数据：以地名锚点为圆心，dx / dy 是相对偏移，方便随地名一起挪   */
/* ------------------------------------------------------------------ */

const RIDGE_PEAKS: PeakSpec[] = [
  // 北岭 · 远山
  { x: V.x - 196, y: V.y + 28, w: 60, h: 36, tone: 'far', dim: true },
  { x: V.x - 146, y: V.y + 18, w: 74, h: 46, tone: 'far' },
  { x: V.x - 86, y: V.y + 16, w: 92, h: 62, lean: 6, tone: 'far' },
  { x: V.x - 22, y: V.y + 14, w: 90, h: 58, lean: -5, tone: 'far' },
  { x: V.x + 44, y: V.y + 10, w: 100, h: 72, lean: 7, tone: 'far' },
  { x: V.x + 108, y: V.y + 16, w: 88, h: 56, lean: -4, tone: 'far' },
  { x: V.x + 164, y: V.y + 20, w: 72, h: 42, tone: 'far' },
  { x: V.x + 212, y: V.y + 26, w: 56, h: 32, tone: 'far', dim: true },
  // 北岭 · 中景
  { x: V.x - 124, y: V.y + 34, w: 94, h: 70, lean: -7, tone: 'mid' },
  { x: V.x - 56, y: V.y + 36, w: 108, h: 92, lean: 8, tone: 'mid' },
  { x: V.x + 14, y: V.y + 38, w: 116, h: 82, lean: -8, tone: 'mid' },
  { x: V.x + 84, y: V.y + 36, w: 104, h: 74, lean: 6, tone: 'mid' },
  { x: V.x + 148, y: V.y + 34, w: 88, h: 56, lean: -3, tone: 'mid' },
  // 北岭 · 近山
  { x: V.x - 92, y: V.y + 56, w: 86, h: 54, lean: 4, tone: 'near' },
  { x: V.x - 24, y: V.y + 60, w: 96, h: 64, lean: -6, tone: 'near' },
  { x: V.x + 46, y: V.y + 58, w: 88, h: 52, lean: 5, tone: 'near' },
  { x: V.x + 106, y: V.y + 56, w: 74, h: 42, tone: 'near' },
];

const HOME_PEAKS: PeakSpec[] = [
  // 云岫山门 · 背后主峰与左右护山
  { x: H.x - 112, y: H.y + 10, w: 80, h: 54, lean: 5, tone: 'far' },
  { x: H.x - 52, y: H.y + 2, w: 86, h: 74, lean: -6, tone: 'far' },
  { x: H.x - 30, y: H.y + 8, w: 70, h: 96, lean: 8, tone: 'mid' },
  { x: H.x + 36, y: H.y + 4, w: 84, h: 64, lean: 4, tone: 'far' },
  { x: H.x + 66, y: H.y + 12, w: 66, h: 44, lean: -3, tone: 'far' },
  { x: H.x - 84, y: H.y + 22, w: 84, h: 56, lean: -4, tone: 'mid' },
  { x: H.x - 28, y: H.y + 18, w: 94, h: 70, lean: 6, tone: 'mid' },
  { x: H.x + 40, y: H.y + 24, w: 80, h: 46, lean: 3, tone: 'mid' },
  { x: H.x - 70, y: H.y + 44, w: 76, h: 36, lean: 4, tone: 'near' },
  { x: H.x - 14, y: H.y + 48, w: 70, h: 30, tone: 'near' },
  { x: H.x - 122, y: H.y + 30, w: 64, h: 32, lean: -3, tone: 'near' },
];

const RUIN_HILLS: PeakSpec[] = [
  { x: R.x - 36, y: R.y - 22, w: 76, h: 34, lean: -4, tone: 'dune' },
  { x: R.x + 44, y: R.y - 10, w: 66, h: 28, lean: 4, tone: 'dune' },
  { x: R.x + 28, y: R.y - 34, w: 50, h: 20, tone: 'dune', dim: true },
  { x: R.x - 68, y: R.y + 46, w: 66, h: 22, lean: -3, tone: 'dune' },
  { x: R.x - 8, y: R.y + 72, w: 98, h: 22, lean: 3, tone: 'dune' },
  { x: R.x + 56, y: R.y + 44, w: 58, h: 20, tone: 'dune' },
];

const EAST_SEA = 'M 1000 0 L 908 0 C 922 38 894 66 902 104 C 909 138 876 158 882 192 C 889 226 922 236 914 268 C 907 296 878 310 884 340 C 890 366 870 382 876 400 L 1000 400 Z';
const WEST_SEA = 'M 0 0 L 96 0 C 82 38 98 66 84 102 C 72 134 88 162 72 192 C 56 222 78 252 62 284 C 48 314 72 342 54 368 C 44 384 50 392 46 400 L 0 400 Z';
const EAST_COAST = 'M 908 0 C 922 38 894 66 902 104 C 909 138 876 158 882 192 C 889 226 922 236 914 268 C 907 296 878 310 884 340 C 890 366 870 382 876 400';
const WEST_COAST = 'M 96 0 C 82 38 98 66 84 102 C 72 134 88 162 72 192 C 56 222 78 252 62 284 C 48 314 72 342 54 368 C 44 384 50 392 46 400';

/** 主河：自北岭灵脉谷而出，绕过妖林西缘，向东南入海。 */
const RIVER = `M ${V.x + 50} ${V.y + 34} C ${V.x + 82} ${V.y + 54}, ${V.x + 108} ${V.y + 68}, ${V.x + 132} ${V.y + 84} C ${V.x + 152} ${V.y + 98}, ${V.x + 160} ${V.y + 124}, ${V.x + 170} ${V.y + 146} C ${V.x + 184} ${V.y + 172}, ${V.x + 228} ${V.y + 184}, ${V.x + 282} ${V.y + 198} C ${V.x + 332} ${V.y + 212}, ${V.x + 372} ${V.y + 222}, ${V.x + 404} ${V.y + 236}`;

/** 山麓小溪：从云岫山门脚下流向宗门周边的田垄。 */
const BROOK = `M ${H.x + 8} ${H.y + 46} C ${H.x + 16} ${H.y + 64}, ${H.x + 44} ${H.y + 70}, ${O.x - 20} ${O.y + 28} C ${O.x + 4} ${O.y + 38}, ${O.x + 26} ${O.y + 44}, ${O.x + 56} ${O.y + 58}`;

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
          <stop offset="0" stopColor="#f1e8d2" />
          <stop offset="0.55" stopColor="#eae0c6" />
          <stop offset="1" stopColor="#ddd0b1" />
        </linearGradient>
        <linearGradient id="wa-sea" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#bfd8d0" />
          <stop offset="0.55" stopColor="#a5c6bf" />
          <stop offset="1" stopColor="#8db4ae" />
        </linearGradient>
        <pattern id="wa-waves" width="34" height="34" patternUnits="userSpaceOnUse">
          <g fill="none" stroke="#3f6f6c" strokeWidth="0.8" opacity="0.34">
            <path d="M0 17 A17 17 0 0 1 34 17" />
            <path d="M9 17 A8 8 0 0 1 25 17" />
            <path d="M-17 34 A17 17 0 0 1 17 34" />
            <path d="M17 34 A17 17 0 0 1 51 34" />
            <path d="M-8 34 A8 8 0 0 1 8 34" />
            <path d="M26 34 A8 8 0 0 1 42 34" />
          </g>
        </pattern>

        {/* 地形晕染 */}
        <radialGradient id="wa-tint-ridge">
          <stop offset="0" stopColor="#7d9f8d" stopOpacity="0.5" />
          <stop offset="0.6" stopColor="#8aa898" stopOpacity="0.26" />
          <stop offset="1" stopColor="#8aa898" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="wa-tint-home">
          <stop offset="0" stopColor="#8fa992" stopOpacity="0.42" />
          <stop offset="1" stopColor="#8fa992" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="wa-tint-forest">
          <stop offset="0" stopColor="#6f966b" stopOpacity="0.46" />
          <stop offset="0.65" stopColor="#7ea079" stopOpacity="0.24" />
          <stop offset="1" stopColor="#7ea079" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="wa-tint-ruins">
          <stop offset="0" stopColor="#c9a370" stopOpacity="0.52" />
          <stop offset="0.65" stopColor="#c9a370" stopOpacity="0.26" />
          <stop offset="1" stopColor="#c9a370" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="wa-tint-outer">
          <stop offset="0" stopColor="#b6b27c" stopOpacity="0.4" />
          <stop offset="1" stopColor="#b6b27c" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="wa-mist">
          <stop offset="0" stopColor="#f8f3e3" stopOpacity="0.9" />
          <stop offset="0.6" stopColor="#f5efdd" stopOpacity="0.45" />
          <stop offset="1" stopColor="#f5efdd" stopOpacity="0" />
        </radialGradient>

        {/* 山体渐变（左上亮、右下暗，光源统一来自左上） */}
        <linearGradient id="wa-mtn-far" x1="0" y1="0" x2="0.8" y2="1">
          <stop offset="0" stopColor="#c6d5c8" />
          <stop offset="1" stopColor="#96b0a2" />
        </linearGradient>
        <linearGradient id="wa-mtn-mid" x1="0" y1="0" x2="0.8" y2="1">
          <stop offset="0" stopColor="#90ad9c" />
          <stop offset="1" stopColor="#587c6a" />
        </linearGradient>
        <linearGradient id="wa-mtn-near" x1="0" y1="0" x2="0.8" y2="1">
          <stop offset="0" stopColor="#688a78" />
          <stop offset="1" stopColor="#3b5d4e" />
        </linearGradient>
        <linearGradient id="wa-dune" x1="0" y1="0" x2="0.8" y2="1">
          <stop offset="0" stopColor="#d3ba95" />
          <stop offset="1" stopColor="#ab8b64" />
        </linearGradient>
        <linearGradient id="wa-isle-rock" x1="0" y1="0" x2="0.6" y2="1">
          <stop offset="0" stopColor="#b3a382" />
          <stop offset="1" stopColor="#6d6250" />
        </linearGradient>

        {/* 纸张颗粒 */}
        <filter id="wa-grain" x="0" y="0" width="100%" height="100%">
          <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed="11" stitchTiles="stitch" result="noise" />
          <feColorMatrix in="noise" type="matrix" values="0 0 0 0 0.42  0 0 0 0 0.33  0 0 0 0 0.2  0 0 0 0.55 0" />
        </filter>
        <radialGradient id="wa-vignette" cx="0.5" cy="0.46" r="0.75">
          <stop offset="0.55" stopColor="rgba(90, 70, 40, 0)" />
          <stop offset="1" stopColor="rgba(90, 70, 40, 0.2)" />
        </radialGradient>
      </defs>

      {/* 1. 宣纸底 */}
      <rect width={ATLAS_WIDTH} height={ATLAS_HEIGHT} fill="url(#wa-paper)" />

      {/* 2. 陆地润色：先铺地貌色晕，再让海压住边缘 */}
      <ellipse cx={V.x} cy={V.y + 30} rx="250" ry="128" fill="url(#wa-tint-ridge)" />
      <ellipse cx={H.x - 12} cy={H.y + 14} rx="150" ry="96" fill="url(#wa-tint-home)" />
      <ellipse cx={O.x} cy={O.y + 30} rx="112" ry="66" fill="url(#wa-tint-outer)" />
      <ellipse cx={F.x} cy={F.y + 22} rx="156" ry="100" fill="url(#wa-tint-forest)" />
      <ellipse cx={R.x} cy={R.y + 24} rx="122" ry="84" fill="url(#wa-tint-ruins)" />

      {/* 3. 东西两海 */}
      <path d={EAST_SEA} fill="url(#wa-sea)" />
      <path d={EAST_SEA} fill="url(#wa-waves)" />
      <path d={WEST_SEA} fill="url(#wa-sea)" />
      <path d={WEST_SEA} fill="url(#wa-waves)" />

      {/* 4. 海岸线：墨线 + 拍岸白浪 */}
      <g fill="none" strokeLinecap="round">
        <path d={EAST_COAST} stroke="rgba(244, 240, 224, .75)" strokeWidth="5" strokeDasharray="26 10 8 12" />
        <path d={WEST_COAST} stroke="rgba(244, 240, 224, .7)" strokeWidth="4.5" strokeDasharray="22 9 6 11" />
        <path d={EAST_COAST} stroke="rgba(52, 88, 82, .58)" strokeWidth="1.6" />
        <path d={WEST_COAST} stroke="rgba(52, 88, 82, .58)" strokeWidth="1.6" />
      </g>

      {/* 5. 河流：先宽后窄，三道笔触叠出水色 */}
      <g fill="none" strokeLinecap="round" strokeLinejoin="round">
        <path d={RIVER} stroke="rgba(236, 244, 238, .62)" strokeWidth="8" />
        <path d={RIVER} stroke="#86b3ac" strokeWidth="4.4" opacity="0.82" />
        <path d={RIVER} stroke="rgba(240, 247, 242, .7)" strokeWidth="1.4" />
        <path d={BROOK} stroke="rgba(238, 245, 239, .55)" strokeWidth="4" />
        <path d={BROOK} stroke="#93bcb4" strokeWidth="2" opacity="0.8" />
      </g>

      {/* 6. 北岭群山（青冥灵脉） */}
      <g>
        {RIDGE_PEAKS.map((peak, index) => <Peak key={`ridge-${index}`} s={peak} />)}
        <ellipse cx={V.x + 6} cy={V.y + 52} rx="188" ry="26" fill="url(#wa-mist)" opacity="0.62" />
        <ellipse cx={V.x - 96} cy={V.y + 18} rx="80" ry="16" fill="url(#wa-mist)" opacity="0.5" />
      </g>

      {/* 7. 云岫山门（西侧群峰） */}
      <g>
        {HOME_PEAKS.map((peak, index) => <Peak key={`home-${index}`} s={peak} />)}
        <ellipse cx={H.x} cy={H.y + 30} rx="112" ry="26" fill="url(#wa-mist)" opacity="0.72" />
        <Broadleaf x={H.x - 104} y={H.y + 52} s={0.75} pale />
        <Pine x={H.x - 80} y={H.y + 58} s={0.72} />
      </g>

      {/* 8. 宗门周边：田垄、村舍、乡道 */}
      <g>
        <path
          d={`M ${O.x + 6} ${O.y + 28} C ${O.x + 22} ${O.y + 38}, ${O.x + 34} ${O.y + 52}, ${O.x + 62} ${O.y + 64}`}
          fill="none"
          stroke="rgba(110, 92, 62, .45)"
          strokeWidth="1.2"
          strokeDasharray="3 3"
          strokeLinecap="round"
        />
        <g fill="none" stroke="#84956f" strokeWidth="1" opacity="0.62">
          <ellipse cx={O.x - 14} cy={O.y + 62} rx="46" ry="9.5" fill="rgba(158, 176, 124, .2)" />
          <ellipse cx={O.x - 14} cy={O.y + 62} rx="31" ry="5.8" />
          <ellipse cx={O.x - 14} cy={O.y + 62} rx="16" ry="2.8" />
          <ellipse cx={O.x + 56} cy={O.y + 48} rx="34" ry="7" fill="rgba(158, 176, 124, .16)" />
          <ellipse cx={O.x + 56} cy={O.y + 48} rx="21" ry="4" />
          <ellipse cx={O.x - 58} cy={O.y + 42} rx="27" ry="6" fill="rgba(158, 176, 124, .16)" />
        </g>
        <Hut x={O.x - 22} y={O.y + 40} s={0.92} />
        <Hut x={O.x + 14} y={O.y + 43} s={1.02} />
        <Hut x={O.x + 44} y={O.y + 36} s={0.82} />
        <Pine x={O.x - 72} y={O.y + 38} s={0.62} />
        <Broadleaf x={O.x + 76} y={O.y + 36} s={0.62} />
      </g>

      {/* 9. 妖兽森林（万木妖林） */}
      <g>
        <Pine x={F.x - 100} y={F.y - 28} s={0.7} pale />
        <Broadleaf x={F.x - 70} y={F.y - 32} s={0.65} pale />
        <Pine x={F.x + 100} y={F.y - 30} s={0.65} pale />
        <Broadleaf x={F.x + 116} y={F.y + 30} s={0.7} pale />
        <Pine x={F.x - 52} y={F.y - 34} s={0.9} />
        <Broadleaf x={F.x - 26} y={F.y - 44} s={1} />
        <Pine x={F.x + 2} y={F.y - 38} s={1.05} />
        <Broadleaf x={F.x + 28} y={F.y - 46} s={0.95} warm />
        <Pine x={F.x + 54} y={F.y - 32} s={0.9} />
        <Pine x={F.x + 78} y={F.y - 10} s={1} />
        <Broadleaf x={F.x + 98} y={F.y + 18} s={0.9} />
        <Pine x={F.x + 84} y={F.y + 36} s={1.1} />
        <Broadleaf x={F.x - 78} y={F.y + 16} s={0.95} />
        <Pine x={F.x - 96} y={F.y + 40} s={1} />
        <Broadleaf x={F.x - 56} y={F.y + 36} s={0.85} warm />
        <Pine x={F.x - 18} y={F.y + 54} s={1} />
        <Broadleaf x={F.x + 16} y={F.y + 50} s={0.85} />
        <Pine x={F.x + 40} y={F.y + 60} s={0.95} />
        <ellipse cx={F.x + 4} cy={F.y + 62} rx="128" ry="18" fill="url(#wa-mist)" opacity="0.5" />
      </g>

      {/* 10. 上古战场（沉戟古原）：荒丘、残阵、断剑、裂地 */}
      <g>
        {RUIN_HILLS.map((peak, index) => <Peak key={`ruin-${index}`} s={peak} />)}
        {/* 残破法阵 */}
        <g transform={`translate(${R.x + 6} ${R.y + 68})`} fill="none" stroke="#9a5b43" opacity="0.55">
          <circle r="29" strokeWidth="1.3" strokeDasharray="9 4 2 4 14 5" />
          <circle r="21" strokeWidth="1" />
          <circle r="10" strokeWidth="1" strokeDasharray="3 3" />
          {Array.from({ length: 8 }, (_, i) => {
            const a = (i / 8) * Math.PI * 2;
            return (
              <line
                key={i}
                x1={Math.cos(a) * 12}
                y1={Math.sin(a) * 12}
                x2={Math.cos(a) * 21}
                y2={Math.sin(a) * 21}
                strokeWidth="1"
              />
            );
          })}
          <path d="M-15 0 L0 -17 L15 0 L0 17 Z" strokeWidth="0.9" opacity="0.75" />
        </g>
        <BrokenSword x={R.x + 6} y={R.y + 76} s={1.3} tilt={-6} />
        <BrokenSword x={R.x - 78} y={R.y + 22} s={0.95} tilt={-16} />
        <BrokenSword x={R.x + 68} y={R.y - 40} s={0.9} tilt={14} />
        <BrokenSword x={R.x - 58} y={R.y + 56} s={0.8} tilt={9} />
        <g fill="none" stroke="#7b5136" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" opacity="0.62">
          <path d={`M ${R.x - 88} ${R.y + 34} l 10 6 l -5 8 l 12 5`} />
          <path d={`M ${R.x + 60} ${R.y + 40} l 8 7 l -4 7 l 10 4`} />
          <path d={`M ${R.x + 36} ${R.y - 54} l 8 5 l 4 -4`} />
        </g>
        <ellipse cx={R.x} cy={R.y + 44} rx="96" ry="16" fill="url(#wa-mist)" opacity="0.42" />
      </g>

      {/* 11. 天外秘境：浮空仙岛、云气、小舟 */}
      <g>
        <FloatingIsle x={S.x + 38} y={S.y - 60} s={0.95} />
        <FloatingIsle x={S.x + 46} y={S.y + 64} s={0.58} />
        <Cloud x={S.x - 24} y={S.y - 40} s={0.62} />
        <Cloud x={S.x + 30} y={S.y + 34} s={0.52} flip />
        <Cloud x={S.x - 44} y={S.y + 84} s={0.46} />
        <Boat x={S.x + 16} y={S.y + 96} s={0.95} />
        <g fill="#e2bd6c" opacity="0.8">
          <circle cx={S.x + 62} cy={S.y - 82} r="1.3" />
          <circle cx={S.x + 82} cy={S.y - 58} r="1" />
          <circle cx={S.x + 20} cy={S.y - 90} r="1" />
          <circle cx={S.x + 72} cy={S.y - 40} r="0.9" />
        </g>
      </g>

      {/* 12. 全图云气与飞鸟 */}
      <g>
        <Cloud x={112} y={152} s={0.52} />
        <Cloud x={592} y={56} s={0.62} />
        <Cloud x={416} y={286} s={0.46} flip />
        <Cloud x={74} y={286} s={0.42} />
        <Cloud x={744} y={346} s={0.46} flip />
        <Bird x={604} y={82} s={1} />
        <Bird x={622} y={92} s={0.85} />
        <Bird x={638} y={76} s={0.9} />
        <Bird x={270} y={116} s={0.8} />
        <Bird x={286} y={106} s={0.7} />
      </g>

      {/* 13. 山水题字不画在这里：由 RegionPanel 用 HTML 绝对定位叠在地图上，
             这样窄屏下 SVG 被拉伸时文字也不会跟着变形，始终清晰可读。 */}

      {/* 14. 纸纹颗粒（最上层，给整幅画压一层旧纸质感） */}
      <rect width={ATLAS_WIDTH} height={ATLAS_HEIGHT} filter="url(#wa-grain)" opacity="0.3" />
      <rect width={ATLAS_WIDTH} height={ATLAS_HEIGHT} fill="url(#wa-vignette)" opacity="0.6" />
    </svg>
  );
};

export default WorldAtlasBackdrop;
