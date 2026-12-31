import { Button } from '@/components/button';
import { useColors } from '@/lib/colors';
import { signIn } from '@/lib/sign-in';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { Image, StyleSheet, Text, TextInput, View } from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';

import mark from '../../assets/mark.png';

// Keeps Continue above the keyboard too, not only the field.
const BUTTON_ROOM = 90;

const styles = StyleSheet.create({
  error: { fontSize: 15 },
  field: {
    borderCurve: 'continuous',
    borderRadius: 14,
    fontSize: 17,
    minHeight: 50,
    paddingHorizontal: 16,
  },
  form: { gap: 12 },
  mark: { height: 56, width: 56 },
  page: { flexGrow: 1, gap: 24, justifyContent: 'center', padding: 24 },
  text: { fontSize: 17 },
  title: { fontSize: 28, fontWeight: '700' },
  words: { gap: 6 },
});

export default function SignIn() {
  const colors = useColors();

  const [address, setAddress] = useState('');

  const { error, isPending, mutate } = useMutation({ mutationFn: signIn });

  return (
    <KeyboardAwareScrollView
      bottomOffset={BUTTON_ROOM}
      contentContainerStyle={styles.page}
      keyboardShouldPersistTaps='handled'
    >
      <Image
        accessibilityIgnoresInvertColors
        source={mark}
        style={styles.mark}
      />
      <View style={styles.words}>
        <Text
          accessibilityRole='header'
          style={[styles.title, { color: colors.foreground }]}
        >
          Where is your Lab?
        </Text>
        <Text style={[styles.text, { color: colors.mutedForeground }]}>
          Enter the address you open it at in your browser.
        </Text>
      </View>
      <View style={styles.form}>
        <TextInput
          accessibilityLabel='Address'
          autoCapitalize='none'
          autoCorrect={false}
          editable={!isPending}
          inputMode='url'
          onChangeText={setAddress}
          onSubmitEditing={() => mutate(address)}
          placeholder='lab.example.com'
          placeholderTextColor={colors.mutedForeground}
          returnKeyType='go'
          style={[
            styles.field,
            { backgroundColor: colors.muted, color: colors.foreground },
          ]}
          value={address}
        />
        {error && (
          <Text
            accessibilityRole='alert'
            style={[styles.error, { color: colors.destructive }]}
          >
            {error.message}
          </Text>
        )}
        <Button
          busy={isPending}
          label='Continue'
          onPress={() => mutate(address)}
        />
      </View>
    </KeyboardAwareScrollView>
  );
}
