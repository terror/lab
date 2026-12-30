import { ConversationItem } from '@/components/chats/conversation-item';
import type { ListedChat } from '@/lib/data/conversations';
import { AnimatePresence } from 'motion/react';

export function ChatRows({
  chats,
  onSelect,
  selected,
}: {
  chats: ListedChat[];
  onSelect?: () => void;
  selected: number | undefined;
}) {
  return (
    <AnimatePresence initial={false} presenceAffectsLayout={false}>
      {chats.map((chat) => (
        <ConversationItem
          key={chat.id}
          conversation={chat}
          onSelect={onSelect}
          selected={chat.id === selected}
        />
      ))}
    </AnimatePresence>
  );
}
