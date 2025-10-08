import type { Metadata } from "next";
import { cache } from "react";
import "./globals.css";
import { config } from "@/lib/config";
import { Providers } from "./providers";
import { DynamicTitle } from "@/components/dynamic-title";
import { getKomariPublicInfo, type KomariResponse } from "@/lib/api";

function resolveEnvBaseUrl(): string | undefined {
  if (typeof process === "undefined") {
    return undefined;
  }

  const explicit =
    process.env.NEXT_PUBLIC_SITE_URL ||
    process.env.NEXT_PUBLIC_BASE_URL ||
    process.env.KOMARI_BASE_URL;

  if (explicit) {
    return explicit;
  }

  if (process.env.VERCEL_URL) {
    return `https://${process.env.VERCEL_URL}`;
  }

  return undefined;
}

const runtimeBaseUrl = resolveEnvBaseUrl();

const getPublicInfoCached = cache(
  async (): Promise<KomariResponse<{ sitename?: string; description?: string }>> => {
    // 静态导出阶段可能无法访问后端，直接返回失败让调用方走兜底配置
    if (typeof process !== "undefined" && process.env.NEXT_PHASE === "phase-production-build") {
      return { status: "error" as const };
    }

    return getKomariPublicInfo(runtimeBaseUrl);
  }
);

export async function generateMetadata(): Promise<Metadata> {
  try {
    // 构建绝对URL用于服务端请求
    // 尝试从 /api/public 获取动态站点信息
    const response = await getPublicInfoCached();

    if (response.status === "success" && response.data) {
      return {
        title: response.data.sitename || config.siteTitle,
        description: response.data.description || config.siteDescription,
      };
    }
  } catch (error) {
    // API 调用失败时，记录错误但不抛出异常
    console.debug("获取动态站点信息失败，使用静态配置:", error);
  }

  // 回退到静态配置
  return {
    title: config.siteTitle,
    description: config.siteDescription,
  };
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  let initialSiteInfo: { sitename?: string; description?: string } | null = null;

  try {
    const siteInfoResponse = await getPublicInfoCached();
    if (siteInfoResponse.status === "success" && siteInfoResponse.data) {
      initialSiteInfo = siteInfoResponse.data;
    }
  } catch (error) {
    if (process.env.NODE_ENV === "development") {
      console.debug("获取初始站点信息失败:", error);
    }
  }

  return (
    <html lang="zh-CN" suppressHydrationWarning>
      <head>
        <meta
          name="theme-color"
          content="#ffffff"
          media="(prefers-color-scheme: light)"
        />
        <meta
          name="theme-color"
          content="#000000"
          media="(prefers-color-scheme: dark)"
        />
        {/* API预连接：在未知部署子路径下可能指向错误，移除以避免绝对路径问题 */}
        {/* 字体预加载：改为相对路径 */}
        <link
          rel="preload"
          href="./fonts/HarmonyOS_Sans_SC_Medium.woff2"
          as="font"
          type="font/woff2"
          crossOrigin=""
        />
        {/* 关键CSS内联 - 防止FOUC和CLS */}
        <style
          dangerouslySetInnerHTML={{
            __html: `
            *{box-sizing:border-box}
            body{margin:0;background:#ffffff;color:#0a0a0a;font-family:'HarmonyOS Sans SC',ui-sans-serif,system-ui,-apple-system,sans-serif;-webkit-font-smoothing:antialiased;-moz-osx-font-smoothing:grayscale;overscroll-behavior:none}
            html.dark body{background:#0a0a0a;color:#fafafa}
            @font-face{font-family:'HarmonyOS Sans SC';src:url('./fonts/HarmonyOS_Sans_SC_Medium.woff2') format('woff2');font-weight:500;font-style:normal;font-display:block}
            .min-h-screen{min-height:100vh}
            .bg-background{background-color:var(--background)}
            .text-foreground{color:var(--foreground)}
            .font-sans{font-family:'HarmonyOS Sans SC',ui-sans-serif,system-ui,-apple-system,sans-serif}
            .antialiased{-webkit-font-smoothing:antialiased;-moz-osx-font-smoothing:grayscale}
            :root{--background:#ffffff;--foreground:#0a0a0a;--card:#ffffff;--border:#e5e5e5;--muted:#f5f5f5}
            .dark{--background:#0a0a0a;--foreground:#fafafa;--card:#0a0a0a;--border:#262626;--muted:#1a1a1a}
            .flex{display:flex}.flex-col{flex-direction:column}.items-center{align-items:center}.justify-between{justify-content:space-between}
            .space-x-2>*+*{margin-left:0.5rem}.space-y-6>*+*{margin-top:1.5rem}
            .text-xl{font-size:1.25rem}.text-2xl{font-size:1.5rem}.text-3xl{font-size:1.875rem;line-height:2.25rem}.font-bold{font-weight:700}.font-medium{font-weight:500}
            .tracking-tight{letter-spacing:-0.025em}
            .px-4{padding-left:1rem;padding-right:1rem}.py-6{padding-top:1.5rem;padding-bottom:1.5rem}
            .w-full{width:100%}.max-w-7xl{max-width:80rem}.h-14{height:3.5rem}.sticky{position:sticky}.top-0{top:0}.z-50{z-index:50}
            /* LCP优化 - 立即显示标题 */
            .dashboard-title{min-height:48px;line-height:1.2;contain:layout;font-family:ui-sans-serif,system-ui,-apple-system,sans-serif}
            .dashboard-title h2{font-family:ui-sans-serif,system-ui,-apple-system,sans-serif;font-size:1.875rem;line-height:2.25rem;font-weight:700;letter-spacing:-0.025em;margin:0}
          `,
          }}
        />
      </head>
      <body className="min-h-screen bg-background font-sans antialiased">
        <Providers initialSiteInfo={initialSiteInfo}>
          <DynamicTitle
            fallbackTitle={config.siteTitle}
            fallbackDescription={config.siteDescription}
          />
          {children}
        </Providers>
      </body>
    </html>
  );
}
