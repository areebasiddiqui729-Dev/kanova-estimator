import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { Button, text } from '../components/ui';
import { BusinessProvider, useBusiness } from '../lib/business';
import { DraftProvider } from '../lib/draft';
import { supabase, supabaseConfigured } from '../lib/supabase';
import { colors, space } from '../lib/theme';

export default function RootLayout() {
  return (
    <BusinessProvider>
      <DraftProvider>
        <StatusBar style="dark" />
        <Gate />
      </DraftProvider>
    </BusinessProvider>
  );
}

function Gate() {
  const { status, reload } = useBusiness();

  if (!supabaseConfigured) {
    return (
      <Centered>
        <Text style={text.title}>App not configured</Text>
        <Text style={[text.muted, styles.center]}>
          Add EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY to apps/mobile/.env, then restart.
        </Text>
      </Centered>
    );
  }
  if (status === 'loading') {
    return (
      <Centered>
        <ActivityIndicator color={colors.primary} />
      </Centered>
    );
  }
  if (status === 'error') {
    return (
      <Centered>
        <Text style={text.title}>Couldn't load your business</Text>
        <Text style={[text.muted, styles.center]}>Check your internet connection.</Text>
        <Button title="Try again" onPress={() => void reload()} />
        <Button title="Sign out" variant="secondary" onPress={() => void supabase.auth.signOut()} />
      </Centered>
    );
  }

  return (
    <Stack
      screenOptions={{
        headerTintColor: colors.primary,
        headerTitleStyle: { color: colors.text },
        contentStyle: { backgroundColor: colors.background },
        // Solid header: on newer iOS the default header is see-through and screen content
        // starts underneath it. A solid header keeps content below it on every screen.
        headerTransparent: false,
        headerStyle: { backgroundColor: colors.card },
        headerShadowVisible: true,
        // Back button shows only the arrow, not the previous screen's route name ("(tabs)").
        headerBackButtonDisplayMode: 'minimal',
      }}
    >
      <Stack.Protected guard={status === 'signed-out'}>
        <Stack.Screen name="sign-in" options={{ title: 'Sign in' }} />
      </Stack.Protected>
      <Stack.Protected guard={status === 'no-business'}>
        <Stack.Screen name="onboarding" options={{ title: 'Your business' }} />
      </Stack.Protected>
      <Stack.Protected guard={status === 'ready'}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="review" options={{ title: 'Review quote' }} />
        <Stack.Screen name="quotes/[id]" options={{ title: 'Quote' }} />
        <Stack.Screen name="customers/index" options={{ title: 'Customers' }} />
        <Stack.Screen name="customers/[id]" options={{ title: 'Customer' }} />
        <Stack.Screen name="subscribe" options={{ title: 'Subscription', presentation: 'modal' }} />
      </Stack.Protected>
    </Stack>
  );
}

function Centered({ children }: { children: React.ReactNode }) {
  return <View style={styles.centered}>{children}</View>;
}

const styles = StyleSheet.create({
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: space.xl,
    gap: space.md,
    backgroundColor: colors.background,
  },
  center: { textAlign: 'center' },
});
