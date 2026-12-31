import { copyText } from '@/lib/clipboard';
import { compactConversation } from '@/lib/data/chat-requests';
import type { ComputerPlace } from '@lab/protocol/details';
import {
  Bot,
  Copy,
  Laptop,
  type LucideIcon,
  MessageSquarePlus,
  Monitor,
  Shrink,
  SquarePen,
} from 'lucide-react';

export type CommandContext = {
  computer?: { change: () => void; now: ComputerPlace };
  conversationId?: number;
  lastReply?: string;
  model?: { change: () => void; name: string };
  newChat?: () => void;
  sideChat?: () => void;
};

export type Command = {
  detail?: string;
  icon: LucideIcon;
  id: string;
  name: string;
  run: () => Promise<string | undefined>;
  words: readonly string[];
};

const moves = {
  cloud: {
    detail: 'Now on Lab’s computer',
    icon: Laptop,
    name: 'Switch to your Mac',
  },
  mac: {
    detail: 'Now on your Mac',
    icon: Monitor,
    name: 'Switch to Lab’s computer',
  },
};

export function commandsFor({
  computer,
  conversationId,
  lastReply,
  model,
  newChat,
  sideChat,
}: CommandContext): Command[] {
  const commands: (Command | false)[] = [
    conversationId !== undefined && {
      detail: 'Makes room when a chat gets long',
      icon: Shrink,
      id: 'compact',
      name: 'Summarize this chat',
      run: async () => {
        await compactConversation(conversationId);

        return 'Summarizing this chat.';
      },
      words: ['compact', 'shorten'],
    },
    lastReply !== undefined && {
      icon: Copy,
      id: 'copy',
      name: 'Copy the last answer',
      run: async () => {
        await copyText(lastReply);

        return 'Copied the last answer.';
      },
      words: ['clipboard', 'reply'],
    },
    sideChat !== undefined && {
      detail: 'Stays out of this chat',
      icon: MessageSquarePlus,
      id: 'side',
      name: 'Ask on the side',
      run: async () => {
        sideChat();

        return undefined;
      },
      words: ['side'],
    },
    computer !== undefined && {
      ...moves[computer.now],
      id: 'computer',
      run: async () => {
        computer.change();

        return undefined;
      },
      words: ['computer', 'cloud', 'mac'],
    },
    model !== undefined && {
      detail: `Now ${model.name}`,
      icon: Bot,
      id: 'model',
      name: 'Change the model',
      run: async () => {
        model.change();

        return undefined;
      },
      words: ['model', 'thinking'],
    },
    newChat !== undefined && {
      icon: SquarePen,
      id: 'new',
      name: 'Start a new chat',
      run: async () => {
        newChat();

        return undefined;
      },
      words: ['new', 'clear'],
    },
  ];

  return commands.filter((command) => command !== false);
}
