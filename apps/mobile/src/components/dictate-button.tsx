import { useColors } from '@/lib/colors';
import type { useDictation } from '@/lib/dictation';
import { ImpactFeedbackStyle, impactAsync } from 'expo-haptics';
import { type AnimationSpec, SymbolView } from 'expo-symbols';
import { ActivityIndicator, Pressable, StyleSheet } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';

const pulse: AnimationSpec = { effect: { type: 'pulse' }, repeating: true };

const styles = StyleSheet.create({
  button: {
    alignItems: 'center',
    borderRadius: 18,
    height: 36,
    justifyContent: 'center',
    width: 36,
  },
});

export function DictateButton({
  dictation: { cancel, start, state, stop },
}: {
  dictation: ReturnType<typeof useDictation>;
}) {
  const colors = useColors();

  const still = useReducedMotion();

  const listening = state === 'listening';

  const actions = { idle: start, listening: stop, opening: cancel };

  return (
    <Pressable
      accessibilityLabel={state === 'idle' ? 'Dictate' : 'Stop dictation'}
      accessibilityRole='button'
      hitSlop={8}
      onPress={() => {
        void impactAsync(ImpactFeedbackStyle.Light);
        actions[state]();
      }}
      style={({ pressed }) => [
        styles.button,
        listening && { backgroundColor: colors.primary },
        pressed && { opacity: 0.6 },
      ]}
    >
      {state === 'opening' ? (
        <ActivityIndicator size='small' />
      ) : (
        <SymbolView
          animationSpec={listening && !still ? pulse : undefined}
          name={listening ? 'mic.fill' : 'mic'}
          size={20}
          tintColor={listening ? colors.primaryForeground : colors.foreground}
        />
      )}
    </Pressable>
  );
}
