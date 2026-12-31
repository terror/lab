import type { ReactNode } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import { useReanimatedKeyboardAnimation } from 'react-native-keyboard-controller';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export function AboveKeyboard({
  children,
  style,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const { height, progress } = useReanimatedKeyboardAnimation();
  const { bottom } = useSafeAreaInsets();

  const lifted = useAnimatedStyle(
    () => ({
      transform: [
        {
          translateY:
            height.value === 0 ? 0 : height.value + bottom * progress.value,
        },
      ],
    }),
    [bottom]
  );

  return (
    <Animated.View pointerEvents='box-none' style={[style, lifted]}>
      {children}
    </Animated.View>
  );
}
