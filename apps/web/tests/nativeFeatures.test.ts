import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  __setCameraAdapterForTesting,
  captureReceiptPhoto,
} from '../src/services/nativeCameraService';
import {
  __setFileAdaptersForTesting,
  sanitizeDownloadFilename,
  saveAndShareBlob,
} from '../src/services/nativeFileService';
import {
  __setPushAdapterForTesting,
  initializeNativePushNotifications,
  resolveAuthorizedPushRoute,
  unregisterNativePushDevice,
} from '../src/services/nativePushService';
import { __setNativeTokenStorageForTesting } from '../src/services/nativeTokenStorage';
import { receiptApi } from '../src/services/receiptApi';
import { setAccessToken } from '../src/services/apiClient';

describe('Phase 5 Native Mobile Features', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    setAccessToken('test-access-token');
  });

  afterEach(() => {
    __setNativeTokenStorageForTesting(null);
    __setCameraAdapterForTesting(null);
    __setFileAdaptersForTesting(null);
    __setPushAdapterForTesting(null, null);
    vi.unstubAllGlobals();
  });

  describe('Native Camera & Gallery Integration', () => {
    it('captures photo via camera and returns a valid File', async () => {
      __setNativeTokenStorageForTesting({ isNative: () => true });
      __setCameraAdapterForTesting({
        checkPermissions: vi.fn().mockResolvedValue({ camera: 'granted', photos: 'granted' }),
        requestPermissions: vi.fn(),
        getPhoto: vi.fn().mockResolvedValue({ format: 'jpeg', webPath: 'https://localhost/photo.jpg' }),
      });
      vi.stubGlobal(
        'fetch',
        vi.fn().mockResolvedValue(new Response(new Blob(['img-bytes'], { type: 'image/jpeg' }), { status: 200 }))
      );

      const res = await captureReceiptPhoto('camera');
      expect(res.status).toBe('success');
      if (res.status === 'success') {
        expect(res.file).toBeInstanceOf(File);
        expect(res.file.type).toBe('image/jpeg');
        expect(res.file.name.endsWith('.jpg')).toBe(true);
      }
    });

    it('selects photo from gallery and returns a PNG File', async () => {
      __setNativeTokenStorageForTesting({ isNative: () => true });
      __setCameraAdapterForTesting({
        checkPermissions: vi.fn().mockResolvedValue({ camera: 'prompt', photos: 'prompt' }),
        requestPermissions: vi.fn().mockResolvedValue({ camera: 'prompt', photos: 'limited' }),
        getPhoto: vi.fn().mockResolvedValue({ format: 'png', base64String: btoa('pngdata') }),
      });

      const res = await captureReceiptPhoto('gallery');
      expect(res.status).toBe('success');
      if (res.status === 'success') {
        expect(res.file.type).toBe('image/png');
        expect(res.file.name.endsWith('.png')).toBe(true);
      }
    });

    it('handles camera permission denial gracefully', async () => {
      __setNativeTokenStorageForTesting({ isNative: () => true });
      __setCameraAdapterForTesting({
        checkPermissions: vi.fn().mockResolvedValue({ camera: 'denied', photos: 'prompt' }),
        requestPermissions: vi.fn().mockResolvedValue({ camera: 'denied', photos: 'prompt' }),
        getPhoto: vi.fn(),
      });

      const res = await captureReceiptPhoto('camera');
      expect(res.status).toBe('denied');
    });

    it('handles user cancellation without returning an error', async () => {
      __setNativeTokenStorageForTesting({ isNative: () => true });
      __setCameraAdapterForTesting({
        checkPermissions: vi.fn().mockResolvedValue({ camera: 'granted', photos: 'granted' }),
        requestPermissions: vi.fn(),
        getPhoto: vi.fn().mockRejectedValue(new Error('User cancelled photos app')),
      });

      const res = await captureReceiptPhoto('camera');
      expect(res).toEqual({ status: 'cancelled' });
    });

    it('returns error when captured photo has no readable data (invalid file)', async () => {
      __setNativeTokenStorageForTesting({ isNative: () => true });
      __setCameraAdapterForTesting({
        checkPermissions: vi.fn().mockResolvedValue({ camera: 'granted', photos: 'granted' }),
        requestPermissions: vi.fn(),
        getPhoto: vi.fn().mockResolvedValue({ format: 'jpeg' }),
      });

      const res = await captureReceiptPhoto('camera');
      expect(res.status).toBe('error');
    });

    it('propagates upload failure cleanly when receipt upload fails', async () => {
      class MockXhr {
        status = 500;
        responseText = JSON.stringify({
          success: false,
          error: { code: 'UPLOAD_FAILED', message: 'Receipt storage error' },
        });
        upload: { onprogress?: (evt: ProgressEvent) => void } = {};
        onload: (() => void) | null = null;
        onerror: (() => void) | null = null;
        ontimeout: (() => void) | null = null;
        withCredentials = false;
        timeout = 0;
        open() {}
        setRequestHeader() {}
        send() {
          this.onload?.();
        }
      }
      vi.stubGlobal('XMLHttpRequest', MockXhr);

      const file = new File(['abc'], 'receipt.jpg', { type: 'image/jpeg' });
      await expect(receiptApi.uploadReceipt(file, 'eng')).rejects.toThrow('Receipt storage error');
    });
  });

  describe('Native File Download & Share', () => {
    it('sanitizes filenames and strips traversal or query parameters', () => {
      expect(sanitizeDownloadFilename('../../secret/report.pdf?token=xyz')).toBe('report.pdf');
    });

    it('saves file to Cache and opens Share sheet on native platforms', async () => {
      __setNativeTokenStorageForTesting({ isNative: () => true });
      const writeFile = vi.fn().mockResolvedValue({ uri: 'file:///cache/export.pdf' });
      const share = vi.fn().mockResolvedValue({ activityType: 'com.whatsapp' });
      __setFileAdaptersForTesting({ writeFile, share });

      const blob = new Blob(['pdf-content'], { type: 'application/pdf' });
      const res = await saveAndShareBlob(blob, 'export.pdf');

      expect(res).toEqual({
        status: 'shared',
        fileName: 'export.pdf',
        uri: 'file:///cache/export.pdf',
      });
      expect(writeFile).toHaveBeenCalledTimes(1);
      expect(share).toHaveBeenCalledWith(
        expect.objectContaining({ title: 'export.pdf', url: 'file:///cache/export.pdf' })
      );
    });

    it('handles share sheet cancellation gracefully', async () => {
      __setNativeTokenStorageForTesting({ isNative: () => true });
      __setFileAdaptersForTesting({
        writeFile: vi.fn().mockResolvedValue({ uri: 'file:///cache/export.xlsx' }),
        share: vi.fn().mockRejectedValue(new Error('Share canceled')),
      });

      const blob = new Blob(['xlsx'], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      });
      const res = await saveAndShareBlob(blob, 'export.xlsx');
      expect(res.status).toBe('cancelled');
    });

    it('surfaces clear error on storage failure', async () => {
      __setNativeTokenStorageForTesting({ isNative: () => true });
      __setFileAdaptersForTesting({
        writeFile: vi.fn().mockRejectedValue(new Error('Disk full')),
        share: vi.fn(),
      });

      const blob = new Blob(['data'], { type: 'application/json' });
      await expect(saveAndShareBlob(blob, 'backup.json')).rejects.toThrow(
        'Unable to save file to device cache'
      );
    });

    it('preserves standard browser Blob/objectURL download on web', async () => {
      __setNativeTokenStorageForTesting({ isNative: () => false });

      const createObjectURL = vi.fn().mockReturnValue('blob:http://localhost/123');
      const revokeObjectURL = vi.fn();
      vi.stubGlobal('URL', { createObjectURL, revokeObjectURL });

      const click = vi.fn();
      const remove = vi.fn();
      const anchor = { href: '', download: '', click, remove };
      vi.stubGlobal('document', {
        createElement: vi.fn().mockReturnValue(anchor),
        body: { appendChild: vi.fn() },
      });

      const blob = new Blob(['json'], { type: 'application/json' });
      const res = await saveAndShareBlob(blob, 'backup.json');

      expect(res).toEqual({ status: 'saved_web', fileName: 'backup.json' });
      expect(createObjectURL).toHaveBeenCalledWith(blob);
      expect(anchor.download).toBe('backup.json');
      expect(click).toHaveBeenCalledTimes(1);
      expect(revokeObjectURL).toHaveBeenCalledWith('blob:http://localhost/123');
    });
  });

  describe('Native Push Notifications', () => {
    function createMockPush() {
      const listeners = new Map<string, (payload: unknown) => void | Promise<void>>();
      return {
        listeners,
        adapter: {
          checkPermissions: vi.fn().mockResolvedValue({ receive: 'prompt' }),
          requestPermissions: vi.fn().mockResolvedValue({ receive: 'granted' }),
          register: vi.fn().mockResolvedValue(undefined),
          addListener: vi.fn(async (event: string, cb: (payload: unknown) => void) => {
            listeners.set(event, cb);
            return { remove: vi.fn() };
          }),
          removeAllListeners: vi.fn().mockResolvedValue(undefined),
        },
      };
    }

    it('returns denied when notification permission is rejected', async () => {
      __setNativeTokenStorageForTesting({ isNative: () => true });
      const { adapter } = createMockPush();
      adapter.requestPermissions.mockResolvedValue({ receive: 'denied' });
      __setPushAdapterForTesting(adapter as never, 'android');

      const res = await initializeNativePushNotifications();
      expect(res.status).toBe('denied');
      expect(adapter.register).not.toHaveBeenCalled();
    });

    it('registers push token, handles refresh, foreground, tap routing, and logout revocation', async () => {
      __setNativeTokenStorageForTesting({ isNative: () => true });
      const { adapter, listeners } = createMockPush();
      __setPushAdapterForTesting(adapter as never, 'android');

      const fetchMock = vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
        if (url.endsWith('/devices/push-token')) {
          return new Response(
            JSON.stringify({
              success: true,
              data: { device: { id: 'dev-mongo-1', platform: 'android', status: 'active' } },
            }),
            { status: 201, headers: { 'Content-Type': 'application/json' } }
          );
        }
        if (url.endsWith('/devices/dev-mongo-1') && init?.method === 'DELETE') {
          return new Response(JSON.stringify({ success: true, data: {} }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        return new Response(JSON.stringify({ success: false }), { status: 404 });
      });
      vi.stubGlobal('fetch', fetchMock);

      const onForeground = vi.fn();
      const onNavigate = vi.fn();
      const initRes = await initializeNativePushNotifications({
        onForegroundNotification: onForeground,
        onNavigate,
      });

      expect(initRes.status).toBe('registered');

      // Initial token registration
      await listeners.get('registration')?.({ value: 'fcm-token-1234567890' });
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringContaining('/devices/push-token'),
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({ token: 'fcm-token-1234567890', platform: 'android' }),
        })
      );

      // Token refresh
      await listeners.get('registration')?.({ value: 'fcm-token-rotated-999' });
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringContaining('/devices/push-token'),
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({ token: 'fcm-token-rotated-999', platform: 'android' }),
        })
      );

      // Foreground notification
      await listeners.get('pushNotificationReceived')?.({ id: 'n1', title: 'Reminder' });
      expect(onForeground).toHaveBeenCalledWith({ id: 'n1', title: 'Reminder' });

      // Tap routing (authorized & unauthorized fallback)
      await listeners.get('pushNotificationActionPerformed')?.({
        notification: { data: { route: '/expenses' } },
      });
      expect(onNavigate).toHaveBeenCalledWith('/expenses');

      await listeners.get('pushNotificationActionPerformed')?.({
        notification: { data: { route: 'https://evil.example.com' } },
      });
      expect(onNavigate).toHaveBeenCalledWith('/notifications');

      // Logout revocation
      await unregisterNativePushDevice();
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringContaining('/devices/dev-mongo-1'),
        expect.objectContaining({ method: 'DELETE' })
      );
      expect(adapter.removeAllListeners).toHaveBeenCalled();
    });

    it('handles backend token registration failure without crashing', async () => {
      __setNativeTokenStorageForTesting({ isNative: () => true });
      const { adapter, listeners } = createMockPush();
      __setPushAdapterForTesting(adapter as never, 'ios');
      vi.stubGlobal(
        'fetch',
        vi.fn().mockResolvedValue(
          new Response(JSON.stringify({ success: false, error: { message: 'Server error' } }), {
            status: 500,
          })
        )
      );

      await initializeNativePushNotifications();
      await expect(
        listeners.get('registration')?.({ value: 'apns-token-1234567890' })
      ).resolves.toBeUndefined();
    });

    it('validates authorized in-app push routes strictly', () => {
      expect(resolveAuthorizedPushRoute('/groups/abc-123/settlements')).toBe(
        '/groups/abc-123/settlements'
      );
      expect(resolveAuthorizedPushRoute('//evil.com')).toBe('/notifications');
      expect(resolveAuthorizedPushRoute('/admin/secret')).toBe('/notifications');
      expect(resolveAuthorizedPushRoute(undefined)).toBe('/notifications');
    });
  });
});
