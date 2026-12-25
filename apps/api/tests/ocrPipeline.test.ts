import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { parseAmountToken, parseReceiptText, preprocessReceiptImage } from '../src/services/ocr.service.js';

describe('OCR Preprocessing Pipeline', () => {
  it('auto-rotates EXIF-oriented images and upscales small receipts', async () => {
    const rawWithExif = await sharp({
      create: { width: 600, height: 400, channels: 3, background: { r: 245, g: 245, b: 245 } },
    })
      .withMetadata({ orientation: 6 })
      .jpeg()
      .toBuffer();

    const processed = await preprocessReceiptImage(rawWithExif);
    // Orientation 6 swaps 600x400 -> 400x600, then upscales width 400 -> 1600 (height -> 2400)
    expect(processed.width).toBe(1600);
    expect(processed.height).toBe(2400);
    expect(processed.inverted).toBe(false);
  });

  it('detects dark-mode receipts and inverts them for OCR', async () => {
    const darkImg = await sharp({
      create: { width: 800, height: 600, channels: 3, background: { r: 20, g: 20, b: 20 } },
    })
      .png()
      .toBuffer();

    const processed = await preprocessReceiptImage(darkImg);
    expect(processed.inverted).toBe(true);
    expect(processed.width).toBe(1600);
  });
});

describe('OCR Receipt Text Parsing', () => {
  it('skips repeated-character noise like EE EEEEEEEEEEN and generic headers', () => {
    const parsed = parseReceiptText(
      `EE EEEEEEEEEEN
TAX INVOICE
Reliance Fresh Mart
Milk 60.00
Subtotal Rs. 60.00
Grand Total Rs. 60.00
Date: 24/12/2026`,
      78
    );

    expect(parsed.merchantName).toBe('Reliance Fresh Mart');
    expect(parsed.totalAmountMinor).toBe(6000);
    expect(parsed.extractedDate).toBe('2026-12-24');
  });

  it('never invents missing merchant or amount when OCR output is garbage', () => {
    const parsed = parseReceiptText('EE EEEEEEEEEEN\n*** --- ***', 33);

    expect(parsed.merchantName).toBeUndefined();
    expect(parsed.totalAmountMinor).toBeUndefined();
    expect(parsed.extractedDate).toBeUndefined();
    expect(parsed.requiresManualVerification).toBe(true);
    expect(parsed.confidence).toBe(33);
  });

  it('parses Indian currency formats including lakhs and dot-thousand comma-decimal', () => {
    expect(parseAmountToken('1,250.00')).toBe(1250);
    expect(parseAmountToken('1,25,000.50')).toBe(125000.5);
    expect(parseAmountToken('1.250,00')).toBe(1250);
    expect(parseAmountToken('500/-')).toBe(500);
  });

  it('does not confuse subtotal, GST, or discount with grand total', () => {
    const parsed = parseReceiptText(
      `Apna Bazaar
Subtotal ₹1,000.00
Discount ₹100.00
GST 18% ₹162.00
Total Payable ₹1,062.00
15 Dec 2026`,
      86
    );

    expect(parsed.subtotalMinor).toBe(100000);
    expect(parsed.discountMinor).toBe(10000);
    expect(parsed.taxAmountMinor).toBe(16200);
    expect(parsed.totalAmountMinor).toBe(106200);
    expect(parsed.extractedDate).toBe('2026-12-15');
  });
});
