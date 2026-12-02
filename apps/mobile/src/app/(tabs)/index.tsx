import { router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon, type IconName } from '../../components/Icon';
import { StatusBadge } from '../../components/StatusBadge';
import { Button, Card, text } from '../../components/ui';
import { accuracySummary, timeCalibration } from '../../lib/accuracy';
import { useReadyBusiness } from '../../lib/business';
import {
  change,
  FOLLOW_UP_DAYS,
  monthlyFigures,
  needsAttention,
  pipeline,
  STATUS_ORDER,
  topServices,
} from '../../lib/dashboard';
import { freeQuotesLeft, trialUsedUp } from '../../lib/entitlement';
import { money, typeName } from '../../lib/format';
import { listQuotes, type QuoteRow, type QuoteStatus } from '../../lib/quotes';
import { colors, space } from '../../lib/theme';

const STATUS_COLOR: Record<QuoteStatus, string> = {
  draft: '#9AA8B5',
  sent: colors.primary,
  accepted: '#2E8B57',
  declined: '#C0504D',
};
const STATUS_LABEL: Record<QuoteStatus, string> = { draft: 'Draft', sent: 'Sent', accepted: 'Accepted', declined: 'Declined' };

/** Whole dollars: "$1,250". */
const dollars = (n: number) => money(n).replace(/\.\d\d$/, '');
/** Compact, for chart labels: "$950", "$1.2k". */
const compact = (n: number) => (n >= 1000 ? `$${(Math.round(n / 100) / 10).toString()}k` : dollars(n));
/** Short month without the trailing full stop some locales add: "Jun", not "Jun." */
const monthName = (d: Date) => d.toLocaleDateString('en-AU', { month: 'short' }).replace('.', '');
const shortDate = (iso: string) => {
  const d = new Date(iso);
  return `${d.getDate()} ${monthName(d)}`;
};

function greeting(): string {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? '') + (parts[1]?.[0] ?? '')).toUpperCase() || '?';
}

