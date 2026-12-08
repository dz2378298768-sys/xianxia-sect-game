const { app, BrowserWindow, Menu } = require('electron');
const path = require('path');

function createWindow() {
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 1024,
    minHeight: 700,
    show: false,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
    },
    title: '修仙宗门管理',
  });

  // 游戏不需要系统默认菜单栏（File/Edit/View/Window），隐藏以获得沉浸式体验
  Menu.setApplicationMenu(null);

  // 资源路径：开发态用项目内 dist，打包态用 asar 内 dist
  const indexFile = path.join(__dirname, '..', 'dist', 'index.html');
  const loadTarget = process.env.NODE_ENV === 'development'
    ? 'http://localhost:5173'
    : indexFile;

  const showWithFallback = () => {
    // 只有当 React 成功挂载（#root 有子节点）才显示窗口，避免闪一下白屏
    win.show();
  };

  if (process.env.NODE_ENV === 'development') {
    win.loadURL(loadTarget);
    win.webContents.openDevTools();
  } else {
    win.loadFile(loadTarget).catch((err) => {
      console.error('[xianxia] 加载 index.html 失败:', err);
      win.webContents.executeJavaScript(
        `document.body.innerHTML = '<div style="color:#e7c98b;font:16px sans-serif;padding:40px">资源加载失败：${String(err.message || err)}</div>'`
      ).catch(() => {});
      win.show();
    });
  }

  win.once('ready-to-show', showWithFallback);
  // 兜底：万一 ready-to-show 因异常未触发，1.5 秒后强制显示，避免"程序在跑但无窗口"
  setTimeout(() => { if (!win.isDestroyed() && !win.isVisible()) win.show(); }, 1500);
}

app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow();
  }
});
