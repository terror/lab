import { useColors } from '@/lib/colors';
import { setStringAsync } from 'expo-clipboard';
import { NotificationFeedbackType, notificationAsync } from 'expo-haptics';
import { type SFSymbol, SymbolView } from 'expo-symbols';
import { useEffect, useState } from 'react';
import { Alert, Pressable, Share, StyleSheet, View } from 'react-native';

const styles = StyleSheet.create({
  action: {
    alignItems: 'center',
    height: 44,
    justifyContent: 'center',
    width: 40,
  },
  // Lines the first icon up with the text above it.
  row: { flexDirection: 'row', marginBottom: -8, marginLeft: -11 },
});

function Action({
  icon,
  label,
  onPress,
}: {
  icon: SFSymbol;
  label: string;
  onPress: () => void;
}) {
  const colors = useColors();

  return (
    <Pressable
      accessibilityLabel={label}
      accessibilityRole='button'
      onPress={onPress}
      style={({ pressed }) => [styles.action, pressed && { opacity: 0.4 }]}
    >
      <SymbolView name={icon} size={18} tintColor={colors.mutedForeground} />
    </Pressable>
  );
}

export function AnswerActions({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) {
      return undefined;
    }

    const timer = setTimeout(() => setCopied(false), 1500);

    return () => clearTimeout(timer);
  }, [copied]);

  const copy = async () => {
    try {
      await setStringAsync(text);
      setCopied(true);
      await notificationAsync(NotificationFeedbackType.Success);
    } catch {
      Alert.alert('Couldn’t copy');
    }
  };

  return (
    <View style={styles.row}>
      <Action
        icon={copied ? 'checkmark' : 'doc.on.doc'}
        label={copied ? 'Copied' : 'Copy'}
        onPress={() => void copy()}
      />
      <Action
        icon='square.and.arrow.up'
        label='Share'
        onPress={() => {
          Share.share({ message: text }).catch(() =>
            Alert.alert('Couldn’t share')
          );
        }}
      />
    </View>
  );
}