export default function HomeScreen() {
  const insets = useSafeAreaInsets();
  const { business, entitlement, refreshEntitlement } = useReadyBusiness();
  const [quotes, setQuotes] = useState<QuoteRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      const [q] = await Promise.all([listQuotes(), refreshEntitlement()]);
      setQuotes(q);
      setError(null);
    } catch {
      setError("Couldn't load your quotes. Pull down to retry.");
    }
  }, [refreshEntitlement]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const data = useMemo(() => {
    if (!quotes) return null;
    const months = monthlyFigures(quotes, 6);
    const thisMonth = months.at(-1)!;
    const lastMonth = months.at(-2)!;
    const status = pipeline(quotes);
    return {
      months,
      thisMonth,
      lastMonth,
      status,
      attention: needsAttention(quotes),
      services: topServices(quotes, 4),
      awaiting: status.sent,
      accuracy: accuracySummary(quotes),
      time: timeCalibration(quotes),
    };
  }, [quotes]);

  const recent = quotes?.slice(0, 5) ?? [];
  const locked = entitlement !== null && trialUsedUp(entitlement);
  const today = new Date().toLocaleDateString('en-AU', { weekday: 'long', day: 'numeric', month: 'long' });
  const startQuote = () => router.push(locked ? '/subscribe' : '/new');

  return (
    <ScrollView
      contentContainerStyle={[styles.content, { paddingTop: insets.top + space.lg }]}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={async () => {
            setRefreshing(true);
            await load();
            setRefreshing(false);
          }}
          colors={[colors.primary]}
        />
      }
    >
      {/* Header */}
      <View style={styles.header}>
        <View style={styles.grow}>
          <Text style={text.muted}>
            {greeting()} · {today}
          </Text>
          <Text style={styles.business} numberOfLines={1}>
            {business.name}
          </Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Settings"
          onPress={() => router.push('/settings')}
          style={({ pressed }) => [styles.avatar, pressed && styles.pressed]}
        >
          <Text style={styles.avatarText}>{initials(business.name)}</Text>
        </Pressable>
      </View>

      {/* Headline */}
      <View style={styles.hero}>
        <View style={styles.heroTop}>
          <Text style={styles.heroLabel}>Quoted this month</Text>
          {data && <Delta value={change(data.thisMonth.quoted, data.lastMonth.quoted)} onDark />}
        </View>
        <Text style={styles.heroValue}>{data ? dollars(data.thisMonth.quoted) : '–'}</Text>
        <View style={styles.heroStats}>
          <HeroStat label="Quotes" value={data ? String(data.thisMonth.count) : '–'} />
          <View style={styles.heroDivider} />
          <HeroStat label="Won" value={data ? dollars(data.thisMonth.won) : '–'} />
          <View style={styles.heroDivider} />
          <HeroStat label="Win rate" value={data?.thisMonth.winRate != null ? `${data.thisMonth.winRate}%` : '–'} />
        </View>
      </View>

      {/* Quick actions */}
      <View style={styles.actions}>
        <Action icon="camera" label="New quote" primary onPress={startQuote} />
        <Action icon="document-text-outline" label="All quotes" onPress={() => router.push('/quotes')} />
        <Action icon="people-outline" label="Customers" onPress={() => router.push('/customers')} />
        <Action icon="pricetags-outline" label="Price list" onPress={() => router.push('/settings')} />
      </View>

      {entitlement && !entitlement.subscribed && (
        <Card style={locked ? styles.trialLocked : styles.trial}>
          <View style={styles.row}>
            <Icon name={locked ? 'lock-closed' : 'gift-outline'} color={colors.primary} />
            <Text style={[text.body, styles.grow]}>
              {locked
                ? "You've used your free quotes"
                : `Free trial · ${freeQuotesLeft(entitlement)} of ${entitlement.quote_limit} quotes left`}
            </Text>
          </View>
          <Button
            title={locked ? 'Subscribe to keep quoting' : 'See plans'}
            variant={locked ? 'primary' : 'secondary'}
            onPress={() => router.push('/subscribe')}
          />
        </Card>
      )}

      {error && <Text style={text.error}>{error}</Text>}

      {/* Key figures */}
      <SectionTitle title="Key figures" />
      <View style={styles.grid}>
        <Kpi
          icon="document-text-outline"
          label="Quotes this month"
          value={data ? String(data.thisMonth.count) : '–'}
          delta={data ? change(data.thisMonth.count, data.lastMonth.count) : null}
        />
        <Kpi
          icon="calculator-outline"
          label="Average quote"
          value={data && data.thisMonth.count ? dollars(data.thisMonth.quoted / data.thisMonth.count) : '–'}
          note="this month"
        />
        <Kpi
          icon="trophy-outline"
          label="Won this month"
          value={data ? dollars(data.thisMonth.won) : '–'}
          note={data ? `${data.thisMonth.wonCount} accepted` : undefined}
        />
        <Kpi
          icon="hourglass-outline"
          label="Awaiting reply"
          value={data ? dollars(data.awaiting.value) : '–'}
          note={data ? `${data.awaiting.count} sent` : undefined}
        />
      </View>

      {/* Six-month trend */}
      <SectionTitle title="Last 6 months" />
      <Card>
        {data && <MonthChart months={data.months} />}
        <View style={styles.legend}>
          <LegendDot color={colors.chip} border label="Quoted" />
          <LegendDot color={colors.primary} label="Won" />
        </View>
      </Card>

      {/* Pipeline */}
      <SectionTitle title="Pipeline" action={quotes?.length ? `${quotes.length} quotes` : undefined} />
      <Card>
        {data && quotes && quotes.length > 0 ? (
          <>
            <View style={styles.stack}>
              {STATUS_ORDER.filter((s) => data.status[s].count > 0).map((s) => (
                <View key={s} style={{ flex: data.status[s].count, backgroundColor: STATUS_COLOR[s] }} />
              ))}
            </View>
            {STATUS_ORDER.map((s) => (
              <View key={s} style={styles.pipelineRow}>
                <View style={[styles.dot, { backgroundColor: STATUS_COLOR[s] }]} />
                <Text style={[text.body, styles.grow]}>{STATUS_LABEL[s]}</Text>
                <Text style={styles.pipelineCount}>{data.status[s].count}</Text>
                <Text style={styles.pipelineValue}>{dollars(data.status[s].value)}</Text>
              </View>
            ))}
          </>
        ) : (
          <Text style={text.muted}>Your quotes will show here by status once you save one.</Text>
        )}
      </Card>

      {/* Accuracy */}
      <SectionTitle title="Estimate accuracy" />
      <Card>
        {data?.accuracy || data?.time ? (
          <>
            {data.accuracy && (
              <View style={styles.accuracyRow}>
                <AccuracyFigure value={`${data.accuracy.medianErrorPct}%`} label="median size error" />
                <AccuracyFigure value={`${data.accuracy.withinRangePct}%`} label="inside the AI range" />
                <AccuracyFigure value={String(data.accuracy.checked)} label="surfaces checked" />
              </View>
            )}
            {data.time && (
              <Text style={text.muted}>
                {data.time.jobs} job{data.time.jobs === 1 ? '' : 's'} done: took {Math.round(Math.abs(data.time.ratio - 1) * 100)}%{' '}
                {data.time.ratio >= 1 ? 'longer' : 'less time'} than estimated.
              </Text>
            )}
          </>
        ) : (
          <Text style={text.muted}>
            Measure a surface on site and enter it on the quote (Accuracy check), or mark a job done with its real time, to see how close
            the estimates are.
          </Text>
        )}
      </Card>

      {/* Needs attention */}
      <SectionTitle title="Needs attention" />
      <Card style={styles.list}>
        {data && data.attention.length > 0 ? (
          data.attention.slice(0, 4).map((item, i) => (
            <Pressable
              key={item.quote.id}
              accessibilityRole="button"
              onPress={() => router.push({ pathname: '/quotes/[id]', params: { id: item.quote.id } })}
              style={({ pressed }) => [styles.listRow, i > 0 && styles.divider, pressed && styles.pressedRow]}
            >
              <View style={styles.attentionIcon}>
                <Icon name={item.quote.status === 'draft' ? 'create-outline' : 'time-outline'} size={18} color="#B26B00" />
              </View>
              <View style={styles.grow}>
                <Text style={text.body} numberOfLines={1}>
                  {item.quote.title}
                </Text>
                <Text style={text.muted}>{item.reason}</Text>
              </View>
              <Text style={styles.amount}>{dollars(item.quote.total)}</Text>
            </Pressable>
          ))
        ) : (
          <View style={styles.listRow}>
            <Icon name="checkmark-circle" size={20} color="#2E8B57" />
            <Text style={[text.muted, styles.grow]}>
              All caught up. Drafts and quotes with no reply after {FOLLOW_UP_DAYS} days will show here.
            </Text>
          </View>
        )}
      </Card>

      {/* Services */}
      {data && data.services.length > 0 && (
        <>
          <SectionTitle title="Most quoted services" />
          <Card>
            {data.services.map((s) => (
              <View key={s.type} style={styles.serviceRow}>
                <View style={styles.serviceHead}>
                  <Text style={[text.body, styles.grow]}>{typeName(s.type)}</Text>
                  <Text style={text.muted}>
                    {s.count} surface{s.count === 1 ? '' : 's'}
                  </Text>
                </View>
                <View style={styles.track}>
                  <View style={[styles.fill, { width: `${(s.count / data.services[0]!.count) * 100}%` }]} />
                </View>
              </View>
            ))}
          </Card>
        </>
      )}

      {/* Recent */}
      <SectionTitle title="Recent quotes" action={recent.length > 0 ? 'See all' : undefined} onAction={() => router.push('/quotes')} />
      {quotes && recent.length === 0 && (
        <Card>
          <Text style={text.body}>No quotes yet.</Text>
          <Text style={text.muted}>Tap New quote above and photograph your first job.</Text>
        </Card>
      )}
      {recent.length > 0 && (
        <Card style={styles.list}>
          {recent.map((q, i) => (
            <Pressable
              key={q.id}
              accessibilityRole="button"
              onPress={() => router.push({ pathname: '/quotes/[id]', params: { id: q.id } })}
              style={({ pressed }) => [styles.listRow, i > 0 && styles.divider, pressed && styles.pressedRow]}
            >
              <View style={styles.grow}>
                <Text style={text.body} numberOfLines={1}>
                  {q.title}
                </Text>
                <Text style={text.muted} numberOfLines={1}>
                  No. {q.quote_number} · {shortDate(q.created_at)}
                  {q.customer_name ? ` · ${q.customer_name}` : ''}
                </Text>
              </View>
              <View style={styles.quoteRight}>
                <Text style={styles.amount}>{money(q.total)}</Text>
                <StatusBadge status={q.status} />
              </View>
            </Pressable>
          ))}
        </Card>
      )}
    </ScrollView>
  );
}

