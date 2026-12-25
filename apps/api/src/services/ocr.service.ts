import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { createWorker, PSM, type Worker } from 'tesseract.js';
import { toMinorUnits } from '@hisabsetu/calculations';
import type { CurrencyCode, OcrLanguage, PaymentMethod } from '@hisabsetu/constants';
import type { OcrLineItemDTO } from '@hisabsetu/shared';
import { logger } from '../config/logger.js';

export interface ParsedReceiptResult {
  merchantName?: string;
  totalAmountMinor?: number;
  subtotalMinor?: number;
  taxAmountMinor?: number;
  discountMinor?: number;
  extractedDate?: string;
  extractedTime?: string;
  paymentMethod?: PaymentMethod;
  invoiceNumber?: string;
  currency: CurrencyCode;
  lineItems: OcrLineItemDTO[];
  suggestedCategory: string;
  rawText: string;
  confidence: number;
  requiresManualVerification: boolean;
  fieldConfidences: Record<string, number>;
}

const CATEGORY_KEYWORDS: Array<{ category: string; keywords: RegExp }> = [
  { category: 'Groceries', keywords: /supermarket|grocery|dmart|reliance fresh|kirana|mart|vegetables/i },
  { category: 'Food & Dining', keywords: /restaurant|cafe|coffee|pizza|burger|hotel|dining|bakery|tea|swiggy|zomato/i },
  { category: 'Fuel', keywords: /petrol|diesel|fuel|hpcl|bpcl|indian oil|pump/i },
  { category: 'Healthcare', keywords: /pharmacy|medical|clinic|hospital|chemist|medicine/i },
  { category: 'Transportation', keywords: /uber|ola|metro|cab|taxi|auto|bus|train|ticket/i },
  { category: 'Bills & Utilities', keywords: /electricity|water bill|gas bill|utility|torrent|bescom/i },
  { category: 'Shopping', keywords: /mall|apparel|fashion|store|electronics|amazon|flipkart/i },
];

function detectCurrency(text: string): CurrencyCode {
  if (/\$|USD/i.test(text)) return 'USD';
  if (/€|EUR/i.test(text)) return 'EUR';
  if (/£|GBP/i.test(text)) return 'GBP';
  return 'INR';
}

function detectPaymentMethod(text: string): PaymentMethod | undefined {
  if (/upi|gpay|phonepe|paytm|bhim/i.test(text)) return 'upi';
  if (/credit\s*card|visa|mastercard/i.test(text)) return 'credit_card';
  if (/debit\s*card/i.test(text)) return 'debit_card';
  if (/cash/i.test(text)) return 'cash';
  return undefined;
}

function suggestCategory(text: string): string {
  for (const rule of CATEGORY_KEYWORDS) {
    if (rule.keywords.test(text)) return rule.category;
  }
  return 'Other';
}

export function parseAmountToken(token: string): number | undefined {
  const trimmed = token.trim().replace(/\/-+$|,-+$/, '');
  if (!trimmed) return undefined;

  // Dot-thousand, comma-decimal format: e.g. 1.250,00 or 12.345,50
  if (/^\d{1,3}(?:\.\d{3})+,\d{1,2}$/.test(trimmed)) {
    const normalized = trimmed.replace(/\./g, '').replace(',', '.');
    const val = Number(normalized);
    return Number.isFinite(val) && val > 0 ? val : undefined;
  }

  // Standard / Indian comma-grouped format: e.g. 1,250.00 or 1,25,000.00
  const normalized = trimmed.replace(/,/g, '');
  const val = Number(normalized);
  return Number.isFinite(val) && val > 0 ? val : undefined;
}

