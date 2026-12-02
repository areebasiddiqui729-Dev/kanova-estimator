import { PricingError, quote as priceQuote, type ExtraLine, type Quote } from '@kanova/pricing';
import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { Icon } from '../components/Icon';
import { SurfaceCard } from '../components/SurfaceCard';
import { Button, Card, Chip, text } from '../components/ui';
import { useReadyBusiness } from '../lib/business';
import { createCustomer, listCustomers, type SavedCustomer } from '../lib/customers';
import { useDraft, type DraftSurface } from '../lib/draft';
import { PaywallError } from '../lib/entitlement';
import { hours, money, moneyRange } from '../lib/format';
import { createQuote } from '../lib/quotes';
import { colors, space } from '../lib/theme';

/** Extras being typed: amount kept as text so a half-typed number doesn't jump around. */
interface ExtraDraft {
  label: string;
  amount: string;
}

const parseAmount = (s: string) => Number(s.replace(/[$,\s]/g, ''));

export default function ReviewQuoteScreen() {
  const { draft, updateDraft, resetDraft } = useDraft();
  const { business, card, catalogue, refreshEntitlement } = useReadyBusiness();
  const [extras, setExtras] = useState<ExtraDraft[]>(() => draft.extras.map((e) => ({ label: e.label, amount: String(e.amount) })));
  const [discountText, setDiscountText] = useState(draft.discount ? String(draft.discount.value) : '');
  const [discountKind, setDiscountKind] = useState<'percent' | 'amount'>(draft.discount?.kind ?? 'percent');
  const [saved, setSaved] = useState<SavedCustomer[]>([]);
  const [saveCustomer, setSaveCustomer] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    listCustomers()
      .then(setSaved)
      .catch(() => setSaved([]));
  }, []);

  // Only finished extras are priced; the rest wait until they have a description and an amount.
  const validExtras: ExtraLine[] = useMemo(
    () =>
      extras
        .filter((e) => e.label.trim() && parseAmount(e.amount) > 0)
        .map((e) => ({ label: e.label.trim(), amount: parseAmount(e.amount) })),
    [extras],
  );
  const discountValue = parseAmount(discountText);
  const discount = discountValue > 0 ? { kind: discountKind, value: discountValue } : undefined;

  // Keep the draft in step, so going back to the photos and returning keeps extras and discount.
  useEffect(() => {
    updateDraft((d) => ({ ...d, extras: validExtras, discount: discount ?? null }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [validExtras, discountValue, discountKind]);

  const priced = useMemo((): { quote: Quote } | { error: string } | null => {
    if (draft.surfaces.length === 0) return null;
    try {
      return { quote: priceQuote({ surfaces: draft.surfaces, extras: validExtras, discount }, card) };
    } catch (e) {
      return { error: e instanceof PricingError ? e.message : 'Could not price this quote' };
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft.surfaces, card, validExtras, discountValue, discountKind]);
  const q = priced && 'quote' in priced ? priced.quote : null;

  function setSurface(index: number, s: DraftSurface) {
    updateDraft((d) => ({ ...d, surfaces: d.surfaces.map((x, i) => (i === index ? s : x)) }));
  }

  function addSurface() {
    const first = catalogue[0];
    if (!first) return;
    const surface: DraftSurface = {
      id: `m${Date.now().toString(36)}`,
      type: first.type,
      areaM2: 1,
      soiling: 'light',
      ...(first.unitName && { unitCount: 1 }),
      ...(first.twoSided && draft.bothSides && { sides: 2 as const }),
    };
    updateDraft((d) => ({ ...d, surfaces: [...d.surfaces, surface] }));
  }

  const customer = draft.customer;
  const setCustomer = (patch: Partial<typeof customer>) =>
    updateDraft((d) => ({ ...d, customer: { ...d.customer, ...patch, id: patch.id !== undefined ? patch.id : d.customer.id } }));

  function pickCustomer(c: SavedCustomer) {
    updateDraft((d) => ({
      ...d,
      customer: { id: c.id, name: c.name, phone: c.phone ?? '', email: c.email ?? '' },
      title: d.title || c.address || '',
    }));
    setSaveCustomer(false);
  }

  async function save() {
    if (!q) return;
    setSaving(true);
    setSaveError(null);
    try {
      const orNull = (s: string) => s.trim() || null;
      let customerId = customer.id;
      if (!customerId && saveCustomer && customer.name.trim()) {
        const created = await createCustomer(business.id, {
          name: customer.name.trim(),
          phone: orNull(customer.phone),
          email: orNull(customer.email),
          address: orNull(draft.title),
          notes: null,
        });
        customerId = created.id;
      }
      const savedQuote = await createQuote({
        businessId: business.id,
        title: draft.title.trim() || customer.name.trim() || 'Untitled job',
        customer: {
          customer_name: orNull(customer.name),
          customer_phone: orNull(customer.phone),
          customer_email: orNull(customer.email),
        },
        customerId,
        surfaces: draft.surfaces,
        quote: q,
      });
      resetDraft();
      void refreshEntitlement();
      router.dismissAll();
      router.push({ pathname: '/quotes/[id]', params: { id: savedQuote.id } });
    } catch (e) {
      setSaving(false);
      // The draft is kept, so the quote can be saved once the subscription is active.
      if (e instanceof PaywallError) {
        void refreshEntitlement();
        router.push('/subscribe');
        return;
      }
      setSaveError(e instanceof Error ? e.message : 'Could not save the quote. Try again.');
    }
  }

  return (
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
      {draft.surfaces.length === 0 && (
        <Text style={text.body}>No surfaces found. Add one manually or go back and try different photos.</Text>
      )}

      {draft.surfaces.map((s, i) => (
        <SurfaceCard
          key={s.id}
          surface={s}
          line={q?.lines.find((l) => l.surfaceId === s.id)}
          onChange={(next) => setSurface(i, next)}
          onRemove={() => updateDraft((d) => ({ ...d, surfaces: d.surfaces.filter((_, j) => j !== i) }))}
        />
      ))}

      <Button title="Add surface" variant="secondary" onPress={addSurface} />

      {draft.notes !== '' && (
        <Card>
          <Text style={text.label}>AI notes</Text>
          <Text style={text.muted}>{draft.notes}</Text>
        </Card>
      )}

      <Card>
        <Text style={text.label}>Extras</Text>
        <Text style={text.muted}>Work the photos can't show, at a fixed price ex GST.</Text>
        {extras.map((e, i) => (
          <View key={i} style={styles.extraRow}>
            <TextInput
              value={e.label}
              onChangeText={(label) => setExtras((xs) => xs.map((x, j) => (j === i ? { ...x, label } : x)))}
              placeholder="e.g. Gutter clean"
              placeholderTextColor={colors.muted}
              style={[styles.input, styles.grow]}
            />
            <TextInput
              value={e.amount}
              onChangeText={(amount) => setExtras((xs) => xs.map((x, j) => (j === i ? { ...x, amount } : x)))}
              placeholder="$"
              placeholderTextColor={colors.muted}
              keyboardType="decimal-pad"
              style={[styles.input, styles.amountInput]}
            />
            <Pressable accessibilityLabel="Remove extra" hitSlop={8} onPress={() => setExtras((xs) => xs.filter((_, j) => j !== i))}>
              <Icon name="close-circle" size={24} color={colors.muted} />
            </Pressable>
          </View>
        ))}
        <Pressable style={styles.addLink} onPress={() => setExtras((xs) => [...xs, { label: '', amount: '' }])} hitSlop={8}>
          <Icon name="add-circle-outline" size={20} color={colors.primary} />
          <Text style={styles.link}>Add extra</Text>
        </Pressable>

        <View style={styles.divider} />
        <Text style={text.label}>Discount</Text>
        <View style={styles.extraRow}>
          <Chip label="%" selected={discountKind === 'percent'} onPress={() => setDiscountKind('percent')} />
          <Chip label="$" selected={discountKind === 'amount'} onPress={() => setDiscountKind('amount')} />
          <TextInput
            value={discountText}
            onChangeText={setDiscountText}
            placeholder={discountKind === 'percent' ? 'e.g. 10' : 'e.g. 25'}
            placeholderTextColor={colors.muted}
            keyboardType="decimal-pad"
            style={[styles.input, styles.grow]}
          />
        </View>
      </Card>

      {priced && 'error' in priced && <Text style={text.error}>{priced.error}</Text>}

      {q && (
        <Card>
          {q.callOutFee > 0 && <Row label="Call-out fee" value={money(q.callOutFee)} />}
          {(q.extras ?? []).map((e, i) => (
            <Row key={i} label={e.label} value={money(e.amount)} />
          ))}
          {q.discount && (
            <Row
              label={`Discount${q.discount.kind === 'percent' ? ` (${q.discount.value}%)` : ''}`}
              value={`−${moneyRange(q.discount.amount)}`}
            />
          )}
          <Row label="Subtotal (ex GST)" value={moneyRange(q.priceExTax)} />
          <Row label="GST" value={moneyRange(q.tax)} />
          <View style={styles.divider} />
          <Row label="Total" value={moneyRange(q.total)} strong />
          {q.minimumChargeApplied && <Text style={text.muted}>Minimum charge applied.</Text>}
          {q.totalHours.expected > 0 && <Text style={text.muted}>Estimated time: {hours(q.totalHours.expected)}</Text>}
          {q.total.low !== q.total.high && (
            <Text style={text.muted}>The customer's quote shows the middle figure. Confirm counts above to narrow the range.</Text>
          )}
        </Card>
      )}

      <Card>
        <Text style={text.label}>Customer</Text>
        {saved.length > 0 && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips} keyboardShouldPersistTaps="handled">
            {saved.map((c) => (
              <Chip key={c.id} label={c.name} selected={customer.id === c.id} onPress={() => pickCustomer(c)} />
            ))}
          </ScrollView>
        )}
        <Field value={customer.name} onChange={(name) => setCustomer({ name, id: null })} placeholder="Name" />
        <Field value={customer.phone} onChange={(phone) => setCustomer({ phone })} placeholder="Mobile" keyboard="phone-pad" />
        <Field value={customer.email} onChange={(email) => setCustomer({ email })} placeholder="Email" keyboard="email-address" />
        <Field
          value={draft.title}
          onChange={(title) => updateDraft((d) => ({ ...d, title }))}
          placeholder="Job address or description"
        />
        {!customer.id && customer.name.trim() !== '' && (
          <View style={styles.extraRow}>
            <Text style={[text.body, styles.grow]}>Save to my customers</Text>
            <Switch value={saveCustomer} onValueChange={setSaveCustomer} trackColor={{ true: colors.primary }} />
          </View>
        )}
      </Card>

      {saveError && <Text style={text.error}>{saveError}</Text>}
      <Button title="Save quote" onPress={save} disabled={!q} loading={saving} />
    </ScrollView>
  );
}

function Field({
  value,
  onChange,
  placeholder,
  keyboard = 'default',
}: {
  value: string;
  onChange: (s: string) => void;
  placeholder: string;
  keyboard?: 'default' | 'phone-pad' | 'email-address';
}) {
  return (
    <TextInput
      value={value}
      onChangeText={onChange}
      placeholder={placeholder}
      placeholderTextColor={colors.muted}
      keyboardType={keyboard}
      autoCapitalize={keyboard === 'email-address' ? 'none' : 'sentences'}
      style={styles.input}
    />
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <View style={styles.row}>
      <Text style={[strong ? text.title : text.body, styles.rowLabel]}>{label}</Text>
      <Text style={[strong ? text.title : text.body, styles.value]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { padding: space.lg, gap: space.lg },
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: space.md },
  rowLabel: { flexShrink: 1 },
  value: { flexShrink: 1, textAlign: 'right' },
  grow: { flex: 1 },
  divider: { height: 1, backgroundColor: colors.border, marginVertical: space.xs },
  chips: { gap: space.sm },
  extraRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  amountInput: { width: 90, textAlign: 'right' },
  addLink: { flexDirection: 'row', alignItems: 'center', gap: space.sm, alignSelf: 'flex-start' },
  link: { color: colors.primary, fontSize: 15, fontWeight: '600' },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    paddingHorizontal: space.md,
    paddingVertical: space.md,
    fontSize: 16,
    color: colors.text,
  },
});
