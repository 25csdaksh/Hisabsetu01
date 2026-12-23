import mongoose from 'mongoose';
import type { NotificationChannel, ReminderType } from '@hisabsetu/constants';
import type { ReminderDTO } from '@hisabsetu/shared';
import { NotificationJobModel, ReminderModel, type IReminder } from '../models/index.js';
import { BadRequestError, NotFoundError } from '../utils/errors.js';

function isValidIanaTimezone(tz: string): boolean {
  try {
    Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

function toReminderDTO(r: IReminder): ReminderDTO {
  return {
    id: r._id.toString(),
    userId: r.userId.toString(),
    title: r.title,
    description: r.description,
    reminderType: r.reminderType,
    scheduledAt: r.scheduledAt.toISOString(),
    timezone: r.timezone,
    channels: r.channels,
    status: r.status,
    lastTriggeredAt: r.lastTriggeredAt?.toISOString(),
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  };
}

export const reminderService = {
  async createReminder(
    userId: string,
    input: {
      title: string;
      description?: string;
      reminderType: ReminderType;
      scheduledAt: string;
      timezone: string;
      channels: NotificationChannel[];
    }
  ): Promise<ReminderDTO> {
    if (!isValidIanaTimezone(input.timezone)) {
      throw new BadRequestError('Invalid IANA timezone');
    }
    const scheduledDate = new Date(input.scheduledAt);
    if (Number.isNaN(scheduledDate.getTime())) {
      throw new BadRequestError('Invalid scheduledAt date');
    }

    const reminder = await ReminderModel.create({
      userId,
      title: input.title.trim(),
      description: input.description,
      reminderType: input.reminderType,
      scheduledAt: scheduledDate,
      timezone: input.timezone,
      channels: input.channels,
      status: 'scheduled',
    });

    await NotificationJobModel.create({
      jobType: 'reminder_trigger',
      userId,
      referenceId: reminder._id.toString(),
      payload: {
        reminderId: reminder._id.toString(),
        title: reminder.title,
        description: reminder.description,
        channels: reminder.channels,
      },
      scheduledAt: scheduledDate,
      status: 'pending',
      idempotencyKey: `rem_job_${reminder._id.toString()}`,
    });

    return toReminderDTO(reminder);
  },

  async listReminders(userId: string): Promise<ReminderDTO[]> {
    const items = await ReminderModel.find({ userId }).sort({ scheduledAt: 1, _id: -1 }).limit(100);
    return items.map(toReminderDTO);
  },

  async getReminder(userId: string, reminderId: string): Promise<ReminderDTO> {
    if (!mongoose.isValidObjectId(reminderId)) {
      throw new BadRequestError('Invalid reminder ID');
    }
    const reminder = await ReminderModel.findOne({ _id: reminderId, userId });
    if (!reminder) throw new NotFoundError('Reminder not found');
    return toReminderDTO(reminder);
  },

  async updateReminder(
    userId: string,
    reminderId: string,
    input: Partial<{
      title: string;
      description: string;
      reminderType: ReminderType;
      scheduledAt: string;
      timezone: string;
      channels: NotificationChannel[];
    }>
  ): Promise<ReminderDTO> {
    if (!mongoose.isValidObjectId(reminderId)) {
      throw new BadRequestError('Invalid reminder ID');
    }
    const reminder = await ReminderModel.findOne({ _id: reminderId, userId });
    if (!reminder) throw new NotFoundError('Reminder not found');

    if (input.timezone !== undefined) {
      if (!isValidIanaTimezone(input.timezone)) {
        throw new BadRequestError('Invalid IANA timezone');
      }
      reminder.timezone = input.timezone;
    }

    if (input.scheduledAt !== undefined) {
      const nextDate = new Date(input.scheduledAt);
      if (Number.isNaN(nextDate.getTime())) {
        throw new BadRequestError('Invalid scheduledAt date');
      }
      reminder.scheduledAt = nextDate;
      reminder.status = 'scheduled';
    }

    if (input.title !== undefined) reminder.title = input.title.trim();
    if (input.description !== undefined) reminder.description = input.description;
    if (input.reminderType !== undefined) reminder.reminderType = input.reminderType;
    if (input.channels !== undefined) reminder.channels = input.channels;

    await reminder.save();

    await NotificationJobModel.updateOne(
      { userId, referenceId: reminder._id.toString(), status: { $in: ['pending', 'failed'] } },
      {
        $set: {
          scheduledAt: reminder.scheduledAt,
          status: 'pending',
          'payload.title': reminder.title,
          'payload.description': reminder.description,
          'payload.channels': reminder.channels,
        },
      }
    );

    return toReminderDTO(reminder);
  },

  async cancelReminder(userId: string, reminderId: string): Promise<ReminderDTO> {
    if (!mongoose.isValidObjectId(reminderId)) {
      throw new BadRequestError('Invalid reminder ID');
    }
    const reminder = await ReminderModel.findOneAndUpdate(
      { _id: reminderId, userId },
      { $set: { status: 'cancelled' } },
      { new: true }
    );
    if (!reminder) throw new NotFoundError('Reminder not found');

    await NotificationJobModel.updateMany(
      { userId, referenceId: reminderId, status: 'pending' },
      { $set: { status: 'completed', completedAt: new Date() } }
    );
    return toReminderDTO(reminder);
  },

  async completeReminder(userId: string, reminderId: string): Promise<ReminderDTO> {
    if (!mongoose.isValidObjectId(reminderId)) {
      throw new BadRequestError('Invalid reminder ID');
    }
    const reminder = await ReminderModel.findOneAndUpdate(
      { _id: reminderId, userId },
      { $set: { status: 'completed' } },
      { new: true }
    );
    if (!reminder) throw new NotFoundError('Reminder not found');

    await NotificationJobModel.updateMany(
      { userId, referenceId: reminderId, status: 'pending' },
      { $set: { status: 'completed', completedAt: new Date() } }
    );
    return toReminderDTO(reminder);
  },

  async deleteReminder(userId: string, reminderId: string): Promise<void> {
    if (!mongoose.isValidObjectId(reminderId)) {
      throw new BadRequestError('Invalid reminder ID');
    }
    const deleted = await ReminderModel.findOneAndDelete({ _id: reminderId, userId });
    if (!deleted) throw new NotFoundError('Reminder not found');
    await NotificationJobModel.deleteMany({ userId, referenceId: reminderId });
  },
};
