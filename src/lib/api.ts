// import { config } from './config';

// 定义服务器类型
export interface Server {
  name: string;
  alias: string;
  type: string;
  location: string;
  online: boolean;
  online4: boolean;
  online6: boolean;
  uptime: string;
  load_1: number;
  load_5: number;
  load_15: number;
  network_rx: number;
  network_tx: number;
  network_in: number;
  network_out: number;
  cpu: number;
  memory_total: number;
  memory_used: number;
  swap_total: number;
  swap_used: number;
  hdd_total: number;
  hdd_used: number;
  labels: string;
  weight: number;
  custom: string;
  gid: string;
  last_network_in?: number;
  last_network_out?: number;
  notify?: boolean;
  vnstat?: boolean;
  ping_10010?: number;
  ping_189?: number;
  ping_10086?: number;
  time_10010?: number;
  time_189?: number;
  time_10086?: number;
  tcp_count?: number;
  udp_count?: number;
  process_count?: number;
  thread_count?: number;
  latest_ts?: number;
  si?: boolean;
}

// 定义API响应类型
export interface StatsResponse {
  updated: number;
  servers: Server[];
}

/**
 * 获取所有服务器状态 - 使用原生fetch
 */
export const getServersStatus = async (): Promise<StatsResponse> => {
  try {
    const rpcCall = async <T = unknown>(method: string, params?: unknown): Promise<T> => {
      const res = await fetch('api/rpc2', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: Date.now(), method, params }),
        next: { revalidate: 1 }
      });
      if (!res.ok) throw new Error(`RPC HTTP ${res.status}`);
      const payload = await res.json();
      if (payload?.error) throw new Error(`RPC ${method} ${payload.error.code}: ${payload.error.message}`);
      return payload.result as T;
    };

    // 1) 获取节点基础信息
    type NodeBase = { uuid: string; name?: string; group?: string; region?: string; weight?: number; public_remark?: string };
    type NodesResp = Record<string, NodeBase> | NodeBase[] | NodeBase;

    const nodes = await rpcCall<NodesResp>('common:getNodes');
    const nodesMap: Record<string, NodeBase> = Array.isArray(nodes)
      ? (nodes as NodeBase[]).reduce<Record<string, NodeBase>>((acc, n) => {
          if (n && n.uuid) acc[n.uuid] = n;
          return acc;
        }, {})
      : (typeof nodes === 'object' && nodes !== null && 'uuid' in (nodes as object))
        ? { [(nodes as NodeBase).uuid]: (nodes as NodeBase) }
        : (nodes as Record<string, NodeBase>);

    // 2) 获取最新状态（全部）
    type LatestStatusMap = Record<string, {
      client: string; time: string; cpu: number; ram: number; ram_total: number; swap: number; swap_total: number;
      load: number; load5: number; load15: number; temp?: number; disk: number; disk_total: number; net_in: number;
      net_out: number; net_total_up: number; net_total_down: number; process: number; connections: number; connections_udp: number; online: boolean; uptime: number;
    }>;
    const latest = await rpcCall<LatestStatusMap>('common:getNodesLatestStatus');

    // 3) 组装为主题需要的结构
    const servers: Server[] = Object.entries(latest || {}).map(([uuid, s]) => {
      const base: NodeBase = nodesMap[uuid] || { uuid };
      const name = base.name || uuid;
      const alias = base.public_remark || name;
      const location = (base.region && String(base.region).trim()) || base.group || '未知地区';
      const weight = typeof base.weight === 'number' ? base.weight : 0;
      const latestTs = s.time ? Date.parse(s.time) : 0;
      const isFresh = latestTs > 0 && (Date.now() - latestTs) < 120_000; // 2分钟内视为在线
      const online = (typeof s.online === 'boolean') ? s.online : isFresh;
      // 由于单独的 v4/v6 在线状态在 RPC 中不可得，这里按总体在线回退
      const online4 = online;
      const online6 = online;

      const uptimeSeconds = s.uptime ?? 0; // 从 RPC 数据获取运行时间（秒）
      const uptime = uptimeSeconds > 0 ? `${Math.floor(uptimeSeconds)}s` : '';

      return {
        name,
        alias,
        type: '',
        location,
        online,
        online4,
        online6,
        uptime,
        load_1: s.load ?? 0,
        load_5: s.load5 ?? 0,
        load_15: s.load15 ?? 0,
        network_rx: s.net_in ?? 0,
        network_tx: s.net_out ?? 0,
        network_in: s.net_total_down ?? 0,
        network_out: s.net_total_up ?? 0,
        cpu: s.cpu ?? 0,
        memory_total: s.ram_total ?? 0,
        memory_used: s.ram ?? 0,
        swap_total: s.swap_total ?? 0,
        swap_used: s.swap ?? 0,
        hdd_total: s.disk_total ?? 0,
        hdd_used: s.disk ?? 0,
        labels: '',
        weight,
        custom: '',
        gid: uuid,
        latest_ts: latestTs || undefined,
        si: true,
        // 以下可选字段保持未赋值
      } as Server;
    });

    // 使用秒级时间戳，便于与 formatDateTime 对齐
    const updated = Math.floor(Date.now() / 1000);
    return { updated, servers };
  } catch (error) {
    console.error('获取服务器状态失败:', error);
    // 返回空数据但不中断前端渲染
    return { updated: Math.floor(Date.now() / 1000), servers: [] };
  }
};

