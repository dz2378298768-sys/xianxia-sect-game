import { BrowserRouter as Router, Routes, Route } from "react-router-dom";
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
