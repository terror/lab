import { useSend } from '@/lib/chats';
import { useColors } from '@/lib/colors';
import { Image, StyleSheet, Text, View } from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import mark from '../../assets/mark.png';
import { AboveKeyboard } from './above-keyboard';
import { Composer } from './composer';

const styles = StyleSheet.create({
  greeting: {
    fontSize: 30,
    fontWeight: '600',
    letterSpacing: -0.6,
    textAlign: 'center',
  },
  mark: { height: 44, width: 44 },
  page: { flex: 1 },
  welcome: {
    alignItems: 'center',
    flex: 1,
    gap: 20,
    justifyContent: 'center',
    padding: 32,
  },
});

export function NewChat({ onCreated }: { onCreated: (id: number) => void }) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const send = useSend('new');

  return (
    <View style={styles.page}>
      <KeyboardAvoidingView behavior='padding' style={styles.welcome}>
        <Image source={mark} style={styles.mark} />
        <Text
          accessibilityRole='header'
          style={[styles.greeting, { color: colors.foreground }]}
        >
          What can I help with?
        </Text>
      </KeyboardAvoidingView>
      <AboveKeyboard>
        <View
          style={{
            paddingBottom: insets.bottom + 8,
            paddingLeft: insets.left,
            paddingRight: insets.right,
          }}
        >
          <Composer
            autoFocus
            draftKey='new'
            error={send.error?.message}
            onSend={(content) => send.mutate(content, { onSuccess: onCreated })}
            onStop={() => {}}
            running={false}
            sending={send.isPending}
            stopping={false}
          />
        </View>
      </AboveKeyboard>
    </View>
  );
}
