import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { StatusBadge } from '../../components/StatusBadge';
import { Button, Card, text } from '../../components/ui';
import { checkSurface } from '../../lib/accuracy';
import { useReadyBusiness } from '../../lib/business';
import { draftFromQuote, useDraft, type DraftSurface } from '../../lib/draft';
import { hours, money, typeName } from '../../lib/format';
import { shareQuotePdf } from '../../lib/quotePdf';
import {
  createInvoice,
  deleteQuote,
  getQuote,
  saveSurfaces,
  setJobDone,
  setQuoteStatus,
  type QuoteRow,
  type QuoteStatus,
} from '../../lib/quotes';
import { colors, space } from '../../lib/theme';
import { confirmDestructive } from '../../lib/confirm';

const fmtDate = (iso: string) => new Date(iso).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' });
const parseNum = (s: string) => Number(s.replace(',', '.'));

export default function QuoteDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { business, card } = useReadyBusiness();
  const { replaceDraft } = useDraft();
  const [row, setRow] = useState<QuoteRow | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<'send' | 'invoice' | 'send-invoice' | 'done' | 'measure' | null>(null);

  // Job time inputs.
  const [jobHours, setJobHours] = useState('');
  const [jobMinutes, setJobMinutes] = useState('');
  const [editingJob, setEditingJob] = useState(false);
  // Measured values, by surface id, as typed.
  const [measured, setMeasured] = useState<Record<string, string>>({});
  const [measureSaved, setMeasureSaved] = useState(false);

  useEffect(() => {
    getQuote(id)
      .then((r) => {
        setRow(r);
        setMeasured(
          Object.fromEntries(
            r.surfaces.map((s) => [s.id, String(s.measured?.unitCount ?? s.measured?.areaM2 ?? '')]),
          ),
        );
      })
      .catch(() => setError("Couldn't load this quote."));
  }, [id]);

  /** Runs an action with a busy state; null means it failed and the error is shown. */
  async function run<T>(what: typeof busy, fn: () => Promise<T>, failure: string): Promise<{ value: T } | null> {
    setBusy(what);
    setError(null);
    try {
      return { value: await fn() };
    } catch (e) {
      setError(`${failure}${e instanceof Error ? ` ${e.message}` : ''}`);
      return null;
    } finally {
      setBusy(null);
    }
  }

  async function send() {
    if (!row) return;
    await run(
      'send',
      async () => {
        await shareQuotePdf(business, row);
        if (row.status === 'draft') await changeStatus('sent');
      },
      "Couldn't create or share the PDF.",
    );
  }

  async function changeStatus(status: QuoteStatus) {
    if (!row) return;
    try {
      await setQuoteStatus(row.id, status);
      setRow({ ...row, status });
    } catch {
      setError("Couldn't update the status.");
    }
  }

  async function invoice() {
    if (!row) return;
    const res = await run('invoice', () => createInvoice(row.id), "Couldn't create the invoice.");
    if (res) setRow({ ...row, invoice_number: res.value, invoiced_at: row.invoiced_at ?? new Date().toISOString() });
  }

  async function sendInvoice() {
    if (!row) return;
    await run('send-invoice', () => shareQuotePdf(business, row, 'invoice'), "Couldn't create or share the invoice.");
  }

  async function saveJob(clear = false) {
    if (!row) return;
    const total = clear ? null : (parseNum(jobHours || '0') || 0) + (parseNum(jobMinutes || '0') || 0) / 60;
    if (total !== null && !(total > 0)) {
      setError('Enter how long the job took.');
      return;
    }
    const rounded = total === null ? null : Math.round(total * 100) / 100;
    const res = await run('done', () => setJobDone(row.id, rounded), "Couldn't save the job time.");
    if (res) {
      setRow({ ...row, actual_hours: rounded, completed_at: res.value.completed_at });
      setEditingJob(false);
    }
  }

  async function saveMeasurements() {
    if (!row) return;
    const surfaces: DraftSurface[] = row.surfaces.map((s) => {
      const n = parseNum(measured[s.id] ?? '');
      const { measured: _old, ...rest } = s;
      if (!(n > 0)) return rest;
      return { ...rest, measured: s.ai?.unitCount !== undefined || s.unitCount !== undefined ? { unitCount: Math.round(n) } : { areaM2: n } };
    });
    const ok = await run('measure', () => saveSurfaces(row.id, surfaces), "Couldn't save the measurements.");
    if (ok) {
      setRow({ ...row, surfaces });
      setMeasureSaved(true);
    }
  }

  function duplicate() {
    if (!row) return;
    replaceDraft(draftFromQuote(row));
    router.push('/review');
  }

  function confirmDelete() {
    if (!row) return;
    confirmDestructive('Delete quote?', `No. ${row.quote_number} — ${row.title}`, 'Delete', () =>
      deleteQuote(row.id)
        .then(() => router.back())
        .catch(() => setError("Couldn't delete the quote.")),
    );
  }

  if (!row) {
    return (
      <View style={styles.centered}>
        {error ? <Text style={text.error}>{error}</Text> : <ActivityIndicator color={colors.primary} />}
      </View>
    );
  }

  const q = row.quote;
  const estimated = q.totalHours.expected;
  const timeDiff = row.actual_hours && estimated > 0 ? Math.round(((row.actual_hours - estimated) / estimated) * 100) : null;

  return (
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
      <Card>
        <View style={styles.row}>
          <Text style={[text.title, styles.grow]}>{row.title}</Text>
          <StatusBadge status={row.status} />
        </View>
        <Text style={text.muted}>
          No. {row.quote_number} · {fmtDate(row.created_at)}
          {row.invoice_number ? ` · Invoice No. ${row.invoice_number}` : ''}
          {row.completed_at ? ' · Job done' : ''}
        </Text>
        {[row.customer_name, row.customer_phone, row.customer_email].filter(Boolean).map((c) => (
          <Text key={c} style={text.body}>
            {c}
          </Text>
        ))}
        {row.customer_id && (
          <Text
            style={styles.link}
            onPress={() => router.push({ pathname: '/customers/[id]', params: { id: row.customer_id! } })}
          >
            View customer
          </Text>
        )}
      </Card>

      <Card>
        {q.lines.map((l) => {
          const surface = row.surfaces.find((s) => s.id === l.surfaceId);
          const amount = l.pricing === 'hourly' ? l.labourCost.expected + l.consumablesCost.expected : l.fixedPrice.expected;
          const qty =
            l.pricing === 'per_unit' && surface?.unitCount
              ? `${surface.unitCount} ${l.unit}s${surface.sides === 2 ? ' × 2 sides' : ''}`
              : `${Math.round(l.quantity.expected * 10) / 10} m²`;
          return (
            <View key={l.surfaceId} style={styles.row}>
              <Text style={[text.body, styles.grow]}>
                {typeName(l.type)} · {qty}
              </Text>
              <Text style={text.body}>{money(amount)}</Text>
            </View>
          );
        })}
        {q.callOutFee > 0 && <Line label="Call-out fee" value={money(q.callOutFee)} />}
        {(q.extras ?? []).map((e, i) => (
          <Line key={i} label={e.label} value={money(e.amount)} />
        ))}
        {q.discount && (
          <Line
            label={`Discount${q.discount.kind === 'percent' ? ` (${q.discount.value}%)` : ''}`}
            value={`−${money(q.discount.amount.expected)}`}
          />
        )}
        <View style={styles.divider} />
        <Line label="GST" value={money(q.tax.expected)} />
        <View style={styles.row}>
          <Text style={[text.title, styles.grow]}>Total</Text>
          <Text style={text.title}>{money(q.total.expected)}</Text>
        </View>
        {estimated > 0 && <Text style={text.muted}>Estimated time: {hours(estimated)}</Text>}
      </Card>

      {error && <Text style={text.error}>{error}</Text>}

      <Button title="Send quote (PDF)" onPress={send} loading={busy === 'send'} />
      <View style={styles.row}>
        <Button
          title="Accepted"
          variant="secondary"
          onPress={() => changeStatus('accepted')}
          disabled={row.status === 'accepted'}
          style={styles.grow}
        />
        <Button
          title="Declined"
          variant="secondary"
          onPress={() => changeStatus('declined')}
          disabled={row.status === 'declined'}
          style={styles.grow}
        />
      </View>

      {row.status === 'accepted' && (
        <Card>
          <Text style={text.label}>Invoice</Text>
          {row.invoice_number ? (
            <>
              <Text style={text.body}>
                Invoice No. {row.invoice_number}
                {row.invoiced_at ? ` · issued ${fmtDate(row.invoiced_at)}` : ''}
              </Text>
              <Button title="Send invoice (PDF)" onPress={sendInvoice} loading={busy === 'send-invoice'} />
            </>
          ) : (
            <>
              <Text style={text.muted}>Turn this accepted quote into a numbered tax invoice with the same lines and total.</Text>
              <Button title="Create invoice" variant="secondary" onPress={invoice} loading={busy === 'invoice'} />
            </>
          )}
        </Card>
      )}

      <Card>
        <Text style={text.label}>Job done</Text>
        {row.completed_at && !editingJob ? (
          <>
            <Text style={text.body}>
              Done {fmtDate(row.completed_at)} · took {hours(row.actual_hours ?? 0)}
            </Text>
            {estimated > 0 && (
              <Text style={text.muted}>
                Estimated {hours(estimated)}
                {timeDiff !== null && ` · ${timeDiff === 0 ? 'spot on' : `${Math.abs(timeDiff)}% ${timeDiff > 0 ? 'longer' : 'quicker'}`}`}
              </Text>
            )}
            <View style={styles.row}>
              <Button title="Edit time" variant="secondary" onPress={() => setEditingJob(true)} style={styles.grow} />
              <Button title="Not done" variant="secondary" onPress={() => saveJob(true)} style={styles.grow} />
            </View>
          </>
        ) : (
          <>
            <Text style={text.muted}>
              How long did the job really take? Comparing this with the estimate tunes your time figures in Settings.
            </Text>
            <View style={styles.row}>
              <TextInput
                value={jobHours}
                onChangeText={setJobHours}
                placeholder="Hours"
                placeholderTextColor={colors.muted}
                keyboardType="number-pad"
                style={[styles.input, styles.grow]}
              />
              <TextInput
                value={jobMinutes}
                onChangeText={setJobMinutes}
                placeholder="Minutes"
                placeholderTextColor={colors.muted}
                keyboardType="number-pad"
                style={[styles.input, styles.grow]}
              />
            </View>
            <Button title="Mark job done" onPress={() => saveJob()} loading={busy === 'done'} />
          </>
        )}
      </Card>

      {row.surfaces.some((s) => s.ai) && (
        <Card>
          <Text style={text.label}>Accuracy check</Text>
          <Text style={text.muted}>Measured or counted it on site? Enter the real figure to see how close the estimate was.</Text>
          {row.surfaces.map((s) => {
            if (!s.ai) return null;
            const perUnit = s.ai.unitCount !== undefined || s.unitCount !== undefined;
            const service = card.services[s.type];
            const unit = service?.pricing === 'per_unit' ? service.unitName : 'unit';
            const aiText = perUnit
              ? `AI: ${s.ai.unitCount ?? '?'} ${unit}s${s.ai.unitRange && s.ai.unitRange[0] !== s.ai.unitRange[1] ? ` (${s.ai.unitRange[0]}–${s.ai.unitRange[1]})` : ''}`
              : `AI: ${s.ai.areaM2} m² (${s.ai.areaRangeM2[0]}–${s.ai.areaRangeM2[1]})`;
            const check = checkSurface(s);
            return (
              <View key={s.id} style={styles.measure}>
                <View style={styles.grow}>
                  <Text style={text.body}>{typeName(s.type)}</Text>
                  <Text style={text.muted}>{aiText}</Text>
                  {check && (
                    <Text style={[styles.check, { color: check.withinRange ? '#2E8B57' : '#B26B00' }]}>
                      {check.errorPct === 0 ? 'Exact' : `${check.errorPct > 0 ? '+' : ''}${check.errorPct}%`} ·{' '}
                      {check.withinRange ? 'inside the AI range' : 'outside the AI range'}
                    </Text>
                  )}
                </View>
                <TextInput
                  value={measured[s.id] ?? ''}
                  onChangeText={(v) => {
                    setMeasured((m) => ({ ...m, [s.id]: v }));
                    setMeasureSaved(false);
                  }}
                  placeholder={perUnit ? 'Count' : 'm²'}
                  placeholderTextColor={colors.muted}
                  keyboardType="decimal-pad"
                  style={[styles.input, styles.measureInput]}
                />
              </View>
            );
          })}
          <Button title={measureSaved ? 'Saved ✓' : 'Save measurements'} variant="secondary" onPress={saveMeasurements} loading={busy === 'measure'} />
        </Card>
      )}

      <Button title="Duplicate as new quote" variant="secondary" onPress={duplicate} />
      <Button title="Delete quote" variant="danger" onPress={confirmDelete} />
    </ScrollView>
  );
}

function Line({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.row}>
      <Text style={[text.body, styles.grow]}>{label}</Text>
      <Text style={text.body}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { padding: space.lg, gap: space.lg },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xl },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  grow: { flex: 1 },
  divider: { height: 1, backgroundColor: colors.border, marginVertical: space.xs },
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
  measure: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.xs },
  measureInput: { width: 90, textAlign: 'right' },
  check: { fontSize: 13, fontWeight: '600' },
});
