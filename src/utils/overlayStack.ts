/**
 * 共享浮层栈（契约 4 / Bug #14）：后入栈的在最上层。
 *
 * window 上的 keydown 监听在触发时会逐个执行，不能靠 e.stopPropagation() 拦住同目标的其他监听，
 * 因此每个监听必须主动查询 isTopOverlay(id) / hasOpenOverlay()：
 * - 非栈顶 Modal 直接让位；
 * - GameLayout 的底层 activePanel 面板在有浮层打开时让位。
 */

const overlayStack: string[] = [];

/** 浮层打开（或重新置顶）时调用：幂等去重后压到栈顶 */
export function pushOverlay(id: string): void {
  const idx = overlayStack.indexOf(id);
  if (idx >= 0) overlayStack.splice(idx, 1);
  overlayStack.push(id);
}

/** 浮层关闭或卸载时调用：按 id 移除，重复调用安全 */
export function popOverlay(id: string): void {
  const idx = overlayStack.lastIndexOf(id);
  if (idx >= 0) overlayStack.splice(idx, 1);
}

/** 当前浮层是否为栈顶（唯一有权响应 ESC 的浮层） */
export function isTopOverlay(id: string): boolean {
  return overlayStack.length > 0 && overlayStack[overlayStack.length - 1] === id;
}

/** 是否有任何浮层处于打开状态（供底层面板 ESC 让位判断） */
export function hasOpenOverlay(): boolean {
  return overlayStack.length > 0;
}

/** 测试/诊断用：按从底到顶顺序返回当前浮层栈快照 */
export function getOverlayStackSnapshot(): readonly string[] {
  return [...overlayStack];
}
