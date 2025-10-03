import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  reactStrictMode: true,
  output: 'export', // 改为静态导出
  trailingSlash: true, // 添加尾部斜杠
  // 使用相对资源前缀，确保挂载在子路径时静态资源可用
  assetPrefix: './',
  images: {
    unoptimized: true,
  },
  compiler: {
    removeConsole: process.env.NODE_ENV === 'production',
  },
  experimental: {
    // 现代浏览器优化
    optimizePackageImports: ['lucide-react', '@radix-ui/react-icons'],
  },
  webpack: (config, { dev, isServer }) => {
    if (!dev && !isServer) {
      // 完全禁用所有polyfill和转换
      config.resolve.fallback = {
        ...config.resolve.fallback,
        // 禁用核心polyfill
        'core-js': false,
        'regenerator-runtime': false,
        'es6-promise': false,
        'whatwg-fetch': false,
        // 禁用其他polyfill
        'buffer': false,
        'crypto': false,
        'stream': false,
        'util': false,
        'assert': false,
        'http': false,
        'https': false,
        'os': false,
        'url': false,
      };

      // 移除polyfill别名
      config.resolve.alias = {
        ...config.resolve.alias,
        'core-js/stable': false,
        'core-js/features': false,
        'core-js/es': false,
        'core-js/web': false,
        'regenerator-runtime/runtime': false,
        '@babel/runtime': false,
      };

      // 现代浏览器目标配置
      config.target = 'web';
      config.optimization = {
        ...config.optimization,
        usedExports: true,
        sideEffects: false,
        minimize: true,
        // 启用并行压缩
        minimizer: config.optimization.minimizer?.map((plugin: any) => {
          if (plugin.constructor.name === 'TerserPlugin') {
            return new plugin.constructor({
              ...plugin.options,
              parallel: true,
              terserOptions: {
                ...plugin.options.terserOptions,
                compress: {
                  ...plugin.options.terserOptions?.compress,
                  drop_console: true,
                  drop_debugger: true,
                },
              },
            });
          }
          return plugin;
        }),
        // 针对现代浏览器的chunk分割
        splitChunks: {
          ...config.optimization.splitChunks,
          maxInitialRequests: 30,
          maxAsyncRequests: 30,
          cacheGroups: {
            ...config.optimization.splitChunks?.cacheGroups,
            vendor: {
              name: 'vendor',
              test: /[\\/]node_modules[\\/]/,
              priority: 10,
              chunks: 'all',
              enforce: true,
            },
            react: {
              name: 'react',
              test: /[\\/]node_modules[\\/](react|react-dom)[\\/]/,
              priority: 20,
              chunks: 'all',
              enforce: true,
            },
            ui: {
              name: 'ui',
              test: /[\\/]node_modules[\\/](@radix-ui|lucide-react)[\\/]/,
              priority: 25,
              chunks: 'all',
              enforce: true,
            },
          },
        },
      };

      // 移除不必要的babel转换
      config.module.rules = config.module.rules.map((rule: any) => {
        if (rule.use && rule.use.loader && rule.use.loader.includes('babel-loader')) {
          return {
            ...rule,
            use: {
              ...rule.use,
              options: {
                ...rule.use.options,
                presets: [
                  ['next/babel', {
                    'preset-env': {
                      targets: {
                        browsers: ['> 1%', 'last 2 versions', 'not ie <= 11'],
                        esmodules: true,
                      },
                      modules: false,
                      useBuiltIns: false,
                      bugfixes: true,
                    },
                  }],
                ],
              },
            },
          };
        }
        return rule;
      });
    }
    return config;
  },
  // 静态导出模式下不需要rewrites和headers配置
};

export default nextConfig;
