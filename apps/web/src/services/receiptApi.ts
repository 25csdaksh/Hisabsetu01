import type { OcrLanguage, PaymentMethod } from '@hisabsetu/constants';
import type { ApiResponse, AttachmentDTO, ExpenseDTO, ReceiptScanDTO, WalletDTO } from '@hisabsetu/shared';
import {
  API_BASE_URL,
  apiRequest,
  ApiClientError,
  getAccessToken,
  refreshAccessToken,
} from './apiClient';
import { isNativeMobilePlatform } from './nativeTokenStorage';

export function getApiOriginBase(): string {
  return API_BASE_URL.replace(/\/api\/v1$/, '');
}

function sendXhrUpload<T>(
  path: string,
  formData: FormData,
  token: string | null,
  onProgress?: (percent: number) => void
): Promise<T> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${API_BASE_URL}${path}`);
    xhr.withCredentials = true;
    xhr.timeout = 45_000;
    if (isNativeMobilePlatform()) {
      xhr.setRequestHeader('x-client-type', 'mobile');
    }
    if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`);

    xhr.upload.onprogress = (evt) => {
      if (evt.lengthComputable && onProgress) {
        onProgress(Math.round((evt.loaded / evt.total) * 100));
      }
    };

    xhr.onload = () => {
      try {
        const json = JSON.parse(xhr.responseText) as ApiResponse<T>;
        if (xhr.status >= 200 && xhr.status < 300 && json.success) {
          resolve(json.data);
        } else {
          const err = !json.success ? json.error : null;
          reject(
            new ApiClientError(
              xhr.status,
              err?.code ?? 'UPLOAD_FAILED',
              err?.message ?? `Upload failed with status ${xhr.status}`
            )
          );
        }
      } catch {
        reject(new ApiClientError(xhr.status, 'UPLOAD_FAILED', 'Invalid server response'));
      }
    };

    xhr.ontimeout = () =>
      reject(
        new ApiClientError(
          408,
          'REQUEST_TIMEOUT',
          'Upload timed out. Please check your connection and try again.'
        )
      );
    xhr.onerror = () =>
      reject(
        new ApiClientError(
          0,
          'NETWORK_ERROR',
          'Unable to connect to the server. Please check your connection.'
        )
      );
    xhr.send(formData);
  });
}

async function uploadWithProgress<T>(
  path: string,
  formData: FormData,
  onProgress?: (percent: number) => void
): Promise<T> {
  try {
    return await sendXhrUpload<T>(path, formData, getAccessToken(), onProgress);
  } catch (err) {
    if (err instanceof ApiClientError && err.status === 401) {
      const refreshed = await refreshAccessToken();
      if (refreshed.status === 'ok') {
        return sendXhrUpload<T>(path, formData, refreshed.accessToken, onProgress);
      }
    }
    throw err;
  }
}

export const receiptApi = {
  uploadReceipt(file: File, language: OcrLanguage, onProgress?: (pct: number) => void) {
    const fd = new FormData();
    fd.append('file', file);
    fd.append('language', language);
    return uploadWithProgress<{ receipt: ReceiptScanDTO }>('/receipts/upload', fd, onProgress);
  },

  listReceipts() {
    return apiRequest<{ receipts: ReceiptScanDTO[] }>('/receipts');
  },

  processReceipt(receiptId: string, language: OcrLanguage) {
    return apiRequest<{ receipt: ReceiptScanDTO }>(`/receipts/${receiptId}/process`, {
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
      notes?: string;
      idempotencyKey?: string;
    }
  ) {
    return apiRequest<{ receipt: ReceiptScanDTO; expense: ExpenseDTO; wallet: WalletDTO | null }>(
      `/receipts/${receiptId}/confirm`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
  },

  cancelReceipt(receiptId: string) {
    return apiRequest<{ receipt: ReceiptScanDTO }>(`/receipts/${receiptId}/cancel`, {
      method: 'POST',
    });
  },

  deleteReceipt(receiptId: string) {
    return apiRequest<Record<string, never>>(`/receipts/${receiptId}`, { method: 'DELETE' });
  },

  // Attachments
  uploadAttachment(
    file: File,
    meta: {
      transactionType?: 'personal_expense' | 'group_expense';
      transactionId?: string;
      groupId?: string;
    },
    onProgress?: (pct: number) => void
  ) {
    const fd = new FormData();
    fd.append('file', file);
    if (meta.transactionType) fd.append('transactionType', meta.transactionType);
    if (meta.transactionId) fd.append('transactionId', meta.transactionId);
    if (meta.groupId) fd.append('groupId', meta.groupId);
    return uploadWithProgress<{ attachment: AttachmentDTO }>('/attachments/upload', fd, onProgress);
  },

  listTransactionAttachments(
    transactionType: 'personal_expense' | 'group_expense',
    transactionId: string
  ) {
    return apiRequest<{ attachments: AttachmentDTO[] }>(
      `/transactions/${transactionType}/${transactionId}/attachments`
    );
  },

  deleteAttachment(attachmentId: string) {
    return apiRequest<Record<string, never>>(`/attachments/${attachmentId}`, {
      method: 'DELETE',
    });
  },
};
