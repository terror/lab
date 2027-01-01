import { useColors } from '@/lib/colors';
import { SymbolView } from 'expo-symbols';
import { useState } from 'react';
import {
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

const styles = StyleSheet.create({
  close: { position: 'absolute' },
  image: {
    borderCurve: 'continuous',
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
  },
  images: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  screen: { backgroundColor: 'black', flex: 1 },
});

function ImageScreen({ onClose, uri }: { onClose: () => void; uri: string }) {
  const insets = useSafeAreaInsets();
  const { height, width } = useWindowDimensions();

  return (
    <View style={styles.screen}>
      <ScrollView
        centerContent
        contentInsetAdjustmentBehavior='never'
        maximumZoomScale={5}
        showsHorizontalScrollIndicator={false}
        showsVerticalScrollIndicator={false}
      >
        <Image
          accessibilityLabel='Image'
          accessible
          resizeMode='contain'
          source={{ uri }}
          style={{ height, width }}
        />
      </ScrollView>
      <Pressable
        accessibilityLabel='Close'
        accessibilityRole='button'
        hitSlop={12}
        onPress={onClose}
        style={[
          styles.close,
          { right: insets.right + 16, top: insets.top + 8 },
        ]}
      >
        <SymbolView
          colors={['white', 'rgba(120, 120, 120, 0.6)']}
          name='xmark.circle.fill'
          size={32}
          type='palette'
        />
      </Pressable>
    </View>
  );
}

export function MessageImages({ uris }: { uris: readonly string[] }) {
  const colors = useColors();

  const [open, setOpen] = useState<string>();

  const close = () => setOpen(undefined);

  const size = uris.length === 1 ? 220 : 108;

  return (
    <View style={styles.images}>
      {uris.map((uri, index) => (
        <Pressable
          key={index}
          accessibilityLabel='Image'
          accessibilityRole='imagebutton'
          onPress={() => setOpen(uri)}
        >
          <Image
            source={{ uri }}
            style={[
              styles.image,
              {
                backgroundColor: colors.muted,
                borderColor: colors.border,
                height: size,
                width: size,
              },
            ]}
          />
        </Pressable>
      ))}
      <Modal
        animationType='fade'
        onRequestClose={close}
        supportedOrientations={['portrait', 'landscape']}
        visible={open !== undefined}
      >
        {open !== undefined && <ImageScreen onClose={close} uri={open} />}
      </Modal>
    </View>
  );
}
