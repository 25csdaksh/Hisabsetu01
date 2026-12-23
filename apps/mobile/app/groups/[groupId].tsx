import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Button, Card, Chip, HelperText, Modal, Portal, Text, TextInput } from 'react-native-paper';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { formatCurrency, toMinorUnits } from '@hisabsetu/calculations';
import {
  DEFAULT_EXPENSE_CATEGORIES,
  SPLIT_METHODS,
  type SplitMethod,
} from '@hisabsetu/constants';
import { useMobileAuth } from '@/context/AuthContext';
import { mobileGroupApi } from '@/services/groupApi';

export default function MobileGroupDetailScreen() {
  const { groupId = '' } = useLocalSearchParams<{ groupId: string }>();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { user } = useMobileAuth();

  const [showAddExpense, setShowAddExpense] = useState(false);
  const [title, setTitle] = useState('');
  const [amountMajor, setAmountMajor] = useState('');
  const [splitMethod, setSplitMethod] = useState<SplitMethod>('equal');
  const [splitValues, setSplitValues] = useState<Record<string, string>>({});
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [showInvite, setShowInvite] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');

  const groupQuery = useQuery({
    queryKey: ['mobile-group', groupId],
    queryFn: () => mobileGroupApi.getGroup(groupId),
    enabled: Boolean(groupId),
  });

  const summaryQuery = useQuery({
    queryKey: ['mobile-group', groupId, 'summary'],
    queryFn: () => mobileGroupApi.getSummary(groupId),
    enabled: Boolean(groupId),
  });

  const expensesQuery = useQuery({
    queryKey: ['mobile-group', groupId, 'expenses'],
    queryFn: () => mobileGroupApi.listExpenses(groupId),
    enabled: Boolean(groupId),
  });

  const invalidate = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['mobile-group', groupId] }),
      queryClient.invalidateQueries({ queryKey: ['mobile-groups'] }),
    ]);
  };

  const addExpense = useMutation({
    mutationFn: () => {
      const group = groupQuery.data?.group;
      if (!group) throw new Error('Group unavailable');
      const amt = Number(amountMajor);
      if (!title.trim() || !Number.isFinite(amt) || amt <= 0) {
        throw new Error('Enter valid title and amount');
      }
      const totalAmountMinor = toMinorUnits(amt, group.currency);
      const participants = group.members.map((m) => {
        const raw = Number(splitValues[m.userId] ?? '');
        if (splitMethod === 'exact') {
          return {
            userId: m.userId,
            shareMinor: Number.isFinite(raw) && raw > 0 ? toMinorUnits(raw, group.currency) : 0,
          };
        }
        if (splitMethod === 'percentage') {
          return { userId: m.userId, percentage: Number.isFinite(raw) ? raw : 0 };
        }
        if (splitMethod === 'shares') {
          return { userId: m.userId, shares: Number.isFinite(raw) && raw > 0 ? raw : 1 };
        }
        return { userId: m.userId };
      });

      return mobileGroupApi.createExpense(groupId, {
        title: title.trim(),
        totalAmountMinor,
        paidByUserId: user?.id ?? group.members[0]?.userId ?? '',
        category: DEFAULT_EXPENSE_CATEGORIES[0].name,
        expenseDate: new Date().toISOString().slice(0, 10),
        splitMethod,
        participants,
      });
    },
    onSuccess: async () => {
      await invalidate();
      setShowAddExpense(false);
      setTitle('');
      setAmountMajor('');
      setSplitMethod('equal');
      setSplitValues({});
    },
    onError: (err) => setErrorMsg(err instanceof Error ? err.message : 'Failed to save'),
  });

  const invite = useMutation({
    mutationFn: () => mobileGroupApi.inviteMember(groupId, inviteEmail),
    onSuccess: async () => {
      setShowInvite(false);
      setInviteEmail('');
      await invalidate();
    },
    onError: (err) => setErrorMsg(err instanceof Error ? err.message : 'Invite failed'),
  });

  const group = groupQuery.data?.group;
  const summary = summaryQuery.data;

  if (!group) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.header}>
          <Button onPress={() => router.back()}>Back</Button>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.header}>
          <Button mode="text" onPress={() => router.back()} textColor="#065F46">
            ← Back
          </Button>
          <View style={styles.headerBtns}>
            <Button mode="outlined" compact onPress={() => setShowInvite(true)}>
              Invite
            </Button>
            <Button
              mode="contained"
              compact
              buttonColor="#065F46"
              onPress={() => {
                setErrorMsg(null);
                setShowAddExpense(true);
              }}
            >
              + Expense
            </Button>
          </View>
        </View>

        <Text variant="headlineSmall" style={styles.title}>
          {group.name}
        </Text>
        <Text variant="bodySmall" style={styles.sub}>
          {group.memberCount} members • {group.currency}
        </Text>

        <Card style={styles.summaryCard}>
          <Card.Content>
            <Text variant="labelSmall" style={styles.summaryLabel}>
              TOTAL GROUP EXPENSES
            </Text>
            <Text variant="headlineMedium" style={styles.summaryVal}>
              {formatCurrency(summary?.totalExpensesMinor ?? 0, group.currency)}
            </Text>
          </Card.Content>
        </Card>

        <Text variant="titleMedium" style={styles.section}>
          Suggested Settlements
        </Text>
        {(summary?.suggestions ?? []).length === 0 ? (
          <Text style={styles.sub}>All settled up!</Text>
        ) : (
          summary?.suggestions.map((s, idx) => (
            <Card key={idx} style={styles.card}>
              <Card.Content style={styles.row}>
                <View>
                  <Text variant="titleSmall">
                    {s.fromUserName} → {s.toUserName}
                  </Text>
                  <Text variant="titleMedium" style={styles.amount}>
                    {formatCurrency(s.amountMinor, group.currency)}
                  </Text>
                </View>
                <Button
                  mode="contained"
                  compact
                  buttonColor="#065F46"
                  onPress={() =>
                    void mobileGroupApi
                      .createSettlement(groupId, {
                        fromUserId: s.fromUserId,
                        toUserId: s.toUserId,
                        amountMinor: s.amountMinor,
                      })
                      .then(invalidate)
                  }
                >
                  Settle
                </Button>
              </Card.Content>
            </Card>
          ))
        )}

        <Text variant="titleMedium" style={styles.section}>
          Group Expenses
        </Text>
        {(expensesQuery.data?.items ?? []).map((exp) => (
          <Card key={exp.id} style={styles.card}>
            <Card.Content style={styles.row}>
              <View>
                <Text variant="titleSmall">{exp.title}</Text>
                <Text variant="bodySmall" style={styles.sub}>
                  Paid by {exp.paidByName ?? 'Member'} • {exp.splitMethod}
                </Text>
              </View>
              <Text variant="titleSmall" style={styles.amount}>
                {formatCurrency(exp.totalAmountMinor, exp.currency)}
              </Text>
            </Card.Content>
          </Card>
        ))}

        <Text variant="titleMedium" style={styles.section}>
          Members
        </Text>
        <View style={styles.chipWrap}>
          {group.members.map((m) => (
            <Chip key={m.id}>{`${m.fullName} (${m.role})`}</Chip>
          ))}
        </View>
      </ScrollView>

      <Portal>
        <Modal
          visible={showAddExpense}
          onDismiss={() => setShowAddExpense(false)}
          contentContainerStyle={styles.modal}
        >
          <Text variant="titleLarge" style={styles.modalTitle}>
            Add Group Expense
          </Text>
          {errorMsg && <HelperText type="error">{errorMsg}</HelperText>}
          <TextInput
            label="Description"
            mode="outlined"
            value={title}
            onChangeText={setTitle}
            style={styles.input}
          />
          <TextInput
            label={`Amount (${group.currency})`}
            mode="outlined"
            keyboardType="decimal-pad"
            value={amountMajor}
            onChangeText={setAmountMajor}
            style={styles.input}
          />
          <View style={styles.chipWrap}>
            {SPLIT_METHODS.map((method) => (
              <Chip
                key={method}
                selected={splitMethod === method}
                onPress={() => setSplitMethod(method)}
              >
                {method.toUpperCase()}
              </Chip>
            ))}
          </View>
          {splitMethod !== 'equal' &&
            group.members.map((m) => (
              <TextInput
                key={m.userId}
                label={`${m.fullName} (${
                  splitMethod === 'exact'
                    ? group.currency
                    : splitMethod === 'percentage'
                      ? '%'
                      : 'shares'
                })`}
                mode="outlined"
                keyboardType="decimal-pad"
                value={splitValues[m.userId] ?? ''}
                onChangeText={(val) =>
                  setSplitValues((prev) => ({ ...prev, [m.userId]: val }))
                }
                style={styles.input}
              />
            ))}
          <Button
            mode="contained"
            buttonColor="#065F46"
            loading={addExpense.isPending}
            onPress={() => addExpense.mutate()}
          >
            Save Expense
          </Button>
        </Modal>

        <Modal
          visible={showInvite}
          onDismiss={() => setShowInvite(false)}
          contentContainerStyle={styles.modal}
        >
          <Text variant="titleLarge" style={styles.modalTitle}>
            Invite Member
          </Text>
          {errorMsg && <HelperText type="error">{errorMsg}</HelperText>}
          <TextInput
            label="Friend Email"
            mode="outlined"
            keyboardType="email-address"
            autoCapitalize="none"
            value={inviteEmail}
            onChangeText={setInviteEmail}
            style={styles.input}
          />
          <Button
            mode="contained"
            buttonColor="#065F46"
            loading={invite.isPending}
            onPress={() => invite.mutate()}
          >
            Send Invite
          </Button>
        </Modal>
      </Portal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#FAFAF9' },
  scroll: { padding: 16 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  headerBtns: { flexDirection: 'row', gap: 8 },
  title: { color: '#111827', fontWeight: '700' },
  sub: { color: '#6B7280', marginBottom: 12 },
  summaryCard: { backgroundColor: '#065F46', marginBottom: 16 },
  summaryLabel: { color: '#D1FAE5' },
  summaryVal: { color: '#FFFFFF', fontWeight: '700', marginTop: 4 },
  section: { color: '#111827', fontWeight: '700', marginTop: 14, marginBottom: 8 },
  card: { backgroundColor: '#FFFFFF', marginBottom: 8 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  amount: { color: '#065F46', fontWeight: '700' },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  modal: { backgroundColor: '#FFFFFF', margin: 20, padding: 20, borderRadius: 16 },
  modalTitle: { fontWeight: '700', marginBottom: 12 },
  input: { marginBottom: 12, backgroundColor: '#FFFFFF' },
});
