import { useColors } from '@/lib/colors';
import type { Gap, Row } from '@/lib/transcript';
import { assertNever } from '@lab/protocol/assert';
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

const styles = StyleSheet.create({
  bubble: {
    alignSelf: 'flex-end',
    borderCurve: 'continuous',
    borderRadius: 20,
    gap: 4,
    maxWidth: '85%',
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  message: { fontSize: 17, lineHeight: 24 },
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
  row: { paddingHorizontal: 20, paddingVertical: 8 },
  small: { fontSize: 15 },
});

type MessageRow = Extract<Row, { kind: 'message' }>;

function Message({ files, images, name, queued, text }: MessageRow) {
  const colors = useColors();

  const muted = [styles.small, { color: colors.mutedForeground }];

  return (
    <View
      style={[
        styles.bubble,
        { backgroundColor: colors.muted },
        queued && styles.queued,
      ]}
    >
      {name && <Text style={muted}>{name}</Text>}
      {images > 0 && (
        <Text style={muted}>{images === 1 ? 'Image' : `${images} images`}</Text>
      )}
      {files.map((file, index) => (
        <Text key={index} style={muted}>
          {file}
        </Text>
      ))}
      {text !== '' && (
        <Text selectable style={[styles.message, { color: colors.foreground }]}>
          {text}
        </Text>
      )}
      {queued && <Text style={muted}>Queued</Text>}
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

type TranscriptRowProps = {
  loading: boolean;
  onEarlier: () => void;
  onGap: (gap: Gap) => void;
  row: Row;
};

function RowContent({ loading, onEarlier, onGap, row }: TranscriptRowProps) {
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
    case 'gap':
      return (
        <More
          label='Load missing messages'
          loading={loading}
          onPress={() => onGap(row.gap)}
        />
      );
    case 'message':
      return <Message {...row} />;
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
