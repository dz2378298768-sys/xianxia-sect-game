/**
 * 静态资源路径统一解析工具
 *
 * 背景（踩过的坑）：
 *   代码里直接写 `/buildings/mountain-gate.jpg` 这类「根绝对路径」，
 *   在 http:// 下没问题（解析为 http://host/buildings/...），
 *   但在 Electron / Capacitor 的 file:// 协议下，`/buildings/x.jpg`
 *   会被解析成磁盘根目录 `file:///C:/buildings/x.jpg`，全部裂图。
 *
 * 方案：
 *   Vite 的 `base: './'` 让 import.meta.env.BASE_URL 在生产构建下等于 './'，
 *   开发态（vite dev）为 '/'。
 *   这里把任意以 '/' 开头的资源路径，去掉开头的斜杠后拼到 BASE_URL 上：
 *     - 生产：'./buildings/x.jpg' → file:///.../dist/buildings/x.jpg ✅
 *     - 开发：'/buildings/x.jpg'  → http://localhost:5173/buildings/x.jpg ✅
 *
 * 对已经是 './xxx'、'http(s)://'、'data:'、'blob:' 的路径原样返回，保证幂等。
 */

const BASE_URL = import.meta.env.BASE_URL; // 生产为 './'，开发为 '/'

export function assetUrl(path: string): string {
  if (!path) return path;

  // 已是相对路径 / 外部 URL / 内联数据，原样返回
  if (
    path.startsWith('./') ||
    path.startsWith('../') ||
    /^(https?:)?\/\//i.test(path) ||
    /^(data|blob):/i.test(path)
  ) {
    return path;
  }

  // 去掉开头的斜杠，避免与 BASE_URL 拼出 '//'
  const trimmed = path.replace(/^\/+/, '');
  return `${BASE_URL}${trimmed}`;
}
