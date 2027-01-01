import { useColors } from '@/lib/colors';
import { imageUri } from '@/lib/images';
import type { Attachment } from '@lab/protocol/schemas';
import { SymbolView } from 'expo-symbols';
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';

import { CHIP_SIZE, FileChip } from './file-chip';

const styles = StyleSheet.create({
  file: { paddingRight: 20 },
  image: {
    ...StyleSheet.absoluteFill,
    borderCurve: 'continuous',
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
  },
  previews: { gap: 8, padding: 6 },
  remove: { position: 'absolute', right: 4, top: 4 },
  tile: {
    borderCurve: 'continuous',
    borderRadius: 16,
    height: CHIP_SIZE,
    justifyContent: 'center',
    minWidth: CHIP_SIZE,
    overflow: 'hidden',
  },
});

function Preview({
  attachment,
  onRemove,
}: {
  attachment: Attachment;
  onRemove: () => void;
}) {
  const colors = useColors();

  return (
    <View style={[styles.tile, { backgroundColor: colors.muted }]}>
      {attachment.type === 'image' ? (
        <Image
          accessibilityLabel={attachment.name}
          accessible
          source={{ uri: imageUri(attachment) }}
          style={[styles.image, { borderColor: colors.border }]}
        />
      ) : (
        <View style={styles.file}>
          <FileChip
            name={attachment.name}
            uploadId={
              attachment.type === 'file' ? attachment.uploadId : undefined
            }
          />
        </View>
      )}
      <Pressable
        accessibilityLabel={`Remove ${attachment.name}`}
        accessibilityRole='button'
        hitSlop={10}
        onPress={onRemove}
        style={styles.remove}
      >
        <SymbolView
          colors={['white', 'rgba(0, 0, 0, 0.6)']}
          name='xmark.circle.fill'
          size={20}
          type='palette'
        />
      </Pressable>
    </View>
  );
}

export function AttachmentPreviews({
  attachments,
  loading,
  onChange,
}: {
  attachments: readonly Attachment[];
  loading: boolean;
  onChange: (attachments: Attachment[]) => void;
}) {
  const colors = useColors();

  if (attachments.length === 0 && !loading) {
    return null;
  }

  return (
    <ScrollView
      contentContainerStyle={styles.previews}
      horizontal
      keyboardShouldPersistTaps='handled'
      showsHorizontalScrollIndicator={false}
    >
      {attachments.map((attachment, index) => (
        <Preview
          key={index}
          attachment={attachment}
          onRemove={() =>
            onChange(attachments.filter((other) => other !== attachment))
          }
        />
      ))}
      {loading && (
        <View style={[styles.tile, { backgroundColor: colors.muted }]}>
          <ActivityIndicator accessibilityLabel='Loading' />
        </View>
      )}
    </ScrollView>
  );
}
