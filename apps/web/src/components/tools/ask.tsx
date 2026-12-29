import { QuestionCard } from '@/components/asks/question-card';
import { ToolConversation } from '@/lib/chat/tool-history';
import { MessageCircleQuestion } from 'lucide-react';
import { useContext } from 'react';

import { text } from './format';
import { type ToolRenderers, type TypedView } from './types';

function AskUser({ active, args, callId, details }: TypedView<'ask_user'>) {
  const conversationId = useContext(ToolConversation);

  const question = text(details?.question) ?? text(args.question);

  const options = details?.options ?? args.options;

  if (conversationId === undefined || !question || !Array.isArray(options)) {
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
  },
} satisfies Partial<ToolRenderers>;
