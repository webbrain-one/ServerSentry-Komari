/**
 * RPC 适配层
 * 提供 REST API 到 RPC 的转换和兼容性支持
 */

import { RpcClient } from './rpc-client';
import type {
  VersionInfo,
  MeInfo,
  PublicInfo,
  Client,
  NodeStatus,
  RecentStatusResp,
  LoadRecordsResult,
  LoadRecordsAllResult,
  PingRecordsResult,
  GetNodesParams,
  GetNodesLatestStatusParams,
  GetNodeRecentStatusParams,
  GetRecordsParams
} from './rpc-types';

export interface RpcAdapterConfig {
  /** 是否启用 RPC */
  enabled: boolean;
  /** 是否启用双写模式（同时调用 REST 和 RPC） */
  dualWrite: boolean;
  /** 是否启用回退机制（RPC 失败时回退到 REST） */
  fallback: boolean;
  /** RPC 客户端配置 */
  rpcClient?: RpcClient;
}

export class RpcAdapter {
  private config: Required<RpcAdapterConfig>;
  private rpcClient: RpcClient;

  constructor(config: RpcAdapterConfig = { enabled: true, dualWrite: false, fallback: true }) {
    this.config = {
      enabled: config.enabled,
      dualWrite: config.dualWrite,
      fallback: config.fallback,
      rpcClient: config.rpcClient || new RpcClient()
    };
    this.rpcClient = this.config.rpcClient;
  }

  /**
   * 获取当前用户信息
   * REST: GET /api/me -> RPC: common:getMe
   */
  async getMe(): Promise<MeInfo> {
    if (!this.config.enabled) {
      return this.fallbackToRest('/api/me');
    }

    try {
      return await this.rpcClient.call<MeInfo>('common:getMe');
    } catch (error) {
      if (this.config.fallback) {
        console.warn('RPC getMe failed, falling back to REST:', error);
        return this.fallbackToRest('/api/me');
      }
      throw error;
    }
  }

  /**
   * 获取公开信息
   * REST: GET /api/public -> RPC: common:getPublicInfo
   */
  async getPublicInfo(): Promise<PublicInfo> {
    if (!this.config.enabled) {
      return this.fallbackToRest('/api/public');
    }

    try {
      return await this.rpcClient.call<PublicInfo>('common:getPublicInfo');
    } catch (error) {
      if (this.config.fallback) {
        console.warn('RPC getPublicInfo failed, falling back to REST:', error);
        return this.fallbackToRest('/api/public');
      }
      throw error;
    }
  }

  /**
   * 获取版本信息
   * REST: GET /api/version -> RPC: common:getVersion
   */
  async getVersion(): Promise<VersionInfo> {
    if (!this.config.enabled) {
      return this.fallbackToRest('/api/version');
    }

    try {
      return await this.rpcClient.call<VersionInfo>('common:getVersion');
    } catch (error) {
      if (this.config.fallback) {
        console.warn('RPC getVersion failed, falling back to REST:', error);
        return this.fallbackToRest('/api/version');
      }
      throw error;
    }
  }

  /**
   * 获取节点信息
   * REST: GET /api/nodes -> RPC: common:getNodes
   */
  async getNodes(params?: GetNodesParams): Promise<Client | Record<string, Client>> {
    if (!this.config.enabled) {
      return this.fallbackToRest('/api/nodes');
    }

    try {
      return await this.rpcClient.call<Client | Record<string, Client>>('common:getNodes', params);
    } catch (error) {
      if (this.config.fallback) {
        console.warn('RPC getNodes failed, falling back to REST:', error);
        return this.fallbackToRest('/api/nodes');
      }
      throw error;
    }
  }

  /**
   * 获取节点最新状态
   * REST: GET /api/recent/{uuid} -> RPC: common:getNodesLatestStatus
   */
  async getNodesLatestStatus(params?: GetNodesLatestStatusParams): Promise<Record<string, NodeStatus>> {
    if (!this.config.enabled) {
      // REST API 需要不同的处理方式
      if (params?.uuid) {
        return this.fallbackToRest(`/api/recent/${params.uuid}`);
      }
      throw new Error('REST API does not support getting all nodes latest status');
    }

    try {
      return await this.rpcClient.call<Record<string, NodeStatus>>('common:getNodesLatestStatus', params);
    } catch (error) {
      if (this.config.fallback && params?.uuid) {
        console.warn('RPC getNodesLatestStatus failed, falling back to REST:', error);
        return this.fallbackToRest(`/api/recent/${params.uuid}`);
      }
      throw error;
    }
  }

