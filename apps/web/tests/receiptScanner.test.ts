import { describe, expect, it } from 'vitest';
import { isPreviewableFile, resolveReceiptPreviewSrc } from '../src/pages/ReceiptScannerPage';
import { resolveApiBaseUrl } from '../src/services/apiClient';
import { getApiOriginBase } from '../src/services/receiptApi';

describe('Receipt Scanner API Base URL Resolution', () => {
  it('appends /api/v1 when VITE_API_BASE_URL is a bare Render origin', () => {
    expect(resolveApiBaseUrl('https://hisabsetu-01.onrender.com', true)).toBe(
      'https://hisabsetu-01.onrender.com/api/v1'
    );
    expect(resolveApiBaseUrl('https://hisabsetu-01.onrender.com/', true)).toBe(
      'https://hisabsetu-01.onrender.com/api/v1'
    );
  });

  it('does not duplicate /api/v1 when already present', () => {
    expect(resolveApiBaseUrl('https://hisabsetu-01.onrender.com/api/v1', true)).toBe(
      'https://hisabsetu-01.onrender.com/api/v1'
    );
  });

  it('derives clean origin base for signed attachment URLs', () => {
    expect(getApiOriginBase()).not.toMatch(/\/api\/v1$/);
  });
});

describe('Receipt Preview Lifecycle Helpers', () => {
  it('preserves local blob URL over remote attachmentUrl during active scan', () => {
    expect(
      resolveReceiptPreviewSrc(
        'blob:https://hisabsetu.vercel.app/1234',
        '/api/v1/attachments/abc/file?uid=1',
        'https://hisabsetu-01.onrender.com'
      )
    ).toBe('blob:https://hisabsetu.vercel.app/1234');
  });

  it('falls back to signed backend attachmentUrl when reviewing historical scan without local blob', () => {
    expect(
      resolveReceiptPreviewSrc(
        null,
        '/api/v1/attachments/abc/file?uid=1',
        'https://hisabsetu-01.onrender.com'
      )
    ).toBe('https://hisabsetu-01.onrender.com/api/v1/attachments/abc/file?uid=1');
  });

  it('detects previewable image and PDF files even when browser omits MIME type', () => {
    const webpNoMime = new File(['abc'], 'receipt.webp', { type: '' });
    const pdfFile = new File(['%PDF'], 'bill.pdf', { type: 'application/pdf' });
    const txtFile = new File(['hello'], 'notes.txt', { type: 'text/plain' });

    expect(isPreviewableFile(webpNoMime)).toBe(true);
    expect(isPreviewableFile(pdfFile)).toBe(true);
    expect(isPreviewableFile(txtFile)).toBe(false);
  });
});
