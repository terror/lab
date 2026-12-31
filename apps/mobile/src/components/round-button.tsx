import { useColors } from '@/lib/colors';
import { SymbolView } from 'expo-symbols';
import { Pressable, StyleSheet } from 'react-native';

const styles = StyleSheet.create({
  round: {
    alignItems: 'center',
    borderRadius: 18,
    height: 36,
    justifyContent: 'center',
    width: 36,
  },
});

export function RoundButton({
  disabled = false,
  icon,
  label,
  onPress,
}: {
  disabled?: boolean;
  icon: 'arrow.up' | 'stop.fill';
  label: string;
  onPress: () => void;
}) {
  const colors = useColors();

  return (
    <Pressable
      accessibilityLabel={label}
      accessibilityRole='button'
      accessibilityState={{ disabled }}
      disabled={disabled}
      hitSlop={8}
      onPress={onPress}
      style={({ pressed }) => [
        styles.round,
        { backgroundColor: colors.primary, opacity: disabled ? 0.3 : 1 },
        pressed && { opacity: 0.7 },
      ]}
    >
      <SymbolView
        name={icon}
        size={18}
        tintColor={colors.primaryForeground}
        weight='semibold'
      />
    </Pressable>
  );
}
