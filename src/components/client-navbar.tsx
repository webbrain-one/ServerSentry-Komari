'use client';

import React, { useEffect, useState } from 'react';
import { config } from '@/lib/config';

// 独立的GitHub链接组件
const GitHubLink = () => (
  <a
    href="https://github.com/Yuri-NagaSaki/ServerSentry"
    target="_blank"
    rel="noopener noreferrer"
    className="inline-flex h-9 w-9 items-center justify-center rounded-md glass-light transition-colors hover:bg-secondary/50"
  >
    <svg
      className="h-5 w-5 fill-current"
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      <path d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.531 1.032 1.531 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z" />
    </svg>
    <span className="sr-only">访问GitHub仓库</span>
  </a>
);

interface ClientNavbarProps {
  fallbackTitle?: string;
}

/**
 * 客户端导航栏组件
 * 动态从 /api/public 获取站点信息并更新导航栏标题
 * 类似 DynamicTitle 的实现方式
 */
export const ClientNavbar: React.FC<ClientNavbarProps> = ({
  fallbackTitle = config.siteTitle
}) => {
  const [siteTitle, setSiteTitle] = useState(fallbackTitle);

  useEffect(() => {
    const updateSiteTitle = async () => {
      // 创建 AbortController 并设置手动超时，兼容 Safari/Firefox ESR
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 5000); // 5秒超时

      try {
        const response = await fetch('/api/public', {
          next: { revalidate: 5 },
          signal: controller.signal
        });

        // 清除超时定时器
        clearTimeout(timeoutId);

        if (response.ok) {
          const data = await response.json();

          if (data?.status === 'success' && data?.data) {
            const { sitename } = data.data;

            // 更新站点标题
            if (sitename && typeof sitename === 'string' && sitename.trim()) {
              setSiteTitle(sitename.trim());
            }
          }
        }
      } catch (error) {
        // 静默处理错误，保持当前标题
        console.debug('Failed to fetch site info from /api/public:', error);
      } finally {
        // 确保清除超时定时器
        clearTimeout(timeoutId);
      }
    };

    // 立即执行一次
    updateSiteTitle();

    // 设置定时刷新（每5分钟刷新一次）
    const interval = setInterval(updateSiteTitle, 5 * 60 * 1000);

    return () => clearInterval(interval);
  }, [fallbackTitle]);

  return (
    <header className="sticky top-0 z-50 navbar-glass">
      <div className="flex h-14 items-center justify-center">
        <div className="w-full max-w-7xl px-4 sm:px-6 lg:px-8 flex items-center justify-between">
          <div className="flex items-center space-x-2 font-bold">
            <span className="text-xl">
              {siteTitle}
            </span>
          </div>

          <div className="flex items-center space-x-2">
            <GitHubLink />
            {/* 主题切换按钮将由客户端组件接管 */}
            <div id="theme-toggle-placeholder" className="h-9 w-9"></div>
          </div>
        </div>
      </div>
    </header>
  );
};
