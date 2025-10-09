"use client";

import React, { useEffect, useRef, useState } from "react";

interface LazyRenderProps {
  children: React.ReactNode;
  /**
   * IntersectionObserver rootMargin，例如 "200px 0px"，用于提前/延后挂载
   */
  rootMargin?: string;
  /**
   * 当元素离开可视区域时是否卸载，默认 true
   */
  unmountOnExit?: boolean;
  /**
   * 首次渲染是否立即挂载（跳过观察），默认 false
   */
  initiallyMounted?: boolean;
}

/**
 * 轻量懒渲染容器：仅在进入视口附近时挂载其 children，离开时可选择卸载。
 */
export const LazyRender: React.FC<LazyRenderProps> = ({
  children,
  rootMargin = "400px 0px",
  unmountOnExit = true,
  initiallyMounted = false,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [mounted, setMounted] = useState<boolean>(initiallyMounted);

  useEffect(() => {
    if (initiallyMounted) return;
    const element = containerRef.current;
    if (!element || typeof IntersectionObserver === "undefined") {
      // 不支持 IO 时退化为始终挂载
      setMounted(true);
      return;
    }

    let frameId: number | null = null;
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        // 使用 rAF 合批，降低布局抖动
        if (frameId) cancelAnimationFrame(frameId);
        frameId = requestAnimationFrame(() => {
          if (entry.isIntersecting || entry.intersectionRatio > 0) {
            setMounted(true);
          } else if (unmountOnExit) {
            setMounted(false);
          }
        });
      },
      { root: null, rootMargin, threshold: [0, 0.01, 0.1] }
    );

    observer.observe(element);
    return () => {
      observer.disconnect();
      if (frameId) cancelAnimationFrame(frameId);
    };
  }, [rootMargin, unmountOnExit, initiallyMounted]);

  return <div ref={containerRef}>{mounted ? children : null}</div>;
};

LazyRender.displayName = "LazyRender";
