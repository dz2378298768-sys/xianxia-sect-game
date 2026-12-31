import React, { useEffect, useId } from 'react';
import { createPortal } from 'react-dom';
import { cn } from '@/lib/utils';
import { X } from 'lucide-react';
import { useModalPause } from '@/hooks/useModalPause';
import { pushOverlay, popOverlay, isTopOverlay } from '@/utils/overlayStack';

interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title?: string;
  children: React.ReactNode;
  /** 固定在底部的操作区：不随内容滚动，长内容也能直接点到按钮 */
  footer?: React.ReactNode;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
  /** 内容区去掉内边距，供自带通栏吸顶头的内容使用（如弟子详情） */
  flush?: boolean;
  /** 固定弹窗高度（85vh），内容在内部滚动。用于带标签页的详情：避免切标签时
      内容高度变化导致弹窗被撑大/缩小，居中布局下整体上下跳动。 */
  fillHeight?: boolean;
}

export const Modal: React.FC<ModalProps> = ({
  isOpen,
  onClose,
  title,
  children,
  footer,
  size = 'md',
  className,
  flush = false,
  fillHeight = false,
}) => {
  // 所有模态弹窗在打开期间统一暂停游戏时间
  const modalId = useId();
  useModalPause(modalId, isOpen);

  // ESC 关闭：接入共享浮层栈 overlayStack，只有栈顶 Modal 响应 ESC（避免嵌套/叠层一键全关）
  useEffect(() => {
    if (!isOpen) return;
    pushOverlay(modalId);
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (!isTopOverlay(modalId)) return;
      e.preventDefault();
      onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      popOverlay(modalId);
    };
  }, [isOpen, onClose, modalId]);

  if (!isOpen) return null;
  
  const sizeClasses = {
    sm: 'max-w-sm',
    md: 'max-w-lg',
    lg: 'max-w-2xl',
    xl: 'max-w-4xl',
  };
  
  // 用 Portal 挂到 document.body：弹窗常被嵌在带 backdrop-filter / transform 的
  // 底部浮层里，这些属性会创建 containing block，让 fixed 定位相对面板而非视口，
  // 结果是弹窗跑出屏幕、关闭按钮点不到。挂到 body 可彻底脱离这一层。
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 modal-overlay">
      <div
        className="absolute inset-0 bg-black/60 backdrop-blur-sm"
        onClick={onClose}
      />
      <div
        className={cn(
          'relative w-full flex flex-col max-h-[85vh] scroll-border rounded-lg overflow-hidden',
          sizeClasses[size],
          'animate-modal-fade-in',
          'modal-body',
          fillHeight && 'modal-fill-height',
          className
        )}
      >
        {title && (
          <div className="flex items-center justify-between px-4 py-2 border-b border-sect-gold/20 modal-header shrink-0">
            <h2 className="font-display text-lg text-gold-gradient">{title}</h2>
            <button
              onClick={onClose}
              aria-label="关闭"
              className="flex h-9 w-9 -my-1 -mr-2 items-center justify-center rounded text-sect-jade/60 transition-colors hover:text-sect-gold"
            >
              <X size={18} />
            </button>
          </div>
        )}
        <div className={cn('overflow-y-auto modal-content flex-1 min-h-0', flush ? 'modal-content-flush' : 'p-4')}>
          {children}
        </div>
        {footer && (
          <div className="shrink-0 px-4 py-2.5 border-t border-sect-gold/20 modal-footer">
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body
  );
};
