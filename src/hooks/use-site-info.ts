'use client';

import { useEffect, useState, useRef, useCallback } from 'react';
import { getKomariPublicInfo } from '@/lib/api';

export interface SiteInfo {
  sitename?: string;
  description?: string;
}

export interface UseSiteInfoOptions {
  /** 轮询间隔时间（毫秒），默认5分钟 */
  interval?: number;
  /** 请求超时时间（毫秒），默认5秒 */
  timeout?: number;
  /** 是否启用轮询，默认true */
  enablePolling?: boolean;
  /** 是否立即执行一次请求，默认true */
  immediate?: boolean;
}

export interface UseSiteInfoReturn {
  /** 站点信息 */
  siteInfo: SiteInfo | null;
  /** 是否正在加载 */
  loading: boolean;
  /** 错误信息 */
  error: string | null;
  /** 手动刷新站点信息 */
  refresh: () => Promise<void>;
  /** 上次更新时间 */
  lastUpdated: number | null;
}

/**
 * 站点信息 Hook
 * 统一处理站点信息的获取、缓存、轮询和错误处理
 */
export function useSiteInfo(options: UseSiteInfoOptions = {}): UseSiteInfoReturn {
  const {
    interval = 5 * 60 * 1000, // 5分钟
    timeout = 5000, // 5秒
    enablePolling = true,
    immediate = true
  } = options;

  const [siteInfo, setSiteInfo] = useState<SiteInfo | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<number | null>(null);

  // 使用 ref 来存储 AbortController，避免闭包问题
  const abortControllerRef = useRef<AbortController | null>(null);
  const intervalRef = useRef<NodeJS.Timeout | null>(null);
  const timeoutRef = useRef<NodeJS.Timeout | null>(null);

  // 清理函数
  const cleanup = useCallback(() => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
  }, []);

  // 获取站点信息的函数
  const fetchSiteInfo = useCallback(async (): Promise<void> => {
    // 如果正在加载，跳过本次请求
    if (loading) {
      return;
    }

    setLoading(true);
    setError(null);

    // 创建新的 AbortController
    const controller = new AbortController();
    abortControllerRef.current = controller;

    // 设置超时
    timeoutRef.current = setTimeout(() => {
      controller.abort();
    }, timeout);

    try {
      const response = await getKomariPublicInfo();

      // 清除超时定时器
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
        timeoutRef.current = null;
      }

      if (response.status === 'success' && response.data) {
        setSiteInfo(response.data);
        setLastUpdated(Date.now());
        setError(null);
      } else {
        setError(response.message || '获取站点信息失败');
      }
    } catch (err) {
      // 清除超时定时器
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
        timeoutRef.current = null;
      }

      if (err instanceof Error && err.name === 'AbortError') {
        // 请求被取消，不设置错误状态
        console.debug('站点信息请求被取消');
      } else {
        const errorMessage = err instanceof Error ? err.message : '未知错误';
        setError(errorMessage);
        console.debug('获取站点信息失败:', err);
      }
    } finally {
      setLoading(false);
      abortControllerRef.current = null;
    }
  }, [loading, timeout]);

  // 手动刷新函数
  const refresh = useCallback(async (): Promise<void> => {
    await fetchSiteInfo();
  }, [fetchSiteInfo]);

  // 设置轮询
  const setupPolling = useCallback(() => {
    if (!enablePolling) {
      return;
    }

    // 清除现有的轮询
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
    }

    // 设置新的轮询
    intervalRef.current = setInterval(() => {
      fetchSiteInfo();
    }, interval);
  }, [enablePolling, interval, fetchSiteInfo]);

  // 初始化效果
  useEffect(() => {
    if (immediate) {
      fetchSiteInfo();
    }

    setupPolling();

    // 清理函数
    return () => {
      cleanup();
    };
  }, [immediate, fetchSiteInfo, setupPolling, cleanup]);

  // 当选项变化时重新设置轮询
  useEffect(() => {
    setupPolling();
    return () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
    };
  }, [setupPolling]);

  return {
    siteInfo,
    loading,
    error,
    refresh,
    lastUpdated
  };
}
