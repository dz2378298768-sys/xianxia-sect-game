/// <reference types="vitest" />
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tsconfigPaths from "vite-tsconfig-paths";
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// 版本号取自 package.json，打包后可在「设置」里直接核对
const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf-8'));

// https://vite.dev/config/
export default defineConfig({
  // 关键：Capacitor Android 使用 file:// 协议加载，必须用相对路径
  base: './',
  // WorkBuddy 预览通过代理域名访问，允许该 Host；监听外部接口供预览代理转发。
  server: { host: '0.0.0.0', allowedHosts: true },
  preview: { host: '0.0.0.0', allowedHosts: true },
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
  build: {
    sourcemap: 'hidden',
  },
  plugins: [
    react({
      babel: {
        plugins: [
          ...(process.env.VITEST ? [] : ['react-dev-locator']),
        ],
      },
    }),
    tsconfigPaths()
  ],
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    globals: true,
  },
})
