'use client';

import React from 'react';
import { useTheme } from 'next-themes';
import { MoonIcon, SunIcon, MonitorIcon } from '@/components/ui/theme-icons';

export const ServerThemeToggle: React.FC = () => {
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

  // 防止水合错误，在mounted之前显示占位符
  if (!mounted) {
    return (
      <div className="inline-flex h-9 w-9 items-center justify-center rounded-md glass-light">
        <div className="h-5 w-5 animate-pulse bg-muted rounded" />
      </div>
    );
  }

  return (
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
};
