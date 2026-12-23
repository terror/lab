import { useChatMenu } from '@/lib/chat-menu';
import type { Chat } from '@/lib/chats';
import { useColors } from '@/lib/theme';
import {
  activityLabels,
  chatActivity,
  conversationTitle,
} from '@lab/client/chats';
import { Link, useRouter } from 'expo-router';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { ListRow } from './list-link';

export function ChatLink({ chat }: { chat: Chat }) {
  const colors = useColors();

  const router = useRouter();

  const menu = useChatMenu(chat);

  const activity = chatActivity(chat);

  const attention = activity === 'unread' || activity === 'waiting';

  const href = `/c/${chat.id}`;

  const title = conversationTitle(chat.title);

  return (
    <View
      accessibilityActions={menu
        .filter(({ items }) => !items)
        .map(({ label }) => ({ label, name: label }))}
      accessibilityLabel={title}
      accessibilityRole='link'
      accessibilityValue={{ text: activityLabels[activity] }}
      accessible
      onAccessibilityAction={({ nativeEvent }) =>
        menu.find(({ label }) => label === nativeEvent.actionName)?.onPress?.()
      }
      onAccessibilityTap={() => router.push(href)}
    >
      <Link href={href} asChild>
        <Link.Trigger>
          <Pressable>
            {({ pressed }) => (
              <ListRow
                bold={attention}
                label={title}
                pressed={pressed}
                status={
                  <>
                    {activity === 'running' && (
                      <ActivityIndicator size='small' />
                    )}
                    {attention && (
                      <View
                        style={[
                          styles.dot,
                          { backgroundColor: colors.attention },
                        ]}
                      />
                    )}
                  </>
                }
              />
            )}
          </Pressable>
        </Link.Trigger>
        <Link.Menu>
          {menu.map(({ items, label, ...action }) =>
            items ? (
              <Link.Menu key={label} icon={action.icon} title={label}>
                {items.map(({ label: name, ...item }, index) => (
                  <Link.MenuAction key={index} {...item}>
                    {name}
                  </Link.MenuAction>
                ))}
              </Link.Menu>
            ) : (
              <Link.MenuAction key={label} {...action}>
                {label}
              </Link.MenuAction>
            )
          )}
        </Link.Menu>
      </Link>
    </View>
  );
}

const styles = StyleSheet.create({
  dot: {
    borderRadius: 2,
    height: 8,
    width: 8,
  },
});
