import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Icon } from '../components/Icon';
import { Button, Card, text } from '../components/ui';
import { APP_NAME, openLink, PRIVACY_URL, SHOW_LEGAL_LINKS, TERMS_URL } from '../lib/links';
import { supabase } from '../lib/supabase';
import { colors, space } from '../lib/theme';

/**
 * Passwordless sign-in with an email code. Off for now: email + password is the main sign-in, with emailed
 * codes for confirming a new account and for resetting a password. Needs {{ .Token }} in the Supabase
 * "Magic Link" template if turned on.
 */
const EMAIL_CODE_SIGN_IN = false;
const RESEND_SECONDS = 60;
const MIN_PASSWORD = 8;

/**
 * password: sign in / create account · confirm: code from the sign-up email · forgot: ask for a reset code ·
 * reset: code + new password · email/code: passwordless sign-in (off).
 */
type Step = 'password' | 'confirm' | 'forgot' | 'reset' | 'email' | 'code';

const isCode = (s: string) => /^\d{6,10}$/.test(s);

export default function SignInScreen() {
  const [step, setStep] = useState<Step>(EMAIL_CODE_SIGN_IN ? 'email' : 'password');
  const [creating, setCreating] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [resendIn, setResendIn] = useState(0);

  useEffect(() => {
    if (resendIn <= 0) return;
    const t = setTimeout(() => setResendIn((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [resendIn]);

  const address = () => email.trim().toLowerCase();
  const validEmail = () => /^\S+@\S+\.\S+$/.test(address());

  function go(next: Step) {
    setError(null);
    setInfo(null);
    setCode('');
    setStep(next);
  }

  async function submitPassword() {
    setError(null);
    setInfo(null);
    if (!validEmail()) return setError('Enter a valid email address.');
    if (password.length < MIN_PASSWORD) return setError(`Use a password of at least ${MIN_PASSWORD} characters.`);
    setBusy(true);
    const credentials = { email: address(), password };
    if (creating) {
      const { data, error: e } = await supabase.auth.signUp(credentials);
      setBusy(false);
      if (e) return setError(e.message);
      // With email confirmation on there is no session yet: the user types the code we emailed.
      if (!data.session) {
        go('confirm');
        setResendIn(RESEND_SECONDS);
      }
      return; // With a session, the auth listener moves the app on.
    }
    const { error: e } = await supabase.auth.signInWithPassword(credentials);
    setBusy(false);
    if (!e) return;
    if (e.code === 'email_not_confirmed') {
      await supabase.auth.resend({ type: 'signup', email: address() });
      go('confirm');
      setResendIn(RESEND_SECONDS);
      setInfo('Your email address isn’t confirmed yet. We’ve sent you a new code.');
      return;
    }
    if (e.code === 'invalid_credentials') return setError('Wrong email or password.');
    setError(e.message);
  }

  async function confirmSignup() {
    if (!isCode(code.trim())) return setError('Enter the code from the email.');
    setBusy(true);
    setError(null);
    const { error: e } = await supabase.auth.verifyOtp({ email: address(), token: code.trim(), type: 'signup' });
    setBusy(false);
    if (e) setError('That code is wrong or has expired. Check the latest email, or send a new code.');
  }

  async function resendSignupCode() {
    setError(null);
    setBusy(true);
    const { error: e } = await supabase.auth.resend({ type: 'signup', email: address() });
    setBusy(false);
    if (e) return setError(e.message);
    setResendIn(RESEND_SECONDS);
    setInfo('New code sent.');
  }

  async function sendResetCode() {
    setError(null);
    setInfo(null);
    if (!validEmail()) return setError('Enter a valid email address.');
    setBusy(true);
    const { error: e } = await supabase.auth.resetPasswordForEmail(address());
    setBusy(false);
    if (e) return setError(e.message);
    setPassword('');
    go('reset');
    setResendIn(RESEND_SECONDS);
  }

  async function resetPassword() {
    setError(null);
    if (!isCode(code.trim())) return setError('Enter the code from the email.');
    if (password.length < MIN_PASSWORD) return setError(`Use a new password of at least ${MIN_PASSWORD} characters.`);
    setBusy(true);
    const { error: e } = await supabase.auth.verifyOtp({ email: address(), token: code.trim(), type: 'recovery' });
    if (e) {
      setBusy(false);
      return setError('That code is wrong or has expired. Check the latest email, or send a new code.');
    }
    // The code signed them in; now set the new password. The auth listener then moves the app on.
    const { error: updateError } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (updateError) setError(`You're signed in, but the new password wasn't saved: ${updateError.message}`);
  }

  async function sendCode() {
    setError(null);
    if (!validEmail()) return setError('Enter a valid email address.');
    setBusy(true);
    const { error: e } = await supabase.auth.signInWithOtp({ email: address(), options: { shouldCreateUser: true } });
    setBusy(false);
    if (e) return setError(e.message);
    go('code');
    setResendIn(RESEND_SECONDS);
  }

  async function verifyCode() {
    if (!isCode(code.trim())) return setError('Enter the code from the email.');
    setBusy(true);
    setError(null);
    const { error: e } = await supabase.auth.verifyOtp({ email: address(), token: code.trim(), type: 'email' });
    setBusy(false);
    if (e) setError('That code is wrong or has expired. Check the latest email, or send a new code.');
  }

  const emailInput = (onSubmit: () => void) => (
    <TextInput
      value={email}
      onChangeText={setEmail}
      placeholder="you@business.com.au"
      placeholderTextColor={colors.muted}
      autoCapitalize="none"
      autoComplete="email"
      keyboardType="email-address"
      onSubmitEditing={onSubmit}
      style={styles.input}
    />
  );

  const passwordInput = (placeholder: string, isNew: boolean, onSubmit: () => void) => (
    <TextInput
      value={password}
      onChangeText={setPassword}
      placeholder={placeholder}
      placeholderTextColor={colors.muted}
      secureTextEntry
      autoComplete={isNew ? 'new-password' : 'current-password'}
      onSubmitEditing={onSubmit}
      style={styles.input}
    />
  );

  const codeInput = (onSubmit: () => void) => (
    <TextInput
      value={code}
      onChangeText={(v) => setCode(v.replace(/\D/g, ''))}
      placeholder="123456"
      placeholderTextColor={colors.muted}
      keyboardType="number-pad"
      autoComplete="one-time-code"
      maxLength={10}
      onSubmitEditing={onSubmit}
      style={[styles.input, styles.code]}
    />
  );

  const messages = (
    <>
      {error && <Text style={text.error}>{error}</Text>}
      {info && <Text style={text.muted}>{info}</Text>}
    </>
  );

  const resendLink = (onPress: () => void) => (
    <Pressable onPress={onPress} disabled={resendIn > 0 || busy} hitSlop={8}>
      <Text style={[styles.link, resendIn > 0 && styles.disabledLink]}>
        {resendIn > 0 ? `Resend in ${resendIn}s` : 'Resend code'}
      </Text>
    </Pressable>
  );

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={styles.brand}>
        <View style={styles.logo}>
          <Icon name="camera" size={32} color={colors.primaryText} />
        </View>
        <Text style={styles.appName}>{APP_NAME}</Text>
        <Text style={text.muted}>Photo to quote in under a minute</Text>
      </View>

      <Card>
        {step === 'password' && (
          <>
            <Text style={text.title}>{creating ? 'Create your account' : 'Sign in'}</Text>
            {emailInput(submitPassword)}
            {passwordInput(`Password (${MIN_PASSWORD}+ characters)`, creating, submitPassword)}
            {messages}
            <Button title={creating ? 'Create account' : 'Sign in'} onPress={submitPassword} loading={busy} />
            {creating ? (
              SHOW_LEGAL_LINKS && <Text style={[text.muted, styles.center]}>
                By creating an account you agree to the{' '}
                <Text style={styles.inlineLink} onPress={() => openLink(TERMS_URL)}>
                  Terms of Use
                </Text>{' '}
                and{' '}
                <Text style={styles.inlineLink} onPress={() => openLink(PRIVACY_URL)}>
                  Privacy Policy
                </Text>
                .
              </Text>
            ) : (
              <Pressable onPress={() => go('forgot')} hitSlop={8}>
                <Text style={styles.switch}>Forgot your password?</Text>
              </Pressable>
            )}
            <Pressable
              onPress={() => {
                setCreating((c) => !c);
                setError(null);
                setInfo(null);
              }}
              hitSlop={8}
            >
              <Text style={styles.switch}>{creating ? 'Already have an account? Sign in' : 'New here? Create an account'}</Text>
            </Pressable>
          </>
        )}

        {step === 'confirm' && (
          <>
            <Text style={text.title}>Confirm your email</Text>
            <Text style={text.muted}>Enter the code we sent to {address()}.</Text>
            {codeInput(confirmSignup)}
            {messages}
            <Button title="Confirm" onPress={confirmSignup} loading={busy} />
            <View style={styles.links}>
              <Pressable onPress={() => go('password')} hitSlop={8}>
                <Text style={styles.link}>Back</Text>
              </Pressable>
              {resendLink(resendSignupCode)}
            </View>
          </>
        )}

        {step === 'forgot' && (
          <>
            <Text style={text.title}>Reset your password</Text>
            <Text style={text.muted}>We'll email you a code to set a new password.</Text>
            {emailInput(sendResetCode)}
            {messages}
            <Button title="Email me a code" onPress={sendResetCode} loading={busy} />
            <Pressable onPress={() => go('password')} hitSlop={8}>
              <Text style={styles.switch}>Back to sign in</Text>
            </Pressable>
          </>
        )}

        {step === 'reset' && (
          <>
            <Text style={text.title}>Set a new password</Text>
            <Text style={text.muted}>Enter the code we sent to {address()} and choose a new password.</Text>
            {codeInput(resetPassword)}
            {passwordInput(`New password (${MIN_PASSWORD}+ characters)`, true, resetPassword)}
            {messages}
            <Button title="Save new password" onPress={resetPassword} loading={busy} />
            <View style={styles.links}>
              <Pressable onPress={() => go('forgot')} hitSlop={8}>
                <Text style={styles.link}>Change email</Text>
              </Pressable>
              {resendLink(sendResetCode)}
            </View>
          </>
        )}

        {step === 'email' && (
          <>
            <Text style={text.title}>Sign in or create an account</Text>
            <Text style={text.muted}>We'll email you a code — no password needed.</Text>
            {emailInput(sendCode)}
            {messages}
            <Button title="Email me a code" onPress={sendCode} loading={busy} />
          </>
        )}

        {step === 'code' && (
          <>
            <Text style={text.title}>Check your email</Text>
            <Text style={text.muted}>Enter the code we sent to {address()}.</Text>
            {codeInput(verifyCode)}
            {messages}
            <Button title="Continue" onPress={verifyCode} loading={busy} />
            <View style={styles.links}>
              <Pressable onPress={() => go('email')} hitSlop={8}>
                <Text style={styles.link}>Change email</Text>
              </Pressable>
              {resendLink(sendCode)}
            </View>
          </>
        )}
      </Card>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, padding: space.lg, justifyContent: 'center', gap: space.xl },
  brand: { alignItems: 'center', gap: space.xs },
  logo: {
    width: 64,
    height: 64,
    borderRadius: 18,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: space.sm,
  },
  appName: { fontSize: 24, fontWeight: '700', color: colors.text },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    paddingHorizontal: space.md,
    paddingVertical: space.md,
    fontSize: 16,
    color: colors.text,
  },
  code: { fontSize: 24, letterSpacing: 6, textAlign: 'center' },
  center: { textAlign: 'center' },
  switch: { color: colors.primary, textAlign: 'center', fontSize: 15, marginTop: space.xs },
  inlineLink: { color: colors.primary, fontWeight: '600' },
  links: { flexDirection: 'row', justifyContent: 'space-between', marginTop: space.xs },
  link: { color: colors.primary, fontSize: 15, fontWeight: '600' },
  disabledLink: { color: colors.muted },
});
