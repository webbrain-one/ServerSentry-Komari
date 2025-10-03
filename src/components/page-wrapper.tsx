'use client';

import dynamic from 'next/dynamic';

const HomeClient = dynamic(() => import('@/components/home-client'), {
  ssr: false,
  loading: () => (
    <div className="w-full max-w-7xl mx-auto px-4 py-6">
      <div className="dashboard-title">
        <h2>加载中…</h2>
      </div>
    </div>
  ),
});

export default function PageWrapper() {
  return <HomeClient />;
}
