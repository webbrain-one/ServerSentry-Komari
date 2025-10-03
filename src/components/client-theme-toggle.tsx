'use client';

import React from 'react';
import { createPortal } from 'react-dom';
import { useTheme } from 'next-themes';
import { MoonIcon, SunIcon, MonitorIcon } from '@/components/ui/theme-icons';

export const ClientThemeToggle: React.FC = () => {
  const { theme, setTheme, resolvedTheme } = useTheme();
  const [mounted, setMounted] = React.useState(false);

  React.useEffect(() => {
    setMounted(true);
  }, []);

  const cycleTheme = () => {
    if (theme === 'light') {
      setTheme('dark');
    } else if (theme === 'dark') {
      setTheme('system');
    } else {
      setTheme('light');
    }
  };

  const getIcon = () => {
    if (theme === 'system') {
      return <MonitorIcon />;
    }
    return resolvedTheme === 'dark' ? <MoonIcon /> : <SunIcon />;
  };

  const getLabel = () => {
    if (theme === 'system') {
      return '跟随系统';
    }
    return resolvedTheme === 'dark' ? '深色模式' : '浅色模式';
  };

  // 防止水合错误，在mounted之前不显示
  if (!mounted) {
    return null;
  }

  const button = (
    <button
      type="button"
      aria-label={`当前主题: ${getLabel()}`}
      className="inline-flex h-9 w-9 items-center justify-center rounded-md glass-light transition-colors hover:bg-secondary/50"
      onClick={cycleTheme}
      title={`当前主题: ${getLabel()}`}
    >
      {getIcon()}
      <span className="sr-only">
        切换主题 (当前: {getLabel()})
      </span>
    </button>
  );

  // 尝试将按钮注入到placeholder位置
  const placeholder = document.getElementById('theme-toggle-placeholder');
  if (placeholder) {
    return createPortal(button, placeholder);
  }

  // 如果找不到placeholder，直接渲染
  return button;
};
