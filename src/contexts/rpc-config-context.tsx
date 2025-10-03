'use client';

import React, { createContext, useContext, useState, useCallback, useMemo } from 'react';
import { RpcAdapter, RpcAdapterConfig } from '@/lib/rpc-adapter';

export interface RpcConfigContextValue {
  /** RPC 适配器实例 */
  adapter: RpcAdapter;
  /** 是否启用 RPC */
  enabled: boolean;
  /** 是否启用双写模式 */
  dualWrite: boolean;
  /** 是否启用回退机制 */
  fallback: boolean;
  /** 切换 RPC 启用状态 */
  toggleEnabled: () => void;
  /** 切换双写模式 */
  toggleDualWrite: () => void;
  /** 切换回退机制 */
  toggleFallback: () => void;
  /** 更新配置 */
  updateConfig: (config: Partial<RpcAdapterConfig>) => void;
  /** 重置为默认配置 */
  resetConfig: () => void;
}

const RpcConfigContext = createContext<RpcConfigContextValue | null>(null);

export interface RpcConfigProviderProps {
  children: React.ReactNode;
  /** 初始配置 */
  initialConfig?: Partial<RpcAdapterConfig>;
}

/**
 * RPC 配置 Provider
 * 管理 RPC 适配器的配置和状态
 */
export function RpcConfigProvider({
  children,
  initialConfig = {}
}: RpcConfigProviderProps) {
  const [enabled, setEnabled] = useState(initialConfig.enabled ?? true);
  const [dualWrite, setDualWrite] = useState(initialConfig.dualWrite ?? false);
  const [fallback, setFallback] = useState(initialConfig.fallback ?? true);

  const adapter = useMemo(() => {
    return new RpcAdapter({
      enabled,
      dualWrite,
      fallback,
      ...initialConfig
    });
  }, [enabled, dualWrite, fallback, initialConfig]);

  const toggleEnabled = useCallback(() => {
    setEnabled(prev => !prev);
  }, []);

  const toggleDualWrite = useCallback(() => {
    setDualWrite(prev => !prev);
  }, []);

  const toggleFallback = useCallback(() => {
    setFallback(prev => !prev);
  }, []);

  const updateConfig = useCallback((config: Partial<RpcAdapterConfig>) => {
    if (config.enabled !== undefined) setEnabled(config.enabled);
    if (config.dualWrite !== undefined) setDualWrite(config.dualWrite);
    if (config.fallback !== undefined) setFallback(config.fallback);

    adapter.updateConfig(config);
  }, [adapter]);

  const resetConfig = useCallback(() => {
    setEnabled(true);
    setDualWrite(false);
    setFallback(true);
    adapter.updateConfig({
      enabled: true,
      dualWrite: false,
      fallback: true
    });
  }, [adapter]);

  const contextValue: RpcConfigContextValue = useMemo(() => ({
    adapter,
    enabled,
    dualWrite,
    fallback,
    toggleEnabled,
    toggleDualWrite,
    toggleFallback,
    updateConfig,
    resetConfig
  }), [
    adapter,
    enabled,
    dualWrite,
    fallback,
    toggleEnabled,
    toggleDualWrite,
    toggleFallback,
    updateConfig,
    resetConfig
  ]);

  return (
    <RpcConfigContext.Provider value={contextValue}>
      {children}
    </RpcConfigContext.Provider>
  );
}

/**
 * 使用 RPC 配置的 Hook
 */
export function useRpcConfig(): RpcConfigContextValue {
  const context = useContext(RpcConfigContext);

  if (!context) {
    throw new Error('useRpcConfig must be used within a RpcConfigProvider');
  }

  return context;
}
