import { ReactNode } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useDeviceLayout } from '@/responsive';
import { colors, fonts, typography } from '@/theme';

type AuthScreenShellProps = {
  title: string;
  subtitle?: string;
  children: ReactNode;
  footer?: ReactNode;
};

/**
 * Parent authentication chrome.
 * Uses the existing Exalo background, card, and type without the child onboarding stepper.
 */
export function AuthScreenShell({ title, subtitle, children, footer }: AuthScreenShellProps) {
  const { isTablet, isLandscape, contentWidth } = useDeviceLayout();
  const columnMax = isTablet ? (isLandscape ? 520 : 448) : Math.min(contentWidth - 32, 420);

  return (
    <View style={styles.root}>
      <StatusBar style="light" />
      <View style={styles.gradientTop} pointerEvents="none" />
      <View style={styles.gradientMid} pointerEvents="none" />
      <SafeAreaView style={styles.flex} edges={['top', 'left', 'right', 'bottom']}>
        <KeyboardAvoidingView
          style={styles.flex}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <ScrollView
            style={styles.flex}
            contentContainerStyle={styles.scrollContent}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <View style={[styles.column, { maxWidth: columnMax }]}>
              <Text style={styles.brand}>EXALO</Text>
              <Text style={styles.kicker}>Parent account</Text>
              <View style={styles.card}>
                <Text style={styles.title}>{title}</Text>
                {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
                <View style={styles.body}>{children}</View>
              </View>
              {footer ? <View style={styles.footer}>{footer}</View> : null}
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.background,
  },
  flex: {
    flex: 1,
  },
  gradientTop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: '#0A1433',
  },
  gradientMid: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: '45%',
    backgroundColor: 'rgba(20, 36, 72, 0.55)',
  },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  column: {
    width: '100%',
    alignSelf: 'center',
  },
  brand: {
    fontFamily: fonts.display,
    fontSize: 28,
    fontWeight: '700',
    color: colors.textPrimary,
    textAlign: 'center',
  },
  kicker: {
    ...typography.caption,
    color: colors.orange,
    textAlign: 'center',
    marginTop: 4,
    marginBottom: 16,
    letterSpacing: 0.6,
  },
  card: {
    borderRadius: 24,
    backgroundColor: colors.backgroundCard,
    borderWidth: 1,
    borderColor: colors.borderMuted,
    padding: 24,
  },
  title: {
    fontFamily: fonts.display,
    fontSize: 24,
    lineHeight: 30,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  subtitle: {
    ...typography.caption,
    color: colors.textSecondary,
    marginTop: 8,
    lineHeight: 20,
  },
  body: {
    marginTop: 20,
    gap: 14,
  },
  footer: {
    marginTop: 16,
    alignItems: 'center',
    gap: 4,
  },
});
