import { signIn } from '@/lib/auth';
import { useColors } from '@/lib/theme';
import { useMutation } from '@tanstack/react-query';
import { Pressable, StyleSheet, Text, View } from 'react-native';

export default function SignIn() {
  const colors = useColors();

  const { error, isPending, mutate } = useMutation({ mutationFn: signIn });

  return (
    <View style={[styles.screen, { backgroundColor: colors.background }]}>
      <Text style={[styles.title, { color: colors.foreground }]}>Lab</Text>
      <Pressable
        accessibilityRole='button'
        disabled={isPending}
        onPress={() => mutate()}
        style={[styles.button, { backgroundColor: colors.primary }]}
      >
        <Text style={[styles.label, { color: colors.primaryForeground }]}>
          Continue with Google
        </Text>
      </Pressable>
      {error && (
        <Text
          accessibilityRole='alert'
          style={{ color: colors.mutedForeground }}
        >
          {error.message}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  button: {
    borderRadius: 8,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  label: {
    fontSize: 15,
    fontWeight: '500',
  },
  screen: {
    alignItems: 'center',
    flex: 1,
    gap: 24,
    justifyContent: 'center',
    padding: 24,
  },
  title: {
    fontSize: 24,
    fontWeight: '600',
  },
});
