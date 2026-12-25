import { useColors } from '@/lib/theme';
import { Link } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

export function ListRow({
  bold = false,
  color,
  label,
  pressed,
  status,
}: {
  bold?: boolean;
  color?: string;
  label: string;
  pressed: boolean;
  status?: ReactNode;
}) {
  const colors = useColors();

  return (
    <View style={[styles.row, pressed && { backgroundColor: colors.muted }]}>
      <Text
        numberOfLines={1}
        style={[
          styles.label,
          {
            color: color ?? colors.foreground,
            fontWeight: bold ? '600' : '400',
          },
        ]}
      >
        {label}
      </Text>
      {status}
    </View>
  );
}

export function ListLink({ href, label }: { href: string; label: string }) {
  return (
    <Link href={href} asChild>
      <Pressable accessibilityRole='link'>
        {({ pressed }) => <ListRow label={label} pressed={pressed} />}
      </Pressable>
    </Link>
  );
}

export function RowButton({
  color,
  label,
  onPress,
}: {
  color?: string;
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable accessibilityRole='button' onPress={onPress}>
      {({ pressed }) => (
        <ListRow color={color} label={label} pressed={pressed} />
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  label: {
    flex: 1,
    fontSize: 16,
  },
  row: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
});
