import { useState } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';
import { Button, Card, Chip, HelperText, Modal, Portal, Text, TextInput } from 'react-native-paper';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { formatCurrency } from '@hisabsetu/calculations';
import {
  GROUP_CATEGORIES,
  GROUP_CATEGORY_LABELS,
  type GroupCategory,
} from '@hisabsetu/constants';
import { mobileGroupApi } from '@/services/groupApi';

export default function MobileGroupsScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState('');
  const [category, setCategory] = useState<GroupCategory>('friends');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const groupsQuery = useQuery({
    queryKey: ['mobile-groups'],
    queryFn: () => mobileGroupApi.listGroups(),
  });

  const createMutation = useMutation({
    mutationFn: () => {
      if (!name.trim()) throw new Error('Group name is required');
      return mobileGroupApi.createGroup({
        name: name.trim(),
        category,
        currency: 'INR',
      });
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['mobile-groups'] });
      setShowCreate(false);
      setName('');
    },
    onError: (err) => setErrorMsg(err instanceof Error ? err.message : 'Failed to create group'),
  });

  const groups = groupsQuery.data?.groups ?? [];

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <Text variant="headlineSmall" style={styles.title}>
          Groups
        </Text>
        <Button
          mode="contained"
          compact
          buttonColor="#065F46"
          onPress={() => {
            setErrorMsg(null);
            setShowCreate(true);
          }}
        >
          + New Group
        </Button>
      </View>

      <FlatList
        data={groups}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.list}
        renderItem={({ item }) => {
          const net = item.myNetBalanceMinor ?? 0;
          return (
            <Card
              style={styles.card}
              onPress={() => router.push({ pathname: '/groups/[groupId]', params: { groupId: item.id } })}
            >
              <Card.Content>
                <View style={styles.row}>
                  <Chip compact>{GROUP_CATEGORY_LABELS[item.category]}</Chip>
                  <Text variant="bodySmall" style={styles.sub}>
                    {item.memberCount} members
                  </Text>
                </View>
                <Text variant="titleMedium" style={styles.groupName}>
                  {item.name}
                </Text>
                <Text variant="bodyMedium" style={styles.balance}>
                  {net > 0
                    ? `You receive ${formatCurrency(net, item.currency)}`
                    : net < 0
                      ? `You owe ${formatCurrency(-net, item.currency)}`
                      : 'Settled up'}
                </Text>
              </Card.Content>
            </Card>
          );
        }}
        ListEmptyComponent={
          <Text style={styles.empty}>No groups yet. Tap + New Group to split expenses.</Text>
        }
      />

      <Portal>
        <Modal
          visible={showCreate}
          onDismiss={() => setShowCreate(false)}
          contentContainerStyle={styles.modal}
        >
          <Text variant="titleLarge" style={styles.modalTitle}>
            Create Group
          </Text>
          {errorMsg && <HelperText type="error">{errorMsg}</HelperText>}
          <TextInput
            label="Group Name"
            mode="outlined"
            value={name}
            onChangeText={setName}
            style={styles.input}
          />
          <View style={styles.chipWrap}>
            {GROUP_CATEGORIES.map((c) => (
              <Chip key={c} selected={category === c} onPress={() => setCategory(c)}>
                {GROUP_CATEGORY_LABELS[c]}
              </Chip>
            ))}
          </View>
          <Button
            mode="contained"
            buttonColor="#065F46"
            loading={createMutation.isPending}
            onPress={() => createMutation.mutate()}
          >
            Create Group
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
  list: { paddingHorizontal: 16, paddingBottom: 24 },
  card: { backgroundColor: '#FFFFFF', marginBottom: 12 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  sub: { color: '#6B7280' },
  groupName: { marginTop: 8, fontWeight: '700', color: '#111827' },
  balance: { color: '#065F46', fontWeight: '600', marginTop: 4 },
  empty: { textAlign: 'center', color: '#6B7280', marginTop: 40 },
  modal: { backgroundColor: '#FFFFFF', margin: 20, padding: 20, borderRadius: 16 },
  modalTitle: { fontWeight: '700', marginBottom: 12 },
  input: { marginBottom: 12, backgroundColor: '#FFFFFF' },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 14 },
});
