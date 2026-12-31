import { useColors } from '@/lib/colors';
import { type DraftKey, useDraft, writeDraft } from '@/lib/drafts';
import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import { ImpactFeedbackStyle, impactAsync } from 'expo-haptics';
import {
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';

import { RoundButton } from './round-button';

export const LINE_HEIGHT = 20;

const glass = isLiquidGlassAvailable();

const styles = StyleSheet.create({
  box: {
    alignItems: 'flex-end',
    borderCurve: 'continuous',
    borderRadius: 24,
    flexDirection: 'row',
    gap: 8,
    padding: 6,
  },
  error: {
    borderCurve: 'continuous',
    borderRadius: 12,
    fontSize: 15,
    overflow: 'hidden',
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  input: {
    flex: 1,
    fontSize: 17,
    maxHeight: 180,
    paddingBottom: 8,
    paddingHorizontal: 12,
    paddingTop: 8,
  },
  wrap: { gap: 8, paddingHorizontal: 12, paddingTop: 8 },
});

export function Composer({
  autoFocus,
  draftKey,
  error,
  onSend,
  onStop,
  placeholder = 'Ask anything…',
  running,
  sending,
  stopping,
}: {
  autoFocus: boolean;
  draftKey: DraftKey;
  error?: string;
  onSend: (content: string) => void;
  onStop: () => void;
  placeholder?: string;
  running: boolean;
  sending: boolean;
  stopping: boolean;
}) {
  const colors = useColors();

  const { fontScale } = useWindowDimensions();

  const draft = useDraft(draftKey);

  const content = draft.trim();

  const send = () => {
    writeDraft(draftKey, '');
    void impactAsync(ImpactFeedbackStyle.Light);
    onSend(content);
  };

  return (
    <View style={styles.wrap}>
      {error && (
        <Text
          accessibilityLiveRegion='polite'
          accessibilityRole='alert'
          style={[
            styles.error,
            { backgroundColor: colors.background, color: colors.destructive },
          ]}
        >
          {error}
        </Text>
      )}
      <GlassView
        isInteractive
        style={[
          styles.box,
          !glass && {
            backgroundColor: colors.card,
            borderColor: colors.border,
            borderWidth: 1,
          },
        ]}
      >
        <TextInput
          accessibilityLabel='Message'
          autoFocus={autoFocus}
          multiline
          onChangeText={(text) => writeDraft(draftKey, text)}
          placeholder={placeholder}
          placeholderTextColor={colors.mutedForeground}
          style={[
            styles.input,
            {
              color: colors.foreground,
              minHeight: LINE_HEIGHT * Math.max(1, fontScale) + 16,
            },
          ]}
          value={draft}
        />
        {running && content === '' ? (
          <RoundButton
            disabled={stopping}
            icon='stop.fill'
            label='Stop'
            onPress={onStop}
          />
        ) : (
          <RoundButton
            disabled={content === '' || sending}
            icon='arrow.up'
            label='Send'
            onPress={send}
          />
        )}
      </GlassView>
    </View>
  );
}
