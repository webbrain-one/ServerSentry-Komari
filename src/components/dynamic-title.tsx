'use client';

import { useEffect } from 'react';

interface DynamicTitleProps {
  fallbackTitle?: string;
  fallbackDescription?: string;
}

/**
 * 动态更新页面标题和 meta 标签的客户端组件
 * 替代被删除的 HeadTitle 组件，从 /api/public 获取站点信息
 */
export function DynamicTitle({
  fallbackTitle = 'Komari Monitor',
  fallbackDescription = 'A simple server monitor tool.'
}: DynamicTitleProps) {
  useEffect(() => {
    const updateTitleAndMeta = async () => {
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
            const { sitename, description } = data.data;

            // 更新 document.title
            if (sitename && typeof sitename === 'string' && sitename.trim()) {
              document.title = sitename.trim();
            }

            // 更新 meta description
            if (description && typeof description === 'string' && description.trim()) {
              const metaDescription = document.querySelector('meta[name="description"]');
              if (metaDescription) {
                metaDescription.setAttribute('content', description.trim());
              } else {
                // 如果不存在 meta description，创建一个
                const meta = document.createElement('meta');
                meta.name = 'description';
                meta.content = description.trim();
                document.head.appendChild(meta);
              }
            }
          }
        }
      } catch (error) {
        // 静默处理错误，使用默认值
        console.debug('Failed to fetch site info from /api/public:', error);
      } finally {
        // 确保清除超时定时器
        clearTimeout(timeoutId);
      }
    };

    // 立即执行一次
    updateTitleAndMeta();

    // 设置定时刷新（可选，每5分钟刷新一次）
    const interval = setInterval(updateTitleAndMeta, 5 * 60 * 1000);

    return () => clearInterval(interval);
  }, [fallbackTitle, fallbackDescription]);

  // 这个组件不渲染任何内容
  return null;
}
