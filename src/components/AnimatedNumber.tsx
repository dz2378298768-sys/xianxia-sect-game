/**
 * 数值滚动与变化闪光。
 *
 * 体检结论里最要命的一条：玩家点完操作后要等一整个月才有新结果，中间没有可感知的进展。
 * 这个组件让任何数值变化都立刻可见：
 *   - 数值按 400–800ms 缓动滚动到新值，不瞬间跳变
 *   - 增加时翡翠色闪光，减少时朱砂色闪光
 *   - 变化量以角标形式短暂浮出
 *
 * 用法：
 *   <AnimatedNumber value={spiritStones} />
 *   <AnimatedNumber value={netIncome} format={v => `${v >= 0 ? '+' : ''}${v}`} />
 */

import React, { useEffect, useRef, useState } from 'react';

interface Props {
  value: number;
  /** 小数位，默认 0 */
  decimals?: number;
  /** 自定义格式化，默认取整加千分位 */
  format?: (v: number) => string;
  /** 滚动时长（ms），默认按数值大小在 400–800 之间取值 */
  duration?: number;
  /** 变化时是否显示增减角标 */
  showDelta?: boolean;
  className?: string;
}

const MIN_DURATION = 400;
const MAX_DURATION = 800;

export const AnimatedNumber: React.FC<Props> = ({
  value,
  decimals = 0,
  format,
  duration,
  showDelta = false,
  className = '',
}) => {
  const [display, setDisplay] = useState(value);
  const [flash, setFlash] = useState<'up' | 'down' | null>(null);
  const [delta, setDelta] = useState<number | null>(null);
  const prevRef = useRef(value);
  const rafRef = useRef<number>();

  useEffect(() => {
    const from = prevRef.current;
    const to = value;
    if (from === to) return;

    prevRef.current = to;
    const diff = to - from;
    setFlash(diff > 0 ? 'up' : 'down');
    if (showDelta) setDelta(diff);

    // 时长按变化量级取：变化越大滚得越久，但不超过 800ms
    const magnitude = Math.abs(diff);
    const computed = duration ?? Math.min(
      MAX_DURATION,
      MIN_DURATION + Math.log10(Math.max(1, magnitude)) * 80,
    );

    // 尊重系统的减少动态效果设置：直接跳变，保留颜色提示
    const reduceMotion = typeof window !== 'undefined'
      && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduceMotion) {
      setDisplay(to);
      const t = setTimeout(() => { setFlash(null); setDelta(null); }, 900);
      return () => clearTimeout(t);
    }

    const start = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / computed);
      // ease-out：快起慢停
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplay(from + diff * eased);
      if (t < 1) {
        rafRef.current = requestAnimationFrame(step);
      } else {
        setDisplay(to);
      }
    };
    rafRef.current = requestAnimationFrame(step);

    const clearTimer = setTimeout(() => { setFlash(null); setDelta(null); }, 1100);

    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      clearTimeout(clearTimer);
    };
  }, [value, duration, showDelta]);

  const text = format
    ? format(display)
    : display.toLocaleString('zh-CN', {
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals,
      });

  return (
    <span className={`anim-number ${flash ? `anim-number-${flash}` : ''} ${className}`}>
      {text}
      {showDelta && delta !== null && delta !== 0 && (
        <span className={`anim-number-delta ${delta > 0 ? 'up' : 'down'}`}>
          {delta > 0 ? '+' : ''}{Math.round(delta)}
        </span>
      )}
    </span>
  );
};
