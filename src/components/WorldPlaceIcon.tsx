import React from 'react';

/**
 * 九州图上的地点插图：模仿《觅长生》大地图的做法，
 * 每个地名都直接画成坐落在对应地貌上的小建筑/山水图标，
 * 名字贴在图标下方，而不是悬浮一张文字卡片。
 * 全部为手写 SVG，改色改形只动这里的 path，不需要重新生成图片。
 */
export type PlaceKind =
  | 'gate' | 'village' | 'valley' | 'forest' | 'ruins' | 'secret'
  | 'snow' | 'marsh' | 'canyon' | 'port'
  | 'sectRighteous' | 'sectDemonic' | 'sectNeutral';

/** 世界区域 → 插图种类 */
// eslint-disable-next-line react-refresh/only-export-components
export const REGION_PLACE_KIND: Record<string, PlaceKind> = {
  home: 'gate',
  outer: 'village',
  vein: 'valley',
  forest: 'forest',
  ruins: 'ruins',
  secret: 'secret',
  snow: 'snow',
  marsh: 'marsh',
  canyon: 'canyon',
  port: 'port',
};

/** 宗门阵营 → 建筑风格（正道青瓦重檐、魔道血色危楼、中立蓝灰水榭） */
// eslint-disable-next-line react-refresh/only-export-components
export function sectPlaceKind(alignment: 'righteous' | 'demonic' | 'neutral'): PlaceKind {
  if (alignment === 'righteous') return 'sectRighteous';
  if (alignment === 'demonic') return 'sectDemonic';
  return 'sectNeutral';
}

const Shadow: React.FC = () => <ellipse cx="36" cy="62" rx="26" ry="5.5" fill="rgba(48,38,24,.24)" />;

const Gate: React.FC = () => (
  <>
    <Shadow />
    {/* 两侧院墙 */}
    <path d="M8 47 L20 47 L20 56 L8 56 Z" fill="#eadcc0" stroke="#7a6a50" strokeWidth="1" />
    <path d="M52 47 L64 47 L64 56 L52 56 Z" fill="#eadcc0" stroke="#7a6a50" strokeWidth="1" />
    <path d="M6 47 Q13 45 20 42 L20 46 Z" fill="#3b6e66" stroke="#234843" strokeWidth="0.8" />
    <path d="M52 42 Q59 45 66 47 L52 46 Z" fill="#3b6e66" stroke="#234843" strokeWidth="0.8" />
    {/* 石阶 */}
    <rect x="12" y="56" width="48" height="5" rx="1" fill="#cfc0a0" stroke="#7a6a50" strokeWidth="1" />
    <rect x="18" y="52" width="36" height="4" fill="#e2d5b6" stroke="#7a6a50" strokeWidth="1" />
    {/* 朱柱 */}
    <rect x="21" y="32" width="5.5" height="21" fill="#a63b2c" stroke="#5e2119" strokeWidth="1" />
    <rect x="45.5" y="32" width="5.5" height="21" fill="#a63b2c" stroke="#5e2119" strokeWidth="1" />
    <rect x="28.5" y="36" width="3" height="17" fill="#b84a36" stroke="#5e2119" strokeWidth="0.8" />
    <rect x="40.5" y="36" width="3" height="17" fill="#b84a36" stroke="#5e2119" strokeWidth="0.8" />
    {/* 门楣与匾额 */}
    <rect x="18" y="31" width="36" height="4.5" fill="#7e2b21" stroke="#4d1812" strokeWidth="0.8" />
    <rect x="29.5" y="36" width="13" height="8" fill="#f0dca6" stroke="#7a4a28" strokeWidth="0.9" />
    <circle cx="36" cy="40" r="2.2" fill="#a63b2c" />
    {/* 青瓦飞檐 */}
    <path d="M6 31 Q13 29 17 22 Q26 15 36 13 Q46 15 55 22 Q59 29 66 31 Q60 34 55 32.5 L17 32.5 Q12 34 6 31 Z" fill="#2f6f68" stroke="#1d4742" strokeWidth="1.1" strokeLinejoin="round" />
    <path d="M25 18 Q36 11 47 18" fill="none" stroke="#d9b25c" strokeWidth="1.6" strokeLinecap="round" />
    <path d="M36 13 L36 8" stroke="#d9b25c" strokeWidth="1.6" strokeLinecap="round" />
    <circle cx="36" cy="7" r="1.8" fill="#d9b25c" stroke="#8a6420" strokeWidth="0.6" />
    {/* 灯笼 */}
    <circle cx="15" cy="45" r="2.3" fill="#e6a94a" stroke="#8a5a1e" strokeWidth="0.7" />
    <circle cx="57" cy="45" r="2.3" fill="#e6a94a" stroke="#8a5a1e" strokeWidth="0.7" />
  </>
);

