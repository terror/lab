import type { useAttach } from '@/lib/attach';
import { useColors } from '@/lib/colors';
import { Button, Host, Image, Menu } from '@expo/ui/swift-ui';
import {
  accessibilityLabel,
  contentShape,
  disabled,
  frame,
  shapes,
} from '@expo/ui/swift-ui/modifiers';

const SIZE = 36;

export function AttachButton({
  busy,
  onAttach,
}: {
  busy: boolean;
  onAttach: ReturnType<typeof useAttach>['mutate'];
}) {
  const colors = useColors();

  return (
    <Host style={{ height: SIZE, width: SIZE }}>
      <Menu
        label={
          <Image
            color={colors.foreground}
            modifiers={[
              frame({ height: SIZE, width: SIZE }),
              contentShape(shapes.circle()),
            ]}
            size={18}
            systemName='plus'
          />
        }
        modifiers={[accessibilityLabel('Attach'), disabled(busy)]}
      >
        <Button
          label='Take photo'
          onPress={() => onAttach('camera')}
          systemImage='camera'
        />
        <Button
          label='Choose photos'
          onPress={() => onAttach('photos')}
          systemImage='photo.on.rectangle'
        />
        <Button
          label='Choose files'
          onPress={() => onAttach('files')}
          systemImage='folder'
        />
      </Menu>
    </Host>
  );
}
