import { router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { FlatList, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Icon } from '../../components/Icon';
import { StatusBadge } from '../../components/StatusBadge';
import { Card, Chip, text } from '../../components/ui';
import { money } from '../../lib/format';
import { listQuotes, type QuoteRow, type QuoteStatus } from '../../lib/quotes';
import { colors, space } from '../../lib/theme';

type Filter = 'all' | QuoteStatus | 'done' | 'invoiced';

const FILTERS: { key: Filter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'draft', label: 'Draft' },
  { key: 'sent', label: 'Sent' },
  { key: 'accepted', label: 'Accepted' },
  { key: 'declined', label: 'Declined' },
  { key: 'done', label: 'Job done' },
  { key: 'invoiced', label: 'Invoiced' },
];

function matches(q: QuoteRow, filter: Filter, search: string): boolean {
  if (filter === 'done' && !q.completed_at) return false;
  if (filter === 'invoiced' && !q.invoice_number) return false;
  if (filter !== 'all' && filter !== 'done' && filter !== 'invoiced' && q.status !== filter) return false;
  if (!search) return true;
  const haystack = [q.title, q.customer_name, q.customer_phone, q.customer_email, `no. ${q.quote_number}`, String(q.quote_number)]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
  return haystack.includes(search);
}

export default function QuotesScreen() {
  const [quotes, setQuotes] = useState<QuoteRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [filter, setFilter] = useState<Filter>('all');
  const [search, setSearch] = useState('');

  const load = useCallback(async () => {
    try {
      setQuotes(await listQuotes());
      setError(null);
    } catch {
      setError("Couldn't load quotes. Pull down to retry.");
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  async function refresh() {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }

  const shown = useMemo(
    () => (quotes ?? []).filter((q) => matches(q, filter, search.trim().toLowerCase())),
    [quotes, filter, search],
  );
  const shownTotal = shown.reduce((s, q) => s + q.total, 0);

  return (
    <FlatList
      data={shown}
      keyExtractor={(q) => q.id}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} colors={[colors.primary]} />}
      ListHeaderComponent={
        <View style={styles.header}>
          <View style={styles.search}>
            <Icon name="search" size={18} color={colors.muted} />
            <TextInput
              value={search}
              onChangeText={setSearch}
              placeholder="Search customer, job or quote number"
              placeholderTextColor={colors.muted}
              style={styles.searchInput}
              autoCorrect={false}
            />
            {search !== '' && (
              <Pressable accessibilityLabel="Clear search" hitSlop={8} onPress={() => setSearch('')}>
                <Icon name="close-circle" size={18} color={colors.muted} />
              </Pressable>
            )}
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
            {FILTERS.map((f) => (
              <Chip key={f.key} label={f.label} selected={filter === f.key} onPress={() => setFilter(f.key)} />
            ))}
          </ScrollView>
          {quotes && (
            <Text style={text.muted}>
              {shown.length} quote{shown.length === 1 ? '' : 's'} · {money(shownTotal)}
            </Text>
          )}
          {error && <Text style={text.error}>{error}</Text>}
        </View>
      }
      ListEmptyComponent={
        quotes ? <Text style={text.muted}>{quotes.length === 0 ? 'No quotes yet.' : 'No quotes match.'}</Text> : undefined
      }
      renderItem={({ item }) => (
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push({ pathname: '/quotes/[id]', params: { id: item.id } })}
        >
          <Card>
            <View style={styles.row}>
              <Text style={[text.title, styles.grow]} numberOfLines={1}>
                {item.title}
              </Text>
              <Text style={text.title}>{money(item.total)}</Text>
            </View>
            <View style={styles.row}>
              <Text style={[text.muted, styles.grow]} numberOfLines={1}>
                No. {item.quote_number} · {new Date(item.created_at).toLocaleDateString('en-AU')}
                {item.customer_name ? ` · ${item.customer_name}` : ''}
              </Text>
              <StatusBadge status={item.status} />
            </View>
            {(item.completed_at || item.invoice_number) && (
              <Text style={styles.flags}>
                {[item.completed_at && 'Job done', item.invoice_number && `Invoice No. ${item.invoice_number}`].filter(Boolean).join(' · ')}
              </Text>
            )}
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
  chips: { gap: space.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  grow: { flex: 1 },
  flags: { fontSize: 12, fontWeight: '600', color: colors.primary },
});