const Village: React.FC = () => (
  <>
    <Shadow />
    {/* 田垄 */}
    <g fill="none" stroke="#8fa85a" strokeWidth="1.6" opacity="0.78" strokeLinecap="round">
      <path d="M5 58 Q15 54 25 58" />
      <path d="M47 59 Q57 55 67 59" />
      <path d="M9 61 Q19 57 29 61" />
      <path d="M50 62 Q58 59 66 62" />
    </g>
    {/* 后屋 */}
    <rect x="11" y="40" width="23" height="15" fill="#f2e6c8" stroke="#6e5a40" strokeWidth="1" />
    <path d="M7 41 L22.5 28 L39 41 Z" fill="#7d5b3d" stroke="#4f3924" strokeWidth="1" strokeLinejoin="round" />
    <rect x="19" y="46" width="5" height="9" fill="#8a6a48" stroke="#4f3924" strokeWidth="0.7" />
    <rect x="27" y="44" width="4.5" height="4.5" fill="#b9d0c4" stroke="#4f3924" strokeWidth="0.7" />
    {/* 前屋红瓦 */}
    <rect x="37" y="42" width="23" height="13" fill="#f6ebd0" stroke="#6e5a40" strokeWidth="1" />
    <path d="M33 43 L48.5 31 L65 43 Z" fill="#a85a3b" stroke="#5c2e1d" strokeWidth="1" strokeLinejoin="round" />
    <rect x="44" y="46" width="5" height="9" fill="#8a6a48" stroke="#4f3924" strokeWidth="0.7" />
    <rect x="52" y="46" width="4.5" height="4" fill="#b9d0c4" stroke="#4f3924" strokeWidth="0.7" />
    {/* 草垛与树 */}
    <path d="M2 56 Q6 47 11 56 Z" fill="#d9b25c" stroke="#8a6420" strokeWidth="0.8" />
    <path d="M66 54 L66 45" stroke="#5d4a32" strokeWidth="2" />
    <circle cx="66" cy="41" r="6" fill="#5c8a5a" stroke="#33553a" strokeWidth="1" />
    <circle cx="62.5" cy="43" r="3.6" fill="#72a066" />
  </>
);

const Valley: React.FC = () => (
  <>
    <defs>
      <linearGradient id="wp-valley-a" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#9ccab8" /><stop offset="1" stopColor="#2f6b60" />
      </linearGradient>
      <linearGradient id="wp-valley-b" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#b4dcc9" /><stop offset="1" stopColor="#3d7f72" />
      </linearGradient>
    </defs>
    <Shadow />
    {/* 左峰 */}
    <path d="M4 60 L20 24 Q22 20 24 24 L38 60 Z" fill="url(#wp-valley-a)" stroke="#1f4a43" strokeWidth="1.2" strokeLinejoin="round" />
    <path d="M20 24 L26 34 Q22 36 17 34 Z" fill="rgba(248,246,232,.78)" />
    {/* 右峰 */}
    <path d="M34 60 L47 20 Q49 16 51 20 L68 60 Z" fill="url(#wp-valley-b)" stroke="#1f4a43" strokeWidth="1.2" strokeLinejoin="round" />
    <path d="M47 20 L54 32 Q49 34 43 32 Z" fill="rgba(248,246,232,.8)" />
    <path d="M20 27 L16 43 M47 23 L42 41" stroke="rgba(240,250,240,.35)" strokeWidth="1" fill="none" />
    {/* 峡谷洞口与灵泉 */}
    <path d="M29 60 Q31 48 36 44 Q41 48 43 60 Z" fill="#1c3d3a" stroke="#12302c" strokeWidth="1" />
    <path d="M36 50 C35 54 32 56 30 60 L42 60 C40 56 37 54 36 50 Z" fill="#9fe3e0" opacity="0.9" />
    <circle cx="36" cy="49" r="2.4" fill="#d8fbf2" />
    <g fill="#f2d27a">
      <circle cx="26" cy="38" r="1.1" /><circle cx="58" cy="34" r="1" />
      <circle cx="45" cy="46" r="0.9" /><circle cx="13" cy="50" r="0.8" />
    </g>
    <ellipse cx="36" cy="60" rx="24" ry="4" fill="rgba(240,248,240,.5)" />
  </>
);

