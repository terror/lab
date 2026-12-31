import type { ListedChat } from '@/lib/chat-sections';
import { useChangeChat } from '@/lib/chats';
import { useColors } from '@/lib/colors';
import type { ListedActivity } from '@lab/protocol/activity';
import { assertNever } from '@lab/protocol/assert';
import { conversationTitle } from '@lab/protocol/chats';
import { Link } from 'expo-router';
import { memo } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';

const styles = StyleSheet.create({
  bold: { fontWeight: '600' },
  dot: { borderRadius: 2, height: 8, width: 8 },
  heading: {
    fontSize: 15,
    fontWeight: '600',
    paddingBottom: 4,
    paddingHorizontal: 16,
    paddingTop: 16,
  },
  row: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 12,
    minHeight: 52,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  title: { flex: 1, fontSize: 17 },
});

const spoken = {
  idle: undefined,
  running: 'Working',
  unread: 'Unread',
  waiting: 'Needs you',
} satisfies Record<ListedActivity, string | undefined>;

function Mark({ activity }: { activity: ListedActivity }) {
  const colors = useColors();

  switch (activity) {
    case 'running':
      return <ActivityIndicator size='small' />;
    case 'unread':
    case 'waiting':
      return (
        <View style={[styles.dot, { backgroundColor: colors.attention }]} />
      );
    case 'idle':
      return null;
    default:
      return assertNever(activity);
  }
}

export function ChatListHeading({ title }: { title: string }) {
  const colors = useColors();

  return (
    <Text
      accessibilityRole='header'
      style={[styles.heading, { color: colors.mutedForeground }]}
    >
      {title}
    </Text>
  );
}

export const ChatListRow = memo(function ChatListRow({
  chat,
}: {
  chat: ListedChat;
}) {
  const colors = useColors();

  const { mutate: change } = useChangeChat(chat.id);

  const title = conversationTitle(chat.title);

  return (
    <Link
      asChild
      href={{ params: { id: String(chat.id) }, pathname: '/chat/[id]' }}
    >
      <Link.Trigger>
        <Pressable
          accessibilityLabel={[title, spoken[chat.activity]]
            .filter(Boolean)
            .join(', ')}
          accessibilityRole='button'
        >
          {({ pressed }) => (
            <View
              style={[
                styles.row,
                {
                  backgroundColor: pressed ? colors.muted : colors.background,
                },
              ]}
            >
              <Text
                numberOfLines={1}
                style={[
                  styles.title,
                  { color: colors.foreground },
                  chat.activity === 'unread' && styles.bold,
                ]}
              >
                {title}
              </Text>
              <Mark activity={chat.activity} />
            </View>
          )}
        </Pressable>
      </Link.Trigger>
      <Link.Preview />
      {chat.pinned !== undefined && (
        <Link.Menu>
          <Link.MenuAction
            icon={chat.pinned ? 'pin.slash' : 'pin'}
            onPress={() => change({ pinned: !chat.pinned })}
          >
            {chat.pinned ? 'Unpin' : 'Pin'}
          </Link.MenuAction>
          <Link.MenuAction
            icon='pencil'
            onPress={() =>
              Alert.prompt(
                'Rename chat',
                undefined,
                (typed) => {
                  if (typed.trim()) {
                    change({ title: typed.trim() });
                  }
                },
                'plain-text',
                title
              )
            }
          >
            Rename
          </Link.MenuAction>
          <Link.MenuAction
            destructive
            icon='trash'
            onPress={() => change('delete')}
          >
            Delete
          </Link.MenuAction>
        </Link.Menu>
      )}
    </Link>
  );
});
