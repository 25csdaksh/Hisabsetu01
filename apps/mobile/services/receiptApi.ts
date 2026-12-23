import type { OcrLanguage, PaymentMethod } from '@hisabsetu/constants';
import type { ApiResponse, ExpenseDTO, ReceiptScanDTO } from '@hisabsetu/shared';
import { mobileApiRequest } from './apiClient';

const API_BASE_URL =
  process.env.EXPO_PUBLIC_API_BASE_URL?.replace(/\/$/, '') ?? 'http://localhost:5000/api/v1';

export const mobileReceiptApi = {
  async uploadReceipt(
    fileUri: string,
    fileName: string,
    mimeType: string,
    language: OcrLanguage,
    accessToken?: string | null
  ): Promise<{ receipt: ReceiptScanDTO }> {
    const fd = new FormData();
    fd.append('file', {
      uri: fileUri,
      name: fileName,
      type: mimeType,
    } as unknown as Blob);
    fd.append('language', language);

    const res = await fetch(`${API_BASE_URL}/receipts/upload`, {
      method: 'POST',
      headers: {
        'x-client-type': 'mobile',
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      },
      body: fd,
    });

    const json = (await res.json()) as ApiResponse<{ receipt: ReceiptScanDTO }>;
    if (!res.ok || !json.success) {
      throw new Error(!json.success ? json.error.message : 'Upload failed');
    }
    return json.data;
  },

  processReceipt(receiptId: string, language: OcrLanguage) {
    return mobileApiRequest<{ receipt: ReceiptScanDTO }>(`/receipts/${receiptId}/process`, {
      method: 'POST',
      body: JSON.stringify({ language }),
    });
  },

  confirmReceipt(
    receiptId: string,
    payload: {
      walletId: string;
      title: string;
      amountMinor: number;
      category: string;
      transactionDate: string;
      paymentMethod: PaymentMethod;
      idempotencyKey?: string;
    }
  ) {
    return mobileApiRequest<{ receipt: ReceiptScanDTO; expense: ExpenseDTO }>(
      `/receipts/${receiptId}/confirm`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
  },

  listReceipts() {
    return mobileApiRequest<{ receipts: ReceiptScanDTO[] }>('/receipts');
  },
};