function SectionTitle({ title, action, onAction }: { title: string; action?: string; onAction?: () => void }) {
  return (
    <View style={styles.sectionHeader}>
      <Text style={text.label}>{title}</Text>
      {action &&
        (onAction ? (
          <Pressable onPress={onAction} hitSlop={8}>
            <Text style={styles.link}>{action}</Text>
          </Pressable>
        ) : (
          <Text style={text.muted}>{action}</Text>
        ))}
    </View>
  );
}

function Delta({ value, onDark }: { value: number | null; onDark?: boolean }) {
  if (value === null) return null;
  const up = value >= 0;
  const color = onDark ? colors.primaryText : up ? '#2E8B57' : '#C0504D';
  return (
    <View style={[styles.delta, onDark ? styles.deltaDark : { backgroundColor: up ? '#E3F2E8' : '#F8E5E4' }]}>
      <Icon name={up ? 'arrow-up' : 'arrow-down'} size={12} color={color} />
      <Text style={[styles.deltaText, { color }]}>{Math.abs(value)}% vs last month</Text>
    </View>
  );
}

function HeroStat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.heroStat}>
      <Text style={styles.heroStatValue} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Text>
      <Text style={styles.heroStatLabel}>{label}</Text>
    </View>
  );
}

function Action({ icon, label, onPress, primary }: { icon: IconName; label: string; onPress: () => void; primary?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.action, primary && styles.actionPrimary, pressed && styles.pressed]}
    >
      <Icon name={icon} size={22} color={primary ? colors.primaryText : colors.primary} />
      <Text style={[styles.actionText, primary && styles.actionTextPrimary]}>{label}</Text>
    </Pressable>
  );
}