const Forest: React.FC = () => (
  <>
    <defs>
      <radialGradient id="wp-forest-canopy" cx="0.35" cy="0.3">
        <stop offset="0" stopColor="#92cc80" /><stop offset="1" stopColor="#2e6a48" />
      </radialGradient>
    </defs>
    <Shadow />
    {/* 古树 */}
    <path d="M31 60 C32 52 29 46 27 40 L45 40 C43 46 40 52 41 60 Z" fill="#6d4a2e" stroke="#3d2818" strokeWidth="1.2" />
    <path d="M31 60 L25 62 M41 60 L47 62" stroke="#3d2818" strokeWidth="1.6" strokeLinecap="round" />
    <circle cx="22" cy="34" r="12" fill="#3b7a55" stroke="#1f4a33" strokeWidth="1.1" />
    <circle cx="50" cy="34" r="12" fill="#3b7a55" stroke="#1f4a33" strokeWidth="1.1" />
    <circle cx="36" cy="26" r="16" fill="url(#wp-forest-canopy)" stroke="#1f4a33" strokeWidth="1.2" />
    <circle cx="29" cy="24" r="6" fill="rgba(166,214,134,.5)" />
    <circle cx="44" cy="30" r="5" fill="rgba(166,214,134,.35)" />
    {/* 灵果 */}
    <g fill="#f0c257" stroke="#8a6420" strokeWidth="0.5">
      <circle cx="24" cy="36" r="1.6" /><circle cx="49" cy="38" r="1.6" />
      <circle cx="36" cy="21" r="1.5" /><circle cx="43" cy="27" r="1.2" />
    </g>
    {/* 树下的白狐（妖兽） */}
    <path d="M49 59 Q51 52 58 53 Q64 54 62 59 Z" fill="#efe6d2" stroke="#6b5a44" strokeWidth="0.9" />
    <path d="M61 55 Q67 50 67 58 Q64 57 62 58 Z" fill="#efe6d2" stroke="#6b5a44" strokeWidth="0.8" />
    <path d="M53 52 L54 49 L56 52 M57 52 L59 49 L59.5 52.5" fill="#efe6d2" stroke="#6b5a44" strokeWidth="0.7" />
    <circle cx="56" cy="54.6" r="0.9" fill="#b23a2c" />
    {/* 草丛 */}
    <path d="M7 60 Q9 55 11 60 M13 60 Q15 56 17 60 M41 61 Q43 57 45 61" fill="none" stroke="#4d7f55" strokeWidth="1.2" strokeLinecap="round" />
  </>
);

