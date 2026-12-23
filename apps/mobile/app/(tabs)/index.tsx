import { ScrollView, StyleSheet, View } from 'react-native';
import { Button, Card, ProgressBar, Text } from 'react-native-paper';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { formatCurrency } from '@hisabsetu/calculations';
import { useMobileAuth } from '@/context/AuthContext';
import { mobileDashboardApi } from '@/services/dashboardApi';

export default function MobileHomeScreen() {
  const { user, logout } = useMobileAuth();
  const router = useRouter();
  const currency = user?.preferredCurrency ?? 'INR';

  const overviewQuery = useQuery({
    queryKey: ['mobile-dashboard', 'overview'],
    queryFn: () => mobileDashboardApi.getOverview(),
  });

  const categoriesQuery = useQuery({
    queryKey: ['mobile-dashboard', 'categories'],
    queryFn: () => mobileDashboardApi.getCategoryBreakdown('this_month'),
  });

  const recentQuery = useQuery({
    queryKey: ['mobile-dashboard', 'recent'],
    queryFn: () => mobileDashboardApi.getRecentTransactions(8),
  });

  const overview = overviewQuery.data;

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.header}>
          <View>
            <Text variant="titleLarge" style={styles.title}>
              Hi, {user?.fullName ?? 'User'}
            </Text>
            <Text variant="bodySmall" style={styles.subtitle}>
              {overview?.timezone ?? 'Asia/Kolkata'}
            </Text>
          </View>
          <Button mode="text" onPress={() => router.push('/notifications')} textColor="#065F46">
            Alerts
          </Button>
          <Button mode="text" onPress={() => router.push('/settings')} textColor="#065F46">
            Settings
          </Button>
          <Button mode="text" onPress={() => void logout()} textColor="#065F46">
            Sign Out
          </Button>
        </View>

        <Card style={styles.balanceCard}>
          <Card.Content>
            <Text variant="labelSmall" style={styles.balanceLabel}>
              TOTAL WALLET BALANCE
            </Text>
            {(overview?.walletBalancesByCurrency ?? []).length === 0 ? (
              <Text variant="headlineMedium" style={styles.balanceValue}>
                {formatCurrency(0, currency)}
              </Text>
            ) : (
              overview?.walletBalancesByCurrency.map((b) => (
                <Text key={b.currency} variant="headlineMedium" style={styles.balanceValue}>
                  {formatCurrency(b.amountMinor, b.currency)}
                </Text>
              ))
            )}
            <Text variant="bodySmall" style={styles.balanceSub}>
              {overview?.activeWalletsCount ?? 0} active wallets
            </Text>
          </Card.Content>
        </Card>

        {/* KPI Row */}
        <View style={styles.kpiRow}>
          <Card style={styles.kpiCard}>
            <Card.Content>
              <Text variant="labelSmall" style={styles.subtitle}>
                Today
              </Text>
              <Text variant="titleMedium" style={styles.kpiVal}>
                {formatCurrency(overview?.todayExpensesByCurrency?.[0]?.amountMinor ?? 0, currency)}
              </Text>
            </Card.Content>
          </Card>
          <Card style={styles.kpiCard}>
            <Card.Content>
              <Text variant="labelSmall" style={styles.subtitle}>
                This Month
              </Text>
              <Text variant="titleMedium" style={styles.kpiVal}>
                {formatCurrency(overview?.monthExpensesByCurrency?.[0]?.amountMinor ?? 0, currency)}
              </Text>
            </Card.Content>
          </Card>
          <Card style={styles.kpiCard}>
            <Card.Content>
              <Text variant="labelSmall" style={styles.subtitle}>
                This Year
              </Text>
              <Text variant="titleMedium" style={styles.kpiVal}>
                {formatCurrency(overview?.yearExpensesByCurrency?.[0]?.amountMinor ?? 0, currency)}
              </Text>
            </Card.Content>
          </Card>
        </View>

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
            onPress={() => router.push('/scanner')}
            style={styles.secondaryBtn}
            textColor="#065F46"
          >
            Scan Receipt
          </Button>
          <Button
            mode="outlined"
            onPress={() => router.push('/(tabs)/reports')}
            style={styles.secondaryBtn}
            textColor="#065F46"
          >
            Reports
          </Button>
          <Button
            mode="outlined"
            onPress={() => router.push('/data-management')}
            style={styles.secondaryBtn}
            textColor="#065F46"
          >
            Data & Backup
          </Button>
        </View>

        <Text variant="titleMedium" style={styles.sectionTitle}>
          Top Categories (This Month)
        </Text>
        {(categoriesQuery.data?.items ?? []).slice(0, 5).map((cat) => (
          <View key={`${cat.category}_${cat.currency}`} style={styles.catRow}>
            <View style={styles.catHeader}>
              <Text variant="bodyMedium">{cat.category}</Text>
              <Text variant="bodyMedium" style={styles.catAmt}>
                {formatCurrency(cat.totalMinor, cat.currency)} ({cat.percentage}%)
              </Text>
            </View>
            <ProgressBar progress={Math.min(1, cat.percentage / 100)} color="#065F46" />
          </View>
        ))}

        <Text variant="titleMedium" style={[styles.sectionTitle, { marginTop: 20 }]}>
          Recent Activity
        </Text>
        {(recentQuery.data?.items ?? []).map((item) => (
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
        ))}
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
  balanceCard: { backgroundColor: '#065F46', marginBottom: 12 },
  balanceLabel: { color: '#D1FAE5', letterSpacing: 0.8 },
  balanceValue: { color: '#FFFFFF', fontWeight: '700', marginTop: 4 },
  balanceSub: { color: '#D1FAE5', marginTop: 4 },
  kpiRow: { flexDirection: 'row', gap: 8, marginBottom: 14 },
  kpiCard: { flex: 1, backgroundColor: '#FFFFFF' },
  kpiVal: { color: '#111827', fontWeight: '700', marginTop: 2 },
  actions: { flexDirection: 'row', gap: 10, marginBottom: 20 },
  primaryBtn: { flex: 1, backgroundColor: '#065F46' },
  secondaryBtn: { flex: 1, borderColor: '#065F46' },
  sectionTitle: { color: '#111827', fontWeight: '700', marginBottom: 10 },
  catRow: { marginBottom: 12 },
  catHeader: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 },
  catAmt: { fontWeight: '600', color: '#065F46' },
  txCard: { backgroundColor: '#FFFFFF', marginBottom: 8 },
  txRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  txMeta: { flex: 1, paddingRight: 8 },
  txAmount: { color: '#065F46', fontWeight: '700' },
});
