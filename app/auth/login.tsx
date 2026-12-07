import { useRef, useState } from 'react';
import { Pressable, Text } from 'react-native';
import { Href, useRouter } from 'expo-router';
import { AuthScreenShell } from '@/components/auth/AuthScreenShell';
import { PasswordField } from '@/components/auth/PasswordField';
import { PrimaryButton, TextInputField } from '@/components';
import { useAuth } from '@/auth/AuthProvider';
import { Routes } from '@/constants/routes';
import { isValidEmail } from '@/utils';
import { colors, typography } from '@/theme';

export default function LoginScreen() {
  const router = useRouter();
  const { signIn } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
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
    if (!password) {
      setError('Enter your password.');
      return;
    }
    lock.current = true;
    setSubmitting(true);
    setError(null);
    try {
      const result = await signIn(email, password);
      if (!result.ok) {
        setError(result.message);
        if (result.next === 'verify') {
          router.replace(Routes.VerifyEmail as Href);
        }
      }
    } finally {
      lock.current = false;
      setSubmitting(false);
    }
  };

  return (
    <AuthScreenShell
      title="Sign in"
      subtitle="Use the parent email and password for this Exalo account."
      footer={
        <Pressable accessibilityRole="button" onPress={() => router.push(Routes.Register as Href)}>
          <Text style={[typography.body, { color: colors.textPrimary }]}>
            New here? <Text style={{ color: colors.orange, fontWeight: '700' }}>Create an account</Text>
          </Text>
        </Pressable>
      }
    >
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
      />
      <PasswordField label="Password" value={password} onChangeText={setPassword} onSubmitEditing={submit} />
      {error ? (
        <Text accessibilityLiveRegion="polite" style={[typography.caption, { color: colors.red }]}>
          {error}
        </Text>
      ) : null}
      <Pressable
        accessibilityRole="button"
        onPress={() => router.push(Routes.ForgotPassword as Href)}
        hitSlop={8}
      >
        <Text style={[typography.caption, { color: colors.blueSoft }]}>Forgot password?</Text>
      </Pressable>
      <PrimaryButton
        label={submitting ? 'Signing in…' : 'Sign in'}
        tone="blue"
        disabled={submitting}
        onPress={submit}
        showChevron={false}
      />
    </AuthScreenShell>
  );
}