const Ruins: React.FC = () => (
  <>
    <defs>
      <linearGradient id="wp-ruins-blade" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stopColor="#cdd4d6" /><stop offset="1" stopColor="#7e8a90" />
      </linearGradient>
    </defs>
    <Shadow />
    {/* 残阵 */}
    <ellipse cx="36" cy="58" rx="26" ry="7" fill="none" stroke="#e0b86a" strokeWidth="1.2" strokeDasharray="4 3" opacity="0.85" />
    <ellipse cx="36" cy="58" rx="17" ry="4.5" fill="none" stroke="#b0503a" strokeWidth="1" opacity="0.8" />
    {/* 断碑与残柱 */}
    <path d="M9 58 L10 40 L16 36 L22 41 L21 58 Z" fill="#a99a86" stroke="#5b4a3a" strokeWidth="1.1" strokeLinejoin="round" />
    <path d="M13 44 L17 46 M12 50 L18 49" stroke="#6b5a48" strokeWidth="0.9" />
    <rect x="56" y="44" width="8" height="15" fill="#b3a38c" stroke="#5b4a3a" strokeWidth="1" />
    <path d="M54 44 L66 44 L64 40 L56 40 Z" fill="#9c8a70" stroke="#5b4a3a" strokeWidth="1" />
    {/* 断剑 */}
    <g transform="rotate(-9 36 42)">
      <path d="M32.5 55 L34 30 L36.5 23 L38 30 L39.5 55 Z" fill="url(#wp-ruins-blade)" stroke="#46525a" strokeWidth="1.1" strokeLinejoin="round" />
      <path d="M38 41 L40 45 L37.5 47" fill="none" stroke="#46525a" strokeWidth="1" />
      <rect x="28.5" y="33" width="15.5" height="3.2" rx="1" fill="#b3853f" stroke="#5e421c" strokeWidth="0.9" />
      <rect x="34.8" y="16" width="3.4" height="17" fill="#6b4426" stroke="#3d2513" strokeWidth="0.9" />
      <circle cx="36.5" cy="15" r="2.2" fill="#b3853f" stroke="#5e421c" strokeWidth="0.8" />
    </g>
    {/* 余烬与裂地 */}
    <g fill="#e8903a">
      <circle cx="24" cy="30" r="1.2" /><circle cx="54" cy="28" r="1" />
      <circle cx="49" cy="51" r="0.9" /><circle cx="19" cy="52" r="0.8" />
    </g>
    <path d="M5 55 l6 3 l-3 3 M55 57 l6 -2 l3 3" fill="none" stroke="#7b5136" strokeWidth="1" opacity="0.7" />
  </>
);

const Secret: React.FC = () => (
  <>
    <defs>
      <radialGradient id="wp-secret-halo">
        <stop offset="0" stopColor="#ffe9a8" stopOpacity="0.92" />
        <stop offset="0.6" stopColor="#f6d27a" stopOpacity="0.36" />
        <stop offset="1" stopColor="#f6d27a" stopOpacity="0" />
      </radialGradient>
      <linearGradient id="wp-secret-rock" x1="0" y1="0" x2="0.6" y2="1">
        <stop offset="0" stopColor="#b3a680" /><stop offset="1" stopColor="#5c5a4a" />
      </linearGradient>
    </defs>
    <circle cx="36" cy="33" r="31" fill="url(#wp-secret-halo)" />
    {/* 浮空岛 */}
    <path d="M14 40 Q36 32 58 40 Q54 50 45 56 L36 63 L27 56 Q18 50 14 40 Z" fill="url(#wp-secret-rock)" stroke="#3f3d30" strokeWidth="1.1" strokeLinejoin="round" />
    <path d="M14 40 Q36 36 58 40 Q50 45 36 46 Q22 45 14 40 Z" fill="#7fb589" stroke="#35573c" strokeWidth="1" />
    {/* 紫檐仙亭 */}
    <rect x="31" y="30" width="10" height="11" fill="#f6ecd4" stroke="#6a5840" strokeWidth="0.9" />
    <rect x="34.5" y="34" width="3" height="7" fill="#8a5a3a" />
    <path d="M23 31 Q30 27 36 20 Q42 27 49 31 Q42 32.5 36 32 Q30 32.5 23 31 Z" fill="#8a58a0" stroke="#4d2c5c" strokeWidth="1" strokeLinejoin="round" />
    <path d="M36 20 L36 14" stroke="#e2bd6c" strokeWidth="1.5" strokeLinecap="round" />
    <circle cx="36" cy="13" r="2" fill="#f0cf78" stroke="#9a7426" strokeWidth="0.6" />
    {/* 岛缘飞瀑 */}
    <path d="M21 44 Q19 52 17 58" fill="none" stroke="#a9e6e2" strokeWidth="2.2" strokeLinecap="round" opacity="0.85" />
    <path d="M51 45 Q54 51 55 56" fill="none" stroke="#a9e6e2" strokeWidth="1.8" strokeLinecap="round" opacity="0.8" />
    {/* 云气 */}
    <path d="M8 51 Q3 51 4 47 Q6 44 10 46 Q12 41 17 43 Q21 46 17 49 Q21 50 18 53 Z" fill="rgba(248,243,228,.9)" stroke="rgba(120,108,84,.5)" strokeWidth="0.7" />
    <path d="M52 56 Q48 56 49 52 Q51 49 55 51 Q58 47 63 49 Q67 52 63 54 Q67 55 64 58 Z" fill="rgba(248,243,228,.9)" stroke="rgba(120,108,84,.5)" strokeWidth="0.7" />
    {/* 灵光 */}
    <g fill="#ffe08a">
      <circle cx="12" cy="28" r="1.5" /><circle cx="60" cy="24" r="1.3" />
      <circle cx="55" cy="14" r="1" /><circle cx="18" cy="18" r="1" /><circle cx="65" cy="36" r="1" />
    </g>
  </>
);

