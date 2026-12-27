import { ChatLink } from '@/components/chat-link';
import { ListLink, RowButton } from '@/components/list-link';
import { SearchResults } from '@/components/search-results';
import {
  type SectionAction,
  SectionHeading,
} from '@/components/section-heading';
import { followTheme } from '@/lib/appearance';
import { signOut } from '@/lib/auth';
import {
  type Chat,
  useChatSort,
  useChats,
  useNewProject,
  usePreferences,
  useProjects,
  useSharedChats,
  useWorkspacePeople,
} from '@/lib/chats';
import { pages } from '@/lib/pages';
import { useWaitingShare } from '@/lib/share';
import { useColors } from '@/lib/theme';
import { chatSorts } from '@lab/client/chats';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Stack, useRouter } from 'expo-router';
import { useDeferredValue, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  SectionList,
  StyleSheet,
  Text,
} from 'react-native';

type Row = Chat | { href: string; label: string };

type Section = {
  action?: SectionAction;
  data: Row[];
  more?: () => void;
  title: string;
};

const PREVIEW = 5;

function HomeToolbar() {
  const queryClient = useQueryClient();

  const router = useRouter();

  const [sort, setSort] = useChatSort();

  const leave = useMutation({
    mutationFn: () => signOut(queryClient),
    onError: ({ message }) => Alert.alert(message),
  });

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
          <Stack.Toolbar.Menu icon='arrow.up.arrow.down' title='Sort chats'>
            {chatSorts.map(({ label, value }) => (
              <Stack.Toolbar.MenuAction
                key={value}
                isOn={value === sort}
                onPress={() => setSort(value)}
              >
                {label}
              </Stack.Toolbar.MenuAction>
            ))}
          </Stack.Toolbar.Menu>
          <Stack.Toolbar.MenuAction
            icon='rectangle.portrait.and.arrow.right'
            onPress={() => leave.mutate()}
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

function ListFooter({
  loading,
  message,
}: {
  loading: boolean;
  message: string | undefined;
}) {
  const colors = useColors();

  if (message) {
    return (
      <Text style={[styles.empty, { color: colors.mutedForeground }]}>
        {message}
      </Text>
    );
  }

  if (loading) {
    return (
      <ActivityIndicator accessibilityLabel='Loading' style={styles.empty} />
    );
  }

  return null;
}

function ChatList() {
  const colors = useColors();

  const queryClient = useQueryClient();

  const [sort] = useChatSort();

  const projects = useProjects();

  const pinned = useChats('pinned', sort);

  const shared = useSharedChats();

  const recent = useChats('recent', sort);

  const people = useWorkspacePeople();

  const newProject = useNewProject();

  const router = useRouter();

  const [expanded, setExpanded] = useState(false);

  const refresh = useMutation({
    mutationFn: () => queryClient.refetchQueries({ type: 'active' }),
  });

  const projectRows = (projects.data ?? []).map(({ id, name }) => ({
    href: `/projects/${id}`,
    label: name,
  }));

  const collapsed = !expanded && projectRows.length > PREVIEW;

  const all: Section[] = [
    { data: pages, title: '' },
    {
      action: { label: 'New project', onPress: newProject },
      data: collapsed ? projectRows.slice(0, PREVIEW) : projectRows,
      more: collapsed ? () => setExpanded(true) : undefined,
      title: 'Projects',
    },
    { data: pinned.data ?? [], title: 'Pinned' },
    {
      action: people.data?.length
        ? {
            label: 'New shared chat',
            onPress: () => router.push('/new-shared'),
          }
        : undefined,
      data: shared.data ?? [],
      title: 'Shared',
    },
    { data: recent.data ?? [], title: 'Recents' },
  ];

  const sections = all.filter(({ action, data }) => action || data.length > 0);

  const chats = [pinned, shared, recent];

  const loading = chats.some(({ isPending }) => isPending);

  const failed = [...chats, projects].find(({ error }) => error)?.error;

  const empty =
    chats.every(({ data }) => data?.length === 0) &&
    projects.data?.every((project) => project.chats === 0)
      ? 'No chats yet'
      : undefined;

  const message = failed?.message ?? empty;

  return (
    <SectionList<Row, Section>
      contentInsetAdjustmentBehavior='automatic'
      keyExtractor={(row) => ('href' in row ? row.href : String(row.id))}
      ListFooterComponent={<ListFooter loading={loading} message={message} />}
      onEndReached={() => {
        if (recent.hasNextPage && !recent.isFetchingNextPage) {
          void recent.fetchNextPage();
        }
      }}
      onRefresh={() => refresh.mutate()}
      refreshing={refresh.isPending}
      renderItem={({ item }) =>
        'href' in item ? <ListLink {...item} /> : <ChatLink chat={item} />
      }
      renderSectionFooter={({ section: { more } }) =>
        more ? (
          <RowButton
            color={colors.mutedForeground}
            label='Show more'
            onPress={more}
          />
        ) : null
      }
      renderSectionHeader={({ section: { action, title } }) =>
        title ? <SectionHeading action={action} title={title} /> : null
      }
      sections={sections}
      stickySectionHeadersEnabled={false}
    />
  );
}

export default function Home() {
  useWaitingShare();

  const [search, setSearch] = useState('');

  const query = useDeferredValue(search.trim());

  const theme = usePreferences().data?.theme;

  useEffect(() => {
    if (theme) {
      followTheme(theme);
    }
  }, [theme]);

  return (
    <>
      <HomeToolbar />
      <Stack.SearchBar
        onCancelButtonPress={() => setSearch('')}
        onChangeText={({ nativeEvent }) => setSearch(nativeEvent.text)}
        placeholder='Search Lab'
      />
      {query ? <SearchResults query={query} /> : <ChatList />}
    </>
  );
}

const styles = StyleSheet.create({
  empty: {
    padding: 24,
    textAlign: 'center',
  },
});
