import { useEffect, useMemo, useRef, useState } from "react";
import type { StatsResponse, Server } from "@/lib/api";
import { getNodesInfo } from "@/lib/api";
import { config } from "@/lib/config";
import { normalizeVirtualizationLabel } from "@/lib/utils";

/**
 * 使用 RPC 接口获取服务器状态，同时保持 WebSocket 实时更新
 * 优先使用 RPC 接口获取节点信息和状态，失败时回退到 REST API
 */
export const useServers = () => {
  const [data, setData] = useState<StatsResponse | undefined>(undefined);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<Error | null>(null);
  const [useRpc, setUseRpc] = useState<boolean>(true);

  // 节点基础信息（来自 RPC 或 REST）
  type NodeBase = {
    uuid: string;
    name?: string;
    public_remark?: string;
    region?: string;
    group?: string;
    weight?: number;
    virtualization?: string;
    arch?: string;
    ipv4?: string;
    ipv6?: string;
  };
  const nodesMapRef = useRef<Record<string, NodeBase>>({});
  const wsRef = useRef<WebSocket | null>(null);
  const timerRef = useRef<number | null>(null);

  // 拉取节点基础信息（优先使用 RPC，失败时回退到 REST）
  useEffect(() => {
    let cancelled = false;
    const fetchNodes = async () => {
      try {
        if (useRpc) {
          // 使用 RPC 接口
          const nodesData = await getNodesInfo();
          const map: Record<string, NodeBase> = {};

          if (Array.isArray(nodesData)) {
            // 如果是数组格式，转换为映射
            for (const node of nodesData) {
              if (node && typeof node.uuid === "string") {
                map[node.uuid] = {
                  uuid: node.uuid,
                  name: node.name,
                  public_remark: node.public_remark,
                  region: node.region,
                  group: node.group,
                  weight: node.weight,
                  virtualization: node.virtualization,
                  arch: node.arch,
                  ipv4: node.ipv4,
                  ipv6: node.ipv6,
                };
              }
            }
          } else if (typeof nodesData === "object" && nodesData !== null) {
            // 如果是对象格式，直接使用
            for (const [uuid, node] of Object.entries(nodesData)) {
              if (node && typeof node.uuid === "string") {
                map[uuid] = {
                  uuid: node.uuid,
                  name: node.name,
                  public_remark: node.public_remark,
                  region: node.region,
                  group: node.group,
                  weight: node.weight,
                  virtualization: node.virtualization,
                  arch: node.arch,
                  ipv4: node.ipv4,
                  ipv6: node.ipv6,
                };
              }
            }
          }

          if (!cancelled) {
            nodesMapRef.current = map;
            console.log("RPC nodes loaded:", Object.keys(map).length);
          }
        } else {
          // 回退到 REST API
          const res = await fetch("/api/nodes");
          if (!res.ok) return;
          const payload = await res.json();
          const list: unknown = payload?.data;
          const arr = Array.isArray(list) ? (list as NodeBase[]) : [];
          const map: Record<string, NodeBase> = {};
          for (const n of arr) {
            if (n && typeof n.uuid === "string") {
              map[n.uuid] = n;
            }
          }
          if (!cancelled) {
            nodesMapRef.current = map;
            console.log("REST nodes loaded:", Object.keys(map).length);
          }
        }
      } catch (error) {
        console.warn("Failed to fetch nodes:", error);
        if (useRpc) {
          // RPC 失败，尝试回退到 REST
          setUseRpc(false);
        }
      }
    };
    fetchNodes();
    return () => {
      cancelled = true;
    };
  }, [useRpc]);

  // 建立 WebSocket 并定时请求最新数据
  useEffect(() => {
    const buildWsUrl = () => {
      const protocol =
        typeof window !== "undefined" && window.location.protocol === "https:"
          ? "wss:"
          : "ws:";
      const host = typeof window !== "undefined" ? window.location.host : "";
      return `${protocol}//${host}/api/clients`;
    };

    const connect = () => {
      try {
        const ws = new WebSocket(buildWsUrl());
        wsRef.current = ws;

        ws.onopen = () => {
          // 主动取一次
          try {
            ws.send("get");
          } catch {}
          // 定时取最新数据（部分实现需要显式拉取）
          if (timerRef.current) clearInterval(timerRef.current);
          timerRef.current = window.setInterval(() => {
            try {
              ws.send("get");
            } catch {}
          }, config.refreshInterval);
        };

        ws.onmessage = (evt) => {
          try {
            // WebSocket 数据结构定义（参考 api.md）
            type WsNodeRealtime = {
              cpu?: { usage?: number };
              ram?: { total?: number; used?: number };
              swap?: { total?: number; used?: number };
              load?: { load1?: number; load5?: number; load15?: number };
              disk?: { total?: number; used?: number };
              network?: {
                up?: number;
                down?: number;
                totalUp?: number;
                totalDown?: number;
              };
              connections?: { tcp?: number; udp?: number };
              uptime?: number;
              process?: number;
              message?: string;
              updated_at?: string;
            };
            type WsPayload = {
              data?: {
                online?: string[];
                data?: Record<string, WsNodeRealtime>;
              };
              status?: string;
            };

            const msg: WsPayload = JSON.parse(
              String(evt.data || "{}")
            ) as WsPayload;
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
              const base: NodeBase =
                nodesMapRef.current[uuid] || ({ uuid } as NodeBase);
              const name = base.name || uuid;
              const alias = base.public_remark || name;
              const location =
                (base.region && String(base.region).trim()) ||
                base.group ||
                "未知地区";
              const weight = typeof base.weight === "number" ? base.weight : 0;

              const hasIPv4 = Boolean(
                base.ipv4 && String(base.ipv4).trim() !== ""
              );
              const hasIPv6 = Boolean(
                base.ipv6 && String(base.ipv6).trim() !== ""
              );
              const isOnline = online.includes(uuid);
              const online4 = isOnline && hasIPv4;
              const online6 = isOnline && hasIPv6;

              const latestTs = rec?.updated_at
                ? Date.parse(rec.updated_at)
                : Date.now();

              return {
                name,
                alias,
                type: normalizeVirtualizationLabel(
                  base.virtualization,
                  base.arch
                ),
                location,
                online: isOnline,
                online4,
                online6,
                uptime: rec?.uptime ? `${Math.floor(rec.uptime)}s` : "",
                load_1: rec?.load?.load1 ?? 0,
                load_5: rec?.load?.load5 ?? 0,
                load_15: rec?.load?.load15 ?? 0,
                network_rx: rec?.network?.down ?? 0,
                network_tx: rec?.network?.up ?? 0,
                network_in: rec?.network?.totalDown ?? 0,
                network_out: rec?.network?.totalUp ?? 0,
                cpu: rec?.cpu?.usage ?? 0,
                memory_total: rec?.ram?.total ?? 0,
                memory_used: rec?.ram?.used ?? 0,
                swap_total: rec?.swap?.total ?? 0,
                swap_used: rec?.swap?.used ?? 0,
                hdd_total: rec?.disk?.total ?? 0,
                hdd_used: rec?.disk?.used ?? 0,
                labels: "",
                weight,
                custom: "",
                gid: uuid,
                latest_ts: latestTs,
                si: true,
              } as Server;
            });

            setData({ updated: nowSec, servers });
            setIsLoading(false);
          } catch {
            // 忽略解析错误
          }
        };

        ws.onerror = () => {
          // 交给 onclose 重连
          setError(new Error("WebSocket error"));
        };

        ws.onclose = () => {
          if (timerRef.current) {
            clearInterval(timerRef.current);
            timerRef.current = null;
          }
          // 指数回退或固定短暂重连
          setTimeout(() => {
            if (wsRef.current === ws) {
              wsRef.current = null;
            }
            connect();
          }, 1500);
        };
      } catch {
        // 构建失败，稍后重试
        setError(new Error("WebSocket connect failed"));
        setTimeout(connect, 1500);
      }
    };

    connect();
    return () => {
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
      if (wsRef.current) {
        try {
          wsRef.current.close();
        } catch {}
        wsRef.current = null;
      }
    };
  }, []);

  return useMemo(() => ({ data, isLoading, error }), [data, isLoading, error]);
};
