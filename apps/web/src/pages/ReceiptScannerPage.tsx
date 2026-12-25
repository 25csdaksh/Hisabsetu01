import { useEffect, useRef, useState, type DragEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Camera, Image as ImageIcon, RefreshCw, RotateCw, Trash2, Upload } from 'lucide-react';
import { fromMinorUnits, toMinorUnits } from '@hisabsetu/calculations';
import {
  ALLOWED_ATTACHMENT_MIME_TYPES,
  DEFAULT_EXPENSE_CATEGORIES,
  MAX_ATTACHMENT_SIZE_BYTES,
  OCR_LANGUAGES,
  OCR_LANGUAGE_LABELS,
  PAYMENT_METHODS,
  PAYMENT_METHOD_LABELS,
  type OcrLanguage,
  type PaymentMethod,
} from '@hisabsetu/constants';
import type { ReceiptScanDTO } from '@hisabsetu/shared';
import { financeApi } from '@/services/financeApi';
import { ApiClientError } from '@/services/apiClient';
import { captureReceiptPhoto } from '@/services/nativeCameraService';
import { isNativeMobilePlatform } from '@/services/nativeTokenStorage';
import { getApiOriginBase, receiptApi } from '@/services/receiptApi';

type ScanPhase =
  | 'IDLE'
  | 'UPLOADING'
  | 'PROCESSING_OCR'
  | 'REVIEW'
  | 'CONFIRMING'
  | 'SUCCESS'
  | 'UPLOAD_FAILED'
  | 'OCR_FAILED'
  | 'NETWORK_ERROR'
  | 'TIMEOUT'
  | 'INVALID_FILE';

const ALLOWED_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.webp', '.pdf'];
const IMAGE_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.webp'];

export function isPreviewableFile(file: File): boolean {
  const mime = file.type.toLowerCase();
  const ext = file.name.slice(file.name.lastIndexOf('.')).toLowerCase();
  return mime.startsWith('image/') || mime === 'application/pdf' || ALLOWED_EXTENSIONS.includes(ext);
}

export function resolveReceiptPreviewSrc(
  localPreviewUrl: string | null,
  attachmentUrl?: string | null,
  apiOriginBase = ''
): string | null {
  if (localPreviewUrl) return localPreviewUrl;
  if (attachmentUrl) return `${apiOriginBase}${attachmentUrl}`;
  return null;
}

function isPdfAttachment(file: File | null, receipt: ReceiptScanDTO | null): boolean {
  if (receipt?.mimeType) return receipt.mimeType === 'application/pdf';
  if (!file) return false;
  return file.type.toLowerCase() === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
}

function isImageFile(file: File): boolean {
  const mime = file.type.toLowerCase();
  const ext = file.name.slice(file.name.lastIndexOf('.')).toLowerCase();
  return mime.startsWith('image/') || IMAGE_EXTENSIONS.includes(ext);
}

function validateLocalFile(file: File): string | null {
  if (file.size === 0) return 'Selected file is empty.';
  if (file.size > MAX_ATTACHMENT_SIZE_BYTES) {
    return `File exceeds the ${Math.round(MAX_ATTACHMENT_SIZE_BYTES / (1024 * 1024))} MB limit.`;
  }
  const mime = file.type.toLowerCase();
  const ext = file.name.slice(file.name.lastIndexOf('.')).toLowerCase();
  const mimeOk = ALLOWED_ATTACHMENT_MIME_TYPES.includes(
    mime as (typeof ALLOWED_ATTACHMENT_MIME_TYPES)[number]
  );
  const extOk = ALLOWED_EXTENSIONS.includes(ext);
  if (!mimeOk && !extOk) {
    return 'Unsupported file format. Allowed: JPG, JPEG, PNG, WEBP, or PDF.';
  }
  return null;
}

