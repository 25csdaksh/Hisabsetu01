import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { env } from '../config/env.js';
import { constantTimeEqual, generateRandomToken, sha256 } from '../utils/crypto.js';
import { UnauthorizedError } from '../utils/errors.js';

const SIGNED_URL_TTL_SECONDS = 600; // 10 minutes

function getStorageRoot(): string {
  return path.resolve(process.cwd(), env.STORAGE_LOCAL_DIR);
}

function signUrlPayload(attachmentId: string, userId: string, expiresAtSec: number): string {
  return crypto
    .createHmac('sha256', env.JWT_ACCESS_SECRET)
    .update(`att:${attachmentId}:${userId}:${expiresAtSec}`)
    .digest('hex');
}

export const storageService = {
  async savePrivateFile(params: {
    userId: string;
    buffer: Buffer;
    extension: string;
  }): Promise<{ storageKey: string; storedName: string; sha256Hash: string }> {
    const storedName = `${generateRandomToken(20)}.${params.extension}`;
    const storageKey = `${params.userId}/${storedName}`;
    const sha256Hash = sha256(params.buffer.toString('base64'));

    const fullPath = path.join(getStorageRoot(), storageKey);
    await fs.mkdir(path.dirname(fullPath), { recursive: true });
    await fs.writeFile(fullPath, params.buffer);

    return { storageKey, storedName, sha256Hash };
  },

  async readPrivateFile(storageKey: string): Promise<Buffer> {
    const root = getStorageRoot();
    const resolved = path.resolve(root, storageKey);
    if (!resolved.startsWith(root)) {
      throw new UnauthorizedError('Invalid storage path');
    }
    return fs.readFile(resolved);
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
