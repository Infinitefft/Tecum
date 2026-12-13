import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import '@/components/LiquidGlass/Glass.css';
import { initializeIMService } from '@/service/im';
import { initializeTheme } from '@/store/theme-store';
import '@/styles/index.css';
import '@/styles/theme.less';
import { App } from '@/app/App';

const rootElement = document.getElementById('root');

if (!rootElement) {
  throw new Error('无法找到应用挂载节点 #root');
}

/**
 * 在 React 页面渲染前初始化全局 IM Service。
 * 这里只注册监听器，不会在用户认证完成前连接后端。
 */
initializeTheme();
initializeIMService();

createRoot(rootElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
