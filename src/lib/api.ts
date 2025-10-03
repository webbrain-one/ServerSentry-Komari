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

// 历史 REST/RPC 拉取聚合状态的实现已删除，实时数据改由 WebSocket 提供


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
 * @param baseUrl 可选的基URL，用于服务端渲染时构建绝对路径
 */
export const getKomariPublicInfo = async (baseUrl?: string): Promise<KomariResponse<{ sitename?: string; description?: string }>> => {
  try {
    const url = baseUrl ? `${baseUrl}/api/public` : '/api/public';
    const response = await fetch(url, { next: { revalidate: 1 } });
    if (!response.ok) {
      return { status: 'error', message: `HTTP ${response.status}` };
    }
    const payload = await response.json();
    // 兼容形如 { status, message, data } 的结构
    if (payload && payload.status === 'success') {
      return { status: 'success', data: payload.data };
    }
    return { status: 'error', message: payload?.message || 'Unexpected response' };
  } catch (error) {
    console.error('获取 Komari 公开信息失败:', error);
    return { status: 'error', message: (error as Error).message };
  }
};