import fs from 'node:fs/promises';
import path from 'node:path';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { connectDatabase, disconnectDatabase } from '../src/config/database.js';
import { env } from '../src/config/env.js';
import {
  AttachmentModel,
  EmailOtpModel,
  ExpenseModel,
  GroupExpenseModel,
  GroupMemberModel,
  GroupModel,
  ReceiptScanModel,
  SessionModel,
  UserModel,
  UserProfileModel,
  WalletModel,
} from '../src/models/index.js';
import { emailService } from '../src/services/email.service.js';
import { ocrService, parseReceiptText } from '../src/services/ocr.service.js';

let mongod: MongoMemoryServer;
const app = createApp();
let lastOtp = '';

// Valid minimal PNG and PDF magic-byte buffers
const VALID_PNG_BUFFER = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
]);
const VALID_PDF_BUFFER = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF');
const SPOOFED_HTML_BUFFER = Buffer.from('<html><script>alert(1)</script></html>');

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await connectDatabase(mongod.getUri());

  vi.spyOn(emailService, 'sendVerificationOtp').mockImplementation(async (params) => {
    lastOtp = params.otp;
    return { sent: true };
  });
  vi.spyOn(emailService, 'sendWelcomeEmail').mockResolvedValue({ sent: true });
});

beforeEach(async () => {
  lastOtp = '';
  await Promise.all([
    UserModel.deleteMany({}),
    UserProfileModel.deleteMany({}),
    SessionModel.deleteMany({}),
    EmailOtpModel.deleteMany({}),
    WalletModel.deleteMany({}),
    ExpenseModel.deleteMany({}),
    GroupModel.deleteMany({}),
    GroupMemberModel.deleteMany({}),
    GroupExpenseModel.deleteMany({}),
    AttachmentModel.deleteMany({}),
    ReceiptScanModel.deleteMany({}),
  ]);
});

afterAll(async () => {
  vi.restoreAllMocks();
  await disconnectDatabase();
  if (mongod) await mongod.stop();
  await fs.rm(path.resolve(process.cwd(), env.STORAGE_LOCAL_DIR), { recursive: true, force: true });
});

async function createUser(fullName: string, email: string) {
  await request(app).post('/api/v1/auth/register').send({
    fullName,
    email,
    password: 'StrongUser@2026',
    confirmPassword: 'StrongUser@2026',
  });
  await request(app).post('/api/v1/auth/verify-email').send({ email, otp: lastOtp });
  const login = await request(app)
    .post('/api/v1/auth/login')
    .send({ email, password: 'StrongUser@2026' });
  return {
    token: login.body.data.accessToken as string,
    userId: login.body.data.user.id as string,
  };
}

describe('Phase 6 OCR Parsing Unit Tests', () => {
  it('extracts English, Hindi, and low-confidence receipts deterministically', () => {
    const eng = parseReceiptText(
      'DMart Supermarket\nInvoice No: INV-402\nDate: 24/12/2026 14:30\nMilk 60.00\nBread 40.00\nGST 5.00\nGrand Total 105.00\nPaid via UPI',
      88
    );
    expect(eng.merchantName).toBe('DMart Supermarket');
    expect(eng.totalAmountMinor).toBe(10500);
    expect(eng.taxAmountMinor).toBe(500);
    expect(eng.extractedDate).toBe('2026-12-24');
    expect(eng.extractedTime).toBe('14:30');
    expect(eng.invoiceNumber).toBe('INV-402');
    expect(eng.paymentMethod).toBe('upi');
    expect(eng.suggestedCategory).toBe('Groceries');
    expect(eng.requiresManualVerification).toBe(false);

    const hin = parseReceiptText('अपना किराना स्टोर\nकुल 250.50\n24-12-2026', 82);
    expect(hin.totalAmountMinor).toBe(25050);
    expect(hin.extractedDate).toBe('2026-12-24');

    const lowConf = parseReceiptText('blurry text without amount', 35);
    expect(lowConf.requiresManualVerification).toBe(true);
    expect(lowConf.totalAmountMinor).toBeUndefined();
  });
});

