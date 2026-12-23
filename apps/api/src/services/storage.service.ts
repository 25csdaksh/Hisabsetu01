import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { env } from '../config/env.js';
import { constantTimeEqual, generateRandomToken } from '../utils/crypto.js';
import { AppError, UnauthorizedError } from '../utils/errors.js';

const SIGNED_URL_TTL_SECONDS = 600; // 10 minutes
const GCM_IV_LENGTH = 12;
const GCM_TAG_LENGTH = 16;

export interface StorageProvider {
  savePrivateFile(params: {
    userId: string;
    buffer: Buffer;
    extension: string;
    subDir?: string;
  }): Promise<{ storageKey: string; storedName: string; sha256Hash: string; size: number }>;
  readPrivateFile(storageKey: string): Promise<Buffer>;
  deletePrivateFile(storageKey: string): Promise<void>;
  statPrivateFile(storageKey: string): Promise<{ size: number } | null>;
}

function getStorageRoot(): string {
  return path.resolve(process.cwd(), env.STORAGE_LOCAL_DIR);
}

function signUrlPayload(attachmentId: string, userId: string, expiresAtSec: number): string {
  return crypto
    .createHmac('sha256', env.JWT_ACCESS_SECRET)
    .update(`att:${attachmentId}:${userId}:${expiresAtSec}`)
    .digest('hex');
}

function deriveBackupKey(): Buffer {
  const raw = env.BACKUP_ENCRYPTION_KEY?.trim();
  if (!raw) {
    throw new AppError(
      500,
      'BACKUP_KEY_MISSING',
      'Backup encryption key is not configured on the server'
    );
  }
  return crypto.createHash('sha256').update(raw, 'utf8').digest();
}

export function sha256Buffer(buffer: Buffer): string {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

export function isBackupEncryptionConfigured(): boolean {
  return Boolean(env.BACKUP_ENCRYPTION_KEY && env.BACKUP_ENCRYPTION_KEY.trim().length >= 16);
}

export function encryptBuffer(plain: Buffer): {
  encrypted: Buffer;
  version: 'aes-256-gcm-v1';
} {
  const key = deriveBackupKey();
  const iv = crypto.randomBytes(GCM_IV_LENGTH);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(plain), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    encrypted: Buffer.concat([iv, tag, ciphertext]),
    version: 'aes-256-gcm-v1',
  };
}

export function decryptBuffer(payload: Buffer): Buffer {
  if (payload.length < GCM_IV_LENGTH + GCM_TAG_LENGTH) {
    throw new AppError(400, 'BACKUP_CORRUPTED', 'Corrupted encrypted backup payload');
  }
  const key = deriveBackupKey();
  const iv = payload.subarray(0, GCM_IV_LENGTH);
  const tag = payload.subarray(GCM_IV_LENGTH, GCM_IV_LENGTH + GCM_TAG_LENGTH);
  const ciphertext = payload.subarray(GCM_IV_LENGTH + GCM_TAG_LENGTH);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
}

export const storageService: StorageProvider & {
  buildSignedDownloadUrl(attachmentId: string, userId: string): string;
  verifySignedDownloadParams(params: {
    attachmentId: string;
    userId: string;
    exp: number;
    sig: string;
  }): void;
} = {
  async savePrivateFile(params: {
    userId: string;
    buffer: Buffer;
    extension: string;
    subDir?: string;
  }): Promise<{ storageKey: string; storedName: string; sha256Hash: string; size: number }> {
    const storedName = `${generateRandomToken(20)}.${params.extension}`;
    const prefix = params.subDir ? `${params.subDir}/${params.userId}` : params.userId;
    const storageKey = `${prefix}/${storedName}`;
    const sha256Hash = sha256Buffer(params.buffer);

    const fullPath = path.join(getStorageRoot(), storageKey);
    await fs.mkdir(path.dirname(fullPath), { recursive: true });
    await fs.writeFile(fullPath, params.buffer);

    return { storageKey, storedName, sha256Hash, size: params.buffer.length };
  },

  async readPrivateFile(storageKey: string): Promise<Buffer> {
    const root = getStorageRoot();
    const resolved = path.resolve(root, storageKey);
    if (!resolved.startsWith(root)) {
      throw new UnauthorizedError('Invalid storage path');
    }
    return fs.readFile(resolved);
  },

  async statPrivateFile(storageKey: string): Promise<{ size: number } | null> {
    const root = getStorageRoot();
    const resolved = path.resolve(root, storageKey);
    if (!resolved.startsWith(root)) {
      throw new UnauthorizedError('Invalid storage path');
    }
    try {
      const stat = await fs.stat(resolved);
      return { size: stat.size };
    } catch {
      return null;
    }
  },

  async deletePrivateFile(storageKey: string): Promise<void> {
    const root = getStorageRoot();
    const resolved = path.resolve(root, storageKey);
    if (!resolved.startsWith(root)) return;
    await fs.unlink(resolved).catch(() => undefined);
  },

  buildSignedDownloadUrl(attachmentId: string, userId: string): string {
    const exp = Math.floor(Date.now() / 1000) + SIGNED_URL_TTL_SECONDS;
    const sig = signUrlPayload(attachmentId, userId, exp);
    return `/api/v1/attachments/${attachmentId}/file?uid=${encodeURIComponent(userId)}&exp=${exp}&sig=${sig}`;
  },

  verifySignedDownloadParams(params: {
    attachmentId: string;
    userId: string;
    exp: number;
    sig: string;
  }): void {
    if (!params.exp || params.exp < Math.floor(Date.now() / 1000)) {
      throw new UnauthorizedError('Signed attachment URL has expired');
    }
    const expected = signUrlPayload(params.attachmentId, params.userId, params.exp);
    if (!constantTimeEqual(params.sig, expected)) {
      throw new UnauthorizedError('Invalid attachment signature');
    }
  },
};
