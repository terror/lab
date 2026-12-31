import { AttachMenu } from '@/components/composer/attach-menu';
import {
  AskLabButton,
  DictateButton,
  DraftAction,
  SendOrStop,
} from '@/components/composer/composer-buttons';
import { ComputerPicker } from '@/components/composer/computer-picker';
import { ModelPicker } from '@/components/composer/model-picker';
import type { useDelivery } from '@/components/composer/use-delivery';
import { usePreference } from '@/lib/data/preferences';
import type { FollowUp } from '@lab/protocol/preferences';
import type { ComponentProps } from 'react';

const deferred = {
  answer: { hint: 'Answer Lab’s question', label: 'Answer' },
  queue: { hint: 'Send after this answer', label: 'Send' },
  say: { hint: 'Send to everyone here', label: 'Send' },
  steer: { hint: 'Steer the current answer', label: 'Send' },
};

function deferral(answering: boolean, asking: boolean, followUp: FollowUp) {
  if (answering) {
    return deferred.answer;
  }

  return asking ? deferred[followUp] : deferred.say;
}

export function ComposerToolbar({
  answering,
  asking,
  attach,
  computer,
  delivery: { blocked, dictation, empty, sending },
  model,
  onStop,
  onToggleLab,
  running,
  shared,
}: {
  answering: boolean;
  asking: boolean;
  attach: ComponentProps<typeof AttachMenu>;
  computer: ComponentProps<typeof ComputerPicker> | undefined;
  delivery: ReturnType<typeof useDelivery>;
  model: ComponentProps<typeof ModelPicker> | undefined;
  onStop: (() => void) | undefined;
  onToggleLab: () => void;
  running: boolean;
  shared: boolean;
}) {
  const [followUp] = usePreference('followUp');

  const { hint, label } = deferral(answering, asking, followUp);

  const { listening } = dictation;

  const writing = dictation.state.kind === 'writing';

  const drafting = running && !empty;

  const stoppable = running && onStop !== undefined;

  const deferring = stoppable && !empty;

  return (
    <div className='flex items-center gap-2 px-3 pb-3 pointer-coarse:gap-3'>
      <AttachMenu {...attach} />
      {computer && <ComputerPicker {...computer} />}
      {shared && !answering && (
        <AskLabButton asking={asking} onToggle={onToggleLab} />
      )}
      <div className='ml-auto flex min-w-0 items-center gap-2 pointer-coarse:gap-3'>
        {!drafting && model && <ModelPicker {...model} />}
        {dictation.supported && (!drafting || listening || writing) && (
          <DictateButton
            listening={listening}
            onClick={listening ? () => dictation.stop() : dictation.start}
            writing={writing}
          />
        )}
        <SendOrStop
          aside={deferring}
          disabled={blocked}
          onStop={onStop}
          sending={sending}
          stopping={stoppable}
        />
        {deferring && (
          <DraftAction disabled={blocked} hint={hint} type='submit'>
            {label}
          </DraftAction>
        )}
      </div>
    </div>
  );
}
