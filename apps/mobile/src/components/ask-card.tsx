import type { Ask } from '@/lib/asks';
import { useAlwaysApprove, type useAnswers } from '@/lib/chats';
import { useColors } from '@/lib/colors';
import { currentPosition } from '@/lib/position';
import { LOCATION_QUESTION } from '@lab/protocol/alerts';
import { approvalTitle } from '@lab/protocol/approvals';
import { assertNever } from '@lab/protocol/assert';
import { APPROVED, DENIED } from '@lab/protocol/details';
import { useMutation } from '@tanstack/react-query';
import { NotificationFeedbackType, notificationAsync } from 'expo-haptics';
import { SymbolView } from 'expo-symbols';
import { type ReactNode, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';

const FOLDED = 5;

const styles = StyleSheet.create({
  button: {
    alignItems: 'center',
    borderCurve: 'continuous',
    borderRadius: 22,
    flex: 1,
    justifyContent: 'center',
    minHeight: 44,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  buttons: { flexDirection: 'row', gap: 8 },
  card: {
    borderCurve: 'continuous',
    borderRadius: 22,
    borderWidth: 1,
    gap: 14,
    marginHorizontal: 16,
    marginVertical: 8,
    padding: 16,
  },
  label: { fontSize: 13, fontWeight: '600' },
  option: {
    borderCurve: 'continuous',
    borderRadius: 14,
    justifyContent: 'center',
    minHeight: 44,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  options: { gap: 8 },
  quiet: { alignItems: 'center', justifyContent: 'center', minHeight: 32 },
  request: { flexDirection: 'row', gap: 12 },
  summary: { flex: 1, gap: 4 },
  text: { fontSize: 15, lineHeight: 21 },
  title: { fontSize: 17, fontWeight: '600', lineHeight: 23 },
  words: { gap: 4 },
  wide: { fontSize: 16, fontWeight: '600' },
});

function Card({ children, title }: { children: ReactNode; title: string }) {
  const colors = useColors();

  return (
    <View
      style={[
        styles.card,
        { backgroundColor: colors.card, borderColor: colors.border },
      ]}
    >
      <View style={styles.words}>
        <Text style={[styles.label, { color: colors.attentionInk }]}>
          Needs you
        </Text>
        <Text
          accessibilityRole='header'
          style={[styles.title, { color: colors.foreground }]}
        >
          {title}
        </Text>
      </View>
      {children}
    </View>
  );
}

function Choice({
  disabled,
  label,
  main = false,
  onPress,
}: {
  disabled: boolean;
  label: string;
  main?: boolean;
  onPress: () => void;
}) {
  const colors = useColors();

  return (
    <Pressable
      accessibilityRole='button'
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: main ? colors.primary : colors.muted },
        (disabled || pressed) && { opacity: 0.5 },
      ]}
    >
      <Text
        style={[
          styles.wide,
          { color: main ? colors.primaryForeground : colors.foreground },
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

function Quiet({
  disabled = false,
  label,
  onPress,
}: {
  disabled?: boolean;
  label: string;
  onPress: () => void;
}) {
  const colors = useColors();

  return (
    <Pressable
      accessibilityRole='button'
      accessibilityState={{ disabled }}
      disabled={disabled}
      hitSlop={6}
      onPress={onPress}
      style={({ pressed }) => [
        styles.quiet,
        (disabled || pressed) && { opacity: 0.5 },
      ]}
    >
      <Text style={[styles.text, { color: colors.mutedForeground }]}>
        {label}
      </Text>
    </Pressable>
  );
}

type Answers = ReturnType<typeof useAnswers>;

type Props<Kind extends Ask['kind']> = {
  ask: Extract<Ask, { kind: Kind }>;
  locked: boolean;
  onAnswer: Answers['mutate'];
};

function Summary({ lines }: { lines: readonly string[] }) {
  const colors = useColors();

  return (
    <View style={styles.summary}>
      {(lines.length > 0 ? lines : ['No details']).map((line) => (
        <Text
          key={line}
          selectable
          style={[styles.text, { color: colors.mutedForeground }]}
        >
          {line}
        </Text>
      ))}
    </View>
  );
}

function Requests({
  left,
  locked,
  onToggle,
  requests,
}: {
  left: ReadonlySet<string>;
  locked: boolean;
  onToggle: (callId: string) => void;
  requests: Props<'approval'>['ask']['requests'];
}) {
  const colors = useColors();

  const [unfolded, setUnfolded] = useState(false);

  const shown = unfolded ? requests : requests.slice(0, FOLDED);

  return (
    <>
      {shown.map(({ callId, summary }) => {
        const included = !left.has(callId);

        return (
          <Pressable
            key={callId}
            accessibilityRole='checkbox'
            accessibilityState={{ checked: included, disabled: locked }}
            disabled={locked}
            onPress={() => onToggle(callId)}
            style={[styles.request, !included && { opacity: 0.5 }]}
          >
            <SymbolView
              name={included ? 'checkmark.circle.fill' : 'circle'}
              size={22}
              tintColor={included ? colors.primary : colors.mutedForeground}
            />
            <Summary lines={summary} />
          </Pressable>
        );
      })}
      {shown.length < requests.length && (
        <Quiet
          label={`Show all ${requests.length}`}
          onPress={() => setUnfolded(true)}
        />
      )}
      {left.size > 0 && left.size < requests.length && (
        <Text style={[styles.text, { color: colors.mutedForeground }]}>
          Anything you leave out will be denied.
        </Text>
      )}
    </>
  );
}

function ApprovalAsk({
  ask: { action, requests, tool },
  locked: answering,
  onAnswer,
}: Props<'approval'>) {
  const [left, setLeft] = useState<ReadonlySet<string>>(new Set());

  const always = useAlwaysApprove();

  const locked = answering || always.isPending;

  const several = requests.length > 1;

  const included = requests.filter(({ callId }) => !left.has(callId)).length;

  const decide = (decision: typeof APPROVED | typeof DENIED) => {
    void notificationAsync(
      decision === APPROVED
        ? NotificationFeedbackType.Success
        : NotificationFeedbackType.Warning
    );

    onAnswer(
      requests.map(({ callId }) => ({
        answer: left.has(callId) ? DENIED : decision,
        callId,
      }))
    );
  };

  const toggle = (callId: string) => {
    const next = new Set(left);

    if (!next.delete(callId)) {
      next.add(callId);
    }

    setLeft(next);
  };

  return (
    <Card title={approvalTitle(action, requests.length)}>
      {several ? (
        <Requests
          left={left}
          locked={locked}
          onToggle={toggle}
          requests={requests}
        />
      ) : (
        requests.map(
          ({ callId, summary }) =>
            summary.length > 0 && <Summary key={callId} lines={summary} />
        )
      )}
      <View style={styles.buttons}>
        <Choice
          disabled={locked}
          label={several ? 'Deny all' : 'Deny'}
          onPress={() => decide(DENIED)}
        />
        <Choice
          disabled={locked || included === 0}
          label={several && included > 0 ? `Approve ${included}` : 'Approve'}
          main
          onPress={() => decide(APPROVED)}
        />
      </View>
      {tool && (
        <Quiet
          disabled={locked || included === 0}
          label='Always approve'
          onPress={() =>
            Alert.alert(
              `Always approve ${tool.name}?`,
              'Lab won’t ask before using it again. You can change this in Settings.',
              [
                { style: 'cancel', text: 'Cancel' },
                {
                  onPress: () =>
                    always.mutate(tool, { onSuccess: () => decide(APPROVED) }),
                  text: 'Always approve',
                },
              ]
            )
          }
        />
      )}
    </Card>
  );
}

function LocationAsk({ ask: { callId }, locked, onAnswer }: Props<'location'>) {
  const colors = useColors();

  const share = useMutation({
    mutationFn: currentPosition,
    onError: ({ message }) => Alert.alert(message),
    onSuccess: (position) =>
      onAnswer([{ answer: JSON.stringify(position), callId }]),
  });

  return (
    <Card title={LOCATION_QUESTION}>
      <Text style={[styles.text, { color: colors.mutedForeground }]}>
        Lab looks up places around you with Geoapify and keeps your location in
        this chat. You can type an address instead.
      </Text>
      <View style={styles.buttons}>
        <Choice
          disabled={locked || share.isPending}
          label='Not now'
          onPress={() => onAnswer([{ answer: DENIED, callId }])}
        />
        <Choice
          disabled={locked || share.isPending}
          label={share.isPending ? 'Finding you…' : 'Share location'}
          main
          onPress={() => share.mutate()}
        />
      </View>
    </Card>
  );
}

function QuestionAsk({
  ask: { callId, options, question },
  locked,
  onAnswer,
}: Props<'question'>) {
  const colors = useColors();

  return (
    <Card title={question}>
      <View style={styles.options}>
        {options.map((option) => (
          <Pressable
            key={option}
            accessibilityRole='button'
            accessibilityState={{ disabled: locked }}
            disabled={locked}
            onPress={() => onAnswer([{ answer: option, callId }])}
            style={({ pressed }) => [
              styles.option,
              { backgroundColor: colors.muted },
              (locked || pressed) && { opacity: 0.5 },
            ]}
          >
            <Text style={[styles.title, { color: colors.foreground }]}>
              {option}
            </Text>
          </Pressable>
        ))}
      </View>
    </Card>
  );
}

export function AskCard({
  answers: { isPending, isSuccess, mutate, variables },
  ask,
}: {
  answers: Answers;
  ask: Ask;
}) {
  const answered =
    isSuccess && variables.some(({ callId }) => callId === ask.callId);

  const props = { locked: isPending || answered, onAnswer: mutate };

  switch (ask.kind) {
    case 'approval':
      return <ApprovalAsk ask={ask} {...props} />;
    case 'location':
      return <LocationAsk ask={ask} {...props} />;
    case 'question':
      return <QuestionAsk ask={ask} {...props} />;
    default:
      return assertNever(ask);
  }
}
