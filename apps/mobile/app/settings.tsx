import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Button, Card, Chip, Switch, Text, TextInput } from 'react-native-paper';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import {
  SUPPORTED_CURRENCIES,
  SUPPORTED_LANGUAGES,
  THEME_PREFERENCES,
  type CurrencyCode,
  type LanguageCode,
  type ThemePreference,
} from '@hisabsetu/constants';
import { useMobileAuth } from '@/context/AuthContext';
import { mobileSettingsApi } from '@/services/settingsApi';

export default function MobileSettingsScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { logout } = useMobileAuth();
  const [notice, setNotice] = useState<string | null>(null);
  const [fullName, setFullName] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [inAppEnabled, setInAppEnabled] = useState(true);
  const [emailEnabled, setEmailEnabled] = useState(true);

  const settingsQuery = useQuery({
    queryKey: ['mobile-settings'],
    queryFn: () => mobileSettingsApi.getSettings(),
  });

  const user = settingsQuery.data?.user;
  const sessions = settingsQuery.data?.activeSessions ?? [];

  useEffect(() => {
    if (!user) return;
    setFullName(user.fullName);
    setInAppEnabled(user.notificationPreferences.inAppEnabled);
    setEmailEnabled(user.notificationPreferences.emailEnabled);
  }, [user]);

  const invalidate = (msg: string) => {
    setNotice(msg);
    void queryClient.invalidateQueries({ queryKey: ['mobile-settings'] });
  };

  const profileMutation = useMutation({
    mutationFn: () => mobileSettingsApi.updateProfile({ fullName: fullName.trim() }),
    onSuccess: () => invalidate('Profile saved.'),
  });

  const themeMutation = useMutation({
    mutationFn: (theme: ThemePreference) => mobileSettingsApi.updateAppearance(theme),
    onSuccess: () => invalidate('Theme synced.'),
  });

  const langMutation = useMutation({
    mutationFn: (language: LanguageCode) => mobileSettingsApi.updateLocale({ language }),
    onSuccess: () => invalidate('Language synced.'),
  });

  const currencyMutation = useMutation({
    mutationFn: (c: CurrencyCode) => mobileSettingsApi.updateCurrency(c),
    onSuccess: () => invalidate('Display currency synced.'),
  });

  const notifMutation = useMutation({
    mutationFn: () => mobileSettingsApi.updateNotifications({ inAppEnabled, emailEnabled }),
    onSuccess: () => invalidate('Notification preferences saved.'),
  });

  const passwordMutation = useMutation({
    mutationFn: () =>
      mobileSettingsApi.changePassword({ currentPassword, newPassword, confirmNewPassword }),
    onSuccess: () => {
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      invalidate('Password updated.');
    },
  });

  const revokeMutation = useMutation({
    mutationFn: (id: string) => mobileSettingsApi.revokeSession(id),
    onSuccess: () => invalidate('Session revoked.'),
  });

  const logoutAllMutation = useMutation({
    mutationFn: () => mobileSettingsApi.logoutAll(),
    onSuccess: async () => {
      await logout();
    },
  });

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.header}>
          <Button mode="text" onPress={() => router.back()} textColor="#065F46">
            Back
          </Button>
          <Text variant="titleLarge" style={styles.title}>
            Settings &amp; Preferences
          </Text>
        </View>

        {notice && (
          <Card style={styles.noticeCard}>
            <Card.Content>
              <Text variant="bodySmall" style={styles.noticeText}>
                {notice}
              </Text>
            </Card.Content>
          </Card>
        )}

        <Card style={styles.card}>
          <Card.Content>
            <Text variant="titleMedium" style={styles.sectionTitle}>
              Profile
            </Text>
            <TextInput
              label="Full Name"
              value={fullName}
              onChangeText={setFullName}
              mode="outlined"
              style={styles.input}
            />
            <Text variant="bodySmall" style={styles.muted}>
              {user?.email} ({user?.isEmailVerified ? 'Verified' : 'Unverified'})
            </Text>
            <Button
              mode="contained"
              buttonColor="#065F46"
              loading={profileMutation.isPending}
              onPress={() => profileMutation.mutate()}
            >
              Save Profile
            </Button>
          </Card.Content>
        </Card>

        <Card style={styles.card}>
          <Card.Content>
            <Text variant="titleMedium" style={styles.sectionTitle}>
              Appearance
            </Text>
            <View style={styles.chipRow}>
              {THEME_PREFERENCES.map((t) => (
                <Chip
                  key={t}
                  selected={user?.theme === t}
                  onPress={() => themeMutation.mutate(t)}
                >
                  {t.toUpperCase()}
                </Chip>
              ))}
            </View>
          </Card.Content>
        </Card>

        <Card style={styles.card}>
          <Card.Content>
            <Text variant="titleMedium" style={styles.sectionTitle}>
              Language &amp; Currency
            </Text>
            <View style={styles.chipRow}>
              {SUPPORTED_LANGUAGES.map((l) => (
                <Chip
                  key={l}
                  selected={user?.language === l}
                  onPress={() => langMutation.mutate(l)}
                >
                  {l.toUpperCase()}
                </Chip>
              ))}
            </View>
            <View style={styles.chipRow}>
              {(Object.keys(SUPPORTED_CURRENCIES) as CurrencyCode[]).map((c) => (
                <Chip
                  key={c}
                  selected={user?.preferredCurrency === c}
                  onPress={() => currencyMutation.mutate(c)}
                >
                  {c}
                </Chip>
              ))}
            </View>
          </Card.Content>
        </Card>

        <Card style={styles.card}>
          <Card.Content>
            <Text variant="titleMedium" style={styles.sectionTitle}>
              Notifications
            </Text>
            <View style={styles.switchRow}>
              <Text variant="bodyMedium">In-App Alerts</Text>
              <Switch value={inAppEnabled} onValueChange={setInAppEnabled} color="#065F46" />
            </View>
            <View style={styles.switchRow}>
              <Text variant="bodyMedium">Email Alerts</Text>
              <Switch value={emailEnabled} onValueChange={setEmailEnabled} color="#065F46" />
            </View>
            <Button mode="outlined" onPress={() => notifMutation.mutate()} textColor="#065F46">
              Save Notification Preferences
            </Button>
          </Card.Content>
        </Card>

        <Card style={styles.card}>
          <Card.Content>
            <Text variant="titleMedium" style={styles.sectionTitle}>
              Security &amp; Sessions ({sessions.length})
            </Text>
            <TextInput
              label="Current Password"
              value={currentPassword}
              onChangeText={setCurrentPassword}
              secureTextEntry
              mode="outlined"
              style={styles.input}
            />
            <TextInput
              label="New Password"
              value={newPassword}
              onChangeText={setNewPassword}
              secureTextEntry
              mode="outlined"
              style={styles.input}
            />
            <TextInput
              label="Confirm New Password"
              value={confirmNewPassword}
              onChangeText={setConfirmNewPassword}
              secureTextEntry
              mode="outlined"
              style={styles.input}
            />
            <Button
              mode="contained"
              buttonColor="#065F46"
              loading={passwordMutation.isPending}
              onPress={() => passwordMutation.mutate()}
              style={styles.input}
            >
              Change Password
            </Button>
            {sessions.map((s) => (
              <View key={s.id} style={styles.switchRow}>
                <Text variant="bodySmall" style={styles.muted}>
                  {s.deviceInfo || 'Session'} {s.isCurrent ? '(Current)' : ''}
                </Text>
                {!s.isCurrent && (
                  <Button mode="text" compact onPress={() => revokeMutation.mutate(s.id)}>
                    Revoke
                  </Button>
                )}
              </View>
            ))}
            <Button mode="outlined" onPress={() => logoutAllMutation.mutate()} textColor="#B91C1C">
              Logout All Devices
            </Button>
          </Card.Content>
        </Card>

        <Button
          mode="outlined"
          onPress={() => router.push('/data-management')}
          textColor="#065F46"
        >
          Data Export &amp; Backup
        </Button>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F7FAF7' },
  scroll: { padding: 16, gap: 16 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { fontWeight: '700', color: '#0F172A' },
  noticeCard: { backgroundColor: '#ECFDF5' },
  noticeText: { color: '#065F46' },
  card: { backgroundColor: '#FFFFFF' },
  sectionTitle: { fontWeight: '700', marginBottom: 8, color: '#0F172A' },
  muted: { color: '#64748B', marginBottom: 8 },
  input: { marginBottom: 10 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 8 },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
});