function parseAmountNearLabel(lines: string[], labelRegex: RegExp, currency: CurrencyCode): number | undefined {
  for (const line of lines) {
    if (labelRegex.test(line)) {
      const cleaned = line.replace(/(?:₹|Rs\.?|INR)\s*/gi, '');
      const matches = cleaned.match(
        /(\d{1,3}(?:\.\d{3})+,\d{1,2}|\d{1,3}(?:,\d{2,3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)(?:\/-)?/g
      );
      if (matches && matches.length > 0) {
        const parsed = parseAmountToken(matches[matches.length - 1]);
        if (parsed !== undefined) {
          return toMinorUnits(parsed, currency);
        }
      }
    }
  }
  return undefined;
}

const MONTH_MAP: Record<string, string> = {
  jan: '01',
  feb: '02',
  mar: '03',
  apr: '04',
  may: '05',
  jun: '06',
  jul: '07',
  aug: '08',
  sep: '09',
  oct: '10',
  nov: '11',
  dec: '12',
};

const GENERIC_HEADER_REGEX =
  /^(?:tax\s*invoice|retail\s*invoice|cash\s*memo|bill\s*of\s*supply|receipt|invoice|welcome|gstin|phone|tel|mob|date|time)\b/i;

function extractMerchantName(lines: string[]): string | undefined {
  for (const line of lines.slice(0, 6)) {
    const cleaned = line.replace(/^[^\p{L}\p{N}]+/u, '').trim();
    if (cleaned.length < 3) continue;
    // Skip lines that are mostly punctuation/repeated single characters like "EE EEEEEEEEEEN"
    if (/^(.)(?:\s*\1){4,}/i.test(cleaned)) continue;
    // Must contain at least 3 letters (Latin, Devanagari, or Gujarati)
    const letters = cleaned.match(/\p{L}/gu);
    if (!letters || letters.length < 3) continue;
    if (GENERIC_HEADER_REGEX.test(cleaned)) continue;
    if (/^\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}$/.test(cleaned)) continue;
    return cleaned.slice(0, 100);
  }
  return undefined;
}

function extractReceiptDate(cleanText: string): string | undefined {
  const isoMatch = cleanText.match(/\b(\d{4})[-/.](\d{2})[-/.](\d{2})\b/);
  if (isoMatch) {
    const [, y, m, d] = isoMatch;
    if (Number(m) >= 1 && Number(m) <= 12 && Number(d) >= 1 && Number(d) <= 31) {
      return `${y}-${m}-${d}`;
    }
  }

  const dmyMatch = cleanText.match(/\b(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})\b/);
  if (dmyMatch) {
    const day = dmyMatch[1].padStart(2, '0');
    const month = dmyMatch[2].padStart(2, '0');
    const year = dmyMatch[3].length === 2 ? `20${dmyMatch[3]}` : dmyMatch[3];
    if (Number(month) >= 1 && Number(month) <= 12 && Number(day) >= 1 && Number(day) <= 31) {
      return `${year}-${month}-${day}`;
    }
  }

  const namedMonthMatch = cleanText.match(
    /\b(\d{1,2})\s+(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*[,\s]+(\d{4})\b/i
  );
  if (namedMonthMatch) {
    const day = namedMonthMatch[1].padStart(2, '0');
    const month = MONTH_MAP[namedMonthMatch[2].toLowerCase().slice(0, 3)] ?? '01';
    return `${namedMonthMatch[3]}-${month}-${day}`;
  }

  const monthFirstMatch = cleanText.match(
    /\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+(\d{1,2})[,\s]+(\d{4})\b/i
  );
  if (monthFirstMatch) {
    const month = MONTH_MAP[monthFirstMatch[1].toLowerCase().slice(0, 3)] ?? '01';
    const day = monthFirstMatch[2].padStart(2, '0');
    return `${monthFirstMatch[3]}-${month}-${day}`;
  }

  return undefined;
}

export function parseReceiptText(rawText: string, ocrConfidence = 75): ParsedReceiptResult {
  const cleanText = rawText.replace(/\r/g, '').trim();
  const lines = cleanText
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  const currency = detectCurrency(cleanText);
  const merchantName = extractMerchantName(lines);

  const nonSubtotalLines = lines.filter(
    (l) => !/(sub\s*[-]?\s*total|subtotal|total\s*(?:items|qty|quantity|savings|discount|tax)|cgst|sgst)/i.test(l)
  );
  const totalAmountMinor =
    parseAmountNearLabel(
      nonSubtotalLines,
      /(grand\s*total|net\s*total|total\s*payable|amount\s*payable|net\s*amount|bill\s*amount|कुल\s*राशि|कुल|કુલ\s*રકમ|કુલ|ટોટલ)/i,
      currency
    ) ?? parseAmountNearLabel(nonSubtotalLines, /(\btotal\b)/i, currency);
  const subtotalMinor = parseAmountNearLabel(lines, /(sub\s*[-]?\s*total|subtotal)/i, currency);
  const taxAmountMinor = parseAmountNearLabel(lines, /(gst|tax|cgst|sgst|vat)/i, currency);
  const discountMinor = parseAmountNearLabel(lines, /(discount|savings)/i, currency);

  const extractedDate = extractReceiptDate(cleanText);

  const timeMatch = cleanText.match(/\b(\d{1,2}:\d{2}(?:\s?[AP]M)?)\b/i);
  const extractedTime = timeMatch?.[1];

  const invMatch = cleanText.match(
    /\b(?:invoice|inv|bill|receipt|order)\b(?:\s*(?:no\.?|#|:))+\s*([A-Z0-9-]{3,30})/i
  );
  const invoiceNumber = invMatch?.[1];

  const lineItems: OcrLineItemDTO[] = [];
  for (const line of lines.slice(1)) {
    if (/(total|subtotal|gst|tax|discount|invoice|date|thank|cash|upi)/i.test(line)) continue;
    const itemMatch = line.match(
      /^(.+?)\s+(?:₹|Rs\.?|INR)?\s*(\d{1,3}(?:\.\d{3})+,\d{1,2}|\d{1,3}(?:,\d{2,3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)$/i
    );
    if (itemMatch) {
      const val = parseAmountToken(itemMatch[2]);
      if (val !== undefined && val < 1_000_000) {
        lineItems.push({
          description: itemMatch[1].trim().slice(0, 100),
          amountMinor: toMinorUnits(val, currency),
        });
      }
    }
  }

  const fieldConfidences: Record<string, number> = {
    merchantName: merchantName ? ocrConfidence : 0,
    totalAmountMinor: totalAmountMinor ? ocrConfidence : 0,
    extractedDate: extractedDate ? ocrConfidence : 0,
    taxAmountMinor: taxAmountMinor ? ocrConfidence : 0,
  };

  const requiresManualVerification =
    ocrConfidence < 70 || !totalAmountMinor || !extractedDate || !merchantName;

  return {
    merchantName,
    totalAmountMinor,
    subtotalMinor,
    taxAmountMinor,
    discountMinor,
    extractedDate,
    extractedTime,
    paymentMethod: detectPaymentMethod(cleanText),
    invoiceNumber,
    currency,
    lineItems: lineItems.slice(0, 30),
    suggestedCategory: suggestCategory(cleanText),
    rawText: cleanText,
    confidence: Math.round(ocrConfidence),
    requiresManualVerification,
    fieldConfidences,
  };
}

const workerCache = new Map<OcrLanguage, Promise<Worker>>();
const workerQueues = new Map<OcrLanguage, Promise<unknown>>();

export const TESS_CACHE_DIR = path.join(os.tmpdir(), 'hisabsetu-tessdata');
const OCR_TIMEOUT_MS = 45_000;

export async function preprocessReceiptImage(buffer: Buffer): Promise<{
  buffer: Buffer;
  width: number;
  height: number;
  inverted: boolean;
}> {
  // 1. Auto-orient based on EXIF and materialize upright pixels
  const oriented = await sharp(buffer).rotate().toBuffer({ resolveWithObject: true });
  const srcWidth = oriented.info.width ?? 1000;

  // 2. Resize: upscale small/compressed receipts to >=1600px wide; cap huge photos at 2200px
  let targetWidth = srcWidth;
  if (srcWidth < 1200) {
    targetWidth = Math.min(2000, Math.max(1600, srcWidth * 2));
  } else if (srcWidth > 2400) {
    targetWidth = 2200;
  }

  let pipeline = sharp(oriented.data);
  if (targetWidth !== srcWidth) {
    pipeline = pipeline.resize({
      width: targetWidth,
      kernel: sharp.kernel.lanczos3,
      withoutEnlargement: false,
    });
  }

  // 3. Convert to grayscale and check brightness to invert dark-mode receipts
  const grayBuffer = await pipeline.grayscale().toBuffer();
  const stats = await sharp(grayBuffer).stats();
  const meanBrightness = stats.channels[0]?.mean ?? 128;
  const inverted = meanBrightness < 105;

  let enhanced = sharp(grayBuffer);
  if (inverted) {
    enhanced = enhanced.negate({ alpha: false });
  }

  // 4. Normalize contrast and apply mild sharpening (preserve thin strokes, avoid destructive hard threshold)
  const finalResult = await enhanced
    .normalize()
    .sharpen({ sigma: 1.0 })
    .png({ compressionLevel: 6 })
    .toBuffer({ resolveWithObject: true });

  return {
    buffer: finalResult.data,
    width: finalResult.info.width,
    height: finalResult.info.height,
    inverted,
  };
}

function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  return Promise.race([
    promise.finally(() => {
      if (timer) clearTimeout(timer);
    }),
    new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error(message)), ms);
    }),
  ]);
}

