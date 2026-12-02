import { ExpoSpeechRecognitionModule, useSpeechRecognitionEvent } from 'expo-speech-recognition';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, space } from '../lib/theme';
import { Icon } from './Icon';
import { text } from './ui';

const ERRORS: Record<string, string> = {
  'not-allowed': 'Microphone permission is off. Allow it in your phone settings to record voice notes.',
  'service-not-allowed': "Voice notes aren't available on this device. Type the description instead.",
  'language-not-supported': "Voice notes aren't available in this language on this device. Type the description instead.",
  network: 'Voice notes need an internet connection here. Check it and try again, or type the description.',
  'audio-capture': "Couldn't use the microphone. Close other apps using it and try again.",
  busy: 'The voice service is busy. Wait a moment and try again.',
};

/**
 * Record button that turns speech into text on the phone (the phone's own speech service).
 * Each finished phrase is handed to onText; the words being spoken show live underneath.
 */
export function VoiceNote({ onText }: { onText: (text: string) => void }) {
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState('');
  const [error, setError] = useState<string | null>(null);
  const interimRef = useRef('');
  const onTextRef = useRef(onText);
  onTextRef.current = onText;

  const flushInterim = () => {
    const pending = interimRef.current.trim();
    interimRef.current = '';
    setInterim('');
    if (pending) onTextRef.current(pending);
  };

  useSpeechRecognitionEvent('start', () => {
    setListening(true);
    setError(null);
  });
  useSpeechRecognitionEvent('end', () => {
    setListening(false);
    flushInterim();
  });
  useSpeechRecognitionEvent('result', (event) => {
    const transcript = event.results[0]?.transcript ?? '';
    if (event.isFinal) {
      interimRef.current = '';
      setInterim('');
      if (transcript.trim()) onTextRef.current(transcript.trim());
    } else {
      interimRef.current = transcript;
      setInterim(transcript);
    }
  });
  useSpeechRecognitionEvent('error', (event) => {
    if (event.error === 'aborted' || event.error === 'no-speech' || event.error === 'speech-timeout') return;
    setError(ERRORS[event.error] ?? `Voice note stopped (${event.error}). Try again, or type the description.`);
  });

  // Stop listening if the screen closes mid-recording.
  useEffect(() => () => ExpoSpeechRecognitionModule.abort(), []);

  async function start() {
    setError(null);
    if (!ExpoSpeechRecognitionModule.isRecognitionAvailable()) {
      setError("Voice notes aren't available on this device (no speech service). Type the description instead.");
      return;
    }
    const permission = await ExpoSpeechRecognitionModule.requestPermissionsAsync();
    if (!permission.granted) {
      setError(ERRORS['not-allowed']!);
      return;
    }
    ExpoSpeechRecognitionModule.start({
      lang: 'en-AU',
      interimResults: true,
      continuous: true,
      // Give people time to think between sentences before the recogniser stops.
      androidIntentOptions: { EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS: 6000 },
    });
  }

  return (
    <View style={styles.wrap}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={listening ? 'Stop recording' : 'Record a voice note'}
        onPress={() => (listening ? ExpoSpeechRecognitionModule.stop() : void start())}
        style={({ pressed }) => [styles.button, listening && styles.buttonLive, pressed && styles.pressed]}
      >
        <Icon name={listening ? 'stop' : 'mic'} size={22} color={listening ? '#fff' : colors.primary} />
        <Text style={[styles.buttonText, listening && styles.buttonTextLive]}>
          {listening ? 'Stop recording' : 'Record voice note'}
        </Text>
      </Pressable>
      {listening && (
        <View style={styles.live}>
          <View style={styles.dot} />
          <Text style={[text.muted, styles.grow]} numberOfLines={3}>
            {interim || 'Listening… describe the job: what to clean, how big or how many, how dirty, how high.'}
          </Text>
        </View>
      )}
      {error && <Text style={text.error}>{error}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.sm },
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
    minHeight: 48,
    borderRadius: 24,
    borderWidth: 1.5,
    borderColor: colors.primary,
    backgroundColor: colors.chip,
  },
  buttonLive: { backgroundColor: '#C0392B', borderColor: '#C0392B' },
  buttonText: { fontSize: 16, fontWeight: '600', color: colors.primary },
  buttonTextLive: { color: '#fff' },
  pressed: { opacity: 0.85 },
  live: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: '#C0392B', marginTop: 4 },
  grow: { flex: 1 },
});
