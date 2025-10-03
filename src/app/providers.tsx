'use client';

import React from 'react';
import { ThemeProvider } from 'next-themes';
import { SiteInfoProvider } from '@/contexts/site-info-context';
import { RpcConfigProvider } from '@/contexts/rpc-config-context';

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <ThemeProvider
      attribute="class"
      defaultTheme="system"
      enableSystem={true}
      disableTransitionOnChange={true}
      storageKey="theme"
      forcedTheme={undefined}
      themes={['light', 'dark', 'system']}
      value={{
        light: 'light',
        dark: 'dark',
        system: 'system'
      }}
    >
      <RpcConfigProvider>
        <SiteInfoProvider>
          {children}
        </SiteInfoProvider>
      </RpcConfigProvider>
    </ThemeProvider>
  );
}