export function ReceiptScannerPage() {
  const queryClient = useQueryClient();
  const [phase, setPhase] = useState<ScanPhase>('IDLE');
  const [language, setLanguage] = useState<OcrLanguage>('eng');
  const [uploadProgress, setUploadProgress] = useState<number>(0);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [localPreviewUrl, setLocalPreviewUrl] = useState<string | null>(null);
  const localPreviewUrlRef = useRef<string | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [previewRetryKey, setPreviewRetryKey] = useState(0);
  const [activeReceipt, setActiveReceipt] = useState<ReceiptScanDTO | null>(null);
  const [rotationDeg, setRotationDeg] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [capturingNative, setCapturingNative] = useState(false);
  const isNative = isNativeMobilePlatform();

  // Editable review state
  const [title, setTitle] = useState('');
  const [amountMajor, setAmountMajor] = useState('');
  const [date, setDate] = useState('');
  const [walletId, setWalletId] = useState('');
  const [category, setCategory] = useState<string>(DEFAULT_EXPENSE_CATEGORIES[0].name);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('upi');
  const [notes, setNotes] = useState('');

  const replaceLocalPreview = (nextUrl: string | null) => {
    if (localPreviewUrlRef.current && localPreviewUrlRef.current !== nextUrl) {
      URL.revokeObjectURL(localPreviewUrlRef.current);
    }
    localPreviewUrlRef.current = nextUrl;
    setLocalPreviewUrl(nextUrl);
    setPreviewError(null);
  };

  useEffect(() => {
    return () => {
      if (localPreviewUrlRef.current) {
        URL.revokeObjectURL(localPreviewUrlRef.current);
        localPreviewUrlRef.current = null;
      }
    };
  }, []);

  const walletsQuery = useQuery({
    queryKey: ['wallets', { includeArchived: false }],
    queryFn: () => financeApi.listWallets({ includeArchived: false }),
  });

  const receiptsQuery = useQuery({
    queryKey: ['receipts'],
    queryFn: () => receiptApi.listReceipts(),
  });

  const populateReviewForm = (r: ReceiptScanDTO) => {
    const ext = r.extractedData;
    const activeWallets = (walletsQuery.data?.wallets ?? []).filter((w) => !w.isArchived);
    const defWallet = activeWallets.find((w) => w.isDefault) ?? activeWallets[0];

    setTitle(ext?.merchantName ?? '');
    setAmountMajor(
      ext?.totalAmountMinor ? String(fromMinorUnits(ext.totalAmountMinor, ext.currency)) : ''
    );
    setDate(ext?.date ?? '');
    setWalletId(defWallet?.id ?? '');
    setCategory(ext?.suggestedCategory ?? DEFAULT_EXPENSE_CATEGORIES[0].name);
    setPaymentMethod(ext?.paymentMethod ?? 'upi');
    setNotes(ext?.invoiceNumber ? `Invoice #${ext.invoiceNumber}` : '');
  };

  const handleFileSelected = (file: File) => {
    setSelectedFile(file);
    setErrorMsg(null);
    setSuccessMsg(null);
    setRotationDeg(0);
    setActiveReceipt(null);

    const validationErr = validateLocalFile(file);
    if (validationErr) {
      replaceLocalPreview(null);
      setPhase('INVALID_FILE');
      setErrorMsg(validationErr);
      return;
    }

    replaceLocalPreview(isPreviewableFile(file) ? URL.createObjectURL(file) : null);
    uploadAndProcessMutation.mutate(file);
  };

  const handleNativePhoto = async (mode: 'camera' | 'gallery') => {
    if (capturingNative || uploadAndProcessMutation.isPending) return;
    setCapturingNative(true);
    setErrorMsg(null);
    try {
      const outcome = await captureReceiptPhoto(mode);
      if (outcome.status === 'success') {
        handleFileSelected(outcome.file);
      } else if (outcome.status === 'denied' || outcome.status === 'error') {
        setErrorMsg(outcome.message);
      }
      // 'cancelled' intentionally shows no error
    } finally {
      setCapturingNative(false);
    }
  };

  const uploadAndProcessMutation = useMutation({
    mutationFn: async (file: File) => {
      setErrorMsg(null);
      setSuccessMsg(null);
      setUploadProgress(0);
      setPhase('UPLOADING');

      const uploaded = await receiptApi.uploadReceipt(file, language, setUploadProgress);
      setActiveReceipt(uploaded.receipt);
      setPhase('PROCESSING_OCR');

      const processed = await receiptApi.processReceipt(uploaded.receipt.id, language);
      return processed.receipt;
    },
    onSuccess: async (receipt) => {
      setActiveReceipt(receipt);
      populateReviewForm(receipt);
      if (receipt.status === 'failed') {
        setPhase('OCR_FAILED');
        setErrorMsg(
          receipt.processingError ??
            'OCR extraction failed. You can still enter details manually or retry.'
        );
      } else {
        setPhase('REVIEW');
      }
      await queryClient.invalidateQueries({ queryKey: ['receipts'] });
    },
    onError: (err) => {
      if (err instanceof ApiClientError) {
        if (err.status === 0 || err.code === 'NETWORK_ERROR') setPhase('NETWORK_ERROR');
        else if (err.status === 408 || err.code === 'REQUEST_TIMEOUT') setPhase('TIMEOUT');
        else setPhase('UPLOAD_FAILED');
        setErrorMsg(err.message);
      } else {
        setPhase('UPLOAD_FAILED');
        setErrorMsg(err instanceof Error ? err.message : 'Receipt scan failed');
      }
    },
  });

  const confirmMutation = useMutation({
    mutationFn: async () => {
      if (!activeReceipt) throw new Error('No receipt selected');
      const amt = Number(amountMajor);
      if (!title.trim()) throw new Error('Merchant / title is required');
      if (!walletId) throw new Error('Select a wallet');
      if (!Number.isFinite(amt) || amt <= 0) throw new Error('Enter a valid positive amount');

      setPhase('CONFIRMING');
      const wallet = (walletsQuery.data?.wallets ?? []).find((w) => w.id === walletId);
      return receiptApi.confirmReceipt(activeReceipt.id, {
        walletId,
        title: title.trim(),
        amountMinor: toMinorUnits(amt, wallet?.currency ?? 'INR'),
        category,
        transactionDate: date,
        paymentMethod,
        notes: notes.trim() || undefined,
        idempotencyKey: `rec_conf_${activeReceipt.id}`,
      });
    },
    onSuccess: async (res) => {
      setActiveReceipt(res.receipt);
      setPhase('SUCCESS');
      setSuccessMsg('Expense created and linked to receipt!');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['receipts'] }),
        queryClient.invalidateQueries({ queryKey: ['expenses'] }),
        queryClient.invalidateQueries({ queryKey: ['wallets'] }),
        queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
      ]);
    },
    onError: (err) => {
      setPhase('REVIEW');
      setErrorMsg(err instanceof Error ? err.message : 'Confirmation failed');
    },
  });

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    const file = e.dataTransfer.files?.[0];
    if (file && !uploadAndProcessMutation.isPending) handleFileSelected(file);
  };

  const resetScanner = () => {
    replaceLocalPreview(null);
    setSelectedFile(null);
    setActiveReceipt(null);
    setErrorMsg(null);
    setSuccessMsg(null);
    setUploadProgress(0);
    setRotationDeg(0);
    setTitle('');
    setAmountMajor('');
    setDate('');
    setNotes('');
    setPhase('IDLE');
  };

  const wallets = (walletsQuery.data?.wallets ?? []).filter((w) => !w.isArchived);
  const previewSrc = resolveReceiptPreviewSrc(
    localPreviewUrl,
    activeReceipt?.attachmentUrl,
    getApiOriginBase()
  );
  const isPdf = isPdfAttachment(selectedFile, activeReceipt);
  const isImagePreview = selectedFile ? isImageFile(selectedFile) : !isPdf;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-heading text-2xl font-bold text-ink">Receipt Scanner & OCR</h1>
          <p className="text-sm text-ink-muted">
            Upload or capture a receipt, review extracted fields, and confirm to record an expense.
          </p>
        </div>

        <select
          value={language}
          onChange={(e) => setLanguage(e.target.value as OcrLanguage)}
          className="rounded-xl border border-border bg-surface px-3 py-2 text-sm font-medium"
        >
          {OCR_LANGUAGES.map((lang) => (
            <option key={lang} value={lang}>
              OCR: {OCR_LANGUAGE_LABELS[lang]}
            </option>
          ))}
        </select>
      </div>

      {errorMsg && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          <span>{errorMsg}</span>
          {selectedFile && !uploadAndProcessMutation.isPending && phase !== 'INVALID_FILE' && (
            <button
              type="button"
              onClick={() => uploadAndProcessMutation.mutate(selectedFile)}
              className="inline-flex items-center gap-1 rounded-lg border border-red-300 bg-white px-3 py-1 text-xs font-semibold text-red-700 hover:bg-red-100"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Retry
            </button>
          )}
        </div>
      )}

      {successMsg && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-accent-blue/50 bg-primary-light px-4 py-3 text-sm text-primary">
          <span>{successMsg}</span>
          <button
            type="button"
            onClick={resetScanner}
            className="rounded-lg bg-primary px-3 py-1 text-xs font-semibold text-white dark:text-navy-deep"
          >
            Scan Another Receipt
          </button>
        </div>
      )}

      {/* Upload / Drag-Drop Zone */}
      <div
        onDragOver={(e) => e.preventDefault()}
        onDrop={handleDrop}
        className="overflow-hidden rounded-2xl border-2 border-dashed border-emerald-900/20 bg-surface p-5 text-center sm:p-8"
      >
        <Upload className="mx-auto h-8 w-8 text-primary" />
        <p className="mt-2 font-heading text-base font-bold text-ink">
          Upload or capture receipt
        </p>
        <p className="mt-1 text-xs text-ink-muted">JPG, JPEG, PNG, WEBP, or PDF (max 10 MB)</p>

        {selectedFile && (
          <p className="mt-2 truncate text-xs font-medium text-ink">
            Selected: {selectedFile.name} ({(selectedFile.size / 1024).toFixed(1)} KB)
          </p>
        )}

        <div className="mt-4 flex flex-col justify-center gap-2.5 sm:flex-row sm:flex-wrap sm:gap-3">
          {isNative ? (
            <>
              <button
                type="button"
                disabled={capturingNative || uploadAndProcessMutation.isPending}
                onClick={() => void handleNativePhoto('camera')}
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-white dark:text-navy-deep hover:bg-primary-hover disabled:opacity-50 sm:w-auto"
              >
                <Camera className="h-4 w-4" />
                Camera Capture
              </button>
              <button
                type="button"
                disabled={capturingNative || uploadAndProcessMutation.isPending}
                onClick={() => void handleNativePhoto('gallery')}
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl border border-border bg-surface px-4 py-2.5 text-sm font-semibold text-ink hover:bg-surface-muted disabled:opacity-50 sm:w-auto"
              >
                <ImageIcon className="h-4 w-4" />
                Choose from Gallery
              </button>
            </>
          ) : (
            <>
              <label className="inline-flex min-h-[44px] w-full cursor-pointer items-center justify-center rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-white dark:text-navy-deep hover:bg-primary-hover sm:w-auto">
                Choose File
                <input
                  type="file"
                  accept=".jpg,.jpeg,.png,.webp,.pdf,image/jpeg,image/png,image/webp,application/pdf"
                  className="hidden"
                  disabled={uploadAndProcessMutation.isPending}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) handleFileSelected(file);
                    e.target.value = '';
                  }}
                />
              </label>
              <label className="inline-flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-border bg-surface px-4 py-2.5 text-sm font-semibold text-ink hover:bg-surface-muted sm:w-auto">
                <Camera className="h-4 w-4" />
                Camera Capture
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  className="hidden"
                  disabled={uploadAndProcessMutation.isPending}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) handleFileSelected(file);
                    e.target.value = '';
                  }}
                />
              </label>
            </>
          )}
        </div>

        {(phase === 'UPLOADING' || phase === 'PROCESSING_OCR') && (
          <div className="mx-auto mt-4 max-w-xs">
            <div className="h-2 overflow-hidden rounded-full bg-gray-200">
              <div
                className="h-full bg-primary transition-all"
                style={{ width: `${phase === 'PROCESSING_OCR' ? 100 : uploadProgress}%` }}
              />
            </div>
            <p className="mt-1 text-xs text-ink-muted">
              {phase === 'UPLOADING'
                ? `Uploading ${uploadProgress}%...`
                : 'Running OCR extraction...'}
            </p>
          </div>
        )}
      </div>

      {/* Preview + Review Form */}
      {(activeReceipt || localPreviewUrl) && activeReceipt?.status !== 'confirmed' && (
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="rounded-2xl border border-border bg-surface p-5 shadow-card">
            <div className="flex items-center justify-between">
              <h2 className="font-heading text-lg font-bold text-ink">Receipt Preview</h2>
              <button
                type="button"
                onClick={() => setRotationDeg((r) => (r + 90) % 360)}
                className="inline-flex items-center gap-1 rounded-lg border border-border px-2.5 py-1 text-xs font-medium"
              >
                <RotateCw className="h-3.5 w-3.5" />
                Rotate
              </button>
            </div>
            <div className="mt-4 flex min-h-64 items-center justify-center overflow-hidden rounded-xl bg-background p-4">
              {isPdf ? (
                <div className="w-full space-y-3 text-center">
                  {previewSrc ? (
                    <iframe
                      src={previewSrc}
                      title="PDF receipt preview"
                      className="h-80 w-full rounded-lg border border-border bg-white"
                    />
                  ) : (
                    <p className="text-sm text-ink-muted">
                      PDF selected: {selectedFile?.name ?? activeReceipt?.originalFileName}
                    </p>
                  )}
                  {activeReceipt?.attachmentUrl && (
                    <a
                      href={`${getApiOriginBase()}${activeReceipt.attachmentUrl}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-block text-sm font-semibold text-primary underline"
                    >
                      Open Uploaded PDF ({activeReceipt.originalFileName})
                    </a>
                  )}
                </div>
              ) : previewError ? (
                <div className="space-y-2 text-center">
                  <p className="text-sm font-medium text-red-700">{previewError}</p>
                  <button
                    type="button"
                    onClick={() => {
                      setPreviewError(null);
                      setPreviewRetryKey((k) => k + 1);
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-semibold text-ink hover:bg-surface-muted"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Retry Preview
                  </button>
                </div>
              ) : previewSrc && isImagePreview ? (
                <img
                  key={`${previewSrc}-${previewRetryKey}`}
                  src={previewSrc}
                  alt="Receipt preview"
                  onLoad={() => setPreviewError(null)}
                  onError={() =>
                    setPreviewError(
                      'Unable to render receipt preview. You can retry or continue entering details manually.'
                    )
                  }
                  className="max-h-80 max-w-full object-contain transition-transform duration-200"
                  style={{ transform: `rotate(${rotationDeg}deg)` }}
                />
              ) : (
                <p className="text-sm text-ink-muted">No preview available for this receipt.</p>
              )}
            </div>
          </div>

          {activeReceipt && (
            <div className="rounded-2xl border border-border bg-surface p-5 shadow-card">
              <div className="flex items-center justify-between">
                <h2 className="font-heading text-lg font-bold text-ink">
                  Review & Confirm Expense
                </h2>
                {activeReceipt.extractedData && (
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                      activeReceipt.extractedData.confidence >= 75
                        ? 'bg-emerald-50 text-emerald-700'
                        : 'bg-amber-50 text-amber-800'
                    }`}
                  >
                    OCR Confidence: {activeReceipt.extractedData.confidence}%
                  </span>
                )}
              </div>

              {activeReceipt.mimeType === 'application/pdf' ? (
                <div className="mt-3 rounded-lg border border-border bg-background px-3 py-2 text-xs text-ink-muted">
                  PDF receipt attached. Automatic text OCR is skipped for PDFs — please enter or
                  verify the expense details below.
                </div>
              ) : (
                activeReceipt.extractedData?.requiresManualVerification && (
                  <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                    Some fields have low confidence or could not be detected. Highlighted fields
                    require your verification before confirming.
                  </div>
                )
              )}

              {activeReceipt.extractedData &&
                (activeReceipt.extractedData.subtotalMinor ||
                  activeReceipt.extractedData.taxAmountMinor ||
                  activeReceipt.extractedData.discountMinor) && (
                  <div className="mt-3 flex flex-wrap gap-2 text-xs text-ink-muted">
                    {activeReceipt.extractedData.subtotalMinor && (
                      <span className="rounded-lg bg-surface-muted px-2.5 py-1">
                        Subtotal:{' '}
                        {fromMinorUnits(
                          activeReceipt.extractedData.subtotalMinor,
                          activeReceipt.extractedData.currency
                        )}
                      </span>
                    )}
                    {activeReceipt.extractedData.taxAmountMinor && (
                      <span className="rounded-lg bg-surface-muted px-2.5 py-1">
                        Tax/GST:{' '}
                        {fromMinorUnits(
                          activeReceipt.extractedData.taxAmountMinor,
                          activeReceipt.extractedData.currency
                        )}
                      </span>
                    )}
                    {activeReceipt.extractedData.discountMinor && (
                      <span className="rounded-lg bg-surface-muted px-2.5 py-1">
                        Discount:{' '}
                        {fromMinorUnits(
                          activeReceipt.extractedData.discountMinor,
                          activeReceipt.extractedData.currency
                        )}
                      </span>
                    )}
                  </div>
                )}

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  setErrorMsg(null);
                  confirmMutation.mutate();
                }}
                className="mt-4 space-y-3"
              >
                <div>
                  <div className="flex items-center justify-between">
                    <label className="block text-xs font-medium text-ink">Merchant / Title</label>
                    {!title.trim() && (
                      <span className="text-[11px] font-medium text-amber-700">Verify</span>
                    )}
                  </div>
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Enter shop or merchant name"
                    className={`mt-1 w-full rounded-xl border px-3 py-2 text-sm ${
                      !title.trim() ? 'border-amber-400 bg-amber-50/30' : 'border-border'
                    }`}
                    required
                  />
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <div className="flex items-center justify-between">
                      <label className="block text-xs font-medium text-ink">Amount</label>
                      {!amountMajor && (
                        <span className="text-[11px] font-medium text-amber-700">Verify</span>
                      )}
                    </div>
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      value={amountMajor}
                      onChange={(e) => setAmountMajor(e.target.value)}
                      placeholder="0.00"
                      className={`mt-1 w-full rounded-xl border px-3 py-2 text-sm ${
                        !amountMajor ? 'border-amber-400 bg-amber-50/30' : 'border-border'
                      }`}
                      required
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between">
                      <label className="block text-xs font-medium text-ink">Date</label>
                      {!date && (
                        <span className="text-[11px] font-medium text-amber-700">Verify</span>
                      )}
                    </div>
                    <input
                      type="date"
                      value={date}
                      onChange={(e) => setDate(e.target.value)}
                      className={`mt-1 w-full rounded-xl border px-3 py-2 text-sm ${
                        !date ? 'border-amber-400 bg-amber-50/30' : 'border-border'
                      }`}
                      required
                    />
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-3">
                  <div>
                    <label className="block text-xs font-medium text-ink">Wallet</label>
                    <select
                      value={walletId}
                      onChange={(e) => setWalletId(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-border bg-surface px-2.5 py-2 text-sm"
                      required
                    >
                      {wallets.map((w) => (
                        <option key={w.id} value={w.id}>
                          {w.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-ink">Category</label>
                    <select
                      value={category}
                      onChange={(e) => setCategory(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-border bg-surface px-2.5 py-2 text-sm"
                    >
                      {DEFAULT_EXPENSE_CATEGORIES.map((c) => (
                        <option key={c.key} value={c.name}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-ink">Payment Method</label>
                    <select
                      value={paymentMethod}
                      onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                      className="mt-1 w-full rounded-xl border border-border bg-surface px-2.5 py-2 text-sm"
                    >
                      {PAYMENT_METHODS.map((pm) => (
                        <option key={pm} value={pm}>
                          {PAYMENT_METHOD_LABELS[pm]}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-ink">Notes</label>
                  <input
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-border px-3 py-2 text-sm"
                  />
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() =>
                      void receiptApi.cancelReceipt(activeReceipt.id).then(() => {
                        resetScanner();
                        void queryClient.invalidateQueries({ queryKey: ['receipts'] });
                      })
                    }
                    className="rounded-xl border border-border px-4 py-2 text-sm font-semibold text-ink"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={confirmMutation.isPending}
                    className="rounded-xl bg-primary px-5 py-2 text-sm font-semibold text-white dark:text-navy-deep hover:bg-primary-hover disabled:opacity-60"
                  >
                    {confirmMutation.isPending ? 'Saving...' : 'Confirm & Save Expense'}
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>
      )}

      {/* Scan History */}
      <div className="rounded-2xl border border-border bg-surface p-5 shadow-card">
        <h2 className="font-heading text-lg font-bold text-ink">Recent Receipt Scans</h2>
        {(receiptsQuery.data?.receipts ?? []).length === 0 ? (
          <p className="mt-2 text-sm text-ink-muted">No receipts scanned yet.</p>
        ) : (
          <div className="mt-3 divide-y divide-gray-100 text-sm">
            {(receiptsQuery.data?.receipts ?? []).map((r) => (
              <div key={r.id} className="flex items-center justify-between py-3">
                <div>
                  <p className="font-semibold text-ink">{r.originalFileName}</p>
                  <p className="text-xs text-ink-muted">
                    Status: {r.status} • Language: {OCR_LANGUAGE_LABELS[r.ocrLanguage]} •{' '}
                    {new Date(r.createdAt).toLocaleDateString()}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {r.status !== 'confirmed' && r.status !== 'cancelled' && (
                    <button
                      type="button"
                      onClick={() => {
                        replaceLocalPreview(null);
                        setSelectedFile(null);
                        setRotationDeg(0);
                        setActiveReceipt(r);
                        populateReviewForm(r);
                        setPhase(r.status === 'failed' ? 'OCR_FAILED' : 'REVIEW');
                      }}
                      className="rounded-lg border border-primary/30 px-2.5 py-1 text-xs font-semibold text-primary"
                    >
                      Review
                    </button>
                  )}
                  {r.status !== 'confirmed' && (
                    <button
                      type="button"
                      onClick={() =>
                        void receiptApi
                          .deleteReceipt(r.id)
                          .then(() => queryClient.invalidateQueries({ queryKey: ['receipts'] }))
                      }
                      className="rounded-lg p-1.5 text-red-600 hover:bg-red-50"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