  /**
   * 获取节点最近状态记录
   * REST: GET /api/recent/{uuid} -> RPC: common:getNodeRecentStatus
   */
  async getNodeRecentStatus(params: GetNodeRecentStatusParams): Promise<RecentStatusResp> {
    if (!this.config.enabled) {
      return this.fallbackToRest(`/api/recent/${params.uuid}`);
    }

    try {
      return await this.rpcClient.call<RecentStatusResp>('common:getNodeRecentStatus', params);
    } catch (error) {
      if (this.config.fallback) {
        console.warn('RPC getNodeRecentStatus failed, falling back to REST:', error);
        return this.fallbackToRest(`/api/recent/${params.uuid}`);
      }
      throw error;
    }
  }

  /**
   * 获取历史记录
   * REST: GET /api/records/load, GET /api/records/ping -> RPC: common:getRecords
   */
  async getRecords(params: GetRecordsParams): Promise<LoadRecordsResult | LoadRecordsAllResult | PingRecordsResult> {
    if (!this.config.enabled) {
      // REST API 需要根据类型选择不同的端点
      const endpoint = params.type === 'ping' ? '/api/records/ping' : '/api/records/load';
      const queryParams = new URLSearchParams();

      if (params.uuid) queryParams.set('uuid', params.uuid);
      if (params.hours) queryParams.set('hours', params.hours.toString());

      const url = queryParams.toString() ? `${endpoint}?${queryParams}` : endpoint;
      return this.fallbackToRest(url);
    }

    try {
      return await this.rpcClient.call<LoadRecordsResult | LoadRecordsAllResult | PingRecordsResult>('common:getRecords', params);
    } catch (error) {
      if (this.config.fallback) {
        console.warn('RPC getRecords failed, falling back to REST:', error);
        const endpoint = params.type === 'ping' ? '/api/records/ping' : '/api/records/load';
        const queryParams = new URLSearchParams();

        if (params.uuid) queryParams.set('uuid', params.uuid);
        if (params.hours) queryParams.set('hours', params.hours.toString());

        const url = queryParams.toString() ? `${endpoint}?${queryParams}` : endpoint;
        return this.fallbackToRest(url);
      }
      throw error;
    }
  }

  /**
   * 回退到 REST API
   */
  private async fallbackToRest<T>(url: string): Promise<T> {
    try {
      const response = await fetch(url);
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }

      const data = await response.json();

      // 处理 REST API 的响应格式 { status, data, message }
      if (data && typeof data === 'object' && 'status' in data) {
        if (data.status === 'success') {
          return data.data;
        } else {
          throw new Error(data.message || 'REST API error');
        }
      }

      return data;
    } catch (error) {
      console.error('REST API fallback failed:', error);
      throw error;
    }
  }

  /**
   * 健康检查
   */
  async ping(): Promise<string> {
    try {
      return await this.rpcClient.ping();
    } catch (error) {
      if (this.config.fallback) {
        console.warn('RPC ping failed, falling back to REST health check');
        try {
          const response = await fetch('/api/version');
          if (response.ok) {
            return 'pong';
          }
        } catch {
          // 忽略 REST 健康检查失败
        }
      }
      throw error;
    }
  }

  /**
   * 更新配置
   */
  updateConfig(config: Partial<RpcAdapterConfig>): void {
    this.config = { ...this.config, ...config };
    if (config.rpcClient) {
      this.rpcClient = config.rpcClient;
    }
  }

  /**
   * 获取当前配置
   */
  getConfig(): Required<RpcAdapterConfig> {
    return { ...this.config };
  }
}

/**
 * 默认 RPC 适配器实例
 */
export const rpcAdapter = new RpcAdapter({
  enabled: true,
  dualWrite: false,
  fallback: true
});
