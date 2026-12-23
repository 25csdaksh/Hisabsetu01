import mongoose from 'mongoose';
import { calculateTransferDeltas } from '@hisabsetu/calculations';
import type { PaginatedResponse, WalletTransferDTO } from '@hisabsetu/shared';
import { isTransactionSupported, runWithTransaction } from '../config/database.js';
import {
  AuditLogModel,
  WalletModel,
  WalletTransferModel,
  type IWalletTransfer,
} from '../models/index.js';
import { generateRandomToken } from '../utils/crypto.js';
import { BadRequestError, NotFoundError } from '../utils/errors.js';
import { toWalletDTO } from './wallet.service.js';

export function toWalletTransferDTO(
  t: IWalletTransfer,
  fromWalletName?: string,
  toWalletName?: string
): WalletTransferDTO {
  return {
    id: t._id.toString(),
    userId: t.userId.toString(),
    fromWalletId: t.fromWalletId.toString(),
    toWalletId: t.toWalletId.toString(),
    fromWalletName,
    toWalletName,
    amountMinor: t.amountMinor,
    currency: t.currency,
    notes: t.notes,
    transferDate: t.transferDate.toISOString(),
    status: t.status,
    linkedDebitTransactionId: t.linkedDebitTransactionId,
    linkedCreditTransactionId: t.linkedCreditTransactionId,
    idempotencyKey: t.idempotencyKey,
    createdAt: t.createdAt.toISOString(),
  };
}

