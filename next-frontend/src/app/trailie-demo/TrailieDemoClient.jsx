'use client';

import dynamic from 'next/dynamic';
import DotSpinner from '@/components/common/DotSpinner';

const TrailieInteractiveDemo = dynamic(
  () => import('@/components/trailie-demo/TrailieInteractiveDemo'),
  {
    ssr: false,
    loading: () => (
      <div className="demo-panel demo-panel--loading">
        <DotSpinner size={40} label="Loading Trailie demo" />
      </div>
    ),
  }
);

export default function TrailieDemoClient() {
  return <TrailieInteractiveDemo />;
}
