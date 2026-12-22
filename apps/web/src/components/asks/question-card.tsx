import { Answered } from '@/components/asks/answered';
import { NeedsYou } from '@/components/asks/needs-you';
import { ErrorMessage } from '@/components/shared/error-message';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ReadOnly } from '@/lib/chat/read-only';
import { useAnswer } from '@/lib/data/conversations';
import { ANSWER_LENGTH } from '@lab/server/lengths';
import { Check } from 'lucide-react';
import { type SubmitEvent, useContext, useState } from 'react';

export function QuestionOptions({
  disabled,
  onPick,
  options,
}: {
  disabled: boolean;
  onPick: (option: string) => void;
  options: readonly string[];
}) {
  return (
    <div className='flex flex-col gap-1.5'>
      {options.map((option) => (
        <Button
          key={option}
          className='h-auto min-h-9 justify-start py-1.5 text-left font-normal whitespace-normal'
          disabled={disabled}
          onClick={() => onPick(option)}
          variant='outline'
        >
          {option}
        </Button>
      ))}
    </div>
  );
}

export function QuestionCard({
  active: asking,
  answer,
  callId,
  conversationId,
  options,
  question,
}: {
  active: boolean;
  answer: string | undefined;
  callId: string;
  conversationId: number | undefined;
  options: readonly string[];
  question: string;
}) {
  const [other, setOther] = useState('');

  const active = !useContext(ReadOnly) && asking;

  const send = useAnswer(conversationId, callId);

  const chosen = answer ?? (send.isSuccess ? send.variables : undefined);

  const locked =
    !active ||
    chosen !== undefined ||
    send.isPending ||
    conversationId === undefined;

  const onSubmit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();

    send.mutate(other.trim());
  };

  return (
    <Answered
      answer={
        chosen === undefined ? undefined : (
          <>
            <Check aria-hidden='true' className='size-4 shrink-0' />
            <span className='truncate'>{chosen}</span>
          </>
        )
      }
      prompt={question}
    >
      <NeedsYou active={active} title={question}>
        <QuestionOptions
          disabled={locked}
          onPick={send.mutate}
          options={options}
        />
        <form className='flex items-center gap-2' onSubmit={onSubmit}>
          <Input
            aria-label='Another answer'
            autoComplete='off'
            data-1p-ignore
            disabled={locked}
            maxLength={ANSWER_LENGTH}
            onChange={(event) => setOther(event.target.value)}
            placeholder='Something else…'
            value={other}
          />
          <Button disabled={locked || !other.trim()} size='sm' type='submit'>
            Send
          </Button>
        </form>
        {send.error && <ErrorMessage>{send.error.message}</ErrorMessage>}
      </NeedsYou>
    </Answered>
  );
}
