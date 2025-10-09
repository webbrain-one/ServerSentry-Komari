"use client";

import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useRef,
  useMemo,
  useCallback,
} from "react";
import type { StatsResponse } from "@/lib/api";
import { getNodesInfo } from "@/lib/api";
import { config } from "@/lib/config";
import type { NodeBase } from "@/lib/node-helpers";
import { createNodesMap, createNodesMapFromRest } from "@/lib/node-helpers";
import { createWebSocketHandler } from "@/lib/websocket-helpers";

export interface ServersContextValue {
  /** 服务器数据 */
  data: StatsResponse | undefined;
  /** 加载状态 */
  isLoading: boolean;
  /** 错误信息 */
  error: Error | null;
  /** 手动刷新数据 */
  refresh: () => void;
  /** 是否使用 RPC */
  useRpc: boolean;
  /** 切换 RPC 模式 */
  toggleRpc: () => void;
  /** 连接状态 */
  isConnected: boolean;
  /** 重连次数 */
  reconnectCount: number;
}

const ServersContext = createContext<ServersContextValue | null>(null);

export interface ServersProviderProps {
  children: React.ReactNode;
  /** 是否启用 RPC，默认 true */
  enableRpc?: boolean;
  /** 是否启用 WebSocket，默认 true */
  enableWebSocket?: boolean;
  /** 刷新间隔（毫秒），默认使用配置值 */
  refreshInterval?: number;
}

/**
 * 服务器数据 Provider
 * 统一管理服务器数据的获取、缓存和 WebSocket 连接，确保全局只有一个数据源
 */
export function ServersProvider({
  children,
  enableRpc = true,
  enableWebSocket = true,
  refreshInterval = config.refreshInterval,
}: ServersProviderProps) {
  const [data, setData] = useState<StatsResponse | undefined>(undefined);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<Error | null>(null);
  const [useRpc, setUseRpc] = useState<boolean>(enableRpc);
  const [isConnected, setIsConnected] = useState<boolean>(false);
  const [reconnectCount, setReconnectCount] = useState<number>(0);

  // 节点基础信息（来自 RPC 或 REST）
  const nodesMapRef = useRef<Record<string, NodeBase>>({});
  const abortControllerRef = useRef<AbortController | null>(null);
  const wsCleanupRef = useRef<(() => void) | null>(null);
  const isMountedRef = useRef<boolean>(true);
  // WebSocket 消息去重与合并
  const lastPayloadSignatureRef = useRef<string | null>(null);
  const rafIdRef = useRef<number | null>(null);
  const latestDataRef = useRef<StatsResponse | null>(null);

  // 清理函数
  const cleanup = useCallback(() => {
    isMountedRef.current = false;

    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }

    if (wsCleanupRef.current) {
      wsCleanupRef.current();
      wsCleanupRef.current = null;
    }

    setIsConnected(false);
  }, []);

  // 拉取节点基础信息（优先使用 RPC，失败时回退到 REST）
  const fetchNodes = useCallback(async (): Promise<void> => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }

    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      if (useRpc) {
        // 使用 RPC 接口
        const nodesData = await getNodesInfo();
        const map = createNodesMap(nodesData);

        if (!controller.signal.aborted) {
          nodesMapRef.current = map;
          console.log("RPC nodes loaded:", Object.keys(map).length);
        }
      } else {
        // 回退到 REST API
        const res = await fetch("/api/nodes", { signal: controller.signal });
        if (!res.ok) return;
        const payload = await res.json();
        const map = createNodesMapFromRest(payload);

        if (!controller.signal.aborted) {
          nodesMapRef.current = map;
          console.log("REST nodes loaded:", Object.keys(map).length);
        }
      }
    } catch (error) {
      if (!controller.signal.aborted) {
        console.warn("Failed to fetch nodes:", error);
        if (useRpc) {
          // RPC 失败，尝试回退到 REST
          setUseRpc(false);
        }
      }
    } finally {
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }
    }
  }, [useRpc]);

  // WebSocket 连接和数据处理
  const connectWebSocket = useCallback(() => {
    const wsHandler = createWebSocketHandler(
      {
        enableWebSocket,
        refreshInterval,
        onConnected: () => {
          setIsConnected(true);
          setReconnectCount(0);
        },
        onDisconnected: () => {
          setIsConnected(false);
        },
        onError: (error) => {
          setError(error);
        },
        onMessage: (data) => {
          // 计算签名以跳过相同 payload（忽略 updated 字段）
          try {
            // 仅以 servers 内容作为签名，避免时间戳导致的误判
            const signature = JSON.stringify(data?.servers ?? []);
            if (lastPayloadSignatureRef.current === signature) {
              return; // 与上次相同，跳过
            }
            lastPayloadSignatureRef.current = signature;
          } catch {
            // JSON.stringify 失败时，不进行去重
          }

          // 合并到下一帧更新，避免频繁 setState
          latestDataRef.current = data;
          if (rafIdRef.current !== null) return;
          rafIdRef.current = window.requestAnimationFrame(() => {
            const latest = latestDataRef.current;
            rafIdRef.current = null;
            if (!latest) return;
            setData(latest);
            setIsLoading(false);
            setError(null);
          });
        },
        onReconnectAttempt: (count) => {
          setReconnectCount((prev) => prev + count);
        },
      },
      nodesMapRef,
      isMountedRef
    );

    wsHandler.connect();
    wsCleanupRef.current = wsHandler.cleanup;
  }, [enableWebSocket, refreshInterval]);

  // 手动刷新
  const refresh = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    await fetchNodes();
  }, [fetchNodes]);

  // 切换 RPC 模式
  const toggleRpc = useCallback(() => {
    setUseRpc((prev) => !prev);
  }, []);

  // 初始化
  useEffect(() => {
    fetchNodes();
    connectWebSocket();

    return () => {
      if (rafIdRef.current !== null) {
        cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
      cleanup();
    };
  }, [fetchNodes, connectWebSocket, cleanup]);

  // RPC 模式变化时重新获取节点信息
  useEffect(() => {
    fetchNodes();
  }, [useRpc, fetchNodes]);

  const contextValue: ServersContextValue = useMemo(
    () => ({
      data,
      isLoading,
      error,
      refresh,
      useRpc,
      toggleRpc,
      isConnected,
      reconnectCount,
    }),
    [
      data,
      isLoading,
      error,
      refresh,
      useRpc,
      toggleRpc,
      isConnected,
      reconnectCount,
    ]
  );

  return (
    <ServersContext.Provider value={contextValue}>
      {children}
    </ServersContext.Provider>
  );
}

/**
 * 使用服务器数据的 Hook
 */
export function useServers(): ServersContextValue {
  const context = useContext(ServersContext);

  if (!context) {
    throw new Error("useServers must be used within a ServersProvider");
  }

  return context;
}
