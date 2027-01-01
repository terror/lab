import { answerHint, typedAnswer } from '@/lib/asks';
import { useChat } from '@/lib/chat';
import {
  chatQueryOptions,
  meQueryOptions,
  useAnswers,
  useRetry,
  useSend,
  useStop,
} from '@/lib/chats';
import { useColors } from '@/lib/colors';
import { returnToDraft } from '@/lib/drafts';
import { openLink } from '@/lib/open-link';
import { askedByMe } from '@/lib/speakers';
import type { Row } from '@/lib/transcript';
import {
  KeyboardAwareLegendList,
  useKeyboardScrollToEnd,
} from '@legendapp/list/keyboard';
import type { LegendListRef } from '@legendapp/list/react-native';
import { useQuery } from '@tanstack/react-query';
import { useIsPreview } from 'expo-router';
import { useHeaderHeight } from 'expo-router/react-navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AboveKeyboard } from './above-keyboard';
import { AskCard } from './ask-card';
import { Composer, LINE_HEIGHT } from './composer';
import { Loading, Notice } from './notice';
import { ScrollToEnd } from './scroll-to-end';
import { TranscriptRow } from './transcript-row';

// The message box with one line in it, without the space below it. The list
// needs it from the start to open at its end.
const COMPOSER_HEIGHT = 64;

const styles = StyleSheet.create({
  composer: { bottom: 0, left: 0, position: 'absolute', right: 0 },
  fill: { flex: 1 },
  // Leaves room for the button, so that it doesn’t move the message box.
  scroll: { height: 48 },
  progress: { fontSize: 15, paddingHorizontal: 20, paddingVertical: 8 },
});

function Progress({
  answers,
  chat: { activity, ask, link, reconnect, rows, status },
  id,
  owned,
}: {
  answers: ReturnType<typeof useAnswers>;
  chat: ReturnType<typeof useChat>;
  id: number;
  owned: boolean;
}) {
  const colors = useColors();

  const style = [styles.progress, { color: colors.mutedForeground }];

  if (link === 'down') {
    return <Text style={style}>Reconnecting…</Text>;
  }

  if (link === 'refused') {
    return (
      <Pressable accessibilityRole='button' onPress={reconnect}>
        <Text style={[styles.progress, { color: colors.link }]}>
          This chat stopped updating. Try again.
        </Text>
      </Pressable>
    );
  }

  if (ask?.kind === 'approval' && !owned) {
    return (
      <Text style={style}>
        Only the person who started this chat can answer this
      </Text>
    );
  }

  if (ask) {
    return <AskCard key={ask.callId} answers={answers} ask={ask} />;
  }

  if (activity === 'asking') {
    return (
      <Pressable
        accessibilityRole='link'
        onPress={() => void openLink(`/c/${id}`)}
      >
        <Text style={[styles.progress, { color: colors.link }]}>
          Lab needs your answer. Open this chat in your browser to give it.
        </Text>
      </Pressable>
    );
  }

  const last = rows.at(-1);

  const answering = last?.kind === 'answer' && last.streaming;

  return activity === 'running' && !answering ? (
    <Text style={style}>{status ?? 'Thinking'}…</Text>
  ) : null;
}

function lastMessage(rows: readonly Row[]) {
  return rows.findLast((row) => row.kind === 'message' && !row.queued)?.key;
}

