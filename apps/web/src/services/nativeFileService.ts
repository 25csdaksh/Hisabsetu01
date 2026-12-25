import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { isNativeMobilePlatform } from './nativeTokenStorage';

export type SaveShareOutcome =
  | { status: 'saved_web'; fileName: string }
  | { status: 'shared'; fileName: string; uri: string }
  | { status: 'cancelled'; fileName: string; uri: string };

export interface NativeFileAdapters {
  writeFile: typeof Filesystem.writeFile;
  getUri?: typeof Filesystem.getUri;
  share: typeof Share.share;
}

let customAdapters: NativeFileAdapters | null = null;

export function __setFileAdaptersForTesting(adapters: NativeFileAdapters | null): void {
  customAdapters = adapters;
}

export function sanitizeDownloadFilename(rawName: string, fallback = 'hisabsetu-file'): string {
  const base = rawName.split(/[\\/]/).pop()?.split('?')[0]?.trim() ?? '';
  const cleaned = base.replace(/[^a-zA-Z0-9._-]/g, '_').replace(/^\.+/, '');
  return cleaned.length > 0 ? cleaned : fallback;
}

async function blobToBase64(blob: Blob): Promise<string> {
  if (typeof FileReader !== 'undefined') {
    return new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        const result = typeof reader.result === 'string' ? reader.result : '';
        const commaIdx = result.indexOf(',');
        if (commaIdx === -1) {
          reject(new Error('Failed to encode file for device storage.'));
          return;
        }
        resolve(result.slice(commaIdx + 1));
      };
      reader.onerror = () => reject(new Error('Failed to read file data.'));
      reader.readAsDataURL(blob);
    });
  }

  const buffer = await blob.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function isShareCancelled(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return /cancel/i.test(msg);
}

/**
 * Saves an authenticated export/backup Blob:
 * - Web: triggers standard browser Blob + objectURL download.
 * - Native (Capacitor): writes to app-scoped Cache directory and opens the native Share sheet.
 */
export async function saveAndShareBlob(
  blob: Blob,
  rawFileName: string
): Promise<SaveShareOutcome> {
  const fileName = sanitizeDownloadFilename(rawFileName);

  if (!isNativeMobilePlatform()) {
    const url = URL.createObjectURL(blob);
    try {
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
    } finally {
      URL.revokeObjectURL(url);
    }
    return { status: 'saved_web', fileName };
  }

  const fsWrite = customAdapters?.writeFile ?? Filesystem.writeFile;
  const fsGetUri = customAdapters?.getUri ?? Filesystem.getUri;
  const shareFn = customAdapters?.share ?? Share.share;

  let uri = '';
  try {
    const base64Data = await blobToBase64(blob);
    const writeResult = await fsWrite({
      path: fileName,
      data: base64Data,
      directory: Directory.Cache,
      recursive: true,
    });
    uri = writeResult.uri;
    if (!uri && fsGetUri) {
      const uriRes = await fsGetUri({ path: fileName, directory: Directory.Cache });
      uri = uriRes.uri;
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    throw new Error(
      /permission/i.test(msg)
        ? 'Storage permission denied while saving file.'
        : 'Unable to save file to device cache. Please check available storage.'
    );
  }

  try {
    await shareFn({
      title: fileName,
      url: uri,
      dialogTitle: 'Save or share file',
    });
    return { status: 'shared', fileName, uri };
  } catch (err) {
    if (isShareCancelled(err)) {
      return { status: 'cancelled', fileName, uri };
    }
    throw new Error('File was saved, but the share sheet could not be opened.');
  }
}
