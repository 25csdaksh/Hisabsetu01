import mongoose from 'mongoose';
import type { CurrencyCode, WalletType } from '@hisabsetu/constants';
import type { WalletDTO } from '@hisabsetu/shared';
import { runWithTransaction } from '../config/database.js';
import {
  AuditLogModel,
  ExpenseModel,
  WalletModel,
  WalletTransferModel,
  type IWallet,
} from '../models/index.js';
import {
  BadRequestError,
  ConflictError,
  NotFoundError,
} from '../utils/errors.js';

export function toWalletDTO(w: IWallet): WalletDTO {
  return {
    id: w._id.toString(),
    userId: w.userId.toString(),
    name: w.name,
    type: w.type,
    openingBalanceMinor: w.openingBalanceMinor,
    currentBalanceMinor: w.currentBalanceMinor,
    currency: w.currency,
    description: w.description,
    icon: w.icon,
    color: w.color,
    isDefault: w.isDefault,
    isActive: w.isActive,
    isArchived: w.isArchived,
    createdAt: w.createdAt.toISOString(),
    updatedAt: w.updatedAt.toISOString(),
  };
}

export const walletService = {
  async createWallet(
    userId: string,
    input: {
      name: string;
      type: WalletType;
      openingBalanceMinor: number;
      currency: CurrencyCode;
      description?: string;
      icon?: string;
      color?: string;
      isDefault?: boolean;
    }
  ): Promise<WalletDTO> {
    const existing = await WalletModel.findOne({
      userId,
      name: input.name.trim(),
    }).lean();
    if (existing) {
      throw new ConflictError('A wallet with this name already exists');
    }

    const activeCount = await WalletModel.countDocuments({ userId, isArchived: false });
    const shouldBeDefault = Boolean(input.isDefault) || activeCount === 0;

    const wallet = await runWithTransaction(async (session) => {
      if (shouldBeDefault) {
        await WalletModel.updateMany(
          { userId, isDefault: true },
          { $set: { isDefault: false } },
          { session: session ?? undefined }
        );
      }

      const [created] = await WalletModel.create(
        [
          {
            userId,
            name: input.name.trim(),
            type: input.type,
            openingBalanceMinor: input.openingBalanceMinor,
            currentBalanceMinor: input.openingBalanceMinor,
            currency: input.currency,
            description: input.description,
            icon: input.icon ?? 'wallet',
            color: input.color ?? '#065F46',
            isDefault: shouldBeDefault,
            isActive: true,
            isArchived: false,
          },
        ],
        { session: session ?? undefined }
      );

      await AuditLogModel.create(
        [
          {
            userId,
            action: 'WALLET_CREATED',
            resourceType: 'Wallet',
            resourceId: created._id.toString(),
            metadata: { name: created.name, openingBalanceMinor: created.openingBalanceMinor },
          },
        ],
        { session: session ?? undefined }
      );

      return created;
    });

    return toWalletDTO(wallet);
  },

  async listWallets(
    userId: string,
    options: { includeArchived?: boolean; search?: string } = {}
  ): Promise<{ wallets: WalletDTO[]; totalBalanceMinor: number }> {
    const filter: Record<string, unknown> = { userId };
    if (!options.includeArchived) {
      filter.isArchived = false;
    }
    if (options.search) {
      const escaped = options.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      filter.name = { $regex: escaped, $options: 'i' };
    }

    const wallets = await WalletModel.find(filter).sort({ isDefault: -1, createdAt: 1 });
    const totalBalanceMinor = wallets
      .filter((w) => !w.isArchived && w.isActive)
      .reduce((acc, w) => acc + w.currentBalanceMinor, 0);

    return {
      wallets: wallets.map(toWalletDTO),
      totalBalanceMinor,
    };
  },

  async getWallet(userId: string, walletId: string): Promise<WalletDTO> {
    if (!mongoose.isValidObjectId(walletId)) {
      throw new BadRequestError('Invalid wallet ID');
    }
    const wallet = await WalletModel.findOne({ _id: walletId, userId });
    if (!wallet) {
      throw new NotFoundError('Wallet not found');
    }
    return toWalletDTO(wallet);
  },

  async updateWallet(
    userId: string,
    walletId: string,
    input: {
      name?: string;
      type?: WalletType;
      description?: string | null;
      icon?: string;
      color?: string;
      isDefault?: boolean;
      isActive?: boolean;
      isArchived?: boolean;
    }
  ): Promise<WalletDTO> {
    if (!mongoose.isValidObjectId(walletId)) {
      throw new BadRequestError('Invalid wallet ID');
    }

    const wallet = await WalletModel.findOne({ _id: walletId, userId });
    if (!wallet) {
      throw new NotFoundError('Wallet not found');
    }

    if (input.name && input.name.trim() !== wallet.name) {
      const dup = await WalletModel.findOne({
        userId,
        name: input.name.trim(),
        _id: { $ne: wallet._id },
      }).lean();
      if (dup) {
        throw new ConflictError('A wallet with this name already exists');
      }
      wallet.name = input.name.trim();
    }

    if (input.type !== undefined) wallet.type = input.type;
    if (input.description !== undefined) wallet.description = input.description ?? undefined;
    if (input.icon !== undefined) wallet.icon = input.icon;
    if (input.color !== undefined) wallet.color = input.color;
    if (input.isActive !== undefined) wallet.isActive = input.isActive;

    if (input.isDefault === true) {
      if (wallet.isArchived) {
        throw new BadRequestError('Cannot set an archived wallet as default');
      }
      await WalletModel.updateMany(
        { userId, isDefault: true, _id: { $ne: wallet._id } },
        { $set: { isDefault: false } }
      );
      wallet.isDefault = true;
    }

    await wallet.save();
    return toWalletDTO(wallet);
  },

  async setDefaultWallet(userId: string, walletId: string): Promise<WalletDTO> {
    if (!mongoose.isValidObjectId(walletId)) {
      throw new BadRequestError('Invalid wallet ID');
    }
    const wallet = await WalletModel.findOne({ _id: walletId, userId });
    if (!wallet) {
      throw new NotFoundError('Wallet not found');
    }
    if (wallet.isArchived || !wallet.isActive) {
      throw new BadRequestError('Only active, non-archived wallets can be set as default');
    }

    await runWithTransaction(async (session) => {
      await WalletModel.updateMany(
        { userId, isDefault: true, _id: { $ne: wallet._id } },
        { $set: { isDefault: false } },
        { session: session ?? undefined }
      );
      wallet.isDefault = true;
      await wallet.save({ session: session ?? undefined });
    });

    return toWalletDTO(wallet);
  },

  async archiveWallet(userId: string, walletId: string): Promise<WalletDTO> {
    if (!mongoose.isValidObjectId(walletId)) {
      throw new BadRequestError('Invalid wallet ID');
    }
    const wallet = await WalletModel.findOne({ _id: walletId, userId });
    if (!wallet) {
      throw new NotFoundError('Wallet not found');
    }
    if (wallet.isArchived) {
      return toWalletDTO(wallet);
    }

    const otherActive = await WalletModel.findOne({
      userId,
      _id: { $ne: wallet._id },
      isArchived: false,
      isActive: true,
    }).sort({ createdAt: 1 });

    if (wallet.isDefault && !otherActive && wallet.currentBalanceMinor !== 0) {
      throw new BadRequestError(
        'Cannot archive your only active default wallet while it has a non-zero balance'
      );
    }

    await runWithTransaction(async (session) => {
      if (wallet.isDefault && otherActive) {
        otherActive.isDefault = true;
        await otherActive.save({ session: session ?? undefined });
      }
      wallet.isArchived = true;
      wallet.isActive = false;
      wallet.isDefault = false;
      await wallet.save({ session: session ?? undefined });
    });

    return toWalletDTO(wallet);
  },

  async restoreWallet(userId: string, walletId: string): Promise<WalletDTO> {
    if (!mongoose.isValidObjectId(walletId)) {
      throw new BadRequestError('Invalid wallet ID');
    }
    const wallet = await WalletModel.findOne({ _id: walletId, userId });
    if (!wallet) {
      throw new NotFoundError('Wallet not found');
    }

    const hasDefault = await WalletModel.exists({
      userId,
      isDefault: true,
      isArchived: false,
    });

    wallet.isArchived = false;
    wallet.isActive = true;
    if (!hasDefault) {
      wallet.isDefault = true;
    }
    await wallet.save();

    return toWalletDTO(wallet);
  },

  async deleteWallet(userId: string, walletId: string): Promise<void> {
    if (!mongoose.isValidObjectId(walletId)) {
      throw new BadRequestError('Invalid wallet ID');
    }
    const wallet = await WalletModel.findOne({ _id: walletId, userId });
    if (!wallet) {
      throw new NotFoundError('Wallet not found');
    }

    if (wallet.currentBalanceMinor !== 0) {
      throw new ConflictError(
        'Cannot delete a wallet with a non-zero balance. Transfer funds or archive it instead.'
      );
    }

    const [expenseCount, transferCount] = await Promise.all([
      ExpenseModel.countDocuments({ userId, walletId: wallet._id }),
      WalletTransferModel.countDocuments({
        userId,
        $or: [{ fromWalletId: wallet._id }, { toWalletId: wallet._id }],
      }),
    ]);

    if (expenseCount > 0 || transferCount > 0) {
      throw new ConflictError(
        'Cannot delete a wallet with historical transactions. Archive it instead.'
      );
    }

    await runWithTransaction(async (session) => {
      if (wallet.isDefault) {
        const nextWallet = await WalletModel.findOne({
          userId,
          _id: { $ne: wallet._id },
          isArchived: false,
          isActive: true,
        }).session(session);
        if (nextWallet) {
          nextWallet.isDefault = true;
          await nextWallet.save({ session: session ?? undefined });
        }
      }
      await WalletModel.deleteOne({ _id: wallet._id, userId }, { session: session ?? undefined });
      await AuditLogModel.create(
        [
          {
            userId,
            action: 'WALLET_DELETED',
            resourceType: 'Wallet',
            resourceId: wallet._id.toString(),
          },
        ],
        { session: session ?? undefined }
      );
    });
  },
};