/**
 * 格式化流量数据 - 使用原生Intl.NumberFormat
 * @param bytes 字节数
 * @param decimals 小数位数
 * @returns 格式化后的流量
 */
export const formatBytes = (bytes: number, decimals = 1): string => {
  if (bytes === 0) return '0 B';

  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB', 'TB', 'PB', 'EB', 'ZB', 'YB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  const value = bytes / Math.pow(k, i);

  const formatter = new Intl.NumberFormat('zh-CN', {
    minimumFractionDigits: 0,
    maximumFractionDigits: decimals
  });

  return `${formatter.format(value)} ${sizes[i]}`;
};

/**
 * 格式化百分比 - 使用原生Intl.NumberFormat
 * @param value 值
 * @param total 总量
 * @returns 格式化后的百分比
 */
export const formatPercent = (value: number, total: number): number => {
  if (total === 0) return 0;
  return Math.round((value / total) * 100);
};

/**
 * 格式化网络速率数据 - 使用原生Intl.NumberFormat
 * @param bytes 字节数
 * @param decimals 小数位数
 * @returns 格式化后的速率
 */
export const formatSpeed = (bytes: number, decimals = 1): string => {
  if (bytes === 0) return '0 B/s';

  const k = 1024;
  const sizes = ['B/s', 'K/s', 'M/s', 'G/s', 'T/s', 'P/s', 'E/s', 'Z/s', 'Y/s'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  const value = bytes / Math.pow(k, i);

  const formatter = new Intl.NumberFormat('zh-CN', {
    minimumFractionDigits: 0,
    maximumFractionDigits: decimals
  });

  return `${formatter.format(value)} ${sizes[i]}`;
};

/**
 * 地区分组类型
 */
export interface RegionGroup {
  region: string;
  servers: Server[];
}

/**
 * 根据服务器location字段按地区分组
 * @param servers 服务器列表
 * @returns 按地区分组的服务器
 */
export const groupServersByRegion = (servers: Server[]): RegionGroup[] => {
  const groups = new Map<string, Server[]>();

  servers.forEach((server) => {
    const region = server.location || '未知地区';
    if (!groups.has(region)) {
      groups.set(region, []);
    }
    groups.get(region)!.push(server);
  });

  // 转换为数组并按地区名排序
  return Array.from(groups.entries())
    .map(([region, servers]) => ({ region, servers }))
    .sort((a, b) => {
      // 将"未知地区"排到最后
      if (a.region === '未知地区') return 1;
      if (b.region === '未知地区') return -1;
      return a.region.localeCompare(b.region, 'zh-CN');
    });
};

/**
 * 获取所有唯一的地区列表
 * @param servers 服务器列表
 * @returns 地区列表
 */
export const getUniqueRegions = (servers: Server[]): string[] => {
  const regions = new Set(servers.map(server => server.location || '未知地区'));
  return Array.from(regions).sort((a, b) => {
    if (a === '未知地区') return 1;
    if (b === '未知地区') return -1;
    return a.localeCompare(b, 'zh-CN');
  });
};

/**
 * Komari 通用响应结构
 */
export interface KomariResponse<T = unknown> {
  status: 'success' | 'error';
  data?: T;
  message?: string;
}

/**
 * 获取 Komari 公开信息（站点名、描述等）
 * 返回结构与页面期望保持一致：{ status, data }
 */
export const getKomariPublicInfo = async (): Promise<KomariResponse<{ sitename?: string; description?: string }>> => {
  try {
    const response = await fetch('api/rpc2', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: Date.now(),
        method: 'common:getPublicInfo'
      }),
      next: {
        revalidate: 1
      }
    });

    if (!response.ok) {
      return { status: 'error', message: `HTTP ${response.status}` };
    }

    const payload = await response.json();
    if (payload && payload.result) {
      return { status: 'success', data: payload.result };
    }
    if (payload && payload.error) {
      return { status: 'error', message: payload.error.message || 'RPC error' };
    }
    return { status: 'error', message: 'Unexpected RPC response' };
  } catch (error) {
    console.error('获取 Komari 公开信息失败:', error);
    return { status: 'error', message: (error as Error).message };
  }
};