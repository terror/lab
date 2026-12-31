import { useColors } from '@/lib/colors';
import {
  type Draft,
  type DraftKey,
  clearDraft,
  useDraft,
  writeDraft,
} from '@/lib/drafts';
import { useAttachPhotos } from '@/lib/photos';
import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import { ImpactFeedbackStyle, impactAsync } from 'expo-haptics';
import {
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';

import { AttachButton } from './attach-button';
import { AttachmentPreviews } from './attachment-previews';
import { RoundButton } from './round-button';

export const LINE_HEIGHT = 20;

const glass = isLiquidGlassAvailable();

const styles = StyleSheet.create({
  box: { borderCurve: 'continuous', borderRadius: 24, padding: 6 },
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
    paddingHorizontal: 4,
    paddingTop: 8,
  },
  line: { alignItems: 'flex-end', flexDirection: 'row', gap: 4 },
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
  onSend: (draft: Draft) => void;
  onStop: () => void;
  placeholder?: string;
  running: boolean;
  sending: boolean;
  stopping: boolean;
}) {
  const colors = useColors();

  const { fontScale } = useWindowDimensions();

  const draft = useDraft(draftKey);

  const attach = useAttachPhotos(draftKey);

  const content = draft.content.trim();

  const empty = content === '' && draft.attachments.length === 0;

  const send = () => {
    clearDraft(draftKey);
    void impactAsync(ImpactFeedbackStyle.Light);
    onSend({ attachments: draft.attachments, content });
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
        <AttachmentPreviews
          attachments={draft.attachments}
          loading={attach.isPending}
          onChange={(attachments) => writeDraft(draftKey, { attachments })}
        />
        <View style={styles.line}>
          <AttachButton busy={attach.isPending} onAttach={attach.mutate} />
          <TextInput
            accessibilityLabel='Message'
            autoFocus={autoFocus}
            multiline
            onChangeText={(text) => writeDraft(draftKey, { content: text })}
            placeholder={placeholder}
            placeholderTextColor={colors.mutedForeground}
            style={[
              styles.input,
              {
                color: colors.foreground,
                minHeight: LINE_HEIGHT * Math.max(1, fontScale) + 16,
              },
            ]}
            value={draft.content}
          />
          {running && empty ? (
            <RoundButton
              disabled={stopping}
              icon='stop.fill'
              label='Stop'
              onPress={onStop}
            />
          ) : (
            <RoundButton
              disabled={empty || sending || attach.isPending}
              icon='arrow.up'
              label='Send'
              onPress={send}
            />
          )}
        </View>
      </GlassView>
    </View>
  );
}
