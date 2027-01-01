import { type SentFile, useOpenFile } from '@/lib/open-file';
import { Pressable } from 'react-native';

import { FileChip } from './file-chip';

function MessageFile({
  chatId,
  name,
  uploadId,
}: SentFile & { chatId: number }) {
  const { isPending, mutate: open } = useOpenFile(chatId);

  if (uploadId === undefined) {
    return <FileChip name={name} />;
  }

  return (
    <Pressable
      accessibilityLabel={`Open ${name}`}
      accessibilityRole='button'
      disabled={isPending}
      onPress={() => open({ name, uploadId })}
      style={({ pressed }) => pressed && { opacity: 0.6 }}
    >
      <FileChip busy={isPending} name={name} uploadId={uploadId} />
    </Pressable>
  );
}

export function MessageFiles({
  chatId,
  files,
}: {
  chatId: number;
  files: readonly SentFile[];
}) {
  return files.map((file, index) => (
    <MessageFile key={index} {...file} chatId={chatId} />
  ));
}
