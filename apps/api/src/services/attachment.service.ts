import mongoose from 'mongoose';
import type { AttachmentDTO } from '@hisabsetu/shared';
import {
  AuditLogModel,
  AttachmentModel,
  ExpenseModel,
  GroupAuditLogModel,
  GroupExpenseModel,
  type IAttachment,
} from '../models/index.js';
import { BadRequestError, ForbiddenError, NotFoundError } from '../utils/errors.js';
import { validateUploadedFile } from '../utils/fileSecurity.js';
import { assertGroupAccess } from './group.service.js';
import { storageService } from './storage.service.js';

export function toAttachmentDTO(att: IAttachment, viewerUserId: string): AttachmentDTO {
  return {
    id: att._id.toString(),
    userId: att.userId.toString(),
    transactionType: att.transactionType,
    transactionId: att.transactionId?.toString(),
    groupId: att.groupId?.toString(),
    expenseId: att.expenseId?.toString(),
    originalName: att.originalName,
    mimeType: att.mimeType,
    sizeBytes: att.sizeBytes,
    checksum: att.sha256Hash,
    storageProvider: att.storageProvider,
    url: storageService.buildSignedDownloadUrl(att._id.toString(), viewerUserId),
    createdAt: att.createdAt.toISOString(),
  };
}

