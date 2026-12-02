import { requireOptionalNativeModule } from 'expo';
import { router } from 'expo-router';
import { useState } from 'react';
import { Image, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { Icon } from '../../components/Icon';
import { Button, Card, text } from '../../components/ui';
import { useReadyBusiness } from '../../lib/business';
import { surfacesFromVision, useDraft } from '../../lib/draft';
import { freeQuotesLeft, PaywallError, trialUsedUp } from '../../lib/entitlement';
import { pickPhotos, takePhoto } from '../../lib/photos';
import { requestEstimate } from '../../lib/quotes';
import { colors, space } from '../../lib/theme';

const MAX_PHOTOS = 10;

// Voice notes need a native module that Expo Go doesn't include. Load the component only when the
// module is present (development or store builds, and web), so the app still runs in Expo Go.
const voiceAvailable = Platform.OS === 'web' || requireOptionalNativeModule('ExpoSpeechRecognition') !== null;
const VoiceNote: typeof import('../../components/VoiceNote').VoiceNote | null = voiceAvailable
  ? require('../../components/VoiceNote').VoiceNote
  : null;

export default function NewQuoteScreen() {
  const { draft, updateDraft } = useDraft();
  const { catalogue, entitlement, refreshEntitlement } = useReadyBusiness();
  const locked = entitlement !== null && trialUsedUp(entitlement);
  const [busy, setBusy] = useState<'photo' | 'estimate' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const remaining = MAX_PHOTOS - draft.photos.length;

  async function addPhotos(source: 'camera' | 'library') {
    setError(null);
    setBusy('photo');
    try {
      const added = source === 'camera' ? [await takePhoto()].filter((p) => p !== null) : await pickPhotos(remaining);
      updateDraft((d) => ({ ...d, photos: [...d.photos, ...added].slice(0, MAX_PHOTOS) }));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not add the photo');
    } finally {
      setBusy(null);
    }
  }

  async function estimate() {
    if (locked) {
      router.push('/subscribe');
      return;
    }
    setError(null);
    setBusy('estimate');
    try {
      const hasPhotos = draft.photos.length > 0;
      const hasDescription = draft.description.trim() !== '';
      const result = await requestEstimate(
        draft.photos.map((p) => p.base64),
        { reference: draft.reference, description: draft.description },
      );
      const source = hasPhotos && hasDescription ? 'both' : hasPhotos ? 'photos' : 'description';
      updateDraft((d) => ({
        ...d,
        surfaces: surfacesFromVision(result, catalogue, d.bothSides ? 2 : 1, source),
        notes: result.notes,
      }));
      router.push('/review');
    } catch (e) {
      if (e instanceof PaywallError) router.push('/subscribe');
      else setError(e instanceof Error ? e.message : 'Something went wrong. Tap Get quote to try again.');
    } finally {
      setBusy(null);
      void refreshEntitlement();
    }
  }

  return (
    <ScrollView contentContainerStyle={styles.content}>
      {entitlement && !entitlement.subscribed && (
        <Card style={locked ? styles.trialLocked : styles.trial}>
          <Text style={text.body}>
            {locked
              ? "You've used your free quotes."
              : `Free trial: ${freeQuotesLeft(entitlement)} of ${entitlement.quote_limit} free quote${entitlement.quote_limit === 1 ? '' : 's'} left`}
          </Text>
          <Button title={locked ? 'Subscribe to keep quoting' : 'See plans'} variant={locked ? 'primary' : 'secondary'} onPress={() => router.push('/subscribe')} />
        </Card>
      )}
      <Step n={1} title="Photograph the job" hint="Fit each window, door or area in frame. Several photos are fine — nothing is counted twice. No photos? Describe the job in step 2 instead." />

      {draft.photos.length === 0 ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => addPhotos('camera')}
          disabled={busy !== null}
          style={({ pressed }) => [styles.captureTile, pressed && styles.pressed]}
        >
          <Icon name="camera" size={44} color={colors.primary} />
          <Text style={styles.captureTitle}>Take a photo</Text>
          <Text style={text.muted}>Up to {MAX_PHOTOS} photos per quote</Text>
        </Pressable>
      ) : (
        <View style={styles.grid}>
          {draft.photos.map((p, i) => (
            <View key={p.uri} style={styles.thumbWrap}>
              <Image source={{ uri: p.uri }} style={styles.thumb} />
              <Pressable
                accessibilityLabel="Remove photo"
                hitSlop={8}
                style={styles.removeBadge}
                onPress={() => updateDraft((d) => ({ ...d, photos: d.photos.filter((_, j) => j !== i) }))}
              >
                <Icon name="close" size={16} color="#fff" />
              </Pressable>
            </View>
          ))}
          {remaining > 0 && (
            <Pressable
              accessibilityLabel="Take another photo"
              onPress={() => addPhotos('camera')}
              disabled={busy !== null}
              style={({ pressed }) => [styles.thumb, styles.addTile, pressed && styles.pressed]}
            >
              <Icon name="add" size={32} color={colors.primary} />
            </Pressable>
          )}
        </View>
      )}

      <Pressable
        accessibilityRole="button"
        onPress={() => addPhotos('library')}
        disabled={remaining <= 0 || busy !== null}
        style={styles.galleryLink}
        hitSlop={8}
      >
        <Icon name="images-outline" size={20} color={colors.primary} />
        <Text style={styles.link}>Choose from gallery</Text>
      </Pressable>

      <Step
        n={2}
        title="Describe the job"
        hint="Optional with photos, enough on its own without. Say what to clean, how many or how big, how dirty and how high."
      />
      <Card>
        {VoiceNote && (
          <VoiceNote
            onText={(spoken) =>
              updateDraft((d) => {
                const current = d.description.trim();
                const sentence = /[.!?]$/.test(current) ? current : `${current}.`;
                const joined = current ? `${sentence} ${spoken}` : spoken;
                return { ...d, description: joined.charAt(0).toUpperCase() + joined.slice(1) };
              })
            }
          />
        )}
        <TextInput
          value={draft.description}
          onChangeText={(description) => updateDraft((d) => ({ ...d, description }))}
          placeholder="e.g. Single-storey house, about 12 windows inside and out, two sliding doors, pretty dusty. Driveway roughly 6 by 10 metres."
          placeholderTextColor={colors.muted}
          multiline
          maxLength={2000}
          style={styles.description}
        />
        {draft.description !== '' && (
          <Text style={styles.clear} onPress={() => updateDraft((d) => ({ ...d, description: '' }))}>
            Clear description
          </Text>
        )}
      </Card>

      <Step n={3} title="Options" />
      <Card>
        <View style={styles.row}>
          <View style={styles.grow}>
            <Text style={text.body}>Clean glass both sides</Text>
            <Text style={text.muted}>Inside and outside. You can change it per window later.</Text>
          </View>
          <Switch
            value={draft.bothSides}
            onValueChange={(on) => updateDraft((d) => ({ ...d, bothSides: on }))}
            trackColor={{ true: colors.primary }}
          />
        </View>
        <View style={styles.divider} />
        <View style={styles.row}>
          <View style={styles.grow}>
            <Text style={text.body}>Size reference in photo</Text>
            <Text style={text.muted}>
              Place an A4 sheet or a bank card flat on or next to the surface. Sizes near it are measured more tightly.
            </Text>
          </View>
          <Switch
            value={draft.reference}
            onValueChange={(on) => updateDraft((d) => ({ ...d, reference: on }))}
            trackColor={{ true: colors.primary }}
          />
        </View>
      </Card>

      {error && <Text style={text.error}>{error}</Text>}

      <Step n={4} title="Get your quote" />
      <Button
        title={busy === 'estimate' ? 'Estimating…' : 'Get quote'}
        onPress={estimate}
        loading={busy === 'estimate'}
        disabled={(draft.photos.length === 0 && draft.description.trim() === '') || busy !== null}
      />
      {busy === 'estimate' && <Text style={[text.muted, styles.center]}>This can take up to a minute.</Text>}

      {draft.surfaces.length > 0 && busy === null && (
        <Button title="Back to current quote" variant="secondary" onPress={() => router.push('/review')} />
      )}
    </ScrollView>
  );
}

