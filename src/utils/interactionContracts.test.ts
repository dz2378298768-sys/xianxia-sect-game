import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pushOverlay, popOverlay, isTopOverlay, hasOpenOverlay, getOverlayStackSnapshot } from '@/utils/overlayStack';
import { exitApp } from '@/utils/appExit';

describe('Bug #14 · ESC 浮层栈栈顶派发（行为级）', () => {
  afterEach(() => {
    for (const id of getOverlayStackSnapshot()) popOverlay(id);
  });

  it('多层叠放只关栈顶；底层 activePanel 监听让位；逐个弹出后恢复底层可用', () => {
    const closed: string[] = [];
    let activePanelOpen = true;

    // 模拟底层抽屉 + 两个叠放 Modal 各自注册的 window 监听（按真实浏览器同目标逐个触发语义）
    const gamePanelListener = () => { if (!hasOpenOverlay()) activePanelOpen = false; };
    const makeModalListener = (id: string) => () => { if (isTopOverlay(id)) closed.push(id); };

    pushOverlay('modal-bottom');
    pushOverlay('modal-top');
    expect(isTopOverlay('modal-top')).toBe(true);
    expect(isTopOverlay('modal-bottom')).toBe(false);

    // 一次 ESC：无论监听注册先后顺序，只有栈顶关闭，底层弹窗与 activePanel 不动
    gamePanelListener();
    makeModalListener('modal-bottom')();
    makeModalListener('modal-top')();
    expect(closed).toEqual(['modal-top']);
    expect(activePanelOpen).toBe(true);

    // 栈顶真正关闭卸载时弹栈
    popOverlay('modal-top');
    expect(isTopOverlay('modal-bottom')).toBe(true);
    makeModalListener('modal-bottom')();
    gamePanelListener();
    expect(closed).toEqual(['modal-top', 'modal-bottom']);
    expect(activePanelOpen).toBe(true);

    popOverlay('modal-bottom');
    expect(hasOpenOverlay()).toBe(false);
    gamePanelListener();
    expect(activePanelOpen).toBe(false);
  });

  it('pushOverlay 重复 id 幂等上移，popOverlay 幂等安全，源码守卫接入栈顶判断', () => {
    pushOverlay('a');
    pushOverlay('b');
    pushOverlay('a');
    expect(getOverlayStackSnapshot()).toEqual(['b', 'a']);
    popOverlay('ghost-id');
    popOverlay('a');
    expect(getOverlayStackSnapshot()).toEqual(['b']);

    const modal = readFileSync(join(process.cwd(), 'src/components/ui/Modal.tsx'), 'utf-8');
    const game = readFileSync(join(process.cwd(), 'src/pages/Game.tsx'), 'utf-8');
    const hook = readFileSync(join(process.cwd(), 'src/hooks/useOverlayModal.ts'), 'utf-8');
    expect(modal).toContain('useOverlayModal(isOpen, onClose)');
    expect(hook).toContain('pushOverlay(id)');
    expect(hook).toContain('popOverlay(id)');
    expect(hook).toContain('isTopOverlay(id)');
    expect(game).toContain('hasOpenOverlay()');
  });
});

describe('新 Bug #1 · 局内读档与系统菜单浮层同源（契约 8.1 / R3）', () => {
  it('SystemMenu 的读取按钮真正调用 loadFromSlot，且三个自绘弹窗全部接入共享浮层原语', () => {
    const src = readFileSync(join(process.cwd(), 'src/components/SystemMenu.tsx'), 'utf-8');
    expect(src).toMatch(/loadFromSlot,\s*redeemCodeUsed/);
    expect(src).toContain('const ok = loadFromSlot(slotIndex)');
    expect(src).toMatch(/onClick=\{\(\) => handleLoad\(i\)\}>读取<\/button>/);
    // 三条 useOverlayModal 调用分别对应存档/兑换/设置三个自绘弹窗
    expect((src.match(/useOverlayModal\(/g) ?? []).length).toBe(3);
    expect(src).not.toContain("window.addEventListener('keydown'");
  });
});

describe('Bug #15 · 原生退出与跨平台降级（行为级）', () => {
  it('原生平台优先调用原生 App.exitApp 通道且不触发 window.close', async () => {
    const nativeExit = vi.fn(async () => undefined);
    const closeWindow = vi.fn();
    const r = await exitApp({ isNativePlatform: () => true, nativeExit, closeWindow });
    expect(r).toEqual({ via: 'native', ok: true });
    expect(nativeExit).toHaveBeenCalledTimes(1);
    expect(closeWindow).not.toHaveBeenCalled();
  });

  it('原生桥抛错时兜底降级 window.close 且不向外抛异常；非原生平台直接走窗口关闭', async () => {
    const closeWindow = vi.fn();
    const failNative = vi.fn(async () => { throw new Error('bridge unavailable'); });
    const r1 = await exitApp({ isNativePlatform: () => true, nativeExit: failNative, closeWindow });
    expect(r1).toEqual({ via: 'window', ok: true });
    expect(closeWindow).toHaveBeenCalledTimes(1);

    const closeWindow2 = vi.fn();
    const r2 = await exitApp({ isNativePlatform: () => false, closeWindow: closeWindow2 });
    expect(r2).toEqual({ via: 'window', ok: true });
    expect(closeWindow2).toHaveBeenCalledTimes(1);
  });

  it('Android 工程已声明 @capacitor/app 原生插件依赖，主菜单调用 exitApp()', () => {
    const root = process.cwd();
    const gradle = readFileSync(join(root, 'android/app/capacitor.build.gradle'), 'utf-8');
    const settings = readFileSync(join(root, 'android/capacitor.settings.gradle'), 'utf-8');
    const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf-8')) as { dependencies?: Record<string, string> };
    const mainMenu = readFileSync(join(root, 'src/components/MainMenu.tsx'), 'utf-8');

    expect(pkg.dependencies?.['@capacitor/app']).toBeTruthy();
    expect(gradle).toContain("project(':capacitor-app')");
    expect(settings).toContain('capacitor-app');
    expect(mainMenu).toMatch(/exitApp\s*\(/);
    expect(mainMenu).not.toContain('window.close();');
  });
});