export const attachmentService = {
  async uploadAttachment(
    userId: string,
    file: { buffer: Buffer; mimetype: string; originalname: string; size: number },
    options: {
      transactionType?: 'personal_expense' | 'group_expense';
      transactionId?: string;
      groupId?: string;
    } = {}
  ): Promise<AttachmentDTO> {
    const validated = validateUploadedFile({
      buffer: file.buffer,
      declaredMimeType: file.mimetype,
      originalName: file.originalname,
      sizeBytes: file.size,
    });

    let resolvedGroupId: mongoose.Types.ObjectId | undefined;
    let resolvedExpenseId: mongoose.Types.ObjectId | undefined;

    if (options.transactionType === 'personal_expense' && options.transactionId) {
      if (!mongoose.isValidObjectId(options.transactionId)) {
        throw new BadRequestError('Invalid expense ID');
      }
      const expense = await ExpenseModel.findOne({
        _id: options.transactionId,
        userId,
        isDeleted: false,
      });
      if (!expense) throw new NotFoundError('Personal expense not found');
      resolvedExpenseId = expense._id;
    } else if (options.transactionType === 'group_expense' && options.transactionId) {
      if (!mongoose.isValidObjectId(options.transactionId) || !options.groupId) {
        throw new BadRequestError('Valid groupId and transactionId are required');
      }
      await assertGroupAccess(options.groupId, userId);
      const grpExpense = await GroupExpenseModel.findOne({
        _id: options.transactionId,
        groupId: options.groupId,
        isDeleted: false,
      });
      if (!grpExpense) throw new NotFoundError('Group expense not found');
      resolvedGroupId = grpExpense.groupId;
    }

    const saved = await storageService.savePrivateFile({
      userId,
      buffer: file.buffer,
      extension: validated.extension,
    });

    const attachment = await AttachmentModel.create({
      userId,
      transactionType: options.transactionType,
      transactionId: options.transactionId,
      groupId: resolvedGroupId,
      expenseId: resolvedExpenseId,
      originalName: validated.sanitizedName,
      storedName: saved.storedName,
      mimeType: validated.verifiedMimeType,
      sizeBytes: file.size,
      sha256Hash: saved.sha256Hash,
      storageProvider: 'local',
      storageKey: saved.storageKey,
      uploadedByUserId: userId,
      status: 'active',
    });

    if (options.transactionType === 'personal_expense' && resolvedExpenseId) {
      await ExpenseModel.updateOne(
        { _id: resolvedExpenseId, userId },
        { $addToSet: { attachmentIds: attachment._id } }
      );
    } else if (options.transactionType === 'group_expense' && resolvedGroupId && options.transactionId) {
      await GroupExpenseModel.updateOne(
        { _id: options.transactionId, groupId: resolvedGroupId },
        { $addToSet: { attachmentIds: attachment._id } }
      );
      await GroupAuditLogModel.create({
        groupId: resolvedGroupId,
        actorUserId: userId,
        action: 'ATTACHMENT_ADDED',
        entityType: 'Attachment',
        entityId: attachment._id.toString(),
        after: { transactionId: options.transactionId, originalName: attachment.originalName },
      });
    }

    return toAttachmentDTO(attachment, userId);
  },

  async assertAttachmentAccess(attachment: IAttachment, userId: string): Promise<void> {
    if (attachment.status !== 'active') {
      throw new NotFoundError('Attachment not found');
    }
    if (attachment.transactionType === 'group_expense' && attachment.groupId) {
      await assertGroupAccess(attachment.groupId.toString(), userId);
      if (attachment.transactionId) {
        const grpExp = await GroupExpenseModel.findOne({
          _id: attachment.transactionId,
          isDeleted: false,
        }).lean();
        if (!grpExp) throw new NotFoundError('Parent group expense was deleted');
      }
      return;
    }
    if (attachment.userId.toString() !== userId) {
      throw new ForbiddenError('You do not have access to this attachment');
    }
    if (attachment.expenseId) {
      const exp = await ExpenseModel.findOne({ _id: attachment.expenseId, isDeleted: false }).lean();
      if (!exp) throw new NotFoundError('Parent expense was deleted');
    }
  },

  async getAttachment(userId: string, attachmentId: string): Promise<AttachmentDTO> {
    if (!mongoose.isValidObjectId(attachmentId)) {
      throw new BadRequestError('Invalid attachment ID');
    }
    const att = await AttachmentModel.findById(attachmentId);
    if (!att) throw new NotFoundError('Attachment not found');
    await this.assertAttachmentAccess(att, userId);
    return toAttachmentDTO(att, userId);
  },

  async readSignedFile(params: {
    attachmentId: string;
    uid: string;
    exp: number;
    sig: string;
  }): Promise<{ buffer: Buffer; mimeType: string; originalName: string }> {
    storageService.verifySignedDownloadParams({
      attachmentId: params.attachmentId,
      userId: params.uid,
      exp: params.exp,
      sig: params.sig,
    });

    if (!mongoose.isValidObjectId(params.attachmentId)) {
      throw new BadRequestError('Invalid attachment ID');
    }
    const att = await AttachmentModel.findById(params.attachmentId);
    if (!att) throw new NotFoundError('Attachment not found');

    await this.assertAttachmentAccess(att, params.uid);
    const buffer = await storageService.readPrivateFile(att.storageKey);
    return {
      buffer,
      mimeType: att.mimeType,
      originalName: att.originalName,
    };
  },

  async listTransactionAttachments(
    userId: string,
    transactionType: 'personal_expense' | 'group_expense',
    transactionId: string
  ): Promise<AttachmentDTO[]> {
    if (!mongoose.isValidObjectId(transactionId)) {
      throw new BadRequestError('Invalid transaction ID');
    }

    if (transactionType === 'personal_expense') {
      const exp = await ExpenseModel.findOne({
        _id: transactionId,
        userId,
        isDeleted: false,
      }).lean();
      if (!exp) throw new NotFoundError('Expense not found');
    } else {
      const grpExp = await GroupExpenseModel.findOne({
        _id: transactionId,
        isDeleted: false,
      }).lean();
      if (!grpExp) throw new NotFoundError('Group expense not found');
      await assertGroupAccess(grpExp.groupId.toString(), userId);
    }

    const items = await AttachmentModel.find({
      transactionType,
      transactionId,
      status: 'active',
    }).sort({ createdAt: -1 });

    return items.map((a) => toAttachmentDTO(a, userId));
  },

  async deleteAttachment(userId: string, attachmentId: string): Promise<void> {
    if (!mongoose.isValidObjectId(attachmentId)) {
      throw new BadRequestError('Invalid attachment ID');
    }
    const att = await AttachmentModel.findById(attachmentId);
    if (!att || att.status !== 'active') throw new NotFoundError('Attachment not found');

    if (att.transactionType === 'group_expense' && att.groupId) {
      const { membership } = await assertGroupAccess(att.groupId.toString(), userId);
      if (membership.role !== 'admin' && att.uploadedByUserId.toString() !== userId) {
        throw new ForbiddenError('Only uploader or group admin can delete group attachments');
      }
      if (att.transactionId) {
        await GroupExpenseModel.updateOne(
          { _id: att.transactionId, groupId: att.groupId },
          { $pull: { attachmentIds: att._id } }
        );
      }
      await GroupAuditLogModel.create({
        groupId: att.groupId,
        actorUserId: userId,
        action: 'ATTACHMENT_DELETED',
        entityType: 'Attachment',
        entityId: att._id.toString(),
      });
    } else {
      if (att.userId.toString() !== userId) {
        throw new ForbiddenError('You do not own this attachment');
      }
      if (att.expenseId) {
        await ExpenseModel.updateOne(
          { _id: att.expenseId, userId },
          { $pull: { attachmentIds: att._id } }
        );
      }
      await AuditLogModel.create({
        userId,
        action: 'ATTACHMENT_DELETED',
        resourceType: 'Attachment',
        resourceId: att._id.toString(),
      });
    }

    att.status = 'deleted';
    att.deletedAt = new Date();
    await att.save();
    await storageService.deletePrivateFile(att.storageKey);
  },
};
