/**
 * Historical analytics for a child the parent owns, including an archived child.
 * This screen does not start learning.
 */
import { Href, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useChild } from '@/auth/ChildProvider';
import { childActionMessage } from '@/auth/childDraft';
import { Routes } from '@/constants/routes';
import { getChildDashboard, type ChildDashboard } from '@/services/api/analyticsApi';
import { colors, fonts } from '@/theme';

export default function ChildHistoryScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ child?: string }>();
  const { children, refresh } = useChild();
  const childId = Number(params.child);
  const child = children.find((item) => item.child_profile_id === childId) ?? null;
  const [dashboard, setDashboard] = useState<ChildDashboard | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!Number.isInteger(childId) || childId < 1) {
      setError('Choose a child to view past results.');
      return;
    }
    let cancelled = false;
    setError(null);
    setDashboard(null);
    void getChildDashboard(childId)
      .then((result) => {
        if (!cancelled) {
          setDashboard(result);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(childActionMessage(err));
          void refresh();
        }
      });
    return () => {
      cancelled = true;
    };
  }, [childId, refresh]);

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={{
        paddingTop: insets.top + 24,
        paddingBottom: insets.bottom + 32,
        paddingHorizontal: 24,
        gap: 12,
      }}
    >
      <Text style={styles.title}>{child?.display_name ?? 'Past results'}</Text>
      <Text style={styles.caption}>
        {child?.archived
          ? 'This archived profile can be reviewed here. It cannot start Train, Focus, or Test.'
          : 'These results belong to the selected child.'}
      </Text>
      {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
      {dashboard ? (
        <View style={styles.card}>
          <Text style={styles.line}>Practice sessions · {dashboard.practice.total_sessions}</Text>
          <Text style={styles.line}>Focus sessions · {dashboard.focus.total_sessions}</Text>
          <Text style={styles.line}>Test sessions · {dashboard.test.total_sessions}</Text>
          <Text style={styles.line}>
            Best test score · {dashboard.test.best_score_percent ?? '—'}
          </Text>
          {dashboard.test.recent_tests.map((test) => (
            <Text key={test.session_id} style={styles.line}>
              Test {test.session_id} · {test.score_percentage}% · {test.total_questions} questions
            </Text>
          ))}
        </View>
      ) : null}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Back to children"
        onPress={() => router.replace(Routes.Children as Href)}
      >
        <Text style={styles.back}>Back to children</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.backgroundDark },
  title: { fontFamily: fonts.display, fontSize: 28, color: colors.textPrimary },
  caption: { fontFamily: fonts.system, fontSize: 14, color: colors.textSecondary },
  error: { fontFamily: fonts.system, fontSize: 14, color: colors.orange },
  card: { backgroundColor: colors.backgroundCard, borderRadius: 16, padding: 16, gap: 8 },
  line: { fontFamily: fonts.system, fontSize: 14, color: colors.textPrimary },
  back: { fontFamily: fonts.system, fontSize: 14, color: colors.textSecondary },
});
