import { ScrollView, StyleSheet, View } from 'react-native';
import { Button, Card, Text } from 'react-native-paper';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';

const HIGHLIGHTS = [
  {
    title: 'Multi-Wallet Tracking',
    body: 'Manage Cash, Bank, UPI, and Digital wallets with atomic transfers.',
  },
  {
    title: 'Group Splits & Settlements',
    body: 'Split bills using Equal, Exact, Percentage, or Shares and settle cleanly.',
  },
  {
    title: 'Receipt Scanner (OCR)',
    body: 'Scan receipts in English, Hindi, or Gujarati and confirm before saving.',
  },
  {
    title: 'Reports, Export & Backups',
    body: 'View analytics, export CSV/JSON/ZIP, and create encrypted backups.',
  },
];

export default function MobileWelcomeScreen() {
  const router = useRouter();

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.topBar}>
          <Text variant="titleMedium" style={styles.brand}>
            HisabSetu
          </Text>
          <View style={styles.topActions}>
            <Button
              mode="outlined"
              compact
              onPress={() => router.push('/(auth)/login')}
              textColor="#FFFFFF"
              style={styles.loginBtn}
            >
              Log In
            </Button>
            <Button
              mode="contained"
              compact
              buttonColor="#A3F738"
              textColor="#11161A"
              onPress={() => router.push('/(auth)/register')}
            >
              Sign Up
            </Button>
          </View>
        </View>

        <Card style={styles.heroCard}>
          <Card.Content>
            <Text variant="headlineSmall" style={styles.heroTitle}>
              Your Money. Your Hisab. Your Control.
            </Text>
            <Text variant="bodyMedium" style={styles.heroBody}>
              Track daily expenses, manage multiple wallets, split group bills fairly, and keep
              secure encrypted backups across Web and Mobile.
            </Text>
          </Card.Content>
        </Card>

        {HIGHLIGHTS.map((item) => (
          <Card key={item.title} style={styles.infoCard}>
            <Card.Content>
              <Text variant="titleMedium" style={styles.infoTitle}>
                {item.title}
              </Text>
              <Text variant="bodySmall" style={styles.infoBody}>
                {item.body}
              </Text>
            </Card.Content>
          </Card>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F4F5F7' },
  scroll: { padding: 16, gap: 12 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#11161A',
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  brand: { color: '#FFFFFF', fontWeight: '700' },
  topActions: { flexDirection: 'row', gap: 8 },
  loginBtn: { borderColor: 'rgba(255,255,255,0.3)' },
  heroCard: { backgroundColor: '#11161A', borderRadius: 20 },
  heroTitle: { color: '#FFFFFF', fontWeight: '700', marginBottom: 8 },
  heroBody: { color: '#CBD5E1', lineHeight: 20 },
  infoCard: { backgroundColor: '#FFFFFF', borderRadius: 16 },
  infoTitle: { color: '#11161A', fontWeight: '700', marginBottom: 4 },
  infoBody: { color: '#64748B' },
});
