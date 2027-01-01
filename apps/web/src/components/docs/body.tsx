import { Pills } from '@/components/ui/pills';
import { useLocation } from '@tanstack/react-router';
import { Fragment, useState } from 'react';

import { type Block, anchorOf, blocksOf } from './blocks';
import { Commands } from './commands';
import { Fold } from './fold';
import { pictures } from './pictures/pictures';
import { Markdown } from './prose';

function Picture({ name, source }: { name: string; source: string }) {
  const Drawn = pictures[name];

  return Drawn && <Drawn source={source} />;
}

export function Body({ source }: { source: string }) {
  const blocks = blocksOf(source);

  const names = blocks.flatMap((block) =>
    block.kind === 'choice' ? block.options.map(({ name }) => name) : []
  );

  const hash = useLocation({ select: (location) => location.hash });
  const linked = names.find((name) => anchorOf(name) === hash);
  const [picked, setPicked] = useState<string>();
  const chosen = picked ?? linked ?? names[0] ?? '';

  const show = (block: Block) => {
    if (block.kind === 'picture') {
      return <Picture {...block} />;
    }

    if (block.kind === 'commands') {
      return <Commands {...block} />;
    }

    if (block.kind === 'fold') {
      return <Fold {...block} />;
    }

    if (block.kind === 'text') {
      return <Markdown>{block.source}</Markdown>;
    }

    const option = block.options.find(({ name }) => name === chosen);

    return (
      <div className='flex flex-col gap-4'>
        <Pills
          className='-ml-3'
          label='Show the steps for'
          onValueChange={setPicked}
          options={names.map((name) => ({ label: name, value: name }))}
          value={chosen}
        />
        {option && <Markdown key={chosen}>{option.source}</Markdown>}
      </div>
    );
  };

  return (
    <div className='[&>*+*]:mt-4 [&>details+details]:mt-0'>
      {blocks.map((block, index) => (
        <Fragment key={index}>{show(block)}</Fragment>
      ))}
    </div>
  );
}
