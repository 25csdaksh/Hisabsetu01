import { useState } from 'react';
import { Image, ScrollView, StyleSheet, View } from 'react-native';
import { Button, Chip, HelperText, Text, TextInput } from 'react-native-paper';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { fromMinorUnits, toMinorUnits } from '@hisabsetu/calculations';
import {
  DEFAULT_EXPENSE_CATEGORIES,
  OCR_LANGUAGES,
  OCR_LANGUAGE_LABELS,
  type OcrLanguage,
} from '@hisabsetu/constants';
import type { ReceiptScanDTO } from '@hisabsetu/shared';
import { mobileFinanceApi } from '@/services/financeApi';
import { mobileReceiptApi } from '@/services/receiptApi';

export default function MobileReceiptScannerScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [language, setLanguage] = useState<OcrLanguage>('eng');
  const [previewUri, setPreviewUri] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<ReceiptScanDTO | null>(null);
  const [title, setTitle] = useState('');
  const [amountMajor, setAmountMajor] = useState('');
  const [walletId, setWalletId] = useState('');
  const [category, setCategory] = useState<string>(DEFAULT_EXPENSE_CATEGORIES[0].name);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const walletsQuery = useQuery({
    queryKey: ['mobile-wallets'],
    queryFn: () => mobileFinanceApi.listWallets(false),
  });

  const processAsset = async (asset: ImagePicker.ImagePickerAsset) => {
    setErrorMsg(null);
    setPreviewUri(asset.uri);
    try {
      const uploaded = await mobileReceiptApi.uploadReceipt(
        asset.uri,
        asset.fileName ?? 'receipt.jpg',
        asset.mimeType ?? 'image/jpeg',
        language
      );
      const processed = await mobileReceiptApi.processReceipt(uploaded.receipt.id, language);
      const r = processed.receipt;
      setReceipt(r);
      setTitle(r.extractedData?.merchantName ?? 'Receipt Expense');
      setAmountMajor(
        r.extractedData?.totalAmountMinor
          ? String(fromMinorUnits(r.extractedData.totalAmountMinor, r.extractedData.currency))
          : ''
      );
      setCategory(r.extractedData?.suggestedCategory ?? DEFAULT_EXPENSE_CATEGORIES[0].name);
      const wallets = walletsQuery.data?.wallets ?? [];
      setWalletId(wallets.find((w) => w.isDefault)?.id ?? wallets[0]?.id ?? '');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Receipt processing failed');
    }
  };

  const pickCamera = async () => {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) {
      setErrorMsg('Camera permission is required to scan receipts');
      return;
    }
    const res = await ImagePicker.launchCameraAsync({ quality: 0.8 });
    if (!res.canceled && res.assets[0]) {
      await processAsset(res.assets[0]);
    }
  };

  const pickGallery = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      setErrorMsg('Gallery permission is required to select receipt images');
      return;
    }
    const res = await ImagePicker.launchImageLibraryAsync({ quality: 0.8 });
    if (!res.canceled && res.assets[0]) {
      await processAsset(res.assets[0]);
    }
  };

  const confirmMutation = useMutation({
    mutationFn: () => {
      if (!receipt) throw new Error('Scan a receipt first');
      const amt = Number(amountMajor);
      if (!title.trim() || !walletId || !Number.isFinite(amt) || amt <= 0) {
        throw new Error('Enter valid merchant, amount, and wallet');
      }
      return mobileReceiptApi.confirmReceipt(receipt.id, {
        walletId,
        title: title.trim(),
        amountMinor: toMinorUnits(amt, 'INR'),
        category,
        transactionDate: receipt.extractedData?.date ?? new Date().toISOString().slice(0, 10),
        paymentMethod: receipt.extractedData?.paymentMethod ?? 'upi',
        idempotencyKey: `mob_rec_${receipt.id}`,
      });
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['mobile-expenses'] }),
        queryClient.invalidateQueries({ queryKey: ['mobile-wallets'] }),
      ]);
      router.back();
    },
    onError: (err) => setErrorMsg(err instanceof Error ? err.message : 'Confirm failed'),
  });

  const wallets = walletsQuery.data?.wallets ?? [];

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.header}>
          <Button mode="text" onPress={() => router.back()} textColor="#065F46">
            ← Back
          </Button>
          <Text variant="titleLarge" style={styles.title}>
            Receipt Scanner
          </Text>
          <View style={{ width: 60 }} />
        </View>

        {errorMsg && <HelperText type="error">{errorMsg}</HelperText>}

        <View style={styles.chipRow}>
          {OCR_LANGUAGES.map((lang) => (
            <Chip key={lang} selected={language === lang} onPress={() => setLanguage(lang)}>
              {OCR_LANGUAGE_LABELS[lang]}
            </Chip>
          ))}
        </View>

        <View style={styles.btnRow}>
          <Button mode="contained" buttonColor="#065F46" onPress={() => void pickCamera()} style={styles.btn}>
            Camera
          </Button>
          <Button mode="outlined" textColor="#065F46" onPress={() => void pickGallery()} style={styles.btn}>
            Gallery
          </Button>
        </View>

        {previewUri && <Image source={{ uri: previewUri }} style={styles.preview} resizeMode="contain" />}

        {receipt && (
          <View style={styles.form}>
            <TextInput
              label="Merchant / Title"
              mode="outlined"
              value={title}
              onChangeText={setTitle}
              style={styles.input}
            />
            <TextInput
              label="Amount"
              mode="outlined"
              keyboardType="decimal-pad"
              value={amountMajor}
              onChangeText={setAmountMajor}
              style={styles.input}
            />
            <Text variant="labelMedium">Wallet</Text>
            <View style={styles.chipRow}>
              {wallets.map((w) => (
                <Chip key={w.id} selected={walletId === w.id} onPress={() => setWalletId(w.id)}>
                  {w.name}
                </Chip>
              ))}
            </View>
            <Button
              mode="contained"
              buttonColor="#065F46"
              loading={confirmMutation.isPending}
              onPress={() => confirmMutation.mutate()}
            >
              Confirm & Save Expense
            </Button>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#FAFAF9' },
  scroll: { padding: 16 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  title: { fontWeight: '700', color: '#111827' },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 12 },
  btnRow: { flexDirection: 'row', gap: 10, marginBottom: 16 },
  btn: { flex: 1 },
  preview: { width: '100%', height: 220, borderRadius: 12, backgroundColor: '#E5E7EB', marginBottom: 16 },
  form: { marginTop: 8 },
  input: { marginBottom: 10, backgroundColor: '#FFFFFF' },
});
