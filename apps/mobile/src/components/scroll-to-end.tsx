import { useColors } from '@/lib/colors';
import type { LegendListRef } from '@legendapp/list/react-native';
import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import { SymbolView } from 'expo-symbols';
import { type RefObject, useEffect, useState } from 'react';
import { Pressable, StyleSheet } from 'react-native';

const glass = isLiquidGlassAvailable();

const styles = StyleSheet.create({
  button: {
    alignItems: 'center',
    height: 44,
    justifyContent: 'center',
    width: 44,
  },
  round: { alignSelf: 'center', borderRadius: 22 },
});

export function ScrollToEnd({
  list,
  onPress,
}: {
  list: RefObject<LegendListRef | null>;
  onPress: () => void;
}) {
  const colors = useColors();

  const [away, setAway] = useState(false);

  useEffect(
    () =>
      list.current
        ?.getState()
        .listen('isWithinMaintainScrollAtEndThreshold', (near) =>
          setAway(!near)
        ),
    [list]
  );

  return away ? (
    <GlassView
      isInteractive
      style={[
        styles.round,
        !glass && {
          backgroundColor: colors.card,
          borderColor: colors.border,
          borderWidth: 1,
        },
      ]}
    >
      <Pressable
        accessibilityLabel='Scroll to the latest message'
        accessibilityRole='button'
        onPress={onPress}
        style={styles.button}
      >
        <SymbolView
          name='arrow.down'
          size={18}
          tintColor={colors.foreground}
          weight='semibold'
        />
      </Pressable>
    </GlassView>
  ) : null;
}