export const walletTransferService = {
  async createTransfer(
    userId: string,
    input: {
      fromWalletId: string;
      toWalletId: string;
      amountMinor: number;
      notes?: string;
      transferDate?: string;
      idempotencyKey?: string;
    }
  ) {
    if (
      !mongoose.isValidObjectId(input.fromWalletId) ||
      !mongoose.isValidObjectId(input.toWalletId)
    ) {
      throw new BadRequestError('Invalid wallet ID');
    }

    if (input.idempotencyKey) {
      const existing = await WalletTransferModel.findOne({
        userId,
        idempotencyKey: input.idempotencyKey,
      });
      if (existing) {
        const [fromW, toW] = await Promise.all([
          WalletModel.findOne({ _id: existing.fromWalletId, userId }),
          WalletModel.findOne({ _id: existing.toWalletId, userId }),
        ]);
        return {
          transfer: toWalletTransferDTO(existing, fromW?.name, toW?.name),
          fromWallet: fromW ? toWalletDTO(fromW) : null,
          toWallet: toW ? toWalletDTO(toW) : null,
        };
      }
    }

    const [fromWallet, toWallet] = await Promise.all([
      WalletModel.findOne({ _id: input.fromWalletId, userId }),
      WalletModel.findOne({ _id: input.toWalletId, userId }),
    ]);

    if (!fromWallet || !toWallet) {
      throw new NotFoundError('Source or destination wallet not found');
    }
    if (fromWallet.isArchived || !fromWallet.isActive || toWallet.isArchived || !toWallet.isActive) {
      throw new BadRequestError('Cannot transfer using an archived or inactive wallet');
    }
    if (fromWallet.currency !== toWallet.currency) {
      throw new BadRequestError('Source and destination wallets must use the same currency');
    }

    let deltas: { fromDeltaMinor: number; toDeltaMinor: number };
    try {
      deltas = calculateTransferDeltas({
        fromWalletId: fromWallet._id.toString(),
        toWalletId: toWallet._id.toString(),
        fromWalletBalanceMinor: fromWallet.currentBalanceMinor,
        amountMinor: input.amountMinor,
      });
    } catch (err) {
      throw new BadRequestError(err instanceof Error ? err.message : 'Invalid transfer');
    }

    const transferDate = input.transferDate ? new Date(input.transferDate) : new Date();
    if (Number.isNaN(transferDate.getTime())) {
      throw new BadRequestError('Invalid transfer date');
    }

    const linkedDebitTransactionId = `tr_deb_${generateRandomToken(8)}`;
    const linkedCreditTransactionId = `tr_crd_${generateRandomToken(8)}`;

    const result = await runWithTransaction(async (session) => {
      const debited = await WalletModel.findOneAndUpdate(
        {
          _id: fromWallet._id,
          userId,
          isArchived: false,
          isActive: true,
          currentBalanceMinor: { $gte: input.amountMinor },
        },
        { $inc: { currentBalanceMinor: deltas.fromDeltaMinor } },
        { new: true, session: session ?? undefined }
      );

      if (!debited) {
        throw new BadRequestError('Insufficient balance in source wallet');
      }

      let credited;
      try {
        credited = await WalletModel.findOneAndUpdate(
          { _id: toWallet._id, userId, isArchived: false, isActive: true },
          { $inc: { currentBalanceMinor: deltas.toDeltaMinor } },
          { new: true, session: session ?? undefined }
        );
        if (!credited) {
          throw new NotFoundError('Destination wallet unavailable');
        }
      } catch (creditErr) {
        // Compensate source wallet if transactions are unavailable
        if (!isTransactionSupported()) {
          await WalletModel.updateOne(
            { _id: fromWallet._id, userId },
            { $inc: { currentBalanceMinor: input.amountMinor } }
          );
        }
        throw creditErr;
      }

      const [transfer] = await WalletTransferModel.create(
        [
          {
            userId,
            fromWalletId: fromWallet._id,
            toWalletId: toWallet._id,
            amountMinor: input.amountMinor,
            currency: fromWallet.currency,
            notes: input.notes,
            transferDate,
            status: 'completed',
            linkedDebitTransactionId,
            linkedCreditTransactionId,
            idempotencyKey: input.idempotencyKey,
          },
        ],
        { session: session ?? undefined }
      );

      await AuditLogModel.create(
        [
          {
            userId,
            action: 'WALLET_TRANSFER_CREATED',
            resourceType: 'WalletTransfer',
            resourceId: transfer._id.toString(),
            metadata: {
              fromWalletId: fromWallet._id.toString(),
              toWalletId: toWallet._id.toString(),
              amountMinor: input.amountMinor,
            },
          },
        ],
        { session: session ?? undefined }
      );

      return { transfer, fromWallet: debited, toWallet: credited };
    });

    return {
      transfer: toWalletTransferDTO(
        result.transfer,
        result.fromWallet.name,
        result.toWallet.name
      ),
      fromWallet: toWalletDTO(result.fromWallet),
      toWallet: toWalletDTO(result.toWallet),
    };
  },

  async listTransfers(
    userId: string,
    query: { page?: number; limit?: number; walletId?: string } = {}
  ): Promise<PaginatedResponse<WalletTransferDTO>> {
    const page = Math.max(1, Number(query.page ?? 1));
    const limit = Math.min(100, Math.max(1, Number(query.limit ?? 20)));
    const filter: Record<string, unknown> = { userId };

    if (query.walletId) {
      if (!mongoose.isValidObjectId(query.walletId)) {
        throw new BadRequestError('Invalid walletId');
      }
      filter.$or = [{ fromWalletId: query.walletId }, { toWalletId: query.walletId }];
    }

    const skip = (page - 1) * limit;
    const [transfers, total, wallets] = await Promise.all([
      WalletTransferModel.find(filter).sort({ transferDate: -1, _id: -1 }).skip(skip).limit(limit),
      WalletTransferModel.countDocuments(filter),
      WalletModel.find({ userId }).select('_id name').lean(),
    ]);

    const nameMap = new Map(wallets.map((w) => [w._id.toString(), w.name]));

    return {
      items: transfers.map((t) =>
        toWalletTransferDTO(
          t,
          nameMap.get(t.fromWalletId.toString()),
          nameMap.get(t.toWalletId.toString())
        )
      ),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  },

  async getTransfer(userId: string, transferId: string): Promise<WalletTransferDTO> {
    if (!mongoose.isValidObjectId(transferId)) {
      throw new BadRequestError('Invalid transfer ID');
    }
    const transfer = await WalletTransferModel.findOne({ _id: transferId, userId });
    if (!transfer) {
      throw new NotFoundError('Wallet transfer not found');
    }
    const [fromW, toW] = await Promise.all([
      WalletModel.findOne({ _id: transfer.fromWalletId, userId }).select('name').lean(),
      WalletModel.findOne({ _id: transfer.toWalletId, userId }).select('name').lean(),
    ]);
    return toWalletTransferDTO(transfer, fromW?.name, toW?.name);
  },
};
