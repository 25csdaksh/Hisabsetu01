import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Button, Card, Chip, Switch, Text, TextInput } from 'react-native-paper';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { mobileNotificationApi } from '@/services/notificationApi';
import { registerForPushNotificationsAsync } from '@/services/pushNotifications';

export default function MobileNotificationsScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<'alerts' | 'reminders' | 'prefs'>('alerts');
  const [remTitle, setRemTitle] = useState('');

  const notifsQuery = useQuery({
    queryKey: ['mobile-notifications'],
    queryFn: () => mobileNotificationApi.list(1, false),
  });

  const remindersQuery = useQuery({
    queryKey: ['mobile-reminders'],
    queryFn: () => mobileNotificationApi.listReminders(),
    enabled: tab === 'reminders',
  });

  const prefsQuery = useQuery({
    queryKey: ['mobile-notif-prefs'],
    queryFn: () => mobileNotificationApi.getPreferences(),
    enabled: tab === 'prefs',
  });

  const createReminder = useMutation({
    mutationFn: () =>
      mobileNotificationApi.createReminder({
        title: remTitle.trim(),
        reminderType: 'personal',
        scheduledAt: new Date(Date.now() + 3600_000).toISOString(),
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata',
        channels: ['in_app', 'push'],
      }),
    onSuccess: async () => {
      setRemTitle('');
      await queryClient.invalidateQueries({ queryKey: ['mobile-reminders'] });
    },
  });

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.header}>
          <Button mode="text" onPress={() => router.back()} textColor="#065F46">
            ← Back
          </Button>
          <Text variant="titleLarge" style={styles.title}>
            Notifications
          </Text>
          <Button
            mode="text"
            compact
            onPress={() =>
              void mobileNotificationApi
                .markAllAsRead()
                .then(() => queryClient.invalidateQueries({ queryKey: ['mobile-notifications'] }))
            }
          >
            Read All
          </Button>
        </View>

        <View style={styles.chipRow}>
          <Chip selected={tab === 'alerts'} onPress={() => setTab('alerts')}>
            Alerts
          </Chip>
          <Chip selected={tab === 'reminders'} onPress={() => setTab('reminders')}>
            Reminders
          </Chip>
          <Chip selected={tab === 'prefs'} onPress={() => setTab('prefs')}>
            Preferences
          </Chip>
        </View>

        {tab === 'alerts' &&
          (notifsQuery.data?.items ?? []).map((n) => (
            <Card
              key={n.id}
              style={styles.card}
              onPress={() =>
                void mobileNotificationApi
                  .markAsRead(n.id)
                  .then(() => queryClient.invalidateQueries({ queryKey: ['mobile-notifications'] }))
              }
            >
              <Card.Content>
                <Text variant="titleSmall" style={!n.isRead ? styles.unreadTitle : undefined}>
                  {n.title}
                </Text>
                <Text variant="bodySmall" style={styles.sub}>
                  {n.message}
                </Text>
              </Card.Content>
            </Card>
          ))}

        {tab === 'reminders' && (
          <View>
            <TextInput
              label="New Reminder (1h from now)"
              mode="outlined"
              value={remTitle}
              onChangeText={setRemTitle}
              style={styles.input}
            />
            <Button
              mode="contained"
              buttonColor="#065F46"
              disabled={!remTitle.trim() || createReminder.isPending}
              onPress={() => createReminder.mutate()}
              style={styles.btn}
            >
              Schedule Reminder
            </Button>
            {(remindersQuery.data?.reminders ?? []).map((r) => (
              <Card key={r.id} style={styles.card}>
                <Card.Content>
                  <Text variant="titleSmall">{r.title}</Text>
                  <Text variant="bodySmall" style={styles.sub}>
                    {new Date(r.scheduledAt).toLocaleString()} • {r.status}
                  </Text>
                </Card.Content>
              </Card>
            ))}
          </View>
        )}

        {tab === 'prefs' && prefsQuery.data?.preferences && (
          <View style={styles.prefs}>
            <Button
              mode="outlined"
              onPress={() => void registerForPushNotificationsAsync()}
              style={styles.btn}
            >
              Enable Device Push Permission
            </Button>
            <View style={styles.prefRow}>
              <Text>Push Notifications</Text>
              <Switch
                value={prefsQuery.data.preferences.pushEnabled}
                onValueChange={(v) =>
                  void mobileNotificationApi
                    .updatePreferences({ pushEnabled: v })
                    .then(() => queryClient.invalidateQueries({ queryKey: ['mobile-notif-prefs'] }))
                }
              />
            </View>
            <View style={styles.prefRow}>
              <Text>Group Alerts</Text>
              <Switch
                value={prefsQuery.data.preferences.groupAlerts}
                onValueChange={(v) =>
                  void mobileNotificationApi
                    .updatePreferences({ groupAlerts: v })
                    .then(() => queryClient.invalidateQueries({ queryKey: ['mobile-notif-prefs'] }))
                }
              />
            </View>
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
  chipRow: { flexDirection: 'row', gap: 8, marginBottom: 14 },
  card: { backgroundColor: '#FFFFFF', marginBottom: 8 },
  unreadTitle: { color: '#065F46', fontWeight: '700' },
  sub: { color: '#6B7280', marginTop: 2 },
  input: { marginBottom: 10, backgroundColor: '#FFFFFF' },
  btn: { marginBottom: 14 },
  prefs: { gap: 12 },
  prefRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 6 },
});
