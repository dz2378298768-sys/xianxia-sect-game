// 使用 HashRouter：Electron 以 file:// 加载 asar 内 index.html 时，
// BrowserRouter 读到的 pathname 是磁盘路径而非 "/"，会匹配不到路由导致白屏。
// HashRouter 在 file:// / http:// / Capacitor 下都能稳定工作。
import { HashRouter as Router, Routes, Route } from "react-router-dom";
import Game from "@/pages/Game";
import { GlobalFeedback } from "@/components/GlobalFeedback";

export default function App() {
  return (
    <Router>
      {/* 全局反馈层：统一接管所有按钮的按压动画与音效 */}
      <GlobalFeedback />
      <Routes>
        <Route path="/" element={<Game />} />
      </Routes>
    </Router>
  );
}
