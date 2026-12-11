import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// 比賽規範要求完全離線、可直接開啟 index.html：
// 用 singlefile 把 JS、CSS 與圖片全部內嵌進 dist/index.html，
// 這樣用 file:// 雙擊開啟也不會因為 module script 的 CORS 限制而白畫面。
export default defineConfig({
  base: './',
  plugins: [viteSingleFile()],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    // 保留舊版 iOS 能解析的 CSS 寫法（例如 @media (max-width) 不要轉成 range 語法）
    cssTarget: ['safari14', 'ios14', 'chrome87'],
    // 不需要 modulepreload polyfill（它內含 fetch，比賽規範不允許任何網路請求）
    modulePreload: { polyfill: false }
  },
  server: {
    host: true // 讓同一個 Wi-Fi 的手機也能連到開發伺服器
  }
});