const SectRighteous: React.FC = () => (
  <>
    <Shadow />
    {/* 台基 */}
    <rect x="8" y="55" width="56" height="6" fill="#d6c7a4" stroke="#7a6a50" strokeWidth="1" />
    <rect x="14" y="51" width="44" height="4.5" fill="#e8dabb" stroke="#7a6a50" strokeWidth="1" />
    {/* 底层殿身 */}
    <rect x="20" y="36" width="32" height="16" fill="#f4e9d0" stroke="#6b5941" strokeWidth="1" />
    <g stroke="#a63b2c" strokeWidth="2.4"><path d="M24 37 L24 51" /><path d="M36 37 L36 51" /><path d="M48 37 L48 51" /></g>
    <rect x="32.5" y="42" width="7" height="10" fill="#7e3a26" stroke="#4d1f12" strokeWidth="0.8" />
    {/* 下层飞檐 */}
    <path d="M6 37 Q14 35 18 28 Q27 22 36 20 Q45 22 54 28 Q58 35 66 37 Q58 39.5 53 38 L19 38 Q14 39.5 6 37 Z" fill="#2f6f68" stroke="#1c4640" strokeWidth="1.1" strokeLinejoin="round" />
    <path d="M13 36 Q20 34 24 29 M59 36 Q52 34 48 29" fill="none" stroke="rgba(240,250,240,.4)" strokeWidth="1" />
    {/* 上层阁楼 */}
    <rect x="28" y="22" width="16" height="10" fill="#f4e9d0" stroke="#6b5941" strokeWidth="0.9" />
    <path d="M19 23 Q27 19 36 12 Q45 19 53 23 Q45 25 36 24.5 Q27 25 19 23 Z" fill="#3d857a" stroke="#1c4640" strokeWidth="1" strokeLinejoin="round" />
    <path d="M36 12 L36 6" stroke="#d9b25c" strokeWidth="1.6" strokeLinecap="round" />
    <circle cx="36" cy="5.5" r="2.2" fill="#f0cf78" stroke="#9a7426" strokeWidth="0.7" />
    <circle cx="16" cy="40" r="2" fill="#e6a94a" stroke="#8a5a1e" strokeWidth="0.7" />
    <circle cx="56" cy="40" r="2" fill="#e6a94a" stroke="#8a5a1e" strokeWidth="0.7" />
  </>
);

const SectDemonic: React.FC = () => (
  <>
    <defs>
      <radialGradient id="wp-demonic-glow">
        <stop offset="0" stopColor="#e8603c" stopOpacity="0.55" /><stop offset="1" stopColor="#e8603c" stopOpacity="0" />
      </radialGradient>
    </defs>
    <circle cx="36" cy="40" r="28" fill="url(#wp-demonic-glow)" />
    <Shadow />
    {/* 崖基 */}
    <path d="M8 58 L16 46 L24 50 L30 42 L42 46 L50 40 L58 48 L64 58 Z" fill="#3f3644" stroke="#1f1a26" strokeWidth="1.1" strokeLinejoin="round" />
    {/* 主塔 */}
    <path d="M27 52 L29 26 L43 26 L45 52 Z" fill="#5a3648" stroke="#2a1826" strokeWidth="1.1" strokeLinejoin="round" />
    <path d="M32 52 L32 42 Q36 38 40 42 L40 52 Z" fill="#2a1826" />
    <rect x="31.5" y="30" width="3.5" height="4" fill="#f29a48" stroke="#7a3a18" strokeWidth="0.6" />
    <rect x="38" y="30" width="3.5" height="4" fill="#f29a48" stroke="#7a3a18" strokeWidth="0.6" />
    {/* 尖刺妖檐 */}
    <path d="M12 28 Q22 27 27 17 L31 22 L36 9 L41 22 L45 17 Q50 27 60 28 Q50 31 44 29.5 L28 29.5 Q22 31 12 28 Z" fill="#7d2c3c" stroke="#3a1420" strokeWidth="1.1" strokeLinejoin="round" />
    <path d="M36 9 L36 4" stroke="#d05a4a" strokeWidth="1.6" strokeLinecap="round" />
    {/* 血红幡旗 */}
    <path d="M16 44 L16 30" stroke="#2a1826" strokeWidth="1.6" />
    <path d="M16 31 L24 34 L16 38 Z" fill="#a83c3c" stroke="#4d1616" strokeWidth="0.7" />
    <path d="M56 46 L56 33" stroke="#2a1826" strokeWidth="1.6" />
    <path d="M56 34 L48 37 L56 41 Z" fill="#a83c3c" stroke="#4d1616" strokeWidth="0.7" />
    {/* 魔火 */}
    <g fill="#c06ad0">
      <circle cx="12" cy="36" r="1.2" /><circle cx="61" cy="38" r="1.1" />
      <circle cx="24" cy="20" r="1" /><circle cx="49" cy="21" r="1" />
    </g>
  </>
);

