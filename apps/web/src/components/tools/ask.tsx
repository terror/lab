import { QuestionCard } from '@/components/asks/question-card';
import { useToolConversation } from '@/lib/chat/tool-history';
import { MessageCircleQuestion } from 'lucide-react';

import { text } from './format';
import type { ToolRenderers, TypedView } from './types';

function AskUser({ active, args, callId, details }: TypedView<'ask_user'>) {
  const conversationId = useToolConversation();

  const question = text(details?.question) ?? text(args.question);

  const options = details?.options ?? args.options;

  if (!question || !Array.isArray(options)) {
    return null;
  }

  return (
    <QuestionCard
      active={active}
      answer={text(details?.answer)}
      callId={callId}
      conversationId={conversationId}
      options={options.filter((option) => typeof option === 'string')}
      question={question}
    />
  );
}

export const askRenderers = {
  ask_user: {
    icon: MessageCircleQuestion,
    inline: (view) => <AskUser {...view} />,
    title: ({ active }) =>
      active ? 'Asking you a question' : 'Asked you a question',
    work: 'thinking',
  },
} satisfies Partial<ToolRenderers>;
