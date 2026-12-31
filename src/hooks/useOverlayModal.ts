import { useEffect, useId, useRef } from 'react';
import { pushOverlay, popOverlay, isTopOverlay } from '@/utils/overlayStack';

/**
 * 共享浮层原语（契约 8.1 / 成因 R3 状态驱动缺位）。
 * 包括系统菜单自绘弹窗在内的所有浮层必须经此入栈/出栈，ESC 仅栈顶响应。
 * 用 ref 保存回调，避免父组件重渲染时反复重注册监听。
 */
export function useOverlayModal(active: boolean, onEscape: () => void): string {
  const id = useId();
  const escapeRef = useRef(onEscape);
  escapeRef.current = onEscape;

  useEffect(() => {
    if (!active) return;
    pushOverlay(id);
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (!isTopOverlay(id)) return;
      e.preventDefault();
      e.stopPropagation();
      escapeRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      popOverlay(id);
    };
  }, [active, id]);

  return id;
}
