import { useState } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';
import { Button, Card, Chip, HelperText, Modal, Portal, Text, TextInput } from 'react-native-paper';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { formatCurrency, toMinorUnits } from '@hisabsetu/calculations';
import { WALLET_TYPES, WALLET_TYPE_LABELS, type WalletType } from '@hisabsetu/constants';
import type { WalletDTO } from '@hisabsetu/shared';
import { mobileFinanceApi } from '@/services/financeApi';

export default function MobileWalletsScreen() {
  const queryClient = useQueryClient();
  const [showWalletModal, setShowWalletModal] = useState(false);
  const [showTransferModal, setShowTransferModal] = useState(false);
  const [editingWallet, setEditingWallet] = useState<WalletDTO | null>(null);

  const [name, setName] = useState('');
  const [type, setType] = useState<WalletType>('cash');
  const [openingMajor, setOpeningMajor] = useState('0');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [fromId, setFromId] = useState('');
  const [toId, setToId] = useState('');
  const [transferMajor, setTransferMajor] = useState('');
  const [transferNotes, setTransferNotes] = useState('');

  const walletsQuery = useQuery({
    queryKey: ['mobile-wallets'],
    queryFn: () => mobileFinanceApi.listWallets(false),
  });

  const invalidate = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['mobile-wallets'] }),
      queryClient.invalidateQueries({ queryKey: ['mobile-transactions'] }),
    ]);
  };

  const saveWallet = useMutation({
    mutationFn: async () => {
      if (!name.trim()) throw new Error('Wallet name is required');
      if (editingWallet) {
        return mobileFinanceApi.updateWallet(editingWallet.id, { name: name.trim(), type });
      }
      const opening = Number(openingMajor);
      if (!Number.isFinite(opening) || opening < 0) {
        throw new Error('Opening balance cannot be negative');
      }
      return mobileFinanceApi.createWallet({
        name: name.trim(),
        type,
        openingBalanceMinor: toMinorUnits(opening, 'INR'),
        currency: 'INR',
      });
    },
    onSuccess: async () => {
      await invalidate();
      setShowWalletModal(false);
      setEditingWallet(null);
    },
    onError: (err) => setErrorMsg(err instanceof Error ? err.message : 'Save failed'),
  });

  const submitTransfer = useMutation({
    mutationFn: async () => {
      const amt = Number(transferMajor);
      if (!fromId || !toId) throw new Error('Select source and destination wallets');
      if (!Number.isFinite(amt) || amt <= 0) throw new Error('Enter a valid amount');
      return mobileFinanceApi.createTransfer({
        fromWalletId: fromId,
        toWalletId: toId,
        amountMinor: toMinorUnits(amt, 'INR'),
        notes: transferNotes.trim() || undefined,
      });
    },
    onSuccess: async () => {
      await invalidate();
      setShowTransferModal(false);
    },
    onError: (err) => setErrorMsg(err instanceof Error ? err.message : 'Transfer failed'),
  });

  const wallets = walletsQuery.data?.wallets ?? [];

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <Text variant="headlineSmall" style={styles.title}>
          Wallets
        </Text>
        <View style={styles.headerBtns}>
          <Button
            mode="outlined"
            compact
            disabled={wallets.length < 2}
            onPress={() => {
              setFromId(wallets[0]?.id ?? '');
              setToId(wallets[1]?.id ?? '');
              setTransferMajor('');
              setTransferNotes('');
              setErrorMsg(null);
              setShowTransferModal(true);
            }}
          >
            Transfer
          </Button>
          <Button
            mode="contained"
            compact
            buttonColor="#065F46"
            onPress={() => {
              setEditingWallet(null);
              setName('');
              setType('cash');
              setOpeningMajor('0');
              setErrorMsg(null);
              setShowWalletModal(true);
            }}
          >
            + Add
          </Button>
        </View>
      </View>

      <FlatList
        data={wallets}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.list}
        renderItem={({ item }) => (
          <Card style={styles.card}>
            <Card.Content>
              <View style={styles.row}>
                <Chip compact>{WALLET_TYPE_LABELS[item.type]}</Chip>
                {item.isDefault && <Chip compact>Default</Chip>}
              </View>
              <Text variant="titleMedium" style={styles.walletName}>
                {item.name}
              </Text>
              <Text variant="headlineSmall" style={styles.balance}>
                {formatCurrency(item.currentBalanceMinor, item.currency)}
              </Text>
              <View style={styles.cardActions}>
                <Button
                  compact
                  onPress={() => {
                    setEditingWallet(item);
                    setName(item.name);
                    setType(item.type);
                    setErrorMsg(null);
                    setShowWalletModal(true);
                  }}
                >
                  Edit
                </Button>
                {!item.isDefault && (
                  <Button
                    compact
                    onPress={() =>
                      void mobileFinanceApi.setDefaultWallet(item.id).then(invalidate)
                    }
                  >
                    Set Default
                  </Button>
                )}
              </View>
            </Card.Content>
          </Card>
        )}
        ListEmptyComponent={
          <Text style={styles.empty}>No wallets yet. Tap + Add to create one.</Text>
        }
      />

      <Portal>
        <Modal
          visible={showWalletModal}
          onDismiss={() => setShowWalletModal(false)}
          contentContainerStyle={styles.modal}
        >
          <Text variant="titleLarge" style={styles.modalTitle}>
            {editingWallet ? 'Edit Wallet' : 'New Wallet'}
          </Text>
          {errorMsg && <HelperText type="error">{errorMsg}</HelperText>}
          <TextInput
            label="Wallet Name"
            mode="outlined"
            value={name}
            onChangeText={setName}
            style={styles.input}
          />
          <View style={styles.chipWrap}>
            {WALLET_TYPES.map((wt) => (
              <Chip
                key={wt}
                selected={type === wt}
                onPress={() => setType(wt)}
                style={styles.chip}
              >
                {WALLET_TYPE_LABELS[wt]}
              </Chip>
            ))}
          </View>
          {!editingWallet && (
            <TextInput
              label="Opening Balance"
              mode="outlined"
              keyboardType="decimal-pad"
              value={openingMajor}
              onChangeText={setOpeningMajor}
              style={styles.input}
            />
          )}
          <Button
            mode="contained"
            buttonColor="#065F46"
            loading={saveWallet.isPending}
            onPress={() => saveWallet.mutate()}
          >
            Save Wallet
          </Button>
        </Modal>

        <Modal
          visible={showTransferModal}
          onDismiss={() => setShowTransferModal(false)}
          contentContainerStyle={styles.modal}
        >
          <Text variant="titleLarge" style={styles.modalTitle}>
            Wallet Transfer
          </Text>
          {errorMsg && <HelperText type="error">{errorMsg}</HelperText>}
          <Text variant="labelMedium">From Wallet</Text>
          <View style={styles.chipWrap}>
            {wallets.map((w) => (
              <Chip
                key={w.id}
                selected={fromId === w.id}
                onPress={() => setFromId(w.id)}
                style={styles.chip}
              >
                {w.name}
              </Chip>
            ))}
          </View>
          <Text variant="labelMedium">To Wallet</Text>
          <View style={styles.chipWrap}>
            {wallets.map((w) => (
              <Chip
                key={w.id}
                selected={toId === w.id}
                onPress={() => setToId(w.id)}
                style={styles.chip}
              >
                {w.name}
              </Chip>
            ))}
          </View>
          <TextInput
            label="Amount"
            mode="outlined"
            keyboardType="decimal-pad"
            value={transferMajor}
            onChangeText={setTransferMajor}
            style={styles.input}
          />
          <TextInput
            label="Notes (optional)"
            mode="outlined"
            value={transferNotes}
            onChangeText={setTransferNotes}
            style={styles.input}
          />
          <Button
            mode="contained"
            buttonColor="#065F46"
            loading={submitTransfer.isPending}
            onPress={() => submitTransfer.mutate()}
          >
            Confirm Transfer
          </Button>
        </Modal>
      </Portal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#FAFAF9' },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 16 },
  headerBtns: { flexDirection: 'row', gap: 8 },
  title: { color: '#111827', fontWeight: '700' },
  list: { paddingHorizontal: 16, paddingBottom: 24 },
  card: { backgroundColor: '#FFFFFF', marginBottom: 12 },
  row: { flexDirection: 'row', gap: 8 },
  walletName: { marginTop: 8, fontWeight: '700', color: '#111827' },
  balance: { color: '#065F46', fontWeight: '700', marginTop: 4 },
  cardActions: { flexDirection: 'row', marginTop: 8 },
  empty: { textAlign: 'center', color: '#6B7280', marginTop: 40 },
  modal: { backgroundColor: '#FFFFFF', margin: 20, padding: 20, borderRadius: 16 },
  modalTitle: { fontWeight: '700', marginBottom: 12 },
  input: { marginBottom: 10, backgroundColor: '#FFFFFF' },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 10 },
  chip: { marginBottom: 2 },
});
