import os from 'node:os';
import path from 'node:path';
import { createWorker, type Worker } from 'tesseract.js';
import { toMinorUnits } from '@hisabsetu/calculations';
import type { CurrencyCode, OcrLanguage, PaymentMethod } from '@hisabsetu/constants';
import type { OcrLineItemDTO } from '@hisabsetu/shared';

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

function parseAmountNearLabel(lines: string[], labelRegex: RegExp, currency: CurrencyCode): number | undefined {
  for (const line of lines) {
    if (labelRegex.test(line)) {
      const cleaned = line.replace(/(?:₹|Rs\.?|INR)\s*/gi, '');
      const matches = cleaned.match(/(\d{1,3}(?:,\d{3})*(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)/g);
      if (matches && matches.length > 0) {
        const last = Number(matches[matches.length - 1].replace(/,/g, ''));
        if (Number.isFinite(last) && last > 0) {
          return toMinorUnits(last, currency);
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

export function parseReceiptText(rawText: string, ocrConfidence = 75): ParsedReceiptResult {
  const cleanText = rawText.replace(/\r/g, '').trim();
  const lines = cleanText
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  const currency = detectCurrency(cleanText);
  const merchantName = lines[0]?.slice(0, 100);

  const nonSubtotalLines = lines.filter((l) => !/(sub\s*total|subtotal)/i.test(l));
  const totalAmountMinor = parseAmountNearLabel(
    nonSubtotalLines,
    /(grand\s*total|net\s*total|total\s*amount|amount\s*payable|\btotal\b|कुल)/i,
    currency
  );
  const subtotalMinor = parseAmountNearLabel(lines, /(sub\s*total|subtotal)/i, currency);
  const taxAmountMinor = parseAmountNearLabel(lines, /(gst|tax|cgst|sgst|vat)/i, currency);
  const discountMinor = parseAmountNearLabel(lines, /(discount|savings)/i, currency);

  let extractedDate: string | undefined;
  const isoMatch = cleanText.match(/(\d{4})[-/](\d{2})[-/](\d{2})/);
  const dmyMatch = cleanText.match(/(\d{2})[-/](\d{2})[-/](\d{4})/);
  const namedMonthMatch = cleanText.match(/\b(\d{1,2})\s+(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+(\d{4})\b/i);
  if (isoMatch) {
    extractedDate = `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;
  } else if (dmyMatch) {
    extractedDate = `${dmyMatch[3]}-${dmyMatch[2]}-${dmyMatch[1]}`;
  } else if (namedMonthMatch) {
    const day = namedMonthMatch[1].padStart(2, '0');
    const month = MONTH_MAP[namedMonthMatch[2].toLowerCase().slice(0, 3)] ?? '01';
    extractedDate = `${namedMonthMatch[3]}-${month}-${day}`;
  }

  const timeMatch = cleanText.match(/\b(\d{1,2}:\d{2}(?:\s?[AP]M)?)\b/i);
  const extractedTime = timeMatch?.[1];

  const invMatch = cleanText.match(
    /\b(?:invoice|inv|bill|receipt)\b(?:\s*(?:no\.?|#|:))+\s*([A-Z0-9-]{3,30})/i
  );
  const invoiceNumber = invMatch?.[1];

  const lineItems: OcrLineItemDTO[] = [];
  for (const line of lines.slice(1)) {
    if (/(total|subtotal|gst|tax|discount|invoice|date|thank)/i.test(line)) continue;
    const itemMatch = line.match(/^(.+?)\s+(\d+(?:\.\d{1,2})?)$/);
    if (itemMatch) {
      const val = Number(itemMatch[2]);
      if (Number.isFinite(val) && val > 0 && val < 1_000_000) {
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

const TESS_CACHE_DIR = path.join(os.tmpdir(), 'hisabsetu-tessdata');

async function getOcrWorker(language: OcrLanguage): Promise<Worker> {
  const existing = workerCache.get(language);
  if (existing) return existing;

  const created = createWorker(language, undefined, {
    cachePath: TESS_CACHE_DIR,
  }).catch((err) => {
    workerCache.delete(language);
    throw err;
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
    return enqueueForLanguage(language, async () => {
      const worker = await getOcrWorker(language);
      try {
        const result = await worker.recognize(buffer);
        return {
          text: result.data.text ?? '',
          confidence: result.data.confidence ?? 0,
        };
      } catch (err) {
        // Evict and terminate potentially corrupted worker so next scan recovers cleanly
        workerCache.delete(language);
        await worker.terminate().catch(() => undefined);
        throw err;
      }
    });
  },
};
