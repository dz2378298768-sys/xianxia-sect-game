import React from 'react';
import { useGameStore } from '@/store/gameStore';
import { useClockStore } from '@/store/clockStore';

interface Props {
  children: React.ReactNode;
}

interface State {
  error: Error | null;
}

/**
 * 顶层渲染兜底：任何子树在 render / 生命周期里抛错时，React 会卸载整棵树，
 * 页面表现为「整个屏幕全黑」，玩家无从判断发生了什么、也没有任何恢复入口。
 * 这里把异常拦在顶层，展示可读的错误摘要与「重新载入」按钮，
 * 开发期同时打印完整堆栈，方便定位根因。
 */
export class ErrorBoundary extends React.Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('[宗门录] 渲染异常：', error, info.componentStack);
  }

  private reload = () => {
    window.location.reload();
  };

  /** 逃生口一：只切回主菜单，不把当前异常状态写进存档；若重挂后仍异常，玩家还有清档逃生口 */
  private backToMenu = () => {
    try {
      useClockStore.getState().setPaused(true);
      useGameStore.setState({ showMainMenu: true });
      this.setState({ error: null });
    } catch (e) {
      console.error('[宗门录] 回主菜单失败：', e);
    }
  };

  /** 逃生口二：清除可能已损坏的自动档缓存后重载（手动 6 槽 sect-save-slots 完全保留不动） */
  private clearBrokenAutoSave = () => {
    try {
      window.localStorage.removeItem('sect-game-save');
    } catch { /* 存储不可用时仍尝试重载 */ }
    window.location.reload();
  };

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;

    return (
      <div className="error-boundary-root" role="alert">
        <div className="error-boundary-card">
          <div className="error-boundary-mark">!</div>
          <h1>宗门卷宗出了点岔子</h1>
          <p className="error-boundary-lead">
            界面渲染时遇到异常，已替你拦下并停在这里。若重新载入后反复回到这里，说明自动缓存里有坏数据——
            可以点「清除自动缓存后重载」（手动存档槽不受影响）自救。
          </p>
          <pre className="error-boundary-detail">{error.message}</pre>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <button className="error-boundary-btn" onClick={this.backToMenu}>
              返回主菜单
            </button>
            <button className="error-boundary-btn" onClick={this.reload}>
              重新载入
            </button>
            <button className="error-boundary-btn" onClick={this.clearBrokenAutoSave}>
              清除自动缓存后重载（保留手动存档）
            </button>
          </div>
          {import.meta.env.DEV && (
            <pre className="error-boundary-stack">{error.stack}</pre>
          )}
        </div>
      </div>
    );
  }
}
