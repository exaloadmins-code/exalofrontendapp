import { useRef, useState } from 'react';
import { Pressable, Text } from 'react-native';
import { Href, useRouter } from 'expo-router';
import { AuthScreenShell } from '@/components/auth/AuthScreenShell';
import { PasswordField } from '@/components/auth/PasswordField';
import { PrimaryButton, TextInputField } from '@/components';
import { useAuth } from '@/auth/AuthProvider';
import { hasRegistrationErrors, registrationErrors } from '@/auth/passwordPolicy';
import { Routes } from '@/constants/routes';
import { isValidEmail } from '@/utils';
import { colors, typography } from '@/theme';

export default function RegisterScreen() {
  const router = useRouter();
  const { signUp } = useAuth();
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState({
    displayName: null as string | null,
    email: null as string | null,
    password: null as string | null,
    confirmation: null as string | null,
  });
  const [submitting, setSubmitting] = useState(false);
  const lock = useRef(false);

  const submit = async () => {
    if (lock.current) {
      return;
    }
    const errors = registrationErrors({
      displayName,
      email,
      password,
      confirmation,
      emailValid: isValidEmail(email),
    });
    setFieldErrors(errors);
    if (hasRegistrationErrors(errors)) {
      setFormError(null);
      return;
    }
    lock.current = true;
    setSubmitting(true);
    setFormError(null);
    try {
      const result = await signUp({ displayName, email, password });
      if (!result.ok) {
        setFormError(result.message);
        return;
      }
      if (result.next === 'verify') {
        router.replace(Routes.VerifyEmail as Href);
      }
    } finally {
      lock.current = false;
      setSubmitting(false);
    }
  };

  return (
    <AuthScreenShell
      title="Create a parent account"
      subtitle="This account belongs to the parent. Children do not get their own password."
      footer={
        <Pressable accessibilityRole="button" onPress={() => router.replace(Routes.Login as Href)}>
          <Text style={[typography.body, { color: colors.textPrimary }]}>
            Already registered? <Text style={{ color: colors.orange, fontWeight: '700' }}>Sign in</Text>
          </Text>
        </Pressable>
      }
    >
      <TextInputField
        label="Your name"
        value={displayName}
        onChangeText={setDisplayName}
        placeholder="Parent name"
        autoComplete="name"
        textContentType="name"
        errorText={fieldErrors.displayName ?? undefined}
        helperText="Shown on the parent account. This is not the child's name."
        accessibilityLabel="Parent name"
      />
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
        errorText={fieldErrors.email ?? undefined}
        accessibilityLabel="Email"
      />
      <PasswordField
        label="Password"
        value={password}
        onChangeText={setPassword}
        errorText={fieldErrors.password ?? undefined}
        textContentType="newPassword"
        placeholder="At least 8 characters"
      />
      <PasswordField
        label="Confirm password"
        value={confirmation}
        onChangeText={setConfirmation}
        errorText={fieldErrors.confirmation ?? undefined}
        textContentType="newPassword"
        placeholder="Repeat the password"
        onSubmitEditing={submit}
      />
      {formError ? (
        <Text accessibilityLiveRegion="polite" style={[typography.caption, { color: colors.red }]}>
          {formError}
        </Text>
      ) : null}
      <PrimaryButton
        label={submitting ? 'Creating account…' : 'Create account'}
        tone="purple"
        disabled={submitting}
        onPress={submit}
        showChevron={false}
      />
    </AuthScreenShell>
  );
}
