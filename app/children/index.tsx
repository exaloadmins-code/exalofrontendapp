/**
 * Active-child chooser. Archived children stay listed for history only.
 */
import { Href, useRouter } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '@/auth/AuthProvider';
import { useChild } from '@/auth/ChildProvider';
import { activeChildren } from '@/auth/childSelection';
import { Routes } from '@/constants/routes';
import { colors, fonts } from '@/theme';

export default function ChildSelectionScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { signOut } = useAuth();
  const { children, selectChild, beginAddChild } = useChild();
  const active = activeChildren(children);
  const archived = children.filter((child) => child.archived);

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={{
        paddingTop: insets.top + 24,
        paddingBottom: insets.bottom + 32,
        paddingHorizontal: 24,
        gap: 16,
      }}
    >
      <Text style={styles.title}>Who is learning?</Text>
      <Text style={styles.caption}>Choose a child to open their dashboard.</Text>

      {active.length === 0 ? (
        <Text style={styles.caption}>Add a child to start learning. Archived profiles stay here for past results.</Text>
      ) : null}

      {active.map((child) => (
        <Pressable
          key={child.child_profile_id}
          accessibilityRole="button"
          accessibilityLabel={`Select ${child.display_name}`}
          style={styles.card}
          onPress={() => {
            void selectChild(child.child_profile_id).then(() => {
              router.replace(Routes.Home as Href);
            });
          }}
        >
          <Text style={styles.cardTitle}>{child.display_name}</Text>
          <Text style={styles.cardMeta}>{child.year_group}</Text>
          {child.target_school_name ? (
            <Text style={styles.cardMeta}>Target school · {child.target_school_name}</Text>
          ) : null}
        </Pressable>
      ))}

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Add a child"
        style={styles.secondary}
        onPress={() => {
          beginAddChild();
          router.push(Routes.OnboardingName as Href);
        }}
      >
        <Text style={styles.secondaryText}>Add a child</Text>
      </Pressable>

      {archived.length > 0 ? <Text style={styles.section}>Archived</Text> : null}
      {archived.map((child) => (
        <Pressable
          key={child.child_profile_id}
          accessibilityRole="button"
          accessibilityLabel={`View progress for ${child.display_name}`}
          style={styles.card}
          onPress={() => {
            router.push({
              pathname: Routes.ChildHistory,
              params: { child: String(child.child_profile_id) },
            } as Href);
          }}
        >
          <Text style={styles.cardTitle}>{child.display_name}</Text>
          <Text style={styles.cardMeta}>Archived · view past results</Text>
        </Pressable>
      ))}

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Log out"
        onPress={() => {
          void signOut().then(() => router.replace(Routes.Login as Href));
        }}
      >
        <Text style={styles.logout}>Log out</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.backgroundDark },
  title: { fontFamily: fonts.display, fontSize: 28, color: colors.textPrimary },
  caption: { fontFamily: fonts.system, fontSize: 14, color: colors.textSecondary },
  section: { fontFamily: fonts.display, fontSize: 16, color: colors.textPrimary, marginTop: 8 },
  card: {
    backgroundColor: colors.backgroundCard,
    borderRadius: 16,
    padding: 16,
    gap: 4,
  },
  cardTitle: { fontFamily: fonts.display, fontSize: 18, color: colors.textPrimary },
  cardMeta: { fontFamily: fonts.system, fontSize: 13, color: colors.textSecondary },
  secondary: {
    minHeight: 48,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.orange,
  },
  secondaryText: { fontFamily: fonts.display, fontSize: 16, color: colors.white },
  logout: { fontFamily: fonts.system, fontSize: 14, color: colors.textSecondary, textAlign: 'center' },
});
