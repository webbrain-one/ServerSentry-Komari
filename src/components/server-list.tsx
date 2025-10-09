"use client";

import React from "react";
import { useServers } from "@/contexts/servers-context";
import { ServerCard } from "./server-card";
import { LazyRender } from "./lazy-render";

import { Server } from "@/lib/api";

export const ServerList: React.FC = React.memo(function ServerList() {
  const { data } = useServers();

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
      {(data?.servers ?? []).map((server, index) => (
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
      <LazyRender rootMargin="800px 0px" unmountOnExit={true}>
        <div
          className="h-full animate-fade-in transform-gpu"
          style={{ animationDelay: `${index * 30}ms` }}
        >
          <ServerCard server={server} />
        </div>
      </LazyRender>
    );
  }
);
ServerCardItem.displayName = "ServerCardItem";