const SectNeutral: React.FC = () => (
  <>
    <Shadow />
    {/* 小丘 */}
    <path d="M4 60 Q36 48 68 60 Z" fill="#8fae8e" stroke="#4f6e55" strokeWidth="1" />
    {/* 水榭廊台 */}
    <rect x="14" y="52" width="44" height="4" fill="#d9cdb0" stroke="#6e624c" strokeWidth="0.9" />
    {/* 主阁 */}
    <rect x="23" y="37" width="26" height="16" fill="#f2ecda" stroke="#5f5a4c" strokeWidth="1" />
    <g stroke="#4a7086" strokeWidth="2"><path d="M27 38 L27 52" /><path d="M36 38 L36 52" /><path d="M45 38 L45 52" /></g>
    <rect x="32.5" y="44" width="7" height="9" fill="#3d5c70" stroke="#223a48" strokeWidth="0.8" />
    {/* 青瓦飞檐 */}
    <path d="M8 38 Q16 36 20 30 Q28 25 36 23 Q44 25 52 30 Q56 36 64 38 Q56 40.5 51 39 L21 39 Q16 40.5 8 38 Z" fill="#4a7389" stroke="#284556" strokeWidth="1.1" strokeLinejoin="round" />
    <path d="M22 30 Q36 20 50 30" fill="none" stroke="rgba(235,244,246,.45)" strokeWidth="1.1" />
    <circle cx="36" cy="21" r="2" fill="#d9c07a" stroke="#8a7030" strokeWidth="0.6" />
    {/* 旗杆 */}
    <path d="M62 50 L62 24" stroke="#4a4034" strokeWidth="1.5" />
    <path d="M62 25 L71 28 L62 33 Z" fill="#5f8fa0" stroke="#2f5361" strokeWidth="0.7" />
    {/* 水纹 */}
    <path d="M8 62 Q16 60 24 62 M44 63 Q54 61 64 63" fill="none" stroke="#7fb6b0" strokeWidth="1.3" strokeLinecap="round" opacity="0.8" />
  </>
);

/* ---------- 外地四境：雪原 / 黑水泽 / 赤砂矿谷 / 沧浪渡 ---------- */

const Snow: React.FC = () => (
  <>
    <defs>
      <linearGradient id="wp-snow-a" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#f4f8fb" /><stop offset="1" stopColor="#8fb3c6" />
      </linearGradient>
      <linearGradient id="wp-snow-b" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#e8f2f7" /><stop offset="1" stopColor="#6f95ab" />
      </linearGradient>
    </defs>
    <Shadow />
    {/* 后峰（雪帽） */}
    <path d="M28 60 L44 22 Q46 18 48 22 L64 60 Z" fill="url(#wp-snow-a)" stroke="#3f6178" strokeWidth="1.1" strokeLinejoin="round" />
    <path d="M44 22 L50 34 Q46 36 41 34 Z" fill="#fbfeff" />
    {/* 前峰 */}
    <path d="M6 60 L22 30 Q24 26 26 30 L42 60 Z" fill="url(#wp-snow-b)" stroke="#3f6178" strokeWidth="1.2" strokeLinejoin="round" />
    <path d="M22 30 L28 42 Q24 44 18 42 Z" fill="#f7fcff" />
    <path d="M22 36 L19 50 M28 40 L31 52" stroke="rgba(255,255,255,.55)" strokeWidth="1" fill="none" strokeLinecap="round" />
    {/* 雪线松与飘雪 */}
    <path d="M57 58 L57 50 M53 54 L57 48 L61 54 M54 57 L57 53 L60 57" stroke="#3a5a66" strokeWidth="1.3" fill="none" strokeLinecap="round" />
    <g fill="#ffffff" opacity="0.9">
      <circle cx="10" cy="20" r="1.3" /><circle cx="54" cy="12" r="1.1" />
      <circle cx="33" cy="14" r="1" /><circle cx="64" cy="30" r="1" /><circle cx="14" cy="42" r="0.9" />
    </g>
  </>
);

