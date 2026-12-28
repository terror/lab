import { followTheme } from '@/lib/appearance';
import { origin, shareSession } from '@/lib/auth';
import {
  eventScript,
  leavesLab,
  linkOpener,
  onLab,
  screenPath,
} from '@/lib/pages';
import { currentPosition } from '@/lib/position';
import { takeShared } from '@/lib/share';
import { useColors } from '@/lib/theme';
import { phoneMessageSchema } from '@lab/client/phone';
import { assertNever } from '@lab/protocol/assert';
import { useMutation } from '@tanstack/react-query';
import { Stack, useRouter } from 'expo-router';
import { useHeaderHeight } from 'expo-router/react-navigation';
import { openBrowserAsync } from 'expo-web-browser';
import { useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Linking,
  StyleSheet,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';

import { LoadError } from './load-error';

async function openLink(url: string) {
  try {
    const opener = linkOpener(url);

    if (opener === 'browser') {
      await openBrowserAsync(url);
    } else if (opener === 'system') {
      await Linking.openURL(url);
    }
  } catch {
    Alert.alert('Couldn’t open that link.');
  }
}

export function WebPage({
  path,
  shared = false,
}: {
  path: string;
  shared?: boolean;
}) {
  const colors = useColors();

  const { bottom } = useSafeAreaInsets();

  const top = useHeaderHeight();

  const router = useRouter();

  const page = useRef<WebView<object>>(null);

  const address = useRef(origin);

  const [title, setTitle] = useState('');

  const [status, setStatus] = useState<'failed' | 'loading' | 'ready'>(
    'loading'
  );

  const fail = () => setStatus('failed');

  const send = (type: Parameters<typeof eventScript>[0], detail: string) =>
    page.current?.injectJavaScript(eventScript(type, detail, origin));

  const share = useMutation({
    mutationFn: shareSession,
    onError: fail,
    onSuccess: (token) => send('lab:signed-in', token),
  });

  const attach = useMutation({
    mutationFn: takeShared,
    onError: ({ message }) => Alert.alert(message),
    onSuccess: (taken) => {
      send('lab:shared', JSON.stringify(taken.shared));

      if (taken.failures.length > 0) {
        Alert.alert(taken.failures.join('\n'));
      }
    },
  });

  const locate = useMutation({
    mutationFn: currentPosition,
    onError: () => send('lab:position', 'null'),
    onSuccess: (position) => send('lab:position', JSON.stringify(position)),
  });

  const open = (next: string) => {
    if (next.startsWith('/?') || next === '/') {
      router.replace(screenPath(next));
    } else {
      router.push(next);
    }
  };

  const receive = ({ nativeEvent }: WebViewMessageEvent) => {
    if (!onLab(nativeEvent.url, origin)) {
      return;
    }

    const { data: message } = phoneMessageSchema.safeParse(
      JSON.parse(nativeEvent.data)
    );

    if (!message) {
      return;
    }

    switch (message.type) {
      case 'composing':
        if (shared) {
          attach.mutate();
        }

        break;
      case 'locate':
        locate.mutate();
        break;
      case 'open':
        open(message.path);
        break;
      case 'sign-in':
        share.mutate(message.challenge);
        break;
      case 'theme':
        followTheme(message.theme);
        break;
      case 'title':
        setStatus('ready');
        setTitle(message.title);
        break;
      default:
        assertNever(message);
    }
  };

  return (
    <KeyboardAvoidingView
      behavior='padding'
      keyboardVerticalOffset={-bottom}
      style={styles.page}
    >
      <View
        style={[
          styles.page,
          {
            backgroundColor: colors.background,
            paddingBottom: bottom,
            paddingTop: top,
          },
        ]}
      >
        <Stack.Screen options={{ title }} />
        {status === 'failed' ? (
          <LoadError onRetry={() => setStatus('loading')} subject='Lab' />
        ) : (
          <WebView<object>
            ref={page}
            allowsInlineMediaPlayback
            hideKeyboardAccessoryView
            mediaCapturePermissionGrantType='grantIfSameHostElsePrompt'
            onContentProcessDidTerminate={() => page.current?.reload()}
            onError={fail}
            onHttpError={fail}
            onMessage={receive}
            onNavigationStateChange={({ url }) => {
              address.current = url;
            }}
            onOpenWindow={({ nativeEvent }) =>
              void openLink(nativeEvent.targetUrl)
            }
            onShouldStartLoadWithRequest={(request) => {
              const leaving = leavesLab(request, address.current, origin);

              if (leaving) {
                void openLink(request.url);
              }

              return !leaving;
            }}
            source={{ uri: new URL(path, origin).href }}
            style={{ backgroundColor: colors.background }}
          />
        )}
        {status === 'loading' && (
          <View pointerEvents='none' style={styles.loading}>
            <ActivityIndicator accessibilityLabel='Loading' />
          </View>
        )}
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  loading: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  page: {
    flex: 1,
  },
});