async function getOcrWorker(language: OcrLanguage): Promise<Worker> {
  const existing = workerCache.get(language);
  if (existing) return existing;

  const created = (async () => {
    await fs.mkdir(TESS_CACHE_DIR, { recursive: true });
    const worker = await withTimeout(
      createWorker(language, undefined, {
        cachePath: TESS_CACHE_DIR,
        errorHandler: (err) => {
          logger.warn({ language, err: String(err) }, 'Tesseract worker runtime warning');
        },
      }),
      OCR_TIMEOUT_MS,
      `OCR language pack (${language}) timed out while downloading or initializing. Please retry.`
    );
    await worker.setParameters({
      tessedit_pageseg_mode: PSM.AUTO,
      preserve_interword_spaces: '1',
    });
    return worker;
  })().catch((err) => {
    workerCache.delete(language);
    const msg = err instanceof Error ? err.message : String(err);
    logger.error({ language, err: msg }, 'Failed to initialize Tesseract OCR worker');
    if (/timeout/i.test(msg)) {
      throw new Error(msg);
    }
    throw new Error(
      `OCR language pack (${language}) failed to load or download. Please check connectivity and retry.`
    );
  });

  workerCache.set(language, created);
  return created;
}

function enqueueForLanguage<T>(language: OcrLanguage, task: () => Promise<T>): Promise<T> {
  const prev = workerQueues.get(language) ?? Promise.resolve();
  const next = prev.catch(() => undefined).then(task);
  const tracked = next.catch(() => undefined);
  workerQueues.set(language, tracked);
  return next;
}