const Marsh: React.FC = () => (
  <>
    <defs>
      <linearGradient id="wp-marsh-water" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#a9d3c8" /><stop offset="1" stopColor="#557f7f" />
      </linearGradient>
    </defs>
    <Shadow />
    {/* 水面 */}
    <ellipse cx="36" cy="55" rx="30" ry="9" fill="url(#wp-marsh-water)" stroke="#35595c" strokeWidth="1" />
    <path d="M12 55 Q20 51 28 55 M36 58 Q46 54 56 58 M22 60 Q30 57 38 60" fill="none" stroke="rgba(240,250,246,.6)" strokeWidth="1" strokeLinecap="round" />
    {/* 芦苇丛 */}
    <g stroke="#5c7a3e" strokeWidth="1.8" strokeLinecap="round" fill="none">
      <path d="M14 52 Q12 38 15 26" /><path d="M20 52 Q19 40 22 30" /><path d="M26 53 Q27 42 25 34" />
      <path d="M52 52 Q54 38 51 28" /><path d="M58 53 Q60 41 58 32" />
    </g>
    <g stroke="#8a6a3c" strokeWidth="2.2" strokeLinecap="round">
      <path d="M14 30 L14 24" /><path d="M22 33 L22 28" /><path d="M52 32 L52 26" /><path d="M58 35 L58 30" />
    </g>
    {/* 水榭小亭 */}
    <rect x="30" y="40" width="16" height="10" fill="#f3e7cd" stroke="#5b4a36" strokeWidth="1" />
    <path d="M25 41 Q33 35 38 30 Q43 35 51 41 Q43 42.5 38 42 Q33 42.5 25 41 Z" fill="#3f776c" stroke="#1f4a44" strokeWidth="1" strokeLinejoin="round" />
    <rect x="36" y="44" width="4" height="6" fill="#8a5a3a" />
    <path d="M38 30 L38 25" stroke="#d9b25c" strokeWidth="1.4" strokeLinecap="round" />
    {/* 渔舟 */}
    <path d="M8 60 Q14 64 22 60 Z" fill="#6d5541" stroke="#4f3d2d" strokeWidth="0.9" />
    <path d="M15 60 L15 52" stroke="#4f3d2d" strokeWidth="1" />
  </>
);

const Canyon: React.FC = () => (
  <>
    <defs>
      <linearGradient id="wp-canyon-cliff" x1="0" y1="0" x2="0.8" y2="1">
        <stop offset="0" stopColor="#d38a5f" /><stop offset="1" stopColor="#8a4630" />
      </linearGradient>
    </defs>
    <Shadow />
    {/* 赤崖两壁 */}
    <path d="M4 60 L8 34 L18 28 L26 36 L28 60 Z" fill="url(#wp-canyon-cliff)" stroke="#5c2c1d" strokeWidth="1.1" strokeLinejoin="round" />
    <path d="M44 60 L46 32 L56 24 L66 32 L68 60 Z" fill="url(#wp-canyon-cliff)" stroke="#5c2c1d" strokeWidth="1.1" strokeLinejoin="round" />
    <path d="M10 42 L20 40 M12 50 L22 48 M48 40 L60 42 M50 49 L62 51" stroke="rgba(255,220,190,.45)" strokeWidth="1" fill="none" strokeLinecap="round" />
    {/* 矿洞入口 */}
    <path d="M28 60 L28 46 Q36 36 44 46 L44 60 Z" fill="#3a2118" stroke="#5c2c1d" strokeWidth="1" />
    <path d="M32 60 L32 50 Q36 45 40 50 L40 60 Z" fill="#1f120d" />
    {/* 矿车与矿石 */}
    <rect x="30" y="55" width="12" height="6" rx="1" fill="#6b5a48" stroke="#33281d" strokeWidth="0.9" />
    <circle cx="32" cy="61.5" r="2" fill="#3b2f24" /><circle cx="40" cy="61.5" r="2" fill="#3b2f24" />
    <g fill="#f0b24a" stroke="#8a5e1c" strokeWidth="0.6">
      <circle cx="34" cy="54" r="2" /><circle cx="38" cy="53.4" r="1.8" /><circle cx="36.4" cy="51.6" r="1.5" />
    </g>
    <g fill="#e8903a" opacity="0.85"><circle cx="16" cy="22" r="1.1" /><circle cx="58" cy="18" r="1.2" /><circle cx="64" cy="44" r="0.9" /></g>
  </>
);

