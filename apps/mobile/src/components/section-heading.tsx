import { useColors } from '@/lib/theme';
import { StyleSheet, Text } from 'react-native';

export function SectionHeading({ title }: { title: string }) {
  const colors = useColors();

  return (
    <Text
      accessibilityRole='header'
      style={[styles.heading, { color: colors.mutedForeground }]}
    >
      {title}
    </Text>
  );
}

const styles = StyleSheet.create({
  heading: {
    fontSize: 13,
    fontWeight: '500',
    paddingBottom: 4,
    paddingHorizontal: 16,
    paddingTop: 20,
  },
});
