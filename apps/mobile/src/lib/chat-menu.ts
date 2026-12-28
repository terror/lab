import { conversationTitle } from '@lab/client/chats';
import { CHAT_TITLE_LENGTH } from '@lab/protocol/lengths';
import type { LinkMenuActionProps } from 'expo-router';
import { Alert } from 'react-native';

import { type Chat, useChatActions, useProjects } from './chats';
import { typedName } from './names';

type Action = Pick<LinkMenuActionProps, 'destructive' | 'icon' | 'onPress'> & {
  label: string;
};

type MenuItem = Action & { items?: Action[] };

function moveItems(
  { projectId }: Chat,
  projects: { id: number; name: string }[],
  move: (projectId: number | null) => void
): Action[] {
  const targets = projects.filter(({ id }) => id !== projectId);

  return [
    ...targets.map(({ id, name }) => ({
      icon: 'folder' as const,
      label: name,
      onPress: () => move(id),
    })),
    ...(projectId === null
      ? []
      : [
          {
            icon: 'folder.badge.minus' as const,
            label: 'Remove from project',
            onPress: () => move(null),
          },
        ]),
  ];
}

export function useChatMenu(chat: Chat): MenuItem[] {
  const { leave, move, pin, remove, rename } = useChatActions(chat);

  const projects = useProjects();

  if (!chat.owned) {
    return [
      {
        destructive: true,
        icon: 'rectangle.portrait.and.arrow.right',
        label: 'Leave chat',
        onPress: () =>
          Alert.alert(
            'Leave this chat?',
            'You won’t see it anymore. The person who started it can add you back.',
            [
              { style: 'cancel', text: 'Cancel' },
              { onPress: leave, style: 'destructive', text: 'Leave chat' },
            ]
          ),
      },
    ];
  }

  const title = conversationTitle(chat.title);

  const submit = (value: string | undefined) => {
    const next = typedName(value, CHAT_TITLE_LENGTH);

    if (next && next !== title) {
      rename(next);
    }
  };

  const targets = moveItems(chat, projects.data ?? [], move);

  return [
    {
      icon: chat.pinned ? 'pin.slash' : 'pin',
      label: chat.pinned ? 'Unpin' : 'Pin',
      onPress: pin,
    },
    {
      icon: 'pencil',
      label: 'Rename',
      onPress: () =>
        Alert.prompt(
          'Chat title',
          undefined,
          [
            { style: 'cancel', text: 'Cancel' },
            { onPress: submit, text: 'Save' },
          ],
          'plain-text',
          title
        ),
    },
    ...(targets.length > 0
      ? [{ icon: 'folder' as const, items: targets, label: 'Move to project' }]
      : []),
    { destructive: true, icon: 'trash', label: 'Delete', onPress: remove },
  ];
}