export async function terminateOcrWorkers(): Promise<void> {
  const entries = Array.from(workerCache.entries());
  workerCache.clear();
  workerQueues.clear();
  await Promise.allSettled(
    entries.map(async ([, workerPromise]) => {
      const worker = await workerPromise.catch(() => null);
      if (worker) {
        await worker.terminate();
      }
    })
  );
}

export const ocrService = {
  async extractText(
    buffer: Buffer,
    language: OcrLanguage = 'eng'
  ): Promise<{ text: string; confidence: number }> {
    const startedAt = Date.now();
    const preprocessed = await preprocessReceiptImage(buffer);

    return enqueueForLanguage(language, async () => {
      const worker = await getOcrWorker(language);
      try {
        const result = await withTimeout(
          worker.recognize(preprocessed.buffer),
          OCR_TIMEOUT_MS,
          `OCR recognition timed out for language (${language}). Please retry or enter details manually.`
        );
        const confidence = Math.round(result.data.confidence ?? 0);
        logger.info(
          {
            language,
            width: preprocessed.width,
            height: preprocessed.height,
            inverted: preprocessed.inverted,
            confidence,
            durationMs: Date.now() - startedAt,
          },
          'Receipt OCR completed'
        );
        return {
          text: result.data.text ?? '',
          confidence: result.data.confidence ?? 0,
        };
      } catch (err) {
        workerCache.delete(language);
        await worker.terminate().catch(() => undefined);
        logger.error(
          {
            language,
            durationMs: Date.now() - startedAt,
            err: err instanceof Error ? err.message : String(err),
          },
          'Receipt OCR failed'
        );
        throw err;
      }
    });
  },
};
