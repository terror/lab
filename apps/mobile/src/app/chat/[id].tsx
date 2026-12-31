import { ChatView } from '@/components/chat-view';
import { NewChat } from '@/components/new-chat';
import { chatQueryOptions } from '@/lib/chats';
import { useColors } from '@/lib/colors';
import { conversationTitle } from '@lab/protocol/chats';
import { useQuery } from '@tanstack/react-query';
import { Stack, useLocalSearchParams, useNavigation } from 'expo-router';
import { StyleSheet, View } from 'react-native';

const styles = StyleSheet.create({ screen: { flex: 1 } });

function ChatTitle({ id }: { id: number }) {
  const { data } = useQuery(chatQueryOptions(id));

  return (
    <Stack.Screen
      options={{ title: data ? conversationTitle(data.title) : '' }}
    />
  );
}

function ChatScreen() {
  const navigation = useNavigation<{
    isFocused: () => boolean;
    setParams: (params: { id: string }) => void;
  }>();

  const { id } = useLocalSearchParams<{ id: string }>();

  if (id === 'new') {
    return (
      <>
        <Stack.Screen options={{ title: 'New chat' }} />
        <NewChat
          onCreated={(created) => {
            if (navigation.isFocused()) {
              navigation.setParams({ id: String(created) });
            }
          }}
        />
      </>
    );
  }

  return (
    <>
      <ChatTitle id={Number(id)} />
      <ChatView key={id} id={Number(id)} />
    </>
  );
}

// Peeking at a chat from the list draws it on nothing.
export default function Chat() {
  const { background } = useColors();

  return (
    <View style={[styles.screen, { backgroundColor: background }]}>
      <ChatScreen />
    </View>
  );
}
