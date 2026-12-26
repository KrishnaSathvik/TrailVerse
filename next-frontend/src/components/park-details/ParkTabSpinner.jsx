import React from 'react';
import DotSpinner from '@/components/common/DotSpinner';

/** Loading spinner used across park detail tabs. */
export default function ParkTabSpinner() {
  return (
    <div className="py-8">
      <DotSpinner size={32} label="Loading tab content" />
    </div>
  );
}
