import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Card, Chip, ProgressBar, Text } from 'react-native-paper';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useQuery } from '@tanstack/react-query';
import { formatCurrency } from '@hisabsetu/calculations';
import { DEFAULT_EXPENSE_CATEGORIES } from '@hisabsetu/constants';
import { mobileDashboardApi } from '@/services/dashboardApi';

type ReportType = 'daily' | 'weekly' | 'monthly' | 'yearly';

export default function MobileReportsScreen() {
  const [reportType, setReportType] = useState<ReportType>('monthly');
  const [category, setCategory] = useState<string>('');

  const reportQuery = useQuery({
    queryKey: ['mobile-reports', { reportType, category }],
    queryFn: () =>
      mobileDashboardApi.getReport({
        reportType,
        category: category || undefined,
        limit: 15,
      }),
  });

  const report = reportQuery.data;

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <Text variant="headlineSmall" style={styles.title}>
          Financial Reports
        </Text>

        <View style={styles.chipRow}>
          {(['daily', 'weekly', 'monthly', 'yearly'] as const).map((rt) => (
            <Chip
              key={rt}
              selected={reportType === rt}
              onPress={() => setReportType(rt)}
              style={styles.chip}
            >
              {rt.toUpperCase()}
            </Chip>
          ))}
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.catScroll}>
          <Chip selected={category === ''} onPress={() => setCategory('')} style={styles.chip}>
            All Categories
          </Chip>
          {DEFAULT_EXPENSE_CATEGORIES.slice(0, 7).map((c) => (
            <Chip
              key={c.key}
              selected={category === c.name}
              onPress={() => setCategory(c.name)}
              style={styles.chip}
            >
              {c.name}
            </Chip>
          ))}
        </ScrollView>

        <Card style={styles.summaryCard}>
          <Card.Content>
            <Text variant="labelSmall" style={styles.summaryLabel}>
              TOTAL EXPENSES ({reportType.toUpperCase()})
            </Text>
            {(report?.totalsByCurrency ?? []).length === 0 ? (
              <Text variant="headlineMedium" style={styles.summaryValue}>
                {formatCurrency(0, 'INR')}
              </Text>
            ) : (
              report?.totalsByCurrency.map((t) => (
                <Text key={t.currency} variant="headlineMedium" style={styles.summaryValue}>
                  {formatCurrency(t.amountMinor, t.currency)}
                </Text>
              ))
            )}
            <Text variant="bodySmall" style={styles.summarySub}>
              {report?.transactionCount ?? 0} transactions
            </Text>
          </Card.Content>
        </Card>

        <Text variant="titleMedium" style={styles.sectionTitle}>
          Category Distribution
        </Text>
        {(report?.categoryBreakdown ?? []).map((c) => (
          <View key={`${c.category}_${c.currency}`} style={styles.catRow}>
            <View style={styles.catHeader}>
              <Text variant="bodyMedium">{c.category}</Text>
              <Text variant="bodyMedium" style={styles.catVal}>
                {formatCurrency(c.totalMinor, c.currency)} ({c.percentage}%)
              </Text>
            </View>
            <ProgressBar progress={Math.min(1, c.percentage / 100)} color="#065F46" />
          </View>
        ))}

        <Text variant="titleMedium" style={[styles.sectionTitle, { marginTop: 16 }]}>
          Transactions
        </Text>
        {(report?.expenses.items ?? []).map((e) => (
          <Card key={e.id} style={styles.txCard}>
            <Card.Content style={styles.txRow}>
              <View style={styles.txMeta}>
                <Text variant="titleSmall">{e.title}</Text>
                <Text variant="bodySmall" style={styles.sub}>
                  {e.category} • {new Date(e.transactionDate).toLocaleDateString()}
                </Text>
              </View>
              <Text variant="titleSmall" style={styles.txAmt}>
                {formatCurrency(e.amountMinor, e.currency)}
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
  scroll: { padding: 16 },
  title: { color: '#111827', fontWeight: '700', marginBottom: 12 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 10 },
  catScroll: { marginBottom: 14 },
  chip: { marginRight: 6 },
  summaryCard: { backgroundColor: '#065F46', marginBottom: 16 },
  summaryLabel: { color: '#D1FAE5' },
  summaryValue: { color: '#FFFFFF', fontWeight: '700', marginTop: 4 },
  summarySub: { color: '#D1FAE5', marginTop: 4 },
  sectionTitle: { color: '#111827', fontWeight: '700', marginBottom: 8 },
  catRow: { marginBottom: 10 },
  catHeader: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 },
  catVal: { color: '#065F46', fontWeight: '600' },
  txCard: { backgroundColor: '#FFFFFF', marginBottom: 8 },
  txRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  txMeta: { flex: 1, paddingRight: 8 },
  sub: { color: '#6B7280' },
  txAmt: { color: '#065F46', fontWeight: '700' },
});
