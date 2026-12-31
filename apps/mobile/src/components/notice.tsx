import { useColors } from '@/lib/colors';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { Button } from './button';

const styles = StyleSheet.create({
  notice: {
    alignItems: 'center',
    flex: 1,
    gap: 16,
    justifyContent: 'center',
    padding: 32,
  },
  text: { fontSize: 17, textAlign: 'center' },
});

export function Loading() {
  return (
    <View style={styles.notice}>
      <ActivityIndicator accessibilityLabel='Loading' />
    </View>
  );
}

export function Notice({
  action,
  text,
}: {
  action?: { label: string; onPress: () => void };
  text: string;
}) {
  const colors = useColors();

  return (
    <View style={styles.notice}>
      <Text style={[styles.text, { color: colors.mutedForeground }]}>
        {text}
      </Text>
      {action && <Button label={action.label} onPress={action.onPress} />}
    </View>
  );
}
