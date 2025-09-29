import { callRpc, Client, NodeStatus, PublicInfo } from './rpc2';

// komari节点类型定义 - 使用RPC2的Client类型
export type KomariNode = Client;

// komari节点状态类型 - 使用RPC2的NodeStatus类型
export type KomariNodeStatus = NodeStatus;

// 转换后的服务器类型（保持与原版兼容）
export interface Server {
  name: string;
  alias: string;
  type: string;
  location: string;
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
 * 获取komari公开信息 - 使用RPC2接口
 */
export const getKomariPublicInfo = async () => {
  try {
    const baseUrl = window.location.origin;
    const result = await callRpc<PublicInfo>(baseUrl, 'common:getPublicInfo');

    return {
      status: 'success',
      data: result
    };
  } catch (error) {
    console.error('获取komari公开信息失败:', error);
    throw error;
  }
};

/**
 * 获取komari节点信息 - 使用RPC2接口
 */
export const getKomariNodes = async (): Promise<KomariNode[]> => {
  try {
    const baseUrl = window.location.origin;
    const result = await callRpc<Record<string, Client>>(baseUrl, 'common:getNodes');

    // 将Record<string, Client>转换为Client[]数组
    return Object.values(result);
  } catch (error) {
    console.error('获取komari节点信息失败:', error);
    throw error;
  }
};

/**
 * 获取komari节点最新状态 - 使用RPC2接口
 */
export const getKomariNodesStatus = async (): Promise<Record<string, KomariNodeStatus>> => {
  try {
    const baseUrl = window.location.origin;
    const result = await callRpc<Record<string, NodeStatus>>(baseUrl, 'common:getNodesLatestStatus');

    return result;
  } catch (error) {
    console.error('获取komari节点状态失败:', error);
    throw error;
  }
};

/**
 * 获取服务器状态 - 适配komari RPC2接口
 */
export const getServersStatus = async (): Promise<StatsResponse> => {
  try {
    const [nodes, statusMap] = await Promise.all([
      getKomariNodes(),
      getKomariNodesStatus()
    ]);

    const servers: Server[] = nodes.map(node => {
      const status = statusMap[node.uuid];
      const isOnline = status?.online || false;

      // 判断IP地址存在性
      const hasIPv4 = Boolean(node.ipv4 && node.ipv4.trim() !== '');
      const hasIPv6 = Boolean(node.ipv6 && node.ipv6.trim() !== '');

      return {
        name: node.name || '未知服务器',
        alias: node.group || '',
        type: node.virtualization || node.arch || '',
        location: node.region || node.group || '',
        online4: isOnline && hasIPv4,
        online6: isOnline && hasIPv6,
        uptime: status ? `${status.uptime || 0}s` : '',
        load_1: status?.load || 0,
        load_5: status?.load5 || 0,
        load_15: status?.load15 || 0,
        network_rx: status?.net_in || 0,
        network_tx: status?.net_out || 0,
        network_in: status?.net_total_down || 0,
        network_out: status?.net_total_up || 0,
        cpu: status?.cpu || 0,
        memory_total: Math.round((status?.ram_total || node.mem_total || 0) / 1024),
        memory_used: Math.round((status?.ram || 0) / 1024),
        swap_total: Math.round((status?.swap_total || node.swap_total || 0) / 1024),
        swap_used: Math.round((status?.swap || 0) / 1024),
        hdd_total: Math.round((status?.disk_total || node.disk_total || 0) / (1024 * 1024)),
        hdd_used: Math.round((status?.disk || 0) / (1024 * 1024)),
        labels: node.tags || '',
        weight: node.weight || 0,
        custom: '',
        gid: node.group || '',
        tcp_count: status?.connections || 0,
        udp_count: status?.connections_udp || 0,
        process_count: status?.process || 0,
        latest_ts: status ? Date.parse(status.time) : Date.now(),
      };
    });

    return {
      updated: Math.floor(Date.now() / 1000),
      servers
    };
  } catch (error) {
    console.error('获取服务器状态失败:', error);
    throw error;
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