import { ListRow } from '@/components/list-link';
import { LoadError } from '@/components/load-error';
import { useWorkspacePeople } from '@/lib/chats';
import { useColors } from '@/lib/theme';
import { Stack, useRouter } from 'expo-router';
import { useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
} from 'react-native';

function PersonOption({
  checked,
  name,
  onPress,
}: {
  checked: boolean;
  name: string;
  onPress: () => void;
}) {
  const colors = useColors();

  return (
    <Pressable
      accessibilityLabel={name}
      accessibilityRole='checkbox'
      accessibilityState={{ checked }}
      onPress={onPress}
    >
      {({ pressed }) => (
        <ListRow
          label={name}
          pressed={pressed}
          status={
            checked && (
              <Text style={[styles.check, { color: colors.foreground }]}>
                ✓
              </Text>
            )
          }
        />
      )}
    </Pressable>
  );
}

export default function NewSharedChat() {
  const colors = useColors();

  const router = useRouter();

  const people = useWorkspacePeople();

  const [chosen, setChosen] = useState<string[]>([]);

  const toggle = (id: string) =>
    setChosen(
      chosen.includes(id)
        ? chosen.filter((other) => other !== id)
        : [...chosen, id]
    );

  const start = () => {
    router.back();
    router.push({
      params: { people: JSON.stringify(chosen) },
      pathname: '/new',
    });
  };

  return (
    <>
      <Stack.Toolbar placement='left'>
        <Stack.Toolbar.Button onPress={() => router.back()}>
          Cancel
        </Stack.Toolbar.Button>
      </Stack.Toolbar>
      <Stack.Toolbar placement='right'>
        <Stack.Toolbar.Button disabled={chosen.length === 0} onPress={start}>
          Continue
        </Stack.Toolbar.Button>
      </Stack.Toolbar>
      {people.isLoadingError ? (
        <LoadError onRetry={() => void people.refetch()} subject='people' />
      ) : (
        <FlatList
          contentInsetAdjustmentBehavior='automatic'
          data={people.data}
          keyExtractor={({ id }) => id}
          ListEmptyComponent={ActivityIndicator}
          ListHeaderComponent={
            <Text style={[styles.about, { color: colors.mutedForeground }]}>
              The people you choose can read and write in it. Lab answers when
              someone writes @Lab.
            </Text>
          }
          renderItem={({ item: { id, name } }) => (
            <PersonOption
              checked={chosen.includes(id)}
              name={name}
              onPress={() => toggle(id)}
            />
          )}
        />
      )}
    </>
  );
}

const styles = StyleSheet.create({
  about: {
    fontSize: 15,
    padding: 16,
  },
  check: {
    fontSize: 16,
  },
});