export function ChatView({ id }: { id: number }) {
  const headerHeight = useHeaderHeight();
  const insets = useSafeAreaInsets();
  const chat = useChat(id);
  const { data: summary } = useQuery(chatQueryOptions(id));
  const { data: me } = useQuery(meQueryOptions);
  const send = useSend(id);
  const stop = useStop(id);
  const answers = useAnswers(id);
  const { isPending: retrying, mutate: retry } = useRetry(id);
  const peeking = useIsPreview();
  const colors = useColors();
  const extraHeight = useSharedValue(0);
  const { fontScale } = useWindowDimensions();
  const composerHeight = peeking
    ? 0
    : COMPOSER_HEIGHT +
      Math.max(0, fontScale - 1) * LINE_HEIGHT +
      insets.bottom;
  const list = useRef<LegendListRef>(null);

  const [anchor, setAnchor] = useState<string>();

  const { freeze, scrollMessageToEnd } = useKeyboardScrollToEnd({
    listRef: list,
  });

  const { ask, fillGap, link, loadEarlier, ready, reconnect, rows } = chat;

  const { mutate: onEarlier } = loadEarlier;

  const { mutate: onGap } = fillGap;

  const loading = loadEarlier.isPending || fillGap.isPending;

  const newest = lastMessage(rows);

  const sentAfter = useRef<{ key: string | undefined }>(undefined);

  useEffect(() => {
    if (sentAfter.current && sentAfter.current.key !== newest) {
      sentAfter.current = undefined;
      setAnchor(newest);
    }
  }, [newest]);

  const scrolledTo = useRef<string>(undefined);

  const showAnchor = useCallback(() => {
    if (scrolledTo.current !== anchor) {
      scrolledTo.current = anchor;
      void scrollMessageToEnd({ animated: true, closeKeyboard: false });
    }
  }, [anchor, scrollMessageToEnd]);

  const owner =
    summary?.owned === false ? (summary.shared?.owner ?? undefined) : undefined;

  const reader = useMemo(() => ({ me, owner }), [me, owner]);

  const onRetry = askedByMe(rows, reader) ? retry : undefined;

  const renderItem = useCallback(
    ({ item }: { item: Row }) => (
      <TranscriptRow
        chatId={id}
        loading={loading}
        onEarlier={onEarlier}
        onGap={onGap}
        onRetry={onRetry}
        reader={reader}
        retrying={retrying}
        row={item}
      />
    ),
    [id, loading, onEarlier, onGap, onRetry, reader, retrying]
  );

  if (!ready) {
    return link === 'refused' ? (
      <Notice
        action={{ label: 'Retry', onPress: reconnect }}
        text='Couldn’t load this chat.'
      />
    ) : (
      <Loading />
    );
  }

  const shared = Boolean(summary?.shared);

  const placeholder = shared
    ? 'Write a message, or ask @Lab…'
    : answerHint(ask);

  const anchorIndex = rows.findIndex(({ key }) => key === anchor);

  const error = send.error ?? stop.error ?? loadEarlier.error ?? fillGap.error;

  return (
    <View style={styles.fill}>
      <KeyboardAwareLegendList
        ref={list}
        anchoredEndSpace={
          anchorIndex === -1
            ? undefined
            : {
                anchorIndex,
                anchorOffset: headerHeight,
                onReady: showAnchor,
              }
        }
        contentContainerStyle={{
          paddingLeft: insets.left,
          paddingRight: insets.right,
        }}
        contentInsetAdjustmentBehavior='never'
        contentInsetEndAdjustment={extraHeight}
        data={rows}
        estimatedItemSize={120}
        extraData={renderItem}
        freeze={freeze}
        getItemType={({ kind }) => kind}
        initialScrollAtEnd
        keyboardDismissMode='interactive'
        keyboardLiftBehavior='whenAtEnd'
        keyboardShouldPersistTaps='handled'
        keyboardOffset={insets.bottom}
        keyExtractor={({ key }) => key}
        ListFooterComponent={
          <View style={{ paddingBottom: composerHeight }}>
            <Progress
              answers={answers}
              chat={chat}
              id={id}
              owned={summary?.owned !== false}
            />
          </View>
        }
        ListHeaderComponent={
          <View style={{ height: peeking ? 16 : headerHeight }} />
        }
        maintainScrollAtEnd
        maintainVisibleContentPosition
        renderItem={renderItem}
        scrollIndicatorInsets={{ top: headerHeight }}
      />
      {!peeking && (
        <AboveKeyboard style={styles.composer}>
          <View pointerEvents='box-none' style={styles.scroll}>
            <ScrollToEnd
              list={list}
              onPress={() => void list.current?.scrollToEnd({ animated: true })}
            />
          </View>
          <View
            onLayout={({ nativeEvent: { layout } }) =>
              extraHeight.set(Math.max(0, layout.height - composerHeight))
            }
            style={{
              experimental_backgroundImage: `linear-gradient(to bottom, ${colors.background}00, ${colors.background} 70%)`,
              paddingBottom: insets.bottom + 8,
              paddingLeft: insets.left,
              paddingRight: insets.right,
            }}
          >
            <Composer
              autoFocus={false}
              draftKey={id}
              error={error?.message}
              onSend={(draft) => {
                const answer =
                  draft.attachments.length === 0
                    ? typedAnswer(ask, draft.content, shared)
                    : undefined;

                if (answer) {
                  answers.mutate([answer], {
                    onError: () => returnToDraft(id, [draft]),
                  });

                  return;
                }

                sentAfter.current = { key: newest };
                stop.reset();
                loadEarlier.reset();
                fillGap.reset();

                if (chat.running) {
                  void scrollMessageToEnd({
                    animated: true,
                    closeKeyboard: false,
                  });
                }

                send.mutate(draft, {
                  onError: () => {
                    sentAfter.current = undefined;
                  },
                });
              }}
              onStop={() => stop.mutate()}
              placeholder={placeholder}
              running={chat.running}
              sending={send.isPending || answers.isPending}
              stopping={stop.isPending}
            />
          </View>
        </AboveKeyboard>
      )}
    </View>
  );
}
