import { signOut } from '@/lib/auth';
import { call, client } from '@/lib/client';
import { useColors } from '@/lib/theme';
import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { Link, Stack, useFocusEffect, useRouter } from 'expo-router';
import { useCallback } from 'react';
import { Pressable, SectionList, StyleSheet, Text, View } from 'react-native';

type Row = { bold?: boolean; href: string; label: string };

const pages: Row[] = [
  { href: '/scheduled', label: 'Scheduled' },
  { href: '/library', label: 'Library' },
];

function useProjectRows() {
  return useQuery({
    queryKey: ['projects'],
    queryFn: ({ signal }) =>
      call(client.projects.$get(undefined, { init: { signal } })),
    select: ({ projects }) =>
      projects.map(({ id, name }): Row => ({
        href: `/projects/${id}`,
        label: name,
      })),
  });
}

function useChatRows() {
  return useInfiniteQuery({
    queryKey: ['conversations'],
    queryFn: ({ pageParam, signal }) =>
      call(
        client.conversations.$get(
          { query: { cursor: pageParam } },
          { init: { signal } }
        )
      ),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: ({ next }) => next ?? undefined,
    select: ({ pages: loaded }) =>
      loaded.flatMap((page) =>
        page.conversations.map(({ id, title, unread }): Row => ({
          bold: unread,
          href: `/c/${id}`,
          label: title ?? 'Untitled chat',
        }))
      ),
  });
}

function HomeToolbar() {
  const queryClient = useQueryClient();

  const router = useRouter();

  return (
    <>
      <Stack.Toolbar placement='left'>
        <Stack.Toolbar.Menu
          accessibilityLabel='Account'
          icon='person.crop.circle'
        >
          <Stack.Toolbar.MenuAction
            icon='gearshape'
            onPress={() => router.push('/settings')}
          >
            Settings
          </Stack.Toolbar.MenuAction>
          <Stack.Toolbar.MenuAction
            icon='rectangle.portrait.and.arrow.right'
            onPress={() => void signOut(queryClient)}
          >
            Sign out
          </Stack.Toolbar.MenuAction>
        </Stack.Toolbar.Menu>
      </Stack.Toolbar>
      <Stack.Toolbar placement='right'>
        <Stack.Toolbar.Button
          accessibilityLabel='New chat'
          icon='square.and.pencil'
          onPress={() => router.push('/new')}
        />
      </Stack.Toolbar>
    </>
  );
}

function ListLink({ bold = false, href, label }: Row) {
  const colors = useColors();

  return (
    <Link href={href} asChild>
      <Pressable accessibilityRole='link'>
        {({ pressed }) => (
          <View
            style={[styles.row, pressed && { backgroundColor: colors.muted }]}
          >
            <Text
              numberOfLines={1}
              style={[
                styles.label,
                { color: colors.foreground, fontWeight: bold ? '600' : '400' },
              ]}
            >
              {label}
            </Text>
          </View>
        )}
      </Pressable>
    </Link>
  );
}

export default function Home() {
  const colors = useColors();

  const projects = useProjectRows();

  const chats = useChatRows();

  const { refetch: refetchProjects } = projects;

  const { refetch: refetchChats } = chats;

  const reload = useCallback(
    () => Promise.all([refetchChats(), refetchProjects()]),
    [refetchChats, refetchProjects]
  );

  const refresh = useMutation({ mutationFn: reload });

  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload])
  );

  const sections = [
    { data: pages, title: '' },
    { data: projects.data ?? [], title: 'Projects' },
    { data: chats.data ?? [], title: 'Recents' },
  ].filter(({ data }) => data.length > 0);

  return (
    <>
      <HomeToolbar />
      <SectionList
        contentInsetAdjustmentBehavior='automatic'
        keyExtractor={({ href }) => href}
        ListFooterComponent={
          chats.data?.length ? undefined : (
            <Text style={[styles.empty, { color: colors.mutedForeground }]}>
              {chats.error?.message ?? (chats.isPending ? '' : 'No chats yet')}
            </Text>
          )
        }
        onEndReached={() => {
          if (chats.hasNextPage && !chats.isFetchingNextPage) {
            void chats.fetchNextPage();
          }
        }}
        onRefresh={() => refresh.mutate()}
        refreshing={refresh.isPending}
        renderItem={({ item }) => <ListLink {...item} />}
        renderSectionHeader={({ section: { title } }) =>
          title ? (
            <Text
              accessibilityRole='header'
              style={[styles.heading, { color: colors.mutedForeground }]}
            >
              {title}
            </Text>
          ) : null
        }
        sections={sections}
        stickySectionHeadersEnabled={false}
      />
    </>
  );
}

const styles = StyleSheet.create({
  empty: {
    padding: 24,
    textAlign: 'center',
  },
  heading: {
    fontSize: 13,
    fontWeight: '500',
    paddingBottom: 4,
    paddingHorizontal: 16,
    paddingTop: 20,
  },
  label: {
    fontSize: 16,
  },
  row: {
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
});
