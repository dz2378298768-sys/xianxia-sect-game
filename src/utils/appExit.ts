import { Capacitor } from '@capacitor/core';
import { App as CapacitorApp } from '@capacitor/app';

/**
 * 退出游戏统一出口（Bug #15）：
 * - Android / iOS 原生壳：调用 @capacitor/app 的 App.exitApp() 真正结束原生 Activity；
 * - 桌面浏览器 / H5 / Electron：window.close()（浏览器对非脚本窗口会忽略，属平台安全限制）；
 * - 原生桥异常兜底：回退尝试 window.close() 并保证不向外抛异常。
 *
 * 支持注入依赖便于在 node 测试环境验证分支行为，无需真实 window。
 */
export interface ExitAppDependencies {
  isNativePlatform?: () => boolean;
  nativeExit?: () => Promise<void>;
  closeWindow?: () => void;
}

export async function exitApp(deps: ExitAppDependencies = {}): Promise<{ via: 'native' | 'window'; ok: true }> {
  const isNative = deps.isNativePlatform ? deps.isNativePlatform() : Capacitor.isNativePlatform();
  const closeWindow = deps.closeWindow ?? (() => {
    if (typeof window !== 'undefined') window.close();
  });

  if (isNative) {
    const nativeExit = deps.nativeExit ?? (() => CapacitorApp.exitApp());
    try {
      await nativeExit();
      return { via: 'native', ok: true };
    } catch {
      closeWindow();
      return { via: 'window', ok: true };
    }
  }

  closeWindow();
  return { via: 'window', ok: true };
}
