import mongoose from 'mongoose';
import type { DeviceTokenDTO } from '@hisabsetu/shared';
import { logger } from '../config/logger.js';
import { DeviceTokenModel, type IDeviceToken } from '../models/index.js';
import { BadRequestError, NotFoundError } from '../utils/errors.js';

function toDeviceDTO(d: IDeviceToken): DeviceTokenDTO {
  return {
    id: d._id.toString(),
    userId: d.userId.toString(),
    token: d.token,
    platform: d.platform,
    deviceId: d.deviceId,
    status: d.status,
    lastUsedAt: d.lastUsedAt.toISOString(),
    createdAt: d.createdAt.toISOString(),
  };
}

export const pushService = {
  async registerDeviceToken(
    userId: string,
    input: { token: string; platform: 'ios' | 'android' | 'web'; deviceId?: string }
  ): Promise<DeviceTokenDTO> {
    const existing = await DeviceTokenModel.findOne({ token: input.token });
    if (existing) {
      existing.userId = new mongoose.Types.ObjectId(userId);
      existing.platform = input.platform;
      existing.deviceId = input.deviceId ?? existing.deviceId;
      existing.status = 'active';
      existing.lastUsedAt = new Date();
      await existing.save();
      return toDeviceDTO(existing);
    }

    const created = await DeviceTokenModel.create({
      userId,
      token: input.token,
      platform: input.platform,
      deviceId: input.deviceId,
      status: 'active',
      lastUsedAt: new Date(),
    });
    return toDeviceDTO(created);
  },

  async listDevices(userId: string): Promise<DeviceTokenDTO[]> {
    const devices = await DeviceTokenModel.find({ userId, status: 'active' }).sort({
      lastUsedAt: -1,
    });
    return devices.map(toDeviceDTO);
  },

  async revokeDevice(userId: string, deviceId: string): Promise<void> {
    if (!mongoose.isValidObjectId(deviceId)) {
      throw new BadRequestError('Invalid device ID');
    }
    const updated = await DeviceTokenModel.findOneAndUpdate(
      { _id: deviceId, userId },
      { $set: { status: 'revoked' } }
    );
    if (!updated) {
      throw new NotFoundError('Device token not found');
    }
  },

  async sendPushToUser(
    userId: string,
    payload: { title: string; body: string; data?: Record<string, unknown> }
  ): Promise<{ sentCount: number }> {
    const tokens = await DeviceTokenModel.find({ userId, status: 'active' }).lean();
    if (tokens.length === 0) return { sentCount: 0 };

    const messages = tokens.map((t) => ({
      to: t.token,
      sound: 'default',
      title: payload.title,
      body: payload.body,
      data: payload.data ?? {},
    }));

    try {
      const res = await fetch('https://exp.host/--/api/v2/push/send', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          accept: 'application/json',
        },
        body: JSON.stringify(messages),
      });

      if (!res.ok) {
        logger.warn({ status: res.status }, 'Expo push API returned non-OK status');
        return { sentCount: 0 };
      }

      const json = (await res.json()) as {
        data?: Array<{ status: string; details?: { error?: string } }>;
      };

      const invalidTokens: string[] = [];
      let sentCount = 0;
      (json.data ?? []).forEach((ticket, idx) => {
        if (ticket.status === 'ok') {
          sentCount++;
        } else if (ticket.details?.error === 'DeviceNotRegistered' && tokens[idx]) {
          invalidTokens.push(tokens[idx].token);
        }
      });

      if (invalidTokens.length > 0) {
        await DeviceTokenModel.updateMany(
          { token: { $in: invalidTokens } },
          { $set: { status: 'invalid' } }
        );
      }

      return { sentCount };
    } catch (err) {
      logger.warn(
        { err: err instanceof Error ? err.message : 'Push error' },
        'Failed to deliver Expo push notification'
      );
      return { sentCount: 0 };
    }
  },
};
