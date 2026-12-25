import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import {
  initializeNativePushNotifications,
  unregisterNativePushDevice,
} from '@/services/nativePushService';
import { isNativeMobilePlatform } from '@/services/nativeTokenStorage';

export function useNativePushNotifications(): void {
  const { isAuthenticated } = useAuth();
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  useEffect(() => {
    if (!isAuthenticated || !isNativeMobilePlatform()) {
      return;
    }

    void initializeNativePushNotifications({
      onForegroundNotification: () => {
        void queryClient.invalidateQueries({ queryKey: ['notifications'] });
      },
      onNavigate: (route) => {
        navigate(route);
      },
    });
  }, [isAuthenticated, navigate, queryClient]);

  useEffect(() => {
    if (!isAuthenticated && isNativeMobilePlatform()) {
      void unregisterNativePushDevice();
    }
  }, [isAuthenticated]);
}
