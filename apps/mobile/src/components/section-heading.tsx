import { useColors } from '@/lib/theme';
import { Pressable, StyleSheet, Text, View } from 'react-native';

export type SectionAction = { label: string; onPress: () => void };

export function SectionHeading({
  action,
  title,
}: {
  action?: SectionAction;
  title: string;
}) {
  const colors = useColors();

  const color = colors.mutedForeground;

  return (
    <View style={styles.heading}>
      <Text accessibilityRole='header' style={[styles.title, { color }]}>
        {title}
      </Text>
      {action && (
        <Pressable
          accessibilityLabel={action.label}
          accessibilityRole='button'
          hitSlop={12}
          onPress={action.onPress}
        >
          <Text style={[styles.action, { color }]}>+</Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  action: {
    fontSize: 20,
    lineHeight: 20,
  },
  heading: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingBottom: 4,
    paddingHorizontal: 16,
    paddingTop: 20,
  },
  title: {
    fontSize: 13,
    fontWeight: '500',
  },
});
