import { useRef, useState } from 'react';
import { Pressable, Text } from 'react-native';
import { AuthScreenShell } from '@/components/auth/AuthScreenShell';
import { PrimaryButton, TextInputField } from '@/components';
import { useAuth } from '@/auth/AuthProvider';
import { colors, typography } from '@/theme';

export default function DisplayNameScreen() {
  const { submitDisplayName, signOut, errorMessage } = useAuth();
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const lock = useRef(false);

  const submit = async () => {
    if (lock.current) {
      return;
    }
    lock.current = true;
    setSubmitting(true);
    setError(null);
    try {
      const result = await submitDisplayName(name);
      if (!result.ok) {
        setError(result.message);
      }
    } finally {
      lock.current = false;
      setSubmitting(false);
    }
  };

  return (
    <AuthScreenShell
      title="Your name"
      subtitle="We need the parent name for this account. It is not taken from a child profile."
      footer={
        <Pressable accessibilityRole="button" onPress={() => void signOut()}>
          <Text style={[typography.body, { color: colors.textSecondary }]}>Log out</Text>
        </Pressable>
      }
    >
      <TextInputField
        label="Your name"
        value={name}
        onChangeText={setName}
        placeholder="Parent name"
        autoComplete="name"
        textContentType="name"
        accessibilityLabel="Parent name"
        onSubmitEditing={submit}
      />
      {error || errorMessage ? (
        <Text accessibilityLiveRegion="polite" style={[typography.caption, { color: colors.red }]}>
          {error ?? errorMessage}
        </Text>
      ) : null}
      <PrimaryButton
        label={submitting ? 'Saving…' : 'Continue'}
        tone="purple"
        disabled={submitting}
        onPress={submit}
        showChevron={false}
      />
    </AuthScreenShell>
  );
}
