import { CITED, markCitations, withoutMark } from '@/lib/citations';
import { useColors } from '@/lib/colors';
import { openLink } from '@/lib/open-link';
import { currentServer } from '@/lib/server';
import { useMemo } from 'react';
import { View } from 'react-native';
import {
  EnrichedMarkdownText,
  type MarkdownStyle,
} from 'react-native-enriched-markdown';

function markdownStyle(colors: ReturnType<typeof useColors>): MarkdownStyle {
  const heading = { color: colors.foreground, fontWeight: '600' };

  const text = { color: colors.foreground, fontSize: 17, lineHeight: 25 };

  return {
    blockquote: {
      ...text,
      backgroundColor: 'transparent',
      borderColor: colors.border,
      color: colors.mutedForeground,
    },
    code: {
      backgroundColor: colors.muted,
      borderColor: colors.muted,
      color: colors.foreground,
      fontSize: 15,
    },
    codeBlock: {
      backgroundColor: colors.panel,
      borderRadius: 14,
      borderWidth: 0,
      color: colors.foreground,
      fontSize: 14,
      padding: 14,
    },
    h1: { ...heading, fontSize: 24 },
    h2: { ...heading, fontSize: 21 },
    h3: { ...heading, fontSize: 19 },
    h4: { ...heading, fontSize: 17 },
    link: { color: colors.link, underline: false },
    linkVariants: {
      [`^${CITED}`]: {
        backgroundColor: colors.muted,
        color: colors.mutedForeground,
        pill: { borderRadius: 999, paddingHorizontal: 7, paddingVertical: 2 },
      },
    },
    list: {
      ...text,
      bulletColor: colors.mutedForeground,
      itemSpacing: 4,
      markerColor: colors.mutedForeground,
    },
    math: { color: colors.foreground },
    paragraph: { ...text, marginBottom: 12 },
    table: {
      borderColor: colors.border,
      borderRadius: 14,
      color: colors.foreground,
      fontSize: 15,
      headerBackgroundColor: colors.panel,
      headerTextColor: colors.foreground,
      rowEvenBackgroundColor: colors.panel,
      rowOddBackgroundColor: colors.panel,
    },
    thematicBreak: { color: colors.border },
  };
}

// A video would load from wherever the answer says as soon as it is shown.
const renderers = { video: () => <View /> };

function ownImage({ url }: { url: string }) {
  const server = currentServer();

  const image = URL.canParse(url, server) ? new URL(url, server) : undefined;

  return { uri: image?.origin === server ? image.href : '' };
}

export function Markdown({
  streaming,
  text,
}: {
  streaming: boolean;
  text: string;
}) {
  const colors = useColors();

  const style = useMemo(() => markdownStyle(colors), [colors]);

  return (
    <EnrichedMarkdownText
      flavor='github'
      markdown={markCitations(text)}
      markdownStyle={style}
      onLinkPress={({ url }) => void openLink(withoutMark(url))}
      renderers={renderers}
      resolveImageSource={ownImage}
      streamingAnimation={streaming}
    />
  );
}
