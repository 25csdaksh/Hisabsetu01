import { useEffect, useState } from 'react';
import { Alert, FlatList, StyleSheet, View } from 'react-native';
import { Button, Card, Chip, HelperText, Modal, Portal, Text, TextInput } from 'react-native-paper';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { formatCurrency, fromMinorUnits, toMinorUnits } from '@hisabsetu/calculations';
import { DEFAULT_EXPENSE_CATEGORIES } from '@hisabsetu/constants';
import type { ExpenseDTO } from '@hisabsetu/shared';
import { mobileFinanceApi } from '@/services/financeApi';

export default function MobileExpensesScreen() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [showModal, setShowModal] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search.trim()), 250);
    return () => clearTimeout(t);
  }, [search]);
  const [editing, setEditing] = useState<ExpenseDTO | null>(null);

  const [title, setTitle] = useState('');
  const [amountMajor, setAmountMajor] = useState('');
  const [walletId, setWalletId] = useState('');
  const [category, setCategory] = useState<string>(DEFAULT_EXPENSE_CATEGORIES[0].name);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const walletsQuery = useQuery({
    queryKey: ['mobile-wallets'],
    queryFn: () => mobileFinanceApi.listWallets(false),
  });

  const expensesQuery = useQuery({
    queryKey: ['mobile-expenses', { search: debouncedSearch }],
    queryFn: ({ signal }) =>
      mobileFinanceApi.listExpenses({ search: debouncedSearch || undefined, limit: 30 }, signal),
  });

  const invalidate = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['mobile-expenses'] }),
      queryClient.invalidateQueries({ queryKey: ['mobile-wallets'] }),
      queryClient.invalidateQueries({ queryKey: ['mobile-transactions'] }),
    ]);
  };

  const saveExpense = useMutation({
    mutationFn: async () => {
      const amt = Number(amountMajor);
      if (!title.trim()) throw new Error('Title is required');
      if (!walletId) throw new Error('Select a wallet');
      if (!Number.isFinite(amt) || amt <= 0) throw new Error('Amount must be positive');

      const amountMinor = toMinorUnits(amt, 'INR');
      if (editing) {
        return mobileFinanceApi.updateExpense(editing.id, {
          walletId,
          title: title.trim(),
          amountMinor,
          category,
        });
      }
      return mobileFinanceApi.createExpense({
        walletId,
        title: title.trim(),
        amountMinor,
        category,
        transactionDate: new Date().toISOString().slice(0, 10),
        paymentMethod: 'upi',
      });
    },
    onSuccess: async () => {
      await invalidate();
      setShowModal(false);
      setEditing(null);
    },
    onError: (err) => setErrorMsg(err instanceof Error ? err.message : 'Save failed'),
  });

  const wallets = walletsQuery.data?.wallets ?? [];
  const expenses = expensesQuery.data?.items ?? [];

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <Text variant="headlineSmall" style={styles.title}>
          Expenses
        </Text>
        <Button
          mode="contained"
          compact
          buttonColor="#065F46"
          disabled={wallets.length === 0}
          onPress={() => {
            setEditing(null);
            setTitle('');
            setAmountMajor('');
            setWalletId(wallets.find((w) => w.isDefault)?.id ?? wallets[0]?.id ?? '');
            setCategory(DEFAULT_EXPENSE_CATEGORIES[0].name);
            setErrorMsg(null);
            setShowModal(true);
          }}
        >
          + Add
        </Button>
      </View>

      <TextInput
        placeholder="Search expenses..."
        mode="outlined"
        value={search}
        onChangeText={setSearch}
        style={styles.search}
      />

      <FlatList
        data={expenses}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.list}
        renderItem={({ item }) => (
          <Card style={styles.card}>
            <Card.Content>
              <View style={styles.row}>
                <View style={styles.meta}>
                  <Text variant="titleMedium" style={styles.expTitle}>
                    {item.title}
                  </Text>
                  <Text variant="bodySmall" style={styles.sub}>
                    {item.category} • {item.walletName ?? 'Wallet'} •{' '}
                    {new Date(item.transactionDate).toLocaleDateString()}
                  </Text>
                </View>
                <Text variant="titleMedium" style={styles.amount}>
                  {formatCurrency(item.amountMinor, item.currency)}
                </Text>
              </View>
              <View style={styles.actions}>
                <Button
                  compact
                  onPress={() => {
                    setEditing(item);
                    setTitle(item.title);
                    setAmountMajor(String(fromMinorUnits(item.amountMinor, item.currency)));
                    setWalletId(item.walletId);
                    setCategory(item.category);
                    setErrorMsg(null);
                    setShowModal(true);
                  }}
                >
                  Edit
                </Button>
                <Button
                  compact
                  textColor="#DC2626"
                  onPress={() => {
                    Alert.alert('Delete Expense', 'Restore wallet balance and delete?', [
                      { text: 'Cancel', style: 'cancel' },
                      {
                        text: 'Delete',
                        style: 'destructive',
                        onPress: () =>
                          void mobileFinanceApi.deleteExpense(item.id).then(invalidate),
                      },
                    ]);
                  }}
                >
                  Delete
                </Button>
              </View>
            </Card.Content>
          </Card>
        )}
        ListEmptyComponent={<Text style={styles.empty}>No expenses found.</Text>}
      />

      <Portal>
        <Modal
          visible={showModal}
          onDismiss={() => setShowModal(false)}
          contentContainerStyle={styles.modal}
        >
          <Text variant="titleLarge" style={styles.modalTitle}>
            {editing ? 'Edit Expense' : 'New Expense'}
          </Text>
          {errorMsg && <HelperText type="error">{errorMsg}</HelperText>}
          <TextInput
            label="Title"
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
          <View style={styles.chipWrap}>
            {wallets.map((w) => (
              <Chip
                key={w.id}
                selected={walletId === w.id}
                onPress={() => setWalletId(w.id)}
              >
                {w.name}
              </Chip>
            ))}
          </View>
          <Text variant="labelMedium">Category</Text>
          <View style={styles.chipWrap}>
            {DEFAULT_EXPENSE_CATEGORIES.slice(0, 6).map((c) => (
              <Chip
                key={c.key}
                selected={category === c.name}
                onPress={() => setCategory(c.name)}
              >
                {c.name}
              </Chip>
            ))}
          </View>
          <Button
            mode="contained"
            buttonColor="#065F46"
            loading={saveExpense.isPending}
            onPress={() => saveExpense.mutate()}
          >
            Save Expense
          </Button>
        </Modal>
      </Portal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#FAFAF9' },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 16 },
  title: { color: '#111827', fontWeight: '700' },
  search: { marginHorizontal: 16, marginBottom: 12, backgroundColor: '#FFFFFF' },
  list: { paddingHorizontal: 16, paddingBottom: 24 },
  card: { backgroundColor: '#FFFFFF', marginBottom: 10 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  meta: { flex: 1, paddingRight: 8 },
  expTitle: { fontWeight: '700', color: '#111827' },
  sub: { color: '#6B7280', marginTop: 2 },
  amount: { fontWeight: '700', color: '#065F46' },
  actions: { flexDirection: 'row', marginTop: 6 },
  empty: { textAlign: 'center', color: '#6B7280', marginTop: 40 },
  modal: { backgroundColor: '#FFFFFF', margin: 20, padding: 20, borderRadius: 16 },
  modalTitle: { fontWeight: '700', marginBottom: 12 },
  input: { marginBottom: 10, backgroundColor: '#FFFFFF' },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 10 },
});
