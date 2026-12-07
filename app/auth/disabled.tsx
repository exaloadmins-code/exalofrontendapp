import { Pressable, Text } from 'react-native';
import { AuthScreenShell } from '@/components/auth/AuthScreenShell';
import { useAuth } from '@/auth/AuthProvider';
import { colors, typography } from '@/theme';

export default function AccountDisabledScreen() {
  const { signOut, parent } = useAuth();

  return (
    <AuthScreenShell
      title="Account unavailable"
      subtitle={
        parent
          ? `${parent.displayName}, this parent account is disabled. Learning stays closed until it is enabled again.`
          : 'This parent account is disabled. Learning stays closed until it is enabled again.'
      }
      footer={
        <Pressable accessibilityRole="button" onPress={() => void signOut()}>
          <Text style={[typography.body, { color: colors.orange, fontWeight: '700' }]}>Log out</Text>
        </Pressable>
      }
    >
      <Text style={[typography.caption, { color: colors.textSecondary }]}>
        Signing out only removes this device session. It does not delete learning history.
      </Text>
    </AuthScreenShell>
  );
}
