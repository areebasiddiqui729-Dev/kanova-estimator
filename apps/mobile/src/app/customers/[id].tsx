import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { StatusBadge } from '../../components/StatusBadge';
import { Button, Card, text } from '../../components/ui';
import { deleteCustomer, getCustomer, updateCustomer, type SavedCustomer } from '../../lib/customers';
import { money } from '../../lib/format';
import { listCustomerQuotes, type QuoteRow } from '../../lib/quotes';
import { colors, space } from '../../lib/theme';
import { confirmDestructive } from '../../lib/confirm';

type Form = { name: string; phone: string; email: string; address: string; notes: string };

const toForm = (c: SavedCustomer): Form => ({
  name: c.name,
  phone: c.phone ?? '',
  email: c.email ?? '',
  address: c.address ?? '',
  notes: c.notes ?? '',
});

export default function CustomerScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [form, setForm] = useState<Form | null>(null);
  const [quotes, setQuotes] = useState<QuoteRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  useFocusEffect(
    useCallback(() => {
      Promise.all([getCustomer(id), listCustomerQuotes(id)])
        .then(([c, q]) => {
          setForm(toForm(c));
          setQuotes(q);
        })
        .catch((e) => setError(e instanceof Error ? e.message : "Couldn't load this customer."));
    }, [id]),
  );

  if (!form) {
    return (
      <View style={styles.centered}>
        {error ? <Text style={text.error}>{error}</Text> : <ActivityIndicator color={colors.primary} />}
      </View>
    );
  }

  const set = (key: keyof Form) => (value: string) => {
    setForm((f) => (f ? { ...f, [key]: value } : f));
    setSaved(false);
  };

  async function save() {
    if (!form || !form.name.trim()) {
      setError('Name is required.');
      return;
    }
    setSaving(true);
    setError(null);
    const orNull = (s: string) => s.trim() || null;
    try {
      await updateCustomer(id, {
        name: form.name.trim(),
        phone: orNull(form.phone),
        email: orNull(form.email),
        address: orNull(form.address),
        notes: orNull(form.notes),
      });
      setSaved(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save the customer.");
    } finally {
      setSaving(false);
    }
  }

  function confirmDelete() {
    confirmDestructive('Delete customer?', `${form?.name}. Their quotes are kept.`, 'Delete', () =>
      deleteCustomer(id)
        .then(() => router.back())
        .catch(() => setError("Couldn't delete the customer.")),
    );
  }

  const won = quotes.filter((q) => q.status === 'accepted').reduce((s, q) => s + q.total, 0);

  return (
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
      <Card>
        <Text style={text.label}>Details</Text>
        <Field label="Name" value={form.name} onChange={set('name')} />
        <Field label="Mobile" value={form.phone} onChange={set('phone')} keyboard="phone-pad" />
        <Field label="Email" value={form.email} onChange={set('email')} keyboard="email-address" />
        <Field label="Address" value={form.address} onChange={set('address')} />
        <Field label="Notes" value={form.notes} onChange={set('notes')} multiline />
        {error && <Text style={text.error}>{error}</Text>}
        <Button title={saved ? 'Saved ✓' : 'Save changes'} onPress={save} loading={saving} />
      </Card>

      <Card style={styles.list}>
        <View style={styles.listHeader}>
          <Text style={text.label}>Quotes</Text>
          <Text style={text.muted}>
            {quotes.length} · {money(won)} won
          </Text>
        </View>
        {quotes.length === 0 && <Text style={[text.muted, styles.pad]}>No quotes for this customer yet.</Text>}
        {quotes.map((q) => (
          <Pressable
            key={q.id}
            accessibilityRole="button"
            onPress={() => router.push({ pathname: '/quotes/[id]', params: { id: q.id } })}
            style={({ pressed }) => [styles.quoteRow, pressed && styles.pressed]}
          >
            <View style={styles.grow}>
              <Text style={text.body} numberOfLines={1}>
                {q.title}
              </Text>
              <Text style={text.muted}>
                No. {q.quote_number} · {new Date(q.created_at).toLocaleDateString('en-AU')}
              </Text>
            </View>
            <View style={styles.right}>
              <Text style={text.body}>{money(q.total)}</Text>
              <StatusBadge status={q.status} />
            </View>
          </Pressable>
        ))}
      </Card>

      <Button title="Delete customer" variant="danger" onPress={confirmDelete} />
    </ScrollView>
  );
}

function Field({
  label,
  value,
  onChange,
  keyboard = 'default',
  multiline,
}: {
  label: string;
  value: string;
  onChange: (s: string) => void;
  keyboard?: 'default' | 'phone-pad' | 'email-address';
  multiline?: boolean;
}) {
  return (
    <View style={styles.field}>
      <Text style={text.muted}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChange}
        keyboardType={keyboard}
        autoCapitalize={keyboard === 'email-address' ? 'none' : 'sentences'}
        multiline={multiline}
        style={[styles.input, multiline && styles.multiline]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  content: { padding: space.lg, gap: space.lg },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xl },
  field: { gap: space.xs },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    paddingHorizontal: space.md,
    paddingVertical: space.md,
    fontSize: 16,
    color: colors.text,
  },
  multiline: { minHeight: 64, textAlignVertical: 'top' },
  list: { padding: 0, gap: 0 },
  listHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: space.lg, paddingBottom: space.sm },
  pad: { paddingHorizontal: space.lg, paddingBottom: space.lg },
  quoteRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg, borderTopWidth: 1, borderTopColor: colors.border },
  pressed: { backgroundColor: colors.background },
  grow: { flex: 1 },
  right: { alignItems: 'flex-end', gap: space.xs },
});
