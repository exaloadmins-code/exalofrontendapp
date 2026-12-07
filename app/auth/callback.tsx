import { useEffect } from 'react';
import { ActivityIndicator, Text } from 'react-native';
import * as Linking from 'expo-linking';
import { AuthScreenShell } from '@/components/auth/AuthScreenShell';
import { useAuth } from '@/auth/AuthProvider';
import { colors, typography } from '@/theme';

export default function AuthCallbackScreen() {
  const url = Linking.useURL();
  const { completeCallback, linkMessage, phase } = useAuth();

  useEffect(() => {
    if (!url) {
      return;
    }
    void completeCallback(url);
  }, [completeCallback, url]);

  return (
    <AuthScreenShell
      title={linkMessage ? 'Link problem' : 'Checking your link'}
      subtitle={
        linkMessage ??
        (phase === 'signed_out'
          ? 'If nothing happens, request a new email from the sign-in screen.'
          : 'Opening your parent account.')
      }
    >
      {linkMessage ? (
        <Text accessibilityLiveRegion="polite" style={[typography.body, { color: colors.red }]}>
          {linkMessage}
        </Text>
      ) : (
        <ActivityIndicator color={colors.orange} />
      )}
    </AuthScreenShell>
  );
}
