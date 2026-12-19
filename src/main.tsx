import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { ErrorBoundary } from './components/ErrorBoundary'
import './index.css'
import { useGameStore } from './store/gameStore'

// 仅开发期暴露 store，供自动化验收脚本读取状态与推进月份
if (import.meta.env.DEV) {
  (window as Window & { __GAME_STORE__?: typeof useGameStore }).__GAME_STORE__ = useGameStore
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
)
