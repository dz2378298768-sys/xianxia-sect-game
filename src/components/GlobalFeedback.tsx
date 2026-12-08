/**
 * 全局反馈层。
 *
 * 体检发现：33 个界面组件里只有 6 处调用音效，active:scale 只出现 2 次。
 * 逐个改按钮既慢又容易漏，所以在这里统一接管：
 *   - 任何 button / [role=button] 按下瞬间就有按压动画和点击音
 *   - 带 data-sfx 属性的元素按语义播放对应音效
 *   - 不改任何业务逻辑，只加反馈
 *
 * 音效选择：
 *   click   默认点击
 *   confirm 确认、派遣、签约、建造
 *   cancel  取消、撤回、关闭
 *   notify  通知、事件
 *   levelup 突破、晋升
 *   error   条件不足、操作失败
 */

import { useEffect } from 'react';
import { playClick, playConfirm, playCancel, playNotify, playLevelUp, playError } from '@/utils/sound';

type SfxKind = 'click' | 'confirm' | 'cancel' | 'notify' | 'levelup' | 'error';

const SFX_MAP: Record<SfxKind, () => void> = {
  click: playClick,
  confirm: playConfirm,
  cancel: playCancel,
  notify: playNotify,
  levelup: playLevelUp,
  error: playError,
};

/** 最近一次播放时间，避免同一帧内重复触发（例如按下和 click 事件同时到达） */
let lastPlayAt = 0;

function play(kind: SfxKind) {
  const now = performance.now();
  if (now - lastPlayAt < 40) return;
  lastPlayAt = now;
  SFX_MAP[kind]();
}

function resolveKind(el: HTMLElement): SfxKind {
  const explicit = el.closest<HTMLElement>('[data-sfx]')?.dataset.sfx as SfxKind | undefined;
  if (explicit && explicit in SFX_MAP) return explicit;
  if (el.hasAttribute('disabled') || el.getAttribute('aria-disabled') === 'true') return 'error';
  return 'click';
}

export function GlobalFeedback() {
  useEffect(() => {
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      const btn = target.closest<HTMLElement>('button, [role="button"], .nav-pill, .portrait-duty');
      if (!btn) return;
      // 禁用按钮只播错误音，不加按压动画
      if (btn.hasAttribute('disabled') || btn.getAttribute('aria-disabled') === 'true') {
        play('error');
        return;
      }
      btn.classList.add('is-pressing');
      play(resolveKind(btn));
    };

    const onPointerUp = () => {
      document.querySelectorAll('.is-pressing').forEach(el => el.classList.remove('is-pressing'));
    };

    // 键盘激活（Enter / 空格）也要有反馈
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      const target = e.target as HTMLElement | null;
      if (!target) return;
      const btn = target.closest<HTMLElement>('button, [role="button"]');
      if (!btn) return;
      if (btn.hasAttribute('disabled')) { play('error'); return; }
      play(resolveKind(btn));
    };

    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('pointerup', onPointerUp, true);
    document.addEventListener('pointercancel', onPointerUp, true);
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('pointerup', onPointerUp, true);
      document.removeEventListener('pointercancel', onPointerUp, true);
      document.removeEventListener('keydown', onKeyDown, true);
    };
  }, []);

  return null;
}
