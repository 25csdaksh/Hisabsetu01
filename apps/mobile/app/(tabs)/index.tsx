import { ScrollView, StyleSheet, View } from 'react-native';
import { Button, Card, Text } from 'react-native-paper';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { formatCurrency } from '@hisabsetu/calculations';
import { useMobileAuth } from '@/context/AuthContext';
import { mobileFinanceApi } from '@/services/financeApi';

export default function MobileHomeScreen() {
  const { user, logout } = useMobileAuth();
  const router = useRouter();

  const walletsQuery = useQuery({
    queryKey: ['mobile-wallets'],
    queryFn: () => mobileFinanceApi.listWallets(false),
  });

  const txQuery = useQuery({
    queryKey: ['mobile-transactions'],
    queryFn: () => mobileFinanceApi.listTransactions(10),
  });

  const totalBalance = walletsQuery.data?.totalBalanceMinor ?? 0;

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.header}>
          <View>
            <Text variant="titleLarge" style={styles.title}>
              Hi, {user?.fullName ?? 'User'}
            </Text>
            <Text variant="bodySmall" style={styles.subtitle}>
              Your Money. Your Hisab. Your Control.
            </Text>
          </View>
          <Button mode="text" onPress={() => void logout()} textColor="#065F46">
            Sign Out
          </Button>
        </View>

        <Card style={styles.balanceCard}>
          <Card.Content>
            <Text variant="labelSmall" style={styles.balanceLabel}>
              TOTAL WALLET BALANCE
            </Text>
            <Text variant="headlineMedium" style={styles.balanceValue}>
              {formatCurrency(totalBalance, user?.preferredCurrency ?? 'INR')}
            </Text>
            <Text variant="bodySmall" style={styles.balanceSub}>
              {walletsQuery.data?.wallets.length ?? 0} active wallets
            </Text>
          </Card.Content>
        </Card>

        <View style={styles.actions}>
          <Button
            mode="contained"
            onPress={() => router.push('/(tabs)/expenses')}
            style={styles.primaryBtn}
          >
            Expenses
          </Button>
          <Button
            mode="outlined"
            onPress={() => router.push('/(tabs)/wallets')}
            style={styles.secondaryBtn}
            textColor="#065F46"
          >
            Wallets & Transfer
          </Button>
        </View>

        <Text variant="titleMedium" style={styles.sectionTitle}>
          Recent Activity
        </Text>

        {(txQuery.data?.items ?? []).length === 0 ? (
          <Text variant="bodyMedium" style={styles.empty}>
            No transactions yet.
          </Text>
        ) : (
          (txQuery.data?.items ?? []).map((item) => (
            <Card key={`${item.type}_${item.id}`} style={styles.txCard}>
              <Card.Content style={styles.txRow}>
                <View style={styles.txMeta}>
                  <Text variant="titleSmall">{item.title}</Text>
                  <Text variant="bodySmall" style={styles.subtitle}>
                    {item.type === 'wallet_transfer' ? 'Transfer' : item.category} •{' '}
                    {new Date(item.transactionDate).toLocaleDateString()}
                  </Text>
                </View>
                <Text variant="titleSmall" style={styles.txAmount}>
                  {item.type === 'wallet_transfer' ? '' : '-'}
                  {formatCurrency(item.amountMinor, item.currency)}
                </Text>
              </Card.Content>
            </Card>
          ))
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#FAFAF9' },
  scroll: { padding: 20 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 },
  title: { color: '#111827', fontWeight: '700' },
  subtitle: { color: '#6B7280' },
  balanceCard: { backgroundColor: '#065F46', marginBottom: 16 },
  balanceLabel: { color: '#D1FAE5', letterSpacing: 0.8 },
  balanceValue: { color: '#FFFFFF', fontWeight: '700', marginTop: 4 },
  balanceSub: { color: '#D1FAE5', marginTop: 4 },
  actions: { flexDirection: 'row', gap: 10, marginBottom: 24 },
  primaryBtn: { flex: 1, backgroundColor: '#065F46' },
  secondaryBtn: { flex: 1, borderColor: '#065F46' },
  sectionTitle: { color: '#111827', fontWeight: '700', marginBottom: 10 },
  empty: { color: '#6B7280' },
  txCard: { backgroundColor: '#FFFFFF', marginBottom: 8 },
  txRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  txMeta: { flex: 1, paddingRight: 8 },
  txAmount: { color: '#065F46', fontWeight: '700' },
});
