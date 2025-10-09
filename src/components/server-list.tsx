"use client";

import React from "react";
import { useServers } from "@/contexts/servers-context";
import { ServerCard } from "./server-card";

import { Server } from "@/lib/api";

export const ServerList: React.FC = React.memo(function ServerList() {
  const { data } = useServers();

  const sortedServers = React.useMemo(() => {
    if (!data?.servers) return [];

    // 统一的在线判定逻辑：online/online4/online6 为真，或 latest_ts 在 120 秒内
    const isServerOnline = (server: Server, now: number): boolean => {
      return Boolean(
        server.online ||
          server.online4 ||
          server.online6 ||
          (server.latest_ts && now - server.latest_ts < 120_000)
      );
    };

    const now = Date.now();

    return [...data.servers].sort((a, b) => {
      // 1) 在线状态优先（在线的在前，离线的在后）
      const aOnline = isServerOnline(a, now);
      const bOnline = isServerOnline(b, now);
      if (aOnline !== bOnline) {
        return aOnline ? -1 : 1;
      }

      // 2) 权重优先（权重小的排前面）
      if (a.weight !== b.weight) {
        return a.weight - b.weight;
      }

      // 3) 最后按别名/名称字母顺序（升序）
      return (a.alias || a.name).localeCompare(b.alias || b.name);
    });
  }, [data?.servers]);

  if (!data?.servers) {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-6 server-grid">
        {Array(8)
          .fill(null)
          .map((_, i) => (
            <div
              key={i}
              className="h-[300px] bg-muted/10 rounded-lg animate-pulse animate-slide-up"
              style={{ animationDelay: `${i * 50}ms` }}
            />
          ))}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-6 server-grid">
      {sortedServers.map((server, index) => (
        <ServerCardItem key={server.name} server={server} index={index} />
      ))}
    </div>
  );
});
ServerList.displayName = "ServerList";

// ServerCardItem 组件，避免重复渲染
const ServerCardItem: React.FC<{ server: Server; index: number }> = React.memo(
  function ServerCardItem({ server, index }) {
    return (
      <div
        className="h-full animate-fade-in transform-gpu"
        style={{ animationDelay: `${index * 50}ms` }}
      >
        <ServerCard server={server} />
      </div>
    );
  }
);
ServerCardItem.displayName = "ServerCardItem";
