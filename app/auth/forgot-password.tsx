import { useRef, useState } from 'react';
import { Pressable, Text } from 'react-native';
import { Href, useRouter } from 'expo-router';
import { AuthScreenShell } from '@/components/auth/AuthScreenShell';
import { PrimaryButton, TextInputField } from '@/components';
import { useAuth } from '@/auth/AuthProvider';
import { Routes } from '@/constants/routes';
import { isValidEmail } from '@/utils';
import { colors, typography } from '@/theme';

export default function ForgotPasswordScreen() {
  const router = useRouter();
  const { requestPasswordReset } = useAuth();
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const lock = useRef(false);

  const submit = async () => {
    if (lock.current) {
      return;
    }
    if (!isValidEmail(email)) {
      setError('Enter a valid email address.');
      return;
    }
    lock.current = true;
    setSubmitting(true);
    setError(null);
    try {
      const result = await requestPasswordReset(email);
      if (!result.ok) {
        setError(result.message);
        return;
      }
      setSent(true);
    } finally {
      lock.current = false;
      setSubmitting(false);
    }
  };

  return (
    <AuthScreenShell
      title="Reset password"
      subtitle="We will email a reset link if this address has a parent account."
      footer={
        <Pressable accessibilityRole="button" onPress={() => router.replace(Routes.Login as Href)}>
          <Text style={[typography.body, { color: colors.orange, fontWeight: '700' }]}>Back to sign in</Text>
        </Pressable>
      }
    >
      {sent ? (
        <Text accessibilityLiveRegion="polite" style={[typography.body, { color: colors.green }]}>
          If an account exists for {email.trim()}, a reset link is on the way. Open it on this device.
        </Text>
      ) : (
        <>
          <TextInputField
            label="Email"
            value={email}
            onChangeText={setEmail}
            placeholder="parent@email.com"
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="email"
            textContentType="emailAddress"
            accessibilityLabel="Email"
            onSubmitEditing={submit}
          />
          {error ? (
            <Text accessibilityLiveRegion="polite" style={[typography.caption, { color: colors.red }]}>
              {error}
            </Text>
          ) : null}
          <PrimaryButton
            label={submitting ? 'Sending…' : 'Send reset link'}
            tone="blue"
            disabled={submitting}
            onPress={submit}
            showChevron={false}
          />
        </>
      )}
    </AuthScreenShell>
  );
}
