import { useRef, useState } from 'react';
import { Pressable, Text } from 'react-native';
import { Href, useRouter } from 'expo-router';
import { AuthScreenShell } from '@/components/auth/AuthScreenShell';
import { PrimaryButton } from '@/components';
import { useAuth } from '@/auth/AuthProvider';
import { Routes } from '@/constants/routes';
import { colors, typography } from '@/theme';

export default function VerifyEmailScreen() {
  const router = useRouter();
  const { pendingEmail, resendVerification } = useAuth();
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const lock = useRef(false);
  const email = pendingEmail ?? '';

  const resend = async () => {
    if (lock.current) {
      return;
    }
    if (!email) {
      setError('Go back and enter the email address for this account.');
      return;
    }
    lock.current = true;
    setSubmitting(true);
    setError(null);
    setMessage(null);
    try {
      const result = await resendVerification(email);
      if (!result.ok) {
        setError(result.message);
        return;
      }
      setMessage('Confirmation email sent. It can take a minute to arrive.');
    } finally {
      lock.current = false;
      setSubmitting(false);
    }
  };

  return (
    <AuthScreenShell
      title="Confirm your email"
      subtitle={
        email
          ? `We sent a confirmation link to ${email}. The account stays closed until that link is opened on this device.`
          : 'Open the confirmation link from your email before signing in.'
      }
      footer={
        <Pressable accessibilityRole="button" onPress={() => router.replace(Routes.Login as Href)}>
          <Text style={[typography.body, { color: colors.orange, fontWeight: '700' }]}>Back to sign in</Text>
        </Pressable>
      }
    >
      {message ? (
        <Text accessibilityLiveRegion="polite" style={[typography.caption, { color: colors.green }]}>
          {message}
        </Text>
      ) : null}
      {error ? (
        <Text accessibilityLiveRegion="polite" style={[typography.caption, { color: colors.red }]}>
          {error}
        </Text>
      ) : null}
      <PrimaryButton
        label={submitting ? 'Sending…' : 'Resend confirmation email'}
        tone="blue"
        disabled={submitting || !email}
        onPress={resend}
        showChevron={false}
      />
    </AuthScreenShell>
  );
}
