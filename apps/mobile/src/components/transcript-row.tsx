import { useColors } from '@/lib/colors';
import { messageImageUri } from '@/lib/images';
import { type Reader, speakerOf } from '@/lib/speakers';
import type { Row } from '@/lib/transcript';
import { assertNever } from '@lab/protocol/assert';
import type { Gap } from '@lab/sdk/chat';
import { SymbolView } from 'expo-symbols';
import { memo } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { AnswerActions } from './answer-actions';
import { Markdown } from './markdown';
import { MessageImages } from './message-images';

const styles = StyleSheet.create({
  bubble: {
    borderCurve: 'continuous',
    borderRadius: 20,
    gap: 4,
    maxWidth: '85%',
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  failure: { alignItems: 'flex-start', gap: 12, marginBottom: 8 },
  message: { alignItems: 'flex-start', gap: 6 },
  messageText: { fontSize: 17, lineHeight: 24 },
  mine: { alignItems: 'flex-end' },
  more: { alignSelf: 'center', padding: 12 },
  queued: { opacity: 0.6 },
  receipt: {
    borderCurve: 'continuous',
    borderRadius: 14,
    flexDirection: 'row',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  receiptAnswer: { flexShrink: 1, fontSize: 15, fontWeight: '600' },
  receiptPrompt: { flex: 1, fontSize: 15 },
  retry: {
    alignItems: 'center',
    borderCurve: 'continuous',
    borderRadius: 22,
    flexDirection: 'row',
    gap: 8,
    minHeight: 44,
    paddingHorizontal: 18,
    paddingVertical: 10,
  },
  retryLabel: { fontSize: 16, fontWeight: '600' },
  row: { paddingHorizontal: 20, paddingVertical: 8 },
  small: { fontSize: 15 },
});

type MessageRow = Extract<Row, { kind: 'message' }>;

function Message({
  chatId,
  files,
  images,
  queued,
  reader,
  sender,
  text,
}: MessageRow & { chatId: number; reader: Reader }) {
  const colors = useColors();

  const muted = [styles.small, { color: colors.mutedForeground }];

  const { mine, name } = speakerOf(sender, reader);

  const wordless = files.length === 0 && text === '' && !queued;

  return (
    <View
      style={[styles.message, mine && styles.mine, queued && styles.queued]}
    >
      {name && <Text style={muted}>{name}</Text>}
      {images.length > 0 && (
        <MessageImages
          uris={images.map((image) => messageImageUri(chatId, image))}
        />
      )}
      {!wordless && (
        <View style={[styles.bubble, { backgroundColor: colors.muted }]}>
          {files.map((file, index) => (
            <Text key={index} style={muted}>
              {file}
            </Text>
          ))}
          {text !== '' && (
            <Text
              selectable
              style={[styles.messageText, { color: colors.foreground }]}
            >
              {text}
            </Text>
          )}
          {queued && <Text style={muted}>Queued</Text>}
        </View>
      )}
    </View>
  );
}

function More({
  label,
  loading,
  onPress,
}: {
  label: string;
  loading: boolean;
  onPress: () => void;
}) {
  const colors = useColors();

  return (
    <Pressable
      accessibilityRole='button'
      disabled={loading}
      onPress={onPress}
      style={styles.more}
    >
      {loading ? (
        <ActivityIndicator accessibilityLabel='Loading' />
      ) : (
        <Text style={[styles.small, { color: colors.link }]}>{label}</Text>
      )}
    </Pressable>
  );
}

function Failure({
  onRetry,
  retrying,
  text,
}: {
  onRetry: (() => void) | undefined;
  retrying: boolean;
  text: string;
}) {
  const colors = useColors();

  return (
    <View style={styles.failure}>
      <Text style={[styles.small, { color: colors.mutedForeground }]}>
        {text}
      </Text>
      {onRetry && (
        <Pressable
          accessibilityLabel='Retry'
          accessibilityRole='button'
          accessibilityState={{ busy: retrying, disabled: retrying }}
          disabled={retrying}
          onPress={onRetry}
          style={({ pressed }) => [
            styles.retry,
            { backgroundColor: colors.muted },
            (pressed || retrying) && { opacity: 0.5 },
          ]}
        >
          <SymbolView
            name='arrow.counterclockwise'
            size={16}
            tintColor={colors.foreground}
          />
          <Text style={[styles.retryLabel, { color: colors.foreground }]}>
            Retry
          </Text>
        </Pressable>
      )}
    </View>
  );
}

type TranscriptRowProps = {
  chatId: number;
  loading: boolean;
  onEarlier: () => void;
  onGap: (gap: Gap) => void;
  onRetry: (() => void) | undefined;
  reader: Reader;
  retrying: boolean;
  row: Row;
};

function RowContent({
  chatId,
  loading,
  onEarlier,
  onGap,
  onRetry,
  reader,
  retrying,
  row,
}: TranscriptRowProps) {
  const colors = useColors();

  const muted = [styles.small, { color: colors.mutedForeground }];

  switch (row.kind) {
    case 'answer':
      return (
        <>
          <Markdown streaming={row.streaming} text={row.text} />
          {row.done && <AnswerActions text={row.text} />}
        </>
      );
    case 'earlier':
      return (
        <More
          label='Load earlier messages'
          loading={loading}
          onPress={onEarlier}
        />
      );
    case 'failure':
      return (
        <Failure
          onRetry={row.retry ? onRetry : undefined}
          retrying={retrying}
          text={row.text}
        />
      );
    case 'gap':
      return (
        <More
          label='Load missing messages'
          loading={loading}
          onPress={() => onGap(row.gap)}
        />
      );
    case 'message':
      return <Message {...row} chatId={chatId} reader={reader} />;
    case 'notice':
      return <Text style={muted}>{row.text}</Text>;
    case 'receipt':
      return (
        <View style={[styles.receipt, { backgroundColor: colors.panel }]}>
          <Text
            numberOfLines={2}
            style={[styles.receiptPrompt, { color: colors.mutedForeground }]}
          >
            {row.prompt}
          </Text>
          <Text
            numberOfLines={2}
            style={[styles.receiptAnswer, { color: colors.foreground }]}
          >
            {row.answer}
          </Text>
        </View>
      );
    case 'steps':
      return (
        <Text style={muted}>
          {row.count === 1 ? 'Used a tool' : `Used ${row.count} tools`}
        </Text>
      );
    default:
      return assertNever(row);
  }
}

export const TranscriptRow = memo(function TranscriptRow(
  props: TranscriptRowProps
) {
  return (
    <View style={styles.row}>
      <RowContent {...props} />
    </View>
  );
});
