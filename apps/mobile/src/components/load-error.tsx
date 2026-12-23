import { useColors } from '@/lib/theme';
import { Pressable, StyleSheet, Text, View } from 'react-native';

export function LoadError({
  onRetry,
  subject,
}: {
  onRetry: () => void;
  subject: string;
}) {
  const colors = useColors();

  return (
    <View accessibilityRole='alert' style={styles.error}>
      <Text style={[styles.title, { color: colors.foreground }]}>
        Couldn’t load {subject}
      </Text>
      <Text style={{ color: colors.mutedForeground }}>
        Check your connection and try again.
      </Text>
      <Pressable
        accessibilityRole='button'
        onPress={onRetry}
        style={[styles.retry, { borderColor: colors.border }]}
      >
        <Text style={{ color: colors.foreground }}>Retry</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  error: {
    alignItems: 'center',
    flex: 1,
    gap: 8,
    justifyContent: 'center',
    padding: 24,
  },
  retry: {
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    marginTop: 8,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  title: {
    fontSize: 16,
    fontWeight: '500',
  },
});
