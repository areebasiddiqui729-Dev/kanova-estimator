import { router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Icon } from '../../components/Icon';
import { Button, Card, text } from '../../components/ui';
import { useReadyBusiness } from '../../lib/business';
import { createCustomer, listCustomers, type SavedCustomer } from '../../lib/customers';
import { colors, space } from '../../lib/theme';

export default function CustomersScreen() {
  const { business } = useReadyBusiness();
  const [customers, setCustomers] = useState<SavedCustomer[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setCustomers(await listCustomers());
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't load your customers.");
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const shown = useMemo(() => {
    const s = search.trim().toLowerCase();
    return (customers ?? []).filter((c) => !s || [c.name, c.phone, c.email, c.address].filter(Boolean).join(' ').toLowerCase().includes(s));
  }, [customers, search]);

  async function add() {
    if (!name.trim()) return;
    setBusy(true);
    try {
      const c = await createCustomer(business.id, { name: name.trim(), phone: phone.trim() || null, email: null, address: null, notes: null });
      setName('');
      setPhone('');
      setAdding(false);
      router.push({ pathname: '/customers/[id]', params: { id: c.id } });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save the customer.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <FlatList
      data={shown}
      keyExtractor={(c) => c.id}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      ListHeaderComponent={
        <View style={styles.header}>
          <View style={styles.search}>
            <Icon name="search" size={18} color={colors.muted} />
            <TextInput
              value={search}
              onChangeText={setSearch}
              placeholder="Search customers"
              placeholderTextColor={colors.muted}
              style={styles.searchInput}
            />
          </View>
          {adding ? (
            <Card>
              <Text style={text.label}>New customer</Text>
              <TextInput value={name} onChangeText={setName} placeholder="Name" placeholderTextColor={colors.muted} style={styles.input} />
              <TextInput
                value={phone}
                onChangeText={setPhone}
                placeholder="Mobile (optional)"
                placeholderTextColor={colors.muted}
                keyboardType="phone-pad"
                style={styles.input}
              />
              <View style={styles.row}>
                <Button title="Cancel" variant="secondary" onPress={() => setAdding(false)} style={styles.grow} />
                <Button title="Save" onPress={add} loading={busy} disabled={!name.trim()} style={styles.grow} />
              </View>
            </Card>
          ) : (
            <Button title="Add customer" variant="secondary" onPress={() => setAdding(true)} />
          )}
          {error && <Text style={text.error}>{error}</Text>}
        </View>
      }
      ListEmptyComponent={
        customers ? (
          <Text style={text.muted}>
            {customers.length === 0 ? 'No saved customers yet. Add one here, or tick "Save to my customers" on a new quote.' : 'No customers match.'}
          </Text>
        ) : undefined
      }
      renderItem={({ item }) => (
        <Pressable accessibilityRole="button" onPress={() => router.push({ pathname: '/customers/[id]', params: { id: item.id } })}>
          <Card style={styles.card}>
            <View style={styles.avatar}>
              <Text style={styles.avatarText}>{item.name.trim().charAt(0).toUpperCase()}</Text>
            </View>
            <View style={styles.grow}>
              <Text style={text.body}>{item.name}</Text>
              <Text style={text.muted} numberOfLines={1}>
                {[item.phone, item.email, item.address].filter(Boolean).join(' · ') || 'No contact details'}
              </Text>
            </View>
            <Icon name="chevron-forward" size={18} color={colors.muted} />
          </Card>
        </Pressable>
      )}
    />
  );
}

const styles = StyleSheet.create({
  content: { padding: space.lg, gap: space.md },
  header: { gap: space.md },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    paddingHorizontal: space.md,
  },
  searchInput: { flex: 1, paddingVertical: space.md, fontSize: 16, color: colors.text },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    paddingHorizontal: space.md,
    paddingVertical: space.md,
    fontSize: 16,
    color: colors.text,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  grow: { flex: 1 },
  card: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  avatar: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.chip, alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontSize: 16, fontWeight: '700', color: colors.primary },
});
