import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Button, Card, text } from '../components/ui';
import { useReadyBusiness } from '../lib/business';
import { requestActivation } from '../lib/entitlement';
import { colors, space } from '../lib/theme';

const BENEFITS = [
  'Unlimited quotes from photos',
  'Panel counting and area estimates with confidence ranges',
  'Professional PDF quotes sent by SMS, WhatsApp or email',
  'Your own prices, counting rules and call-out fee',
  'Quotes saved securely in Australia',
];

// Until in-app billing (Google Play via RevenueCat) is connected, "Subscribe" records an activation
// request and the account is switched on manually. See docs/SUBSCRIPTIONS.md.
export default function SubscribeScreen() {
  const { business, entitlement, refreshEntitlement } = useReadyBusiness();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function subscribe() {
    setBusy(true);
    setError(null);
    try {
      await requestActivation(business.id);
      await refreshEntitlement();
    } catch {
      setError("Couldn't send your request. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  if (entitlement?.subscribed) {
    return (
      <View style={styles.content}>
        <Card>
          <Text style={text.title}>You're subscribed</Text>
          <Text style={text.body}>Quote as much as you like.</Text>
        </Card>
        <Button title="Back" onPress={() => router.back()} />
      </View>
    );
  }

  const usedUp = entitlement && entitlement.quotes_used >= entitlement.quote_limit;

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <Card>
        <Text style={text.title}>{usedUp ? "You've used your free quotes" : 'Subscribe'}</Text>
        <Text style={text.body}>Keep quoting from photos with a monthly subscription.</Text>
        <Text style={styles.price}>{entitlement?.price_label ?? ''}</Text>
        {BENEFITS.map((b) => (
          <View key={b} style={styles.benefit}>
            <Text style={styles.tick}>✓</Text>
            <Text style={[text.body, styles.grow]}>{b}</Text>
          </View>
        ))}
        <Text style={text.muted}>Cancel any time.</Text>
      </Card>

      {entitlement?.activation_requested ? (
        <Card>
          <Text style={text.title}>Request received</Text>
          <Text style={text.body}>
            We'll be in touch shortly to set up your subscription
            {business.phone || business.email ? ` using ${business.phone ?? business.email}` : ''}. Your saved quotes
            stay available in the meantime.
          </Text>
          {!business.phone && !business.email && (
            <Text style={text.muted}>Add your phone or email in Settings so we can reach you.</Text>
          )}
        </Card>
      ) : (
        <Button title="Subscribe" onPress={subscribe} loading={busy} />
      )}
      {error && <Text style={text.error}>{error}</Text>}
      <Button title="Not now" variant="secondary" onPress={() => router.back()} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: space.lg, gap: space.lg },
  price: { fontSize: 24, fontWeight: '700', color: colors.primary, marginVertical: space.sm },
  benefit: { flexDirection: 'row', gap: space.sm, alignItems: 'flex-start' },
  tick: { color: colors.primary, fontSize: 16, fontWeight: '700' },
  grow: { flex: 1 },
});
