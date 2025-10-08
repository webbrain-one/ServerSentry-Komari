import type { StatsResponse, Server } from "./api";
import type { NodeBase, WsNodeRealtime } from "./node-helpers";
import { createServerFromRealtimeData } from "./node-helpers";

/**
 * WebSocket 消息载荷类型
 */
export interface WsPayload {
  data?: {
    online?: string[];
    data?: Record<string, WsNodeRealtime>;
  };
  status?: string;
}

/**
 * 解析 WebSocket 消息并转换为 StatsResponse
 * @param messageData WebSocket 消息数据
 * @param nodesMap 节点基础信息映射
 * @returns StatsResponse 或 null（解析失败时）
 */
export function parseWebSocketMessage(
  messageData: string,
  nodesMap: Record<string, NodeBase>
): StatsResponse | null {
  try {
    const msg: WsPayload = JSON.parse(messageData || "{}") as WsPayload;

    const online: string[] = Array.isArray(msg?.data?.online)
      ? (msg!.data!.online as string[])
      : [];

    const records: Record<string, WsNodeRealtime> =
      msg?.data?.data && typeof msg.data.data === "object"
        ? (msg.data.data as Record<string, WsNodeRealtime>)
        : {};

    const nowSec = Math.floor(Date.now() / 1000);

    const servers: Server[] = Object.keys(records).map((uuid) => {
      const rec: WsNodeRealtime = records[uuid] || {};
      const base: NodeBase = nodesMap[uuid] || ({ uuid } as NodeBase);
      const isOnline = online.includes(uuid);

      return createServerFromRealtimeData(uuid, rec, base, isOnline);
    });

    return { updated: nowSec, servers };
  } catch {
    // 解析失败时返回 null
    return null;
  }
}

/**
 * 构建 WebSocket URL
 * @returns WebSocket URL
 */
export function buildWebSocketUrl(): string {
  const protocol =
    typeof window !== "undefined" && window.location.protocol === "https:"
      ? "wss:"
      : "ws:";
  const host = typeof window !== "undefined" ? window.location.host : "";
  return `${protocol}//${host}/api/clients`;
}

/**
 * WebSocket 连接配置
 */
export interface WebSocketConfig {
  enableWebSocket: boolean;
  refreshInterval: number;
  onConnected: () => void;
  onDisconnected: () => void;
  onError: (error: Error) => void;
  onMessage: (data: StatsResponse) => void;
  onReconnectAttempt: (count: number) => void;
}

/**
 * 创建 WebSocket 连接处理器
 * @param config WebSocket 配置
 * @param nodesMapRef 节点映射引用
 * @param isMountedRef 组件挂载状态引用
 * @returns WebSocket 连接处理器
 */
export function createWebSocketHandler(
  config: WebSocketConfig,
  nodesMapRef: React.MutableRefObject<Record<string, NodeBase>>,
  isMountedRef: React.MutableRefObject<boolean>
) {
  let ws: WebSocket | null = null;
  let timer: number | null = null;
  let reconnectTimeout: number | null = null;

  const cleanup = () => {
    if (timer) {
      clearInterval(timer);
      timer = null;
    }
    if (reconnectTimeout) {
      clearTimeout(reconnectTimeout);
      reconnectTimeout = null;
    }
    if (ws) {
      try {
        ws.close();
      } catch {}
      ws = null;
    }
  };

  const connect = () => {
    if (!config.enableWebSocket) return;

    try {
      ws = new WebSocket(buildWebSocketUrl());

      ws.onopen = () => {
        if (!isMountedRef.current) return;

        config.onConnected();

        // 主动取一次
        try {
          ws?.send("get");
        } catch {}

        // 定时取最新数据
        if (timer) clearInterval(timer);
        timer = window.setInterval(() => {
          try {
            ws?.send("get");
          } catch {}
        }, config.refreshInterval);
      };

      ws.onmessage = (evt) => {
        if (!isMountedRef.current) return;

        const parsedData = parseWebSocketMessage(
          String(evt.data || "{}"),
          nodesMapRef.current
        );

        if (parsedData) {
          config.onMessage(parsedData);
        }
      };

      ws.onerror = () => {
        if (!isMountedRef.current) return;
        config.onError(new Error("WebSocket error"));
      };

      ws.onclose = () => {
        if (!isMountedRef.current) return;

        config.onDisconnected();

        if (timer) {
          clearInterval(timer);
          timer = null;
        }

        // 指数回退或固定短暂重连
        reconnectTimeout = window.setTimeout(() => {
          if (!isMountedRef.current) return;

          if (ws === ws) {
            ws = null;
          }
          config.onReconnectAttempt(1);
          connect();
        }, 1500);
      };
    } catch {
      // 构建失败，稍后重试
      if (!isMountedRef.current) return;

      config.onError(new Error("WebSocket connect failed"));
      reconnectTimeout = window.setTimeout(() => {
        if (!isMountedRef.current) return;
        connect();
      }, 1500);
    }
  };

  return {
    connect,
    cleanup,
    send: (message: string) => {
      try {
        ws?.send(message);
      } catch {}
    },
  };
}
