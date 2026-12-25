import {
  Camera,
  CameraResultType,
  CameraSource,
  type Photo,
} from '@capacitor/camera';
import { isNativeMobilePlatform } from './nativeTokenStorage';

export type CameraCaptureOutcome =
  | { status: 'success'; file: File }
  | { status: 'cancelled' }
  | { status: 'denied'; message: string }
  | { status: 'error'; message: string };

export interface CameraPluginAdapter {
  checkPermissions: typeof Camera.checkPermissions;
  requestPermissions: typeof Camera.requestPermissions;
  getPhoto: typeof Camera.getPhoto;
}

let customCameraAdapter: CameraPluginAdapter | null = null;

export function __setCameraAdapterForTesting(adapter: CameraPluginAdapter | null): void {
  customCameraAdapter = adapter;
}

function getCameraAdapter(): CameraPluginAdapter {
  return customCameraAdapter ?? Camera;
}

function isCancellationError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return /cancel/i.test(msg);
}

function normalizeMimeType(format?: string): { mimeType: string; ext: string } {
  const fmt = (format ?? 'jpeg').toLowerCase();
  if (fmt === 'png') return { mimeType: 'image/png', ext: 'png' };
  if (fmt === 'webp') return { mimeType: 'image/webp', ext: 'webp' };
  return { mimeType: 'image/jpeg', ext: 'jpg' };
}

async function photoToFile(photo: Photo): Promise<File> {
  const { mimeType, ext } = normalizeMimeType(photo.format);
  const fileName = `receipt-${Date.now()}.${ext}`;

  if (photo.webPath) {
    const res = await fetch(photo.webPath);
    if (!res.ok) {
      throw new Error('Unable to read captured image from device.');
    }
    const blob = await res.blob();
    const resolvedType = blob.type && blob.type.startsWith('image/') ? blob.type : mimeType;
    return new File([blob], fileName, { type: resolvedType });
  }

  if (photo.base64String) {
    const binary = atob(photo.base64String);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new File([bytes], fileName, { type: mimeType });
  }

  throw new Error('Captured photo did not contain readable image data.');
}

/**
 * Captures or selects a receipt photo using Capacitor Camera on native platforms.
 * Returns a File compatible with the existing receipt upload and OCR pipeline.
 */
export async function captureReceiptPhoto(
  mode: 'camera' | 'gallery'
): Promise<CameraCaptureOutcome> {
  if (!isNativeMobilePlatform()) {
    return { status: 'error', message: 'Native camera is only available on mobile devices.' };
  }

  const camera = getCameraAdapter();
  const permissionKey = mode === 'camera' ? 'camera' : 'photos';

  try {
    const currentPerms = await camera.checkPermissions();
    const currentState = currentPerms[permissionKey];

    if (currentState !== 'granted' && currentState !== 'limited') {
      const requested = await camera.requestPermissions({ permissions: [permissionKey] });
      const nextState = requested[permissionKey];
      if (nextState !== 'granted' && nextState !== 'limited') {
        return {
          status: 'denied',
          message:
            mode === 'camera'
              ? 'Camera permission is required to capture receipts. You can enable it in app settings.'
              : 'Photo library permission is required to select a receipt image.',
        };
      }
    }

    const photo = await camera.getPhoto({
      quality: 88,
      allowEditing: false,
      resultType: CameraResultType.Uri,
      source: mode === 'camera' ? CameraSource.Camera : CameraSource.Photos,
      correctOrientation: true,
    });

    const file = await photoToFile(photo);
    return { status: 'success', file };
  } catch (err) {
    if (isCancellationError(err)) {
      return { status: 'cancelled' };
    }
    return {
      status: 'error',
      message:
        err instanceof Error && err.message
          ? err.message
          : 'Unable to capture or load receipt image.',
    };
  }
}
