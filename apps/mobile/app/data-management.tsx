import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Button, Card, Chip, Text } from 'react-native-paper';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import type { ExportFormat } from '@hisabsetu/constants';
import { mobileDataManagementApi } from '@/services/dataManagementApi';

export default function MobileDataManagementScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [format, setFormat] = useState<ExportFormat>('csv');
  const [notice, setNotice] = useState<string | null>(null);

  const exportsQuery = useQuery({
    queryKey: ['mobile-exports'],
    queryFn: () => mobileDataManagementApi.listExports(),
  });

  const backupsQuery = useQuery({
    queryKey: ['mobile-backups'],
    queryFn: () => mobileDataManagementApi.listBackups(),
  });

  const exportMutation = useMutation({
    mutationFn: () => mobileDataManagementApi.createExport({ exportType: 'all', format }),
    onSuccess: () => {
      setNotice(`Export (${format.toUpperCase()}) queued.`);
      void queryClient.invalidateQueries({ queryKey: ['mobile-exports'] });
    },
  });

  const backupMutation = useMutation({
    mutationFn: () => mobileDataManagementApi.createBackup(),
    onSuccess: () => {
      setNotice('Account backup created and verified.');
      void queryClient.invalidateQueries({ queryKey: ['mobile-backups'] });
    },
  });

  const verifyMutation = useMutation({
    mutationFn: (id: string) => mobileDataManagementApi.verifyBackup(id),
    onSuccess: (res) => {
      setNotice(res.valid ? 'Backup SHA-256 checksum valid.' : 'Backup integrity check failed.');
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
            Data &amp; Backup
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
              Export Financial Data
            </Text>
            <View style={styles.chipRow}>
              {(['csv', 'json', 'zip'] as ExportFormat[]).map((f) => (
                <Chip
                  key={f}
                  selected={format === f}
                  onPress={() => setFormat(f)}
                  style={styles.chip}
                >
                  {f.toUpperCase()}
                </Chip>
              ))}
            </View>
            <Button
              mode="contained"
              buttonColor="#065F46"
              loading={exportMutation.isPending}
              onPress={() => exportMutation.mutate()}
              style={styles.actionBtn}
            >
              Generate {format.toUpperCase()} Export
            </Button>
            {(exportsQuery.data?.items ?? []).slice(0, 5).map((job) => (
              <Text key={job.id} variant="bodySmall" style={styles.itemLine}>
                • {job.exportType.toUpperCase()} ({job.format.toUpperCase()}) — {job.status}
              </Text>
            ))}
          </Card.Content>
        </Card>

        <Card style={styles.card}>
          <Card.Content>
            <Text variant="titleMedium" style={styles.sectionTitle}>
              Account Backups
            </Text>
            <Text variant="bodySmall" style={styles.muted}>
              Personal encrypted snapshots (separate from MongoDB Atlas infrastructure backups).
            </Text>
            <Button
              mode="contained"
              buttonColor="#065F46"
              loading={backupMutation.isPending}
              onPress={() => backupMutation.mutate()}
              style={styles.actionBtn}
            >
              Create Full Backup
            </Button>
            {(backupsQuery.data?.items ?? []).slice(0, 5).map((b) => (
              <View key={b.id} style={styles.backupRow}>
                <Text variant="bodySmall" style={styles.itemLine}>
                  {b.fileName ?? 'Backup'} ({b.encryptionVersion})
                </Text>
                <Button mode="text" compact onPress={() => verifyMutation.mutate(b.id)}>
                  Verify
                </Button>
              </View>
            ))}
          </Card.Content>
        </Card>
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
  chipRow: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  chip: { backgroundColor: '#ECFDF5' },
  actionBtn: { marginBottom: 12 },
  itemLine: { color: '#334155', marginTop: 4 },
  backupRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
});
