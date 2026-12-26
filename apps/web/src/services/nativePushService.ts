import { Capacitor, registerPlugin } from '@capacitor/core';
import {
  PushNotifications,
  type ActionPerformed,
  type PushNotificationSchema,
  type Token,
} from '@capacitor/push-notifications';
import { isNativeMobilePlatform } from './nativeTokenStorage';
import { notificationApi } from './notificationApi';

interface PushAvailabilityPluginInterface {
  isConfigured(): Promise<{ configured: boolean }>;
}

const PushAvailability = registerPlugin<PushAvailabilityPluginInterface>('PushAvailability');

export interface PushPluginAdapter {
  checkPermissions: typeof PushNotifications.checkPermissions;
  requestPermissions: typeof PushNotifications.requestPermissions;
  register: typeof PushNotifications.register;
  addListener: typeof PushNotifications.addListener;
  removeAllListeners: typeof PushNotifications.removeAllListeners;
}

export interface PushInitCallbacks {
  onForegroundNotification?: (notification: { id?: string; title?: string }) => void;
  onNavigate?: (route: string) => void;
}

const ALLOWED_STATIC_ROUTES = new Set([
  '/',
  '/expenses',
  '/wallets',
  '/groups',
  '/reports',
  '/receipt-scanner',
  '/notifications',
  '/settings',
  '/settings/data-management',
]);

const GROUP_DETAIL_ROUTE_RE =
  /^\/groups\/[a-zA-Z0-9_-]+(?:\/(expenses|balances|settlements))?$/;

export function resolveAuthorizedPushRoute(rawRoute: unknown): string {
  if (typeof rawRoute !== 'string') return '/notifications';
  const trimmed = rawRoute.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) return '/notifications';
  if (ALLOWED_STATIC_ROUTES.has(trimmed) || GROUP_DETAIL_ROUTE_RE.test(trimmed)) {
    return trimmed;
  }
  return '/notifications';
}

let customPushAdapter: PushPluginAdapter | null = null;
let customPlatformOverride: 'android' | 'ios' | 'web' | null = null;
let registeredDeviceRecordId: string | null = null;
let lastRegisteredToken: string | null = null;
let initialized = false;

export function __setPushAdapterForTesting(
  adapter: PushPluginAdapter | null,
  platformOverride?: 'android' | 'ios' | 'web' | null
): void {
  customPushAdapter = adapter;
  if (platformOverride !== undefined) customPlatformOverride = platformOverride;
  registeredDeviceRecordId = null;
  lastRegisteredToken = null;
  initialized = false;
}

function getPushAdapter(): PushPluginAdapter {
  return customPushAdapter ?? PushNotifications;
}

function getNativePlatform(): 'android' | 'ios' | null {
  const platform = customPlatformOverride ?? Capacitor.getPlatform();
  if (platform === 'android' || platform === 'ios') return platform;
  return null;
}

async function isNativePushAvailable(platform: 'android' | 'ios'): Promise<boolean> {
  if (customPushAdapter) return true;
  if (platform !== 'android') return true;
  try {
    const res = await PushAvailability.isConfigured();
    return Boolean(res?.configured);
  } catch {
    return false;
  }
}

export async function initializeNativePushNotifications(
  callbacks: PushInitCallbacks = {}
): Promise<{ status: 'registered' | 'denied' | 'unsupported' | 'error' }> {
  if (!isNativeMobilePlatform()) {
    return { status: 'unsupported' };
  }
  const platform = getNativePlatform();
  if (!platform) {
    return { status: 'unsupported' };
  }
  if (initialized) {
    return { status: 'registered' };
  }

  const available = await isNativePushAvailable(platform);
  if (!available) {
    return { status: 'unsupported' };
  }

  const push = getPushAdapter();

  try {
    const perms = await push.checkPermissions();
    let receive = perms.receive;
    if (receive === 'prompt' || receive === 'prompt-with-rationale') {
      const requested = await push.requestPermissions();
      receive = requested.receive;
    }
    if (receive !== 'granted') {
      return { status: 'denied' };
    }

    await push.addListener('registration', async (token: Token) => {
      if (!token.value || token.value === lastRegisteredToken) return;
      try {
        const res = await notificationApi.registerPushToken({
          token: token.value,
          platform,
        });
        lastRegisteredToken = token.value;
        registeredDeviceRecordId = res.device.id;
      } catch {
        // Keep app running cleanly; next session/refresh will re-attempt registration
      }
    });

    await push.addListener('registrationError', () => {
      // Non-fatal: push registration may fail on emulators without Google Play Services
    });

    await push.addListener(
      'pushNotificationReceived',
      (notification: PushNotificationSchema) => {
        callbacks.onForegroundNotification?.({
          id: notification.id,
          title: notification.title,
        });
      }
    );

    await push.addListener(
      'pushNotificationActionPerformed',
      (action: ActionPerformed) => {
        const data = action.notification?.data as Record<string, unknown> | undefined;
        const route = resolveAuthorizedPushRoute(data?.route);
        callbacks.onNavigate?.(route);
      }
    );

    await push.register();
    initialized = true;
    return { status: 'registered' };
  } catch {
    return { status: 'error' };
  }
}

export async function unregisterNativePushDevice(): Promise<void> {
  const deviceIdToRevoke = registeredDeviceRecordId;
  registeredDeviceRecordId = null;
  lastRegisteredToken = null;
  initialized = false;

  if (!isNativeMobilePlatform()) return;

  try {
    if (deviceIdToRevoke) {
      await notificationApi.revokePushDevice(deviceIdToRevoke);
    }
  } catch {
    // Best-effort revocation on logout
  }

  try {
    await getPushAdapter().removeAllListeners();
  } catch {
    // Ignore listener cleanup errors
  }
}
