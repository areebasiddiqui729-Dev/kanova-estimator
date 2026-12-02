import type { RateCard, ServiceRate } from '@kanova/pricing';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { router, useFocusEffect } from 'expo-router';
import * as Updates from 'expo-updates';
import { useCallback, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { Icon } from '../../components/Icon';
import { Button, Card, text } from '../../components/ui';
import { applyTimeCalibration, timeCalibration, type TimeCalibration } from '../../lib/accuracy';
import { useReadyBusiness, type BusinessDetails } from '../../lib/business';
import { hours, typeName } from '../../lib/format';
import { listQuotes } from '../../lib/quotes';
import { openLink, PRIVACY_URL, SHOW_LEGAL_LINKS, SUPPORT_EMAIL, TERMS_URL } from '../../lib/links';
import { supabase } from '../../lib/supabase';
import { colors, space } from '../../lib/theme';
import { confirmDestructive } from '../../lib/confirm';

/** The editable price of a service, whichever pricing method it uses. */
function priceOf(s: ServiceRate, card: RateCard): number {
  if (s.pricing === 'per_unit') return s.pricePerUnit;
  if (s.pricing === 'per_m2') return s.pricePerM2;
  return card.labourRatePerHour;
}

function priceUnit(s: ServiceRate): string {
  if (s.pricing === 'per_unit') return `per ${s.unitName}, per side`;
  if (s.pricing === 'per_m2') return 'per m²';
  return 'per hour (shared labour rate)';
}

const parseAmount = (s: string): number | null => {
  const n = Number(s.replace(/[$,\s]/g, '') || '0');
  return Number.isFinite(n) && n >= 0 ? n : null;
};

export default function SettingsScreen() {
  const { business, card, entitlement, saveDetails, saveCard, saveLogo } = useReadyBusiness();
  const [logoBusy, setLogoBusy] = useState(false);
  const [calibration, setCalibration] = useState<TimeCalibration | null>(null);
  const [calibrated, setCalibrated] = useState(false);

  useFocusEffect(
    useCallback(() => {
      listQuotes()
        .then((q) => setCalibration(timeCalibration(q, card.timeCalibratedAt)))
        .catch(() => setCalibration(null));
    }, [card.timeCalibratedAt]),
  );

  async function pickLogo() {
    setError(null);
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: 'images', quality: 1 });
    if (result.canceled) return;
    const asset = result.assets[0]!;
    setLogoBusy(true);
    try {
      // Small enough to store with the business and embed in every PDF.
      const context = ImageManipulator.manipulate(asset.uri);
      if (asset.width > 400) context.resize({ width: 400, height: null });
      const image = await context.renderAsync();
      const saved = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.85, base64: true });
      if (!saved.base64) throw new Error('Could not read the image.');
      await saveLogo(`data:image/jpeg;base64,${saved.base64}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save the logo.');
    } finally {
      setLogoBusy(false);
    }
  }

  async function applyCalibration() {
    if (!calibration) return;
    try {
      await saveCard(applyTimeCalibration(card, calibration.ratio));
      setCalibrated(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not update your time figures.');
    }
  }

  const [details, setDetails] = useState({
    name: business.name,
    abn: business.abn ?? '',
    phone: business.phone ?? '',
    email: business.email ?? '',
    address: business.address ?? '',
    validDays: String(business.quote_valid_days),
  });
  const [callOut, setCallOut] = useState(String(card.callOutFee));
  const [minimum, setMinimum] = useState(String(card.minimumCharge));
  const [surcharges, setSurcharges] = useState(card.applyMultipliersToFixedPrices);
  const [prices, setPrices] = useState<Record<string, string>>(() =>
    Object.fromEntries(Object.entries(card.services).map(([type, s]) => [type, String(priceOf(s, card))])),
  );
  const [rules, setRules] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      Object.entries(card.services).flatMap(([type, s]) => (s.pricing === 'per_unit' ? [[type, s.countingRule ?? '']] : [])),
    ),
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const setDetail = (key: keyof typeof details) => (value: string) => setDetails((d) => ({ ...d, [key]: value }));

  function confirmDeleteAccount() {
    confirmDestructive(
      'Delete your account?',
      `This permanently deletes your login, ${business.name}, all quotes and your price list. It can't be undone.`,
      'Delete everything',
      async () => {
        const { error: e } = await supabase.functions.invoke('delete-account', { method: 'POST' });
        if (e) {
          setError("Couldn't delete your account. Check your connection and try again.");
          return;
        }
        await supabase.auth.signOut();
      },
    );
  }

  async function save() {
    setError(null);
    const callOutFee = parseAmount(callOut);
    const minimumCharge = parseAmount(minimum);
    const validDays = Math.round(Number(details.validDays));
    if (!details.name.trim()) return setError('Business name is required.');
    if (callOutFee === null || minimumCharge === null) return setError('Charges must be amounts of 0 or more.');
    if (!(validDays >= 1 && validDays <= 365)) return setError('Quote validity must be 1–365 days.');

    const services: RateCard['services'] = {};
    let labourRatePerHour = card.labourRatePerHour;
    for (const [type, s] of Object.entries(card.services)) {
      const price = parseAmount(prices[type] ?? '');
      if (price === null || price === 0) return setError(`Enter a price above 0 for ${typeName(type)}.`);
      if (s.pricing === 'per_unit') {
        const rule = rules[type]?.trim();
        services[type] = { ...s, pricePerUnit: price, ...(rule ? { countingRule: rule } : { countingRule: undefined }) };
      } else if (s.pricing === 'per_m2') {
        services[type] = { ...s, pricePerM2: price };
      } else {
        services[type] = s;
        labourRatePerHour = price;
      }
    }

    const orNull = (v: string) => v.trim() || null;
    const nextDetails: BusinessDetails = {
      name: details.name.trim(),
      abn: orNull(details.abn),
      phone: orNull(details.phone),
      email: orNull(details.email),
      address: orNull(details.address),
      quote_valid_days: validDays,
    };

    setSaving(true);
    setSaved(false);
    try {
      await saveDetails(nextDetails);
      await saveCard({
        ...card,
        callOutFee,
        minimumCharge,
        labourRatePerHour,
        services,
        applyMultipliersToFixedPrices: surcharges,
      });
      setSaved(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save settings.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
      <Card>
        <Text style={text.label}>Business (shown on quotes)</Text>
        <Input label="Business name" value={details.name} onChange={setDetail('name')} />
        <Input label="ABN" value={details.abn} onChange={setDetail('abn')} keyboard="number-pad" />
        <Input label="Phone" value={details.phone} onChange={setDetail('phone')} keyboard="phone-pad" />
        <Input label="Email" value={details.email} onChange={setDetail('email')} keyboard="email-address" />
        <Input label="Address / service area" value={details.address} onChange={setDetail('address')} />
        <Input label="Quotes valid for (days)" value={details.validDays} onChange={setDetail('validDays')} keyboard="number-pad" />
      </Card>

      <Card>
        <Text style={text.label}>Logo (printed on quotes and invoices)</Text>
        <View style={styles.logoRow}>
          {business.logo ? (
            <Image source={{ uri: business.logo }} style={styles.logo} resizeMode="contain" />
          ) : (
            <View style={[styles.logo, styles.logoEmpty]}>
              <Icon name="image-outline" size={28} color={colors.muted} />
            </View>
          )}
          <View style={styles.grow}>
            <Button title={business.logo ? 'Change logo' : 'Add logo'} variant="secondary" onPress={pickLogo} loading={logoBusy} />
          </View>
        </View>
        {business.logo && (
          <Text style={styles.removeLink} onPress={() => void saveLogo(null).catch(() => setError('Could not remove the logo.'))}>
            Remove logo
          </Text>
        )}
      </Card>

      <Pressable accessibilityRole="button" onPress={() => router.push('/customers')}>
        <Card style={styles.navRow}>
          <Icon name="people-outline" size={22} color={colors.primary} />
          <Text style={[text.body, styles.grow]}>Customers</Text>
          <Icon name="chevron-forward" size={18} color={colors.muted} />
        </Card>
      </Pressable>

      <Card>
        <Text style={text.label}>Charges (ex GST)</Text>
        <Input label="Call-out fee ($, added to every job)" value={callOut} onChange={setCallOut} keyboard="decimal-pad" />
        <Input label="Minimum charge ($, 0 for none)" value={minimum} onChange={setMinimum} keyboard="decimal-pad" />
        <View style={styles.switchRow}>
          <Text style={[text.body, styles.grow]}>Charge more for dirty or hard-to-reach surfaces</Text>
          <Switch value={surcharges} onValueChange={setSurcharges} trackColor={{ true: colors.primary }} />
        </View>
        <Text style={text.muted}>
          {`Heavy dirt ×${card.soilingMultipliers.heavy}, moderate ×${card.soilingMultipliers.moderate}; ladder ×${card.heightMultipliers.ladder}, high access ×${card.heightMultipliers.high_access}; restricted ×${card.accessMultipliers.restricted}, difficult ×${card.accessMultipliers.difficult}. ${surcharges ? 'Applied to your per-panel and per-m² prices.' : 'Off: these change only the time estimate.'}`}
        </Text>
      </Card>

      <Card>
        <Text style={text.label}>Price list (ex GST)</Text>
        {Object.entries(card.services).map(([type, s]) => (
          <View key={type} style={styles.service}>
            <Input
              label={`${typeName(type)} — $ ${priceUnit(s)}`}
              value={prices[type] ?? ''}
              onChange={(v) => setPrices((p) => ({ ...p, [type]: v }))}
              keyboard="decimal-pad"
            />
            {s.pricing === 'per_unit' && (
              <Input
                label={`How you count a ${s.unitName}`}
                value={rules[type] ?? ''}
                onChange={(v) => setRules((r) => ({ ...r, [type]: v }))}
                multiline
              />
            )}
          </View>
        ))}
      </Card>

      <Card>
        <Text style={text.label}>Time calibration</Text>
        {calibration ? (
          <>
            <Text style={text.body}>
              {calibration.jobs} finished job{calibration.jobs === 1 ? '' : 's'}: estimated {hours(calibration.estimatedHours)}, took{' '}
              {hours(calibration.actualHours)}.
            </Text>
            <Text style={text.muted}>
              {Math.abs(calibration.ratio - 1) < 0.05
                ? 'Your time estimates are within 5% of real job times. Nothing to change.'
                : `Your jobs take ${Math.round(Math.abs(calibration.ratio - 1) * 100)}% ${calibration.ratio > 1 ? 'longer' : 'less time'} than estimated. Apply this to your time figures so future quotes show realistic job times${calibration.jobs < 3 ? ' (best after 3 or more jobs)' : ''}.`}
            </Text>
            {Math.abs(calibration.ratio - 1) >= 0.05 && (
              <Button
                title={calibrated ? 'Applied ✓' : 'Apply to my time figures'}
                variant="secondary"
                onPress={applyCalibration}
                disabled={calibrated}
              />
            )}
          </>
        ) : (
          <Text style={text.muted}>
            Mark jobs as done with the time they really took (on each quote). Once you have some, this compares them with the estimates
            and offers to tune your time figures.
          </Text>
        )}
      </Card>

      {entitlement && (
        <Card>
          <Text style={text.label}>Plan</Text>
          <Text style={text.body}>
            {entitlement.subscribed
              ? `Subscribed${entitlement.expires_at ? ` until ${new Date(entitlement.expires_at).toLocaleDateString('en-AU')}` : ''}`
              : `Free trial — ${Math.max(0, entitlement.quote_limit - entitlement.quotes_used)} of ${entitlement.quote_limit} quotes left`}
          </Text>
          {!entitlement.subscribed && (
            <Button title="Subscribe" variant="secondary" onPress={() => router.push('/subscribe')} />
          )}
        </Card>
      )}

      {error && <Text style={text.error}>{error}</Text>}
      {saved && !error && <Text style={styles.saved}>✓ Saved</Text>}
      <Button title="Save changes" onPress={save} loading={saving} />
      <Button title="Sign out" variant="secondary" onPress={() => void supabase.auth.signOut()} />
      <Button title="Delete account" variant="danger" onPress={confirmDeleteAccount} />
      {SHOW_LEGAL_LINKS && (
        <View style={styles.legal}>
          <Text style={styles.legalLink} onPress={() => openLink(PRIVACY_URL)}>
            Privacy Policy
          </Text>
          <Text style={styles.legalLink} onPress={() => openLink(TERMS_URL)}>
            Terms of Use
          </Text>
          <Text style={styles.legalLink} onPress={() => openLink(`mailto:${SUPPORT_EMAIL}`)}>
            Contact support
          </Text>
        </View>
      )}
      <Text style={[text.muted, styles.version]}>
        Version {Updates.runtimeVersion ?? 'dev'} · {Updates.isEmbeddedLaunch || !Updates.updateId ? 'original build' : `update ${Updates.updateId.slice(0, 8)}`}
      </Text>
    </ScrollView>
  );
}

function Input({
  label,
  value,
  onChange,
  keyboard = 'default',
  multiline,
}: {
  label: string;
  value: string;
  onChange: (s: string) => void;
  keyboard?: 'default' | 'number-pad' | 'decimal-pad' | 'phone-pad' | 'email-address';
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
  version: { textAlign: 'center' },
  logoRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  logo: { width: 96, height: 64, borderRadius: 8, backgroundColor: colors.background },
  logoEmpty: { alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.border, borderStyle: 'dashed' },
  removeLink: { color: colors.danger, fontSize: 14 },
  navRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  grow: { flex: 1 },
  legal: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', columnGap: space.lg, rowGap: space.sm },
  legalLink: { color: colors.primary, fontSize: 14, fontWeight: '600' },
  content: { padding: space.lg, gap: space.lg },
  field: { gap: space.xs },
  service: { gap: space.sm, paddingBottom: space.sm, borderBottomWidth: 1, borderBottomColor: colors.border },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    fontSize: 16,
    color: colors.text,
  },
  multiline: { minHeight: 64, textAlignVertical: 'top' },
  saved: { color: '#1D6B3A', fontSize: 15, fontWeight: '600', textAlign: 'center' },
});
