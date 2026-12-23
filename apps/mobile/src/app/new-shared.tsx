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
  View,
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
        <View
          style={[styles.person, pressed && { backgroundColor: colors.muted }]}
        >
          <Text
            numberOfLines={1}
            style={[styles.name, { color: colors.foreground }]}
          >
            {name}
          </Text>
          <Text style={[styles.name, { color: colors.foreground }]}>
            {checked ? '✓' : ''}
          </Text>
        </View>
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
              The people you choose can read all of it as it happens. Only you
              can write.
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
  name: {
    flexShrink: 1,
    fontSize: 16,
  },
  person: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 12,
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
});
