import React from 'react';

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

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;

    return (
      <div className="error-boundary-root" role="alert">
        <div className="error-boundary-card">
          <div className="error-boundary-mark">!</div>
          <h1>宗门卷宗出了点岔子</h1>
          <p className="error-boundary-lead">
            界面渲染时遇到异常，已替你拦下并停在这里，而不是留下一片黑屏。
            宗门存档仍在，重新载入即可回到山门。
          </p>
          <pre className="error-boundary-detail">{error.message}</pre>
          <button className="error-boundary-btn" onClick={this.reload}>
            重新载入
          </button>
          {import.meta.env.DEV && (
            <pre className="error-boundary-stack">{error.stack}</pre>
          )}
        </div>
      </div>
    );
  }
}