describe('Phase 6 Receipt Scanner & Attachments Integration Tests', () => {
  it('executes receipt upload -> OCR -> review -> single expense confirmation and prevents duplicates', async () => {
    const user = await createUser('Scanner User', 'scan@example.com');
    const walletRes = await request(app)
      .post('/api/v1/wallets')
      .set('Authorization', `Bearer ${user.token}`)
      .send({ name: 'UPI Wallet', type: 'upi', openingBalanceMinor: 500000, currency: 'INR' });
    const walletId = walletRes.body.data.wallet.id as string;

    vi.spyOn(ocrService, 'extractText').mockResolvedValueOnce({
      text: 'Cafe Coffee Day\nDate: 2026-12-24\nTotal 250.00\nPaid via UPI',
      confidence: 86,
    });

    const uploadRes = await request(app)
      .post('/api/v1/receipts/upload')
      .set('Authorization', `Bearer ${user.token}`)
      .attach('file', VALID_PNG_BUFFER, { filename: 'receipt.png', contentType: 'image/png' });
    expect(uploadRes.status).toBe(201);
    const receiptId = uploadRes.body.data.receipt.id as string;

    const procRes = await request(app)
      .post(`/api/v1/receipts/${receiptId}/process`)
      .set('Authorization', `Bearer ${user.token}`)
      .send({ language: 'eng' });
    expect(procRes.status).toBe(200);
    expect(procRes.body.data.receipt.extractedData.totalAmountMinor).toBe(25000);

    // Confirm receipt -> creates 1 expense and deducts ₹250 from wallet
    const confirmRes = await request(app)
      .post(`/api/v1/receipts/${receiptId}/confirm`)
      .set('Authorization', `Bearer ${user.token}`)
      .send({
        walletId,
        title: 'Cafe Coffee Day',
        amountMinor: 25000,
        category: 'Food & Dining',
        transactionDate: '2026-12-24',
        paymentMethod: 'upi',
      });
    expect(confirmRes.status).toBe(201);
    expect(confirmRes.body.data.wallet.currentBalanceMinor).toBe(475000);

    // Duplicate confirmation rejected
    const dupConfirm = await request(app)
      .post(`/api/v1/receipts/${receiptId}/confirm`)
      .set('Authorization', `Bearer ${user.token}`)
      .send({
        walletId,
        title: 'Cafe Coffee Day',
        amountMinor: 25000,
        category: 'Food & Dining',
        transactionDate: '2026-12-24',
        paymentMethod: 'upi',
      });
    expect(dupConfirm.status).toBe(409);
  });

  it('validates file signatures, enforces signed URL & cross-user/group isolation, and preserves balances', async () => {
    const u1 = await createUser('User One', 'att1@example.com');
    const u2 = await createUser('User Two', 'att2@example.com');

    // Spoofed file extension (HTML pretending to be image/jpeg) must be rejected
    const spoofed = await request(app)
      .post('/api/v1/attachments/upload')
      .set('Authorization', `Bearer ${u1.token}`)
      .attach('file', SPOOFED_HTML_BUFFER, { filename: 'evil.jpg', contentType: 'image/jpeg' });
    expect(spoofed.status).toBe(400);

    // Create personal expense + attach PDF
    const w = await request(app)
      .post('/api/v1/wallets')
      .set('Authorization', `Bearer ${u1.token}`)
      .send({ name: 'Cash', type: 'cash', openingBalanceMinor: 100000, currency: 'INR' });
    const exp = await request(app)
      .post('/api/v1/expenses')
      .set('Authorization', `Bearer ${u1.token}`)
      .send({
        walletId: w.body.data.wallet.id,
        title: 'Bill',
        amountMinor: 10000,
        category: 'Bills & Utilities',
        transactionDate: '2026-12-24',
        paymentMethod: 'cash',
      });
    const expId = exp.body.data.expense.id as string;

    const pdfAtt = await request(app)
      .post('/api/v1/attachments/upload')
      .set('Authorization', `Bearer ${u1.token}`)
      .field('transactionType', 'personal_expense')
      .field('transactionId', expId)
      .attach('file', VALID_PDF_BUFFER, { filename: 'bill.pdf', contentType: 'application/pdf' });
    expect(pdfAtt.status).toBe(201);
    const attId = pdfAtt.body.data.attachment.id as string;
    const signedUrl = pdfAtt.body.data.attachment.url as string;

    // Valid signed URL downloads PDF
    const dlOk = await request(app).get(signedUrl);
    expect(dlOk.status).toBe(200);
    expect(dlOk.headers['content-type']).toContain('application/pdf');

    // Tampered signature rejected
    const dlTampered = await request(app).get(`${signedUrl}tamper`);
    expect(dlTampered.status).toBe(401);

    // Cross-user access rejected
    const crossGet = await request(app)
      .get(`/api/v1/attachments/${attId}`)
      .set('Authorization', `Bearer ${u2.token}`);
    expect(crossGet.status).toBe(403);

    // Deleting attachment does NOT delete the expense
    const delAtt = await request(app)
      .delete(`/api/v1/attachments/${attId}`)
      .set('Authorization', `Bearer ${u1.token}`);
    expect(delAtt.status).toBe(200);

    const expStillExists = await request(app)
      .get(`/api/v1/expenses/${expId}`)
      .set('Authorization', `Bearer ${u1.token}`);
    expect(expStillExists.status).toBe(200);

    // Group expense attachment isolation & balance preservation
    const grp = await request(app)
      .post('/api/v1/groups')
      .set('Authorization', `Bearer ${u1.token}`)
      .send({ name: 'Team', category: 'office', currency: 'INR' });
    const groupId = grp.body.data.group.id as string;
    const grpExp = await request(app)
      .post(`/api/v1/groups/${groupId}/expenses`)
      .set('Authorization', `Bearer ${u1.token}`)
      .send({
        title: 'Snacks',
        totalAmountMinor: 5000,
        paidByUserId: u1.userId,
        category: 'Food & Dining',
        expenseDate: '2026-12-24',
        splitMethod: 'equal',
        participants: [{ userId: u1.userId }],
      });
    const grpExpId = grpExp.body.data.expense.id as string;

    // Non-member u2 cannot attach to u1's group expense
    const crossGrpAtt = await request(app)
      .post('/api/v1/attachments/upload')
      .set('Authorization', `Bearer ${u2.token}`)
      .field('transactionType', 'group_expense')
      .field('transactionId', grpExpId)
      .field('groupId', groupId)
      .attach('file', VALID_PNG_BUFFER, { filename: 'snack.png', contentType: 'image/png' });
    expect(crossGrpAtt.status).toBe(403);

    // Member u1 attaches receipt -> group total remains 5000
    const okGrpAtt = await request(app)
      .post('/api/v1/attachments/upload')
      .set('Authorization', `Bearer ${u1.token}`)
      .field('transactionType', 'group_expense')
      .field('transactionId', grpExpId)
      .field('groupId', groupId)
      .attach('file', VALID_PNG_BUFFER, { filename: 'snack.png', contentType: 'image/png' });
    expect(okGrpAtt.status).toBe(201);

    const summary = await request(app)
      .get(`/api/v1/groups/${groupId}/summary`)
      .set('Authorization', `Bearer ${u1.token}`);
    expect(summary.body.data.totalExpensesMinor).toBe(5000);
  });

  it('supports WEBP & PDF uploads, rejects oversized (>10MB) & unauthenticated uploads, and never creates expense on OCR failure', async () => {
    const u1 = await createUser('WebP User', 'webp@hisabsetu.app');

    // Unauthenticated upload rejected
    const unauth = await request(app)
      .post('/api/v1/receipts/upload')
      .attach('file', VALID_PNG_BUFFER, { filename: 'bill.png', contentType: 'image/png' });
    expect(unauth.status).toBe(401);

    // Oversized (>10MB) rejected cleanly with 400
    const oversized = Buffer.alloc(10 * 1024 * 1024 + 100, 0);
    const tooBig = await request(app)
      .post('/api/v1/receipts/upload')
      .set('Authorization', `Bearer ${u1.token}`)
      .attach('file', oversized, { filename: 'huge.png', contentType: 'image/png' });
    expect(tooBig.status).toBe(400);

    // Valid WEBP upload
    const webpBuf = Buffer.from('RIFF\x24\x00\x00\x00WEBPVP8 \x18\x00\x00\x00', 'binary');
    const webpUp = await request(app)
      .post('/api/v1/receipts/upload')
      .set('Authorization', `Bearer ${u1.token}`)
      .attach('file', webpBuf, { filename: 'bill.webp', contentType: 'image/webp' });
    expect(webpUp.status).toBe(201);

    // Signed attachment download must allow cross-origin <img> rendering (Vercel -> Render)
    const signedRes = await request(app).get(webpUp.body.data.receipt.attachmentUrl as string);
    expect(signedRes.status).toBe(200);
    expect(signedRes.headers['cross-origin-resource-policy']).toBe('cross-origin');

    // Failed OCR does NOT create any expense
    vi.spyOn(ocrService, 'extractText').mockRejectedValueOnce(new Error('OCR language pack (guj) failed to load'));
    const failProc = await request(app)
      .post(`/api/v1/receipts/${webpUp.body.data.receipt.id}/process`)
      .set('Authorization', `Bearer ${u1.token}`)
      .send({ language: 'guj' });
    expect(failProc.status).toBe(200);
    expect(failProc.body.data.receipt.status).toBe('failed');
    expect(failProc.body.data.receipt.processingError).toContain('guj');
    expect(failProc.body.data.receipt.linkedExpenseId).toBeUndefined();

    const expList = await request(app)
      .get('/api/v1/expenses')
      .set('Authorization', `Bearer ${u1.token}`);
    expect(expList.body.data.items).toHaveLength(0);

    // User can still manually confirm receipt after OCR failure
    const walletRes = await request(app)
      .post('/api/v1/wallets')
      .set('Authorization', `Bearer ${u1.token}`)
      .send({ name: 'Cash', type: 'cash', currency: 'INR', openingBalanceMinor: 50000 });
    const manualConfirm = await request(app)
      .post(`/api/v1/receipts/${webpUp.body.data.receipt.id}/confirm`)
      .set('Authorization', `Bearer ${u1.token}`)
      .send({
        walletId: walletRes.body.data.wallet.id,
        title: 'Manual Store Entry',
        amountMinor: 15000,
        category: 'Groceries',
        transactionDate: '2026-12-25',
        paymentMethod: 'cash',
      });
    expect(manualConfirm.status).toBe(201);
    expect(manualConfirm.body.data.receipt.status).toBe('confirmed');
    expect(manualConfirm.body.data.receipt.linkedExpenseId).toBeTruthy();

    // Indian currency & named month parsing
    const indianParsed = parseReceiptText(
      'Reliance Fresh\nDate: 25 Dec 2026\nSubtotal: Rs. 400.00\nGST 5%: Rs. 20.00\nGrand Total: ₹ 420.00\nPaid via UPI',
      85
    );
    expect(indianParsed.currency).toBe('INR');
    expect(indianParsed.totalAmountMinor).toBe(42000);
    expect(indianParsed.subtotalMinor).toBe(40000);
    expect(indianParsed.taxAmountMinor).toBe(2000);
    expect(indianParsed.extractedDate).toBe('2026-12-25');
  });
});
