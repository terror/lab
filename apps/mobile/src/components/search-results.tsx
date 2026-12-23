import { call, client } from '@/lib/client';
import { useSearch } from '@/lib/search';
import type { Result } from '@/lib/search-groups';
import { useColors } from '@/lib/theme';
import {
  type SearchScope,
  previewRows,
  searchScopes,
} from '@lab/client/search';
import { useMutation } from '@tanstack/react-query';
import { Link, useRouter } from 'expo-router';
import { useState } from 'react';
import {
  Alert,
  Pressable,
  SectionList,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { ListRow } from './list-link';
import { SectionHeading } from './section-heading';

function ResultLink({ result }: { result: Result }) {
  const colors = useColors();

  const muted = { color: colors.mutedForeground };

  return (
    <Link href={result.href} asChild>
      <Pressable accessibilityRole='link'>
        {({ pressed }) => (
          <View
            style={[
              styles.result,
              pressed && { backgroundColor: colors.muted },
            ]}
          >
            <View style={styles.line}>
              <Text
                numberOfLines={1}
                style={[styles.title, { color: colors.foreground }]}
              >
                {result.title}
              </Text>
              {result.chip && (
                <Text
                  numberOfLines={1}
                  style={[styles.chip, muted, { borderColor: colors.border }]}
                >
                  {result.chip}
                </Text>
              )}
              <Text style={[styles.meta, muted]}>{result.meta}</Text>
            </View>
            {result.snippet && (
              <Text numberOfLines={1} style={[styles.detail, muted]}>
                {result.snippet.map(({ match, text }, index) => (
                  <Text
                    key={index}
                    style={
                      match && { color: colors.foreground, fontWeight: '600' }
                    }
                  >
                    {text}
                  </Text>
                ))}
              </Text>
            )}
          </View>
        )}
      </Pressable>
    </Link>
  );
}

function RowButton({
  color,
  label,
  onPress,
}: {
  color?: string;
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable accessibilityRole='button' onPress={onPress}>
      {({ pressed }) => (
        <ListRow color={color} label={label} pressed={pressed} />
      )}
    </Pressable>
  );
}

export function SearchResults({ query }: { query: string }) {
  const colors = useColors();

  const router = useRouter();

  const [expanded, setExpanded] = useState<SearchScope[]>([]);

  const { failed, groups, pending, retry } = useSearch(query);

  const ask = useMutation({
    mutationFn: () =>
      call(
        client.conversations.$post({
          json: { attachments: [], content: query },
        })
      ),
    onError: ({ message }) => Alert.alert(message),
    onSuccess: ({ id }) => router.push(`/c/${id}`),
  });

  const sections = searchScopes
    .filter(({ id }) => groups[id].length > 0)
    .map(({ id, label }) => {
      const { hidden, rows } = previewRows(groups[id], expanded.includes(id));

      return { data: rows, hidden, id, label };
    });

  const unmatched = sections.length === 0 && !pending && !failed;

  return (
    <SectionList
      contentInsetAdjustmentBehavior='automatic'
      keyboardDismissMode='on-drag'
      keyboardShouldPersistTaps='handled'
      keyExtractor={({ key }) => key}
      ListFooterComponent={
        <RowButton
          label={`Ask Lab about “${query}”`}
          onPress={() => !ask.isPending && ask.mutate()}
        />
      }
      ListHeaderComponent={
        <>
          {failed && (
            <RowButton
              color={colors.mutedForeground}
              label={`Couldn’t search for “${query}”. Retry`}
              onPress={retry}
            />
          )}
          {unmatched && (
            <Text style={[styles.empty, { color: colors.mutedForeground }]}>
              No matches for “{query}”.
            </Text>
          )}
        </>
      }
      renderItem={({ item }) => <ResultLink result={item} />}
      renderSectionFooter={({ section: { hidden, id, label } }) =>
        hidden > 0 ? (
          <RowButton
            color={colors.mutedForeground}
            label={`${hidden} more ${label.toLowerCase()}`}
            onPress={() => setExpanded([...expanded, id])}
          />
        ) : null
      }
      renderSectionHeader={({ section: { label } }) => (
        <SectionHeading title={label} />
      )}
      sections={sections}
      stickySectionHeadersEnabled={false}
    />
  );
}

const styles = StyleSheet.create({
  chip: {
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    flexShrink: 1,
    fontSize: 12,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  detail: {
    fontSize: 13,
  },
  empty: {
    fontSize: 15,
    paddingHorizontal: 16,
    paddingTop: 16,
  },
  line: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
  },
  meta: {
    fontSize: 13,
    marginLeft: 'auto',
  },
  result: {
    gap: 2,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  title: {
    flexShrink: 1,
    fontSize: 16,
  },
});
