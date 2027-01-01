import { useColors } from '@/lib/colors';
import { thumbnailUri } from '@/lib/images';
import { SymbolView } from 'expo-symbols';
import { ActivityIndicator, Image, StyleSheet, Text, View } from 'react-native';

export const CHIP_SIZE = 64;

const styles = StyleSheet.create({
  chip: {
    alignItems: 'center',
    borderCurve: 'continuous',
    borderRadius: 16,
    flexDirection: 'row',
    gap: 10,
    height: CHIP_SIZE,
    maxWidth: 220,
    paddingHorizontal: 8,
  },
  icon: {
    alignItems: 'center',
    borderCurve: 'continuous',
    borderRadius: 8,
    height: CHIP_SIZE - 16,
    justifyContent: 'center',
    overflow: 'hidden',
    width: 40,
  },
  name: { flexShrink: 1, fontSize: 14, paddingRight: 6 },
});

export function FileChip({
  busy = false,
  name,
  uploadId,
}: {
  busy?: boolean;
  name: string;
  uploadId?: string;
}) {
  const colors = useColors();

  return (
    <View style={[styles.chip, { backgroundColor: colors.muted }]}>
      <View style={[styles.icon, { backgroundColor: colors.card }]}>
        <SymbolView
          name='doc.text'
          size={20}
          tintColor={colors.mutedForeground}
        />
        {uploadId !== undefined && (
          <Image
            source={{ uri: thumbnailUri(uploadId) }}
            style={StyleSheet.absoluteFill}
          />
        )}
        {busy && (
          <View
            style={[
              StyleSheet.absoluteFill,
              styles.icon,
              { backgroundColor: colors.card },
            ]}
          >
            <ActivityIndicator accessibilityLabel='Loading' size='small' />
          </View>
        )}
      </View>
      <Text
        numberOfLines={2}
        style={[styles.name, { color: colors.foreground }]}
      >
        {name}
      </Text>
    </View>
  );
}
