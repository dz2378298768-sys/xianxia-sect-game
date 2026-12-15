import React, { useState } from 'react';
import { isMusicEnabled, setMusicEnabled } from '@/utils/audio';

/**
 * 顶栏声音快捷开关——设置面板藏在机关匣深处，这里给一个一眼可见、一点即用的音乐开关。
 * 与 SystemMenu 设置面板共用 audio 单例，状态实时同步。
 */
export const QuickSoundButton: React.FC = () => {
  const [on, setOn] = useState(() => isMusicEnabled());
  const toggle = () => {
    const next = !on;
    setOn(next);
    setMusicEnabled(next);
  };
  return (
    <button
      className="quick-sound-btn"
      onClick={toggle}
      title={on ? '关闭音乐' : '开启音乐'}
      aria-label={on ? '关闭音乐' : '开启音乐'}
      aria-pressed={on}
    >
      {on ? (
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M11 5 6 9H3v6h3l5 4V5z" />
          <path d="M15.5 8.5a5 5 0 0 1 0 7" />
          <path d="M18.5 5.5a9 9 0 0 1 0 13" />
        </svg>
      ) : (
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M11 5 6 9H3v6h3l5 4V5z" />
          <path d="m16 9 5 6M21 9l-5 6" />
        </svg>
      )}
    </button>
  );
};