function Kpi({ icon, label, value, delta, note }: { icon: IconName; label: string; value: string; delta?: number | null; note?: string }) {
  return (
    <View style={styles.kpi}>
      <View style={styles.kpiIcon}>
        <Icon name={icon} size={18} color={colors.primary} />
      </View>
      <Text style={styles.kpiValue} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Text>
      <Text style={text.muted} numberOfLines={1}>
        {label}
      </Text>
      {delta !== undefined && delta !== null ? <Delta value={delta} /> : note ? <Text style={styles.kpiNote}>{note}</Text> : null}
    </View>
  );
}

const CHART_HEIGHT = 120;

function MonthChart({ months }: { months: ReturnType<typeof monthlyFigures> }) {
  const max = Math.max(...months.map((m) => m.quoted), 1);
  const empty = months.every((m) => m.quoted === 0);
  return (
    <View>
      {empty && <Text style={text.muted}>No quotes in the last six months yet.</Text>}
      <View style={styles.chart}>
        {months.map((m, i) => {
          const current = i === months.length - 1;
          return (
            <View key={m.start.toISOString()} style={styles.barCol}>
              <Text style={styles.barValue} numberOfLines={1}>
                {m.quoted > 0 ? compact(m.quoted) : ''}
              </Text>
              <View style={[styles.bar, { height: Math.max(4, (m.quoted / max) * CHART_HEIGHT) }, current && styles.barCurrent]}>
                <View style={[styles.barWon, { height: m.quoted > 0 ? `${(m.won / m.quoted) * 100}%` : 0 }]} />
              </View>
              <Text style={[styles.barLabel, current && styles.barLabelCurrent]}>{monthName(m.start)}</Text>
            </View>
          );
        })}
      </View>
    </View>
  );
}

function AccuracyFigure({ value, label }: { value: string; label: string }) {
  return (
    <View style={styles.accuracyFigure}>
      <Text style={styles.kpiValue}>{value}</Text>
      <Text style={styles.kpiNote}>{label}</Text>
    </View>
  );
}

