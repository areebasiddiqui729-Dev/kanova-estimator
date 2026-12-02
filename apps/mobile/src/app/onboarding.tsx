import { PILOT_RATE_CARD } from '@kanova/pricing';
import { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { Button, Card, text } from '../components/ui';
import { useBusiness } from '../lib/business';
import { supabase } from '../lib/supabase';
import { colors, space } from '../lib/theme';

// Starter price list for new businesses; editable in Settings. Becomes a choice of templates later.
const STARTER_CARD = PILOT_RATE_CARD;

export default function OnboardingScreen() {
  const { reload } = useBusiness();
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function create() {
    if (!name.trim()) {
      setError('Enter your business name.');
      return;
    }
    setBusy(true);
    setError(null);
    const { error: rpcError } = await supabase.rpc('create_business', {
      business_name: name.trim(),
      starter_card: STARTER_CARD,
    });
    if (rpcError) {
      setError(rpcError.message);
      setBusy(false);
      return;
    }
    await reload();
  }

  return (
    <View style={styles.screen}>
      <Card>
        <Text style={text.title}>Set up your business</Text>
        <Text style={text.muted}>
          This name goes on your quotes. You can add your ABN, contact details and prices in Settings.
        </Text>
        <TextInput
          value={name}
          onChangeText={setName}
          placeholder="Business name"
          placeholderTextColor={colors.muted}
          style={styles.input}
        />
        {error && <Text style={text.error}>{error}</Text>}
        <Button title="Continue" onPress={create} loading={busy} />
        <Button title="Sign out" variant="secondary" onPress={() => void supabase.auth.signOut()} />
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, padding: space.lg, justifyContent: 'center' },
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
