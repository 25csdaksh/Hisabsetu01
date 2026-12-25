import { useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { Network } from '@capacitor/network';
import { onlineManager, useQueryClient } from '@tanstack/react-query';

export interface NetworkState {
  isOnline: boolean;
  connectionType: string;
  justRestored: boolean;
}

export function useNetworkStatus(): NetworkState {
  const queryClient = useQueryClient();
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [connectionType, setConnectionType] = useState<string>('unknown');
  const [justRestored, setJustRestored] = useState<boolean>(false);
  const wasOfflineRef = useRef<boolean>(false);
  const restoredTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    let mounted = true;

    const handleStatusUpdate = (connected: boolean, type: string) => {
      if (!mounted) return;
      onlineManager.setOnline(connected);
      setIsOnline(connected);
      setConnectionType(type);

      if (!connected) {
        wasOfflineRef.current = true;
        setJustRestored(false);
        if (restoredTimerRef.current) {
          clearTimeout(restoredTimerRef.current);
          restoredTimerRef.current = null;
        }
      } else if (wasOfflineRef.current) {
        wasOfflineRef.current = false;
        setJustRestored(true);
        // Refresh read-only queries on reconnect; mutations are never auto-retried.
        void queryClient.invalidateQueries({ refetchType: 'active' });
        restoredTimerRef.current = setTimeout(() => {
          if (mounted) setJustRestored(false);
        }, 3000);
      }
    };

    if (Capacitor.isNativePlatform()) {
      void Network.getStatus()
        .then((status) => handleStatusUpdate(status.connected, status.connectionType))
        .catch(() => {
          // Keep default navigator.onLine fallback if plugin unavailable
        });

      const listenerPromise = Network.addListener('networkStatusChange', (status) => {
        handleStatusUpdate(status.connected, status.connectionType);
      });

      return () => {
        mounted = false;
        if (restoredTimerRef.current) clearTimeout(restoredTimerRef.current);
        void listenerPromise.then((handle) => handle.remove());
      };
    }

    const onOnline = () => handleStatusUpdate(true, 'unknown');
    const onOffline = () => handleStatusUpdate(false, 'none');

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);

    return () => {
      mounted = false;
      if (restoredTimerRef.current) clearTimeout(restoredTimerRef.current);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [queryClient]);

  return { isOnline, connectionType, justRestored };
}