function LegendDot({ color, label, border }: { color: string; label: string; border?: boolean }) {
  return (
    <View style={styles.legendItem}>
      <View style={[styles.legendSwatch, { backgroundColor: color }, border && styles.legendBorder]} />
      <Text style={text.muted}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { padding: space.lg, gap: space.lg, paddingBottom: space.xl * 2 },
  grow: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  pressed: { opacity: 0.85 },

  header: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  business: { fontSize: 24, fontWeight: '700', color: colors.text },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.chip,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { fontSize: 16, fontWeight: '700', color: colors.primary },

  hero: { backgroundColor: colors.primary, borderRadius: 16, padding: space.lg, gap: space.sm },
  heroTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm },
  heroLabel: { fontSize: 14, color: '#D5E9F3', fontWeight: '600' },
  heroValue: { fontSize: 34, fontWeight: '800', color: colors.primaryText },
  heroStats: { flexDirection: 'row', alignItems: 'center', marginTop: space.sm },
  heroStat: { flex: 1, alignItems: 'center', gap: 2 },
  heroStatValue: { fontSize: 17, fontWeight: '700', color: colors.primaryText },
  heroStatLabel: { fontSize: 12, color: '#D5E9F3' },
  heroDivider: { width: 1, height: 28, backgroundColor: 'rgba(255,255,255,0.25)' },

  actions: { flexDirection: 'row', gap: space.md },
  action: {
    flex: 1,
    alignItems: 'center',
    gap: space.xs,
    paddingVertical: space.md,
    borderRadius: 12,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
  },
  actionPrimary: { backgroundColor: colors.primary, borderColor: colors.primary },
  actionText: { fontSize: 13, fontWeight: '600', color: colors.primary },
  actionTextPrimary: { color: colors.primaryText },

  trial: { backgroundColor: colors.chip, borderColor: colors.chip },
  trialLocked: { borderColor: colors.primary },

  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: -space.sm },
  link: { color: colors.primary, fontSize: 14, fontWeight: '600' },

  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
  kpi: {
    flexBasis: '47%',
    flexGrow: 1,
    backgroundColor: colors.card,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    padding: space.md,
    gap: space.xs,
  },
  kpiIcon: {
    width: 32,
    height: 32,
    borderRadius: 8,
    backgroundColor: colors.chip,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: space.xs,
  },
  kpiValue: { fontSize: 22, fontWeight: '700', color: colors.text },
  kpiNote: { fontSize: 12, color: colors.muted },

  delta: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 2, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 8 },
  deltaDark: { backgroundColor: 'rgba(255,255,255,0.18)' },
  deltaText: { fontSize: 11, fontWeight: '600' },

  chart: { flexDirection: 'row', alignItems: 'flex-end', gap: space.sm, height: CHART_HEIGHT + 44, marginTop: space.sm },
  barCol: { flex: 1, alignItems: 'center', justifyContent: 'flex-end', gap: 4 },
  bar: { width: '70%', backgroundColor: colors.chip, borderRadius: 6, overflow: 'hidden', justifyContent: 'flex-end' },
  barCurrent: { borderWidth: 1, borderColor: colors.primary },
  barWon: { backgroundColor: colors.primary, width: '100%' },
  barValue: { fontSize: 10, color: colors.muted },
  barLabel: { fontSize: 12, color: colors.muted },
  barLabelCurrent: { color: colors.text, fontWeight: '700' },
  legend: { flexDirection: 'row', gap: space.lg, marginTop: space.sm },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  legendSwatch: { width: 12, height: 12, borderRadius: 3 },
  legendBorder: { borderWidth: 1, borderColor: colors.border },

  stack: { flexDirection: 'row', height: 12, borderRadius: 6, overflow: 'hidden', backgroundColor: colors.border, marginBottom: space.xs },
  pipelineRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: 2 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  pipelineCount: { width: 32, textAlign: 'right', fontSize: 15, fontWeight: '600', color: colors.text },
  pipelineValue: { width: 90, textAlign: 'right', fontSize: 15, color: colors.muted },

  list: { padding: 0, gap: 0 },
  listRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg },
  pressedRow: { backgroundColor: colors.background },
  divider: { borderTopWidth: 1, borderTopColor: colors.border },
  attentionIcon: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#FFF1DC',
    alignItems: 'center',
    justifyContent: 'center',
  },
  quoteRight: { alignItems: 'flex-end', gap: space.xs },
  amount: { fontSize: 16, fontWeight: '600', color: colors.text },

  accuracyRow: { flexDirection: 'row', gap: space.md },
  accuracyFigure: { flex: 1, gap: 2 },
  serviceRow: { gap: space.xs, paddingVertical: 2 },
  serviceHead: { flexDirection: 'row', alignItems: 'center' },
  track: { height: 8, borderRadius: 4, backgroundColor: colors.chip, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 4, backgroundColor: colors.primary },
});
