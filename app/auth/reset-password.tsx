import { useRef, useState } from 'react';
import { Pressable, Text } from 'react-native';
import { Href, useRouter } from 'expo-router';
import { AuthScreenShell } from '@/components/auth/AuthScreenShell';
import { PasswordField } from '@/components/auth/PasswordField';
import { PrimaryButton } from '@/components';
import { useAuth } from '@/auth/AuthProvider';
import { Routes } from '@/constants/routes';
import { colors, typography } from '@/theme';

export default function ResetPasswordScreen() {
  const router = useRouter();
  const { phase, updatePassword, linkMessage } = useAuth();
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const lock = useRef(false);
  const canReset = phase === 'recovery' || phase === 'ready' || phase === 'bootstrapping';

  const submit = async () => {
    if (lock.current) {
      return;
    }
    lock.current = true;
    setSubmitting(true);
    setError(null);
    try {
      const result = await updatePassword(password, confirmation);
      if (!result.ok) {
        setError(result.message);
      }
    } finally {
      lock.current = false;
      setSubmitting(false);
    }
  };

  if (!canReset) {
    return (
      <AuthScreenShell
        title="Link not ready"
        subtitle={linkMessage ?? 'This reset link is invalid, expired, or was opened before the app finished checking it.'}
        footer={
          <Pressable accessibilityRole="button" onPress={() => router.replace(Routes.ForgotPassword as Href)}>
            <Text style={[typography.body, { color: colors.orange, fontWeight: '700' }]}>
              Request a new link
            </Text>
          </Pressable>
        }
      >
        <PrimaryButton
          label="Back to sign in"
          tone="blue"
          onPress={() => router.replace(Routes.Login as Href)}
          showChevron={false}
        />
      </AuthScreenShell>
    );
  }

  return (
    <AuthScreenShell
      title="Choose a new password"
      subtitle="Use at least 8 characters. This replaces the parent account password."
    >
      <PasswordField
        label="New password"
        value={password}
        onChangeText={setPassword}
        textContentType="newPassword"
        placeholder="At least 8 characters"
      />
      <PasswordField
        label="Confirm new password"
        value={confirmation}
        onChangeText={setConfirmation}
        textContentType="newPassword"
        placeholder="Repeat the password"
        onSubmitEditing={submit}
      />
      {error ? (
        <Text accessibilityLiveRegion="polite" style={[typography.caption, { color: colors.red }]}>
          {error}
        </Text>
      ) : null}
      <PrimaryButton
        label={submitting ? 'Saving…' : 'Save password'}
        tone="purple"
        disabled={submitting}
        onPress={submit}
        showChevron={false}
      />
    </AuthScreenShell>
  );
}
