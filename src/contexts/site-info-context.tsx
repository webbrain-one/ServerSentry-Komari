'use client';

import React, { createContext, useContext, useEffect, useState, useRef, useCallback, useMemo } from 'react';
import { getKomariPublicInfo } from '@/lib/api';

export interface SiteInfo {
  sitename?: string;
  description?: string;
}

export interface SiteInfoContextValue {
  /** 站点信息 */
  siteInfo: SiteInfo | null;
  /** 是否正在加载（仅用于首轮加载） */
  loading: boolean;
  /** 是否正在刷新（用于轮询更新） */
  isRefreshing: boolean;
  /** 错误信息 */
  error: string | null;
  /** 手动刷新站点信息 */
  refresh: () => Promise<void>;
  /** 上次更新时间 */
  lastUpdated: number | null;
}

const SiteInfoContext = createContext<SiteInfoContextValue | null>(null);

export interface SiteInfoProviderProps {
  children: React.ReactNode;
  /** 轮询间隔时间（毫秒），默认5分钟 */
  interval?: number;
  /** 请求超时时间（毫秒），默认5秒 */
  timeout?: number;
  /** 是否启用轮询，默认true */
  enablePolling?: boolean;
  /** 是否立即执行一次请求，默认true */
  immediate?: boolean;
}

/**
 * 站点信息 Provider
 * 统一管理站点信息的获取、缓存、轮询和错误处理
 * 确保整个应用只有一个站点信息实例，避免重复请求
 */
export function SiteInfoProvider({
  children,
  interval = 5 * 60 * 1000, // 5分钟
  timeout = 5000, // 5秒
  enablePolling = true,
  immediate = true
}: SiteInfoProviderProps) {
  const [siteInfo, setSiteInfo] = useState<SiteInfo | null>(null);
  const [loading, setLoading] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<number | null>(null);

  // 使用 ref 来存储 AbortController，避免闭包问题
  const abortControllerRef = useRef<AbortController | null>(null);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isFetchingRef = useRef<boolean>(false);
  // 当前活动请求的唯一标识，用于防止并发请求
  const currentRequestTokenRef = useRef<number | null>(null);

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
  const fetchSiteInfo = useCallback(async (isInitialLoad: boolean = false): Promise<void> => {
    // 如果正在加载，跳过本次请求
    if (isFetchingRef.current) {
      return;
    }

    // 生成当前请求的唯一标识
    const requestToken = Date.now();
    currentRequestTokenRef.current = requestToken;
    isFetchingRef.current = true;

    // 只在首轮加载时设置 loading，轮询时使用 isRefreshing
    if (isInitialLoad) {
      setLoading(true);
    } else {
      setIsRefreshing(true);
    }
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
      // 只在当前请求token匹配时才重置状态，防止被abort的旧请求覆盖新请求状态
      if (currentRequestTokenRef.current === requestToken) {
        // 根据加载类型重置对应的状态
        if (isInitialLoad) {
          setLoading(false);
        } else {
          setIsRefreshing(false);
        }
        isFetchingRef.current = false;
        currentRequestTokenRef.current = null;
        abortControllerRef.current = null;
      }
      // 如果请求被取消，也要清理 abortControllerRef
      else if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }
    }
  }, [timeout]);

  // 手动刷新函数
  const refresh = useCallback(async (): Promise<void> => {
    // 手动刷新时，先取消当前请求，确保能获取最新数据
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }

    // 等待一小段时间确保取消操作完成
    await new Promise(resolve => setTimeout(resolve, 10));

    // 手动刷新时，如果已有数据则使用 isRefreshing，否则使用 loading
    const isInitialLoad = siteInfo === null;
    await fetchSiteInfo(isInitialLoad);
  }, [fetchSiteInfo, siteInfo]);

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
      // 轮询时使用 isRefreshing 状态，避免UI闪烁
      fetchSiteInfo(false);
    }, interval);
  }, [enablePolling, interval, fetchSiteInfo]);

  // 初始化效果 - 合并原来的两个 useEffect
  useEffect(() => {
    if (immediate) {
      // 初始加载使用 loading 状态
      fetchSiteInfo(true);
    }

    setupPolling();

    // 清理函数
    return () => {
      cleanup();
    };
  }, [immediate, fetchSiteInfo, setupPolling, cleanup]);

  const contextValue: SiteInfoContextValue = useMemo(() => ({
    siteInfo,
    loading,
    isRefreshing,
    error,
    refresh,
    lastUpdated
  }), [siteInfo, loading, isRefreshing, error, refresh, lastUpdated]);

  return (
    <SiteInfoContext.Provider value={contextValue}>
      {children}
    </SiteInfoContext.Provider>
  );
}

/**
 * 使用站点信息的 Hook
 * 必须在 SiteInfoProvider 内部使用
 */
export function useSiteInfo(): SiteInfoContextValue {
  const context = useContext(SiteInfoContext);

  if (!context) {
    throw new Error('useSiteInfo must be used within a SiteInfoProvider');
  }

  return context;
}