function Step({ n, title, hint }: { n: number; title: string; hint?: string }) {
  return (
    <View style={styles.step}>
      <View style={styles.stepBadge}>
        <Text style={styles.stepNumber}>{n}</Text>
      </View>
      <View style={styles.grow}>
        <Text style={text.title}>{title}</Text>
        {hint && <Text style={text.muted}>{hint}</Text>}
      </View>
    </View>
  );
}

const THUMB = 96;

const styles = StyleSheet.create({
  content: { padding: space.lg, gap: space.lg },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  grow: { flex: 1 },
  center: { textAlign: 'center' },
  divider: { height: 1, backgroundColor: colors.border, marginVertical: space.xs },
  description: {
    minHeight: 96,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    paddingHorizontal: space.md,
    paddingVertical: space.md,
    fontSize: 15,
    color: colors.text,
    textAlignVertical: 'top',
  },
  clear: { color: colors.danger, fontSize: 14, alignSelf: 'flex-end' },
  trial: { backgroundColor: colors.chip, borderColor: colors.chip },
  trialLocked: { borderColor: colors.primary },
  pressed: { opacity: 0.8 },
  step: { flexDirection: 'row', gap: space.md, alignItems: 'flex-start', marginTop: space.sm },
  stepBadge: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  stepNumber: { color: colors.primaryText, fontWeight: '700' },
  captureTile: {
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: colors.primary,
    borderRadius: 16,
    backgroundColor: colors.chip,
    paddingVertical: space.xl * 1.5,
    alignItems: 'center',
    gap: space.sm,
  },
  captureTitle: { fontSize: 18, fontWeight: '700', color: colors.primary },
  addTile: {
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: colors.primary,
    backgroundColor: colors.chip,
    alignItems: 'center',
    justifyContent: 'center',
  },
  galleryLink: { flexDirection: 'row', alignItems: 'center', gap: space.sm, alignSelf: 'center' },
  link: { color: colors.primary, fontSize: 15, fontWeight: '600' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  thumbWrap: { width: THUMB, height: THUMB },
  thumb: { width: THUMB, height: THUMB, borderRadius: 8, backgroundColor: colors.border },
  removeBadge: {
    position: 'absolute',
    top: -6,
    right: -6,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: colors.text,
    alignItems: 'center',
    justifyContent: 'center',
  },
  removeText: { color: '#fff', fontSize: 16, lineHeight: 18 },
});
