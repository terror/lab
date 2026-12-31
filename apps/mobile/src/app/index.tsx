import { ChatListHeading, ChatListRow } from '@/components/chat-list-row';
import { Loading, Notice } from '@/components/notice';
import { anyBusy, chatItem, chatSections } from '@/lib/chat-sections';
import {
  chatsQueryOptions,
  pinnedQueryOptions,
  sharedQueryOptions,
  useChatSearch,
} from '@/lib/chats';
import { openLink } from '@/lib/open-link';
import { forgetServer, signOut } from '@/lib/sign-in';
import { LegendList } from '@legendapp/list/react-native';
import { useInfiniteQuery, useMutation, useQuery } from '@tanstack/react-query';
import { Stack, useFocusEffect, useIsFocused, useRouter } from 'expo-router';
import { useCallback, useDeferredValue, useMemo, useState } from 'react';
import { Alert, RefreshControl } from 'react-native';

const BUSY_MS = 2000;

export default function Chats() {
  const router = useRouter();
  const focused = useIsFocused();

  const chats = useInfiniteQuery({
    ...chatsQueryOptions,
    refetchInterval: ({ state }) =>
      focused &&
      anyBusy(state.data?.pages.flatMap(({ conversations }) => conversations))
        ? BUSY_MS
        : false,
  });

  const { data: pinned = [], refetch: refetchPinned } = useQuery({
    ...pinnedQueryOptions,
    refetchInterval: ({ state }) =>
      focused && anyBusy(state.data?.conversations) ? BUSY_MS : false,
  });

  const { data: shared = [], refetch: refetchShared } = useQuery({
    ...sharedQueryOptions,
    refetchInterval: ({ state }) =>
      focused && anyBusy(state.data?.chats) ? BUSY_MS : false,
  });

  const { data, error, fetchNextPage, hasNextPage, refetch } = chats;

  const [pulled, setPulled] = useState(false);

  const { mutate: leave } = useMutation({
    mutationFn: signOut,
    onError: ({ message }) =>
      Alert.alert(message, 'You can also sign out on this iPhone only.', [
        { style: 'cancel', text: 'Cancel' },
        {
          onPress: forgetServer,
          style: 'destructive',
          text: 'Sign out here',
        },
      ]),
  });

  const [typed, setTyped] = useState('');

  const query = useDeferredValue(typed.trim());

  const search = useChatSearch(query);

  const found = search.data;

  const items = useMemo(() => {
    const all = data?.pages.flatMap(({ conversations }) => conversations);

    const sections = all && chatSections({ all, pinned, shared });

    if (query === '') {
      return sections;
    }

    const listed = new Map(
      sections?.flatMap((item) =>
        item.kind === 'chat' ? [[item.chat.id, item.chat]] : []
      )
    );

    return found?.map(({ id, title }) =>
      chatItem({ activity: 'idle', ...listed.get(id), id, title })
    );
  }, [data, found, pinned, query, shared]);

  const refresh = useCallback(
    () => Promise.all([refetch(), refetchPinned(), refetchShared()]),
    [refetch, refetchPinned, refetchShared]
  );

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh])
  );

  const content = () => {
    if (items) {
      return (
        <LegendList
          contentInsetAdjustmentBehavior='automatic'
          data={items}
          estimatedItemSize={52}
          getItemType={({ kind }) => kind}
          keyExtractor={({ key }) => key}
          ListEmptyComponent={
            <Notice text={query === '' ? 'No chats yet.' : 'No matches'} />
          }
          onEndReached={() => {
            if (query === '' && hasNextPage && !chats.isFetchingNextPage) {
              void fetchNextPage();
            }
          }}
          keyboardDismissMode='on-drag'
          refreshControl={
            <RefreshControl
              onRefresh={() => {
                setPulled(true);
                void refresh().finally(() => setPulled(false));
              }}
              refreshing={pulled}
            />
          }
          renderItem={({ item }) =>
            item.kind === 'chat' ? (
              <ChatListRow chat={item.chat} />
            ) : (
              <ChatListHeading title={item.title} />
            )
          }
        />
      );
    }

    const failed = query === '' ? error : search.error;

    return failed ? (
      <Notice
        action={{
          label: 'Retry',
          onPress: () => void (query === '' ? refresh() : search.refetch()),
        }}
        text={failed.message}
      />
    ) : (
      <Loading />
    );
  };

  return (
    <>
      <Stack.Toolbar placement='right'>
        <Stack.Toolbar.Menu
          accessibilityLabel='Account'
          icon='person.crop.circle'
        >
          <Stack.Toolbar.MenuAction
            icon='gearshape'
            onPress={() => void openLink('/settings')}
          >
            Settings
          </Stack.Toolbar.MenuAction>
          <Stack.Toolbar.MenuAction
            destructive
            icon='rectangle.portrait.and.arrow.right'
            onPress={() => leave()}
          >
            Sign out
          </Stack.Toolbar.MenuAction>
        </Stack.Toolbar.Menu>
      </Stack.Toolbar>
      <Stack.SearchBar
        hideNavigationBar={false}
        onCancelButtonPress={() => setTyped('')}
        onChangeText={({ nativeEvent }) => setTyped(nativeEvent.text)}
        placeholder='Search'
      />
      <Stack.Toolbar>
        <Stack.Toolbar.SearchBarSlot />
        <Stack.Toolbar.Spacer />
        <Stack.Toolbar.Button
          accessibilityLabel='New chat'
          icon='square.and.pencil'
          onPress={() =>
            router.push({ params: { id: 'new' }, pathname: '/chat/[id]' })
          }
        />
      </Stack.Toolbar>
      {content()}
    </>
  );
}
