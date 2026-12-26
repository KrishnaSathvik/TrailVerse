"use client";

import React, { useState, useEffect } from 'react';
import { Wifi, WifiOff, RefreshCw } from '@components/icons';
import { useWebSocket } from '../../hooks/useWebSocket';

const SyncStatus = () => {
  const { getStatus } = useWebSocket();
  const [status, setStatus] = useState({ isConnected: false, reconnectAttempts: 0 });
  const [showTooltip, setShowTooltip] = useState(false);

  // Update status every second
  useEffect(() => {
    const updateStatus = () => {
      const currentStatus = getStatus();
      setStatus(currentStatus);
    };

    updateStatus();
    const interval = setInterval(updateStatus, 1000);

    return () => clearInterval(interval);
  }, [getStatus]);

  const getStatusInfo = () => {
    if (status.isConnected) {
      return {
        color: 'var(--icon-success)',
        icon: Wifi,
        label: 'Synced',
        description: 'Real-time sync active',
        dotAnimation: 'animate-pulse'
      };
    } else if (status.reconnectAttempts > 0) {
      return {
        color: 'var(--warning)',
        icon: RefreshCw,
        label: 'Syncing...',
        description: `Reconnecting (attempt ${status.reconnectAttempts})`,
        dotAnimation: 'animate-pulse'
      };
    } else {
      return {
        color: 'var(--error)',
        icon: WifiOff,
        label: 'Offline',
        description: 'Real-time sync unavailable',
        dotAnimation: ''
      };
    }
  };

  const statusInfo = getStatusInfo();
  const StatusIcon = statusInfo.icon;

  return (
    <div
      className="relative mt-3 flex items-center"
      onMouseEnter={() => setShowTooltip(true)}
      onMouseLeave={() => setShowTooltip(false)}
    >
      <div className="flex items-center gap-2">
        <div
          className={`h-2 w-2 rounded-full ${statusInfo.dotAnimation}`}
          style={{ backgroundColor: statusInfo.color }}
        />
        <span className="text-sm font-medium" style={{ color: 'var(--text-tertiary)' }}>
          {statusInfo.label}
        </span>
      </div>

      {showTooltip && (
        <div
          className="absolute bottom-full left-0 z-50 mb-2 flex items-start gap-2.5 whitespace-nowrap rounded-2xl px-4 py-3 text-sm shadow-xl"
          style={{ backgroundColor: 'var(--raise)', color: 'var(--text-tertiary)' }}
        >
          <StatusIcon className="mt-0.5 h-4 w-4 flex-shrink-0" style={{ color: statusInfo.color }} />
          <div>
            <p className="font-medium" style={{ color: 'var(--text-primary)' }}>{statusInfo.label}</p>
            <p>{statusInfo.description}</p>
            {status.socketId && <p>ID: {status.socketId.substring(0, 8)}...</p>}
          </div>
        </div>
      )}
    </div>
  );
};

export default SyncStatus;
