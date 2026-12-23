import type { Chat } from '@/lib/chats';
import { useColors } from '@/lib/theme';
import {
  activityLabels,
  chatActivity,
  conversationTitle,
} from '@lab/client/chats';
import { Link } from 'expo-router';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { ListRow } from './list-link';

export function ChatLink({ chat }: { chat: Chat }) {
  const colors = useColors();

  const activity = chatActivity(chat);

  const attention = activity === 'unread' || activity === 'waiting';

  const title = conversationTitle(chat.title);

  return (
    <Link href={`/c/${chat.id}`} asChild>
      <Pressable
        accessibilityLabel={title}
        accessibilityRole='link'
        accessibilityValue={{ text: activityLabels[activity] }}
      >
        {({ pressed }) => (
          <ListRow
            bold={attention}
            label={title}
            pressed={pressed}
            status={
              <>
                {activity === 'running' && <ActivityIndicator size='small' />}
                {attention && (
                  <View
                    style={[styles.dot, { backgroundColor: colors.attention }]}
                  />
                )}
              </>
            }
          />
        )}
      </Pressable>
    </Link>
  );
}

const styles = StyleSheet.create({
  dot: {
    borderRadius: 2,
    height: 8,
    width: 8,
  },
});