const Port: React.FC = () => (
  <>
    <defs>
      <linearGradient id="wp-port-water" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#9fd0cc" /><stop offset="1" stopColor="#4f808a" />
      </linearGradient>
    </defs>
    <Shadow />
    {/* 水岸 */}
    <ellipse cx="36" cy="57" rx="31" ry="8" fill="url(#wp-port-water)" stroke="#2f5a63" strokeWidth="1" />
    <path d="M8 56 Q16 52 24 56 M26 60 Q36 56 46 60 M48 56 Q57 52 65 56" fill="none" stroke="rgba(240,250,248,.62)" strokeWidth="1" strokeLinecap="round" />
    {/* 木栈桥 */}
    <path d="M8 50 L52 44 L52 48 L8 54 Z" fill="#b9946a" stroke="#5d4630" strokeWidth="1" />
    <g stroke="#6b5038" strokeWidth="1.8" strokeLinecap="round">
      <path d="M14 53 L14 60" /><path d="M28 51 L28 59" /><path d="M42 49 L42 57" />
    </g>
    {/* 渡口牌楼 */}
    <rect x="46" y="30" width="3" height="18" fill="#7e2b21" stroke="#4d1812" strokeWidth="0.7" />
    <rect x="58" y="30" width="3" height="18" fill="#7e2b21" stroke="#4d1812" strokeWidth="0.7" />
    <path d="M41 31 Q50 27 54 22 Q58 27 66 31 Q58 33 53.5 32.4 L46.5 32.4 Q44 33 41 31 Z" fill="#2f6f68" stroke="#1c4640" strokeWidth="1" strokeLinejoin="round" />
    <rect x="50" y="31" width="10" height="4" fill="#f0dca6" stroke="#7a4a28" strokeWidth="0.7" />
    <circle cx="55" cy="33" r="1.4" fill="#a63b2c" />
    <circle cx="47" cy="36" r="1.7" fill="#e6a94a" stroke="#8a5a1e" strokeWidth="0.6" />
    <circle cx="60" cy="36" r="1.7" fill="#e6a94a" stroke="#8a5a1e" strokeWidth="0.6" />
    {/* 渡船 */}
    <path d="M22 47 Q28 53 40 47 Z" fill="#6d5541" stroke="#4f3d2d" strokeWidth="0.9" />
    <path d="M31 47 L31 34" stroke="#456461" strokeWidth="1.2" />
    <path d="M32 35 Q41 40 32 45 Z" fill="#f6efdc" stroke="#456461" strokeWidth="0.7" />
  </>
);

const ICONS: Record<PlaceKind, React.FC> = {
  gate: Gate,
  village: Village,
  valley: Valley,
  forest: Forest,
  ruins: Ruins,
  secret: Secret,
  snow: Snow,
  marsh: Marsh,
  canyon: Canyon,
  port: Port,
  sectRighteous: SectRighteous,
  sectDemonic: SectDemonic,
  sectNeutral: SectNeutral,
};

export const WorldPlaceIcon: React.FC<{ kind: PlaceKind }> = ({ kind }) => {
  const Icon = ICONS[kind] ?? Gate;
  return (
    <svg viewBox="0 0 72 70" aria-hidden="true" focusable="false">
      <Icon />
    </svg>
  );
};

export default WorldPlaceIcon;
