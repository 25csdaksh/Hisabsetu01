import { useEffect } from 'react';
import { App as CapacitorApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  getLatestModalHandler,
  getLatestOverlayHandler,
  resolveBackButtonAction,
} from '@/utils/backButtonHandler';

function hasDomModal(): boolean {
  if (typeof document === 'undefined') return false;
  return document.querySelector('[role="dialog"][aria-modal="true"]') !== null;
}

function dispatchEscapeToActiveDialog(): void {
  if (typeof document === 'undefined') return;
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
}

export function useAndroidBackButton(): void {
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== 'android') {
      return;
    }

    const listenerPromise = CapacitorApp.addListener('backButton', ({ canGoBack }) => {
      const modalHandler = getLatestModalHandler();
      const overlayHandler = getLatestOverlayHandler();

      const action = resolveBackButtonAction({
        hasActiveModal: modalHandler !== null || hasDomModal(),
        hasActiveOverlay: overlayHandler !== null,
        pathname: location.pathname,
        canGoBack: canGoBack || window.history.length > 1,
      });

      switch (action) {
        case 'close_modal':
          if (modalHandler) {
            modalHandler();
          } else {
            dispatchEscapeToActiveDialog();
          }
          break;
        case 'close_overlay':
          if (overlayHandler) {
            overlayHandler();
          }
          break;
        case 'navigate_back':
          navigate(-1);
          break;
        case 'exit_app':
          void CapacitorApp.exitApp();
          break;
      }
    });

    return () => {
      void listenerPromise.then((handle) => handle.remove());
    };
  }, [location.pathname, navigate]);
}
