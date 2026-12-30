import { useState } from 'react';

import { type Choice, Choices } from './choices';
import { ChoreApp } from './chore-app';
import { Memories } from './memories';
import { SharedChat } from './shared-chat';
import { TicketTask } from './ticket-task';

const previews = {
  apps: ChoreApp,
  chats: SharedChat,
  memory: Memories,
  tasks: TicketTask,
};

const choices: Choice<keyof typeof previews>[] = [
  {
    name: 'apps',
    text: 'Built when you ask, live on everyone’s screen',
    title: 'Small apps',
  },
  {
    name: 'tasks',
    text: 'At a set time, or only when something changes',
    title: 'Scheduled tasks',
  },
  {
    name: 'memory',
    text: 'Read it, change it or have it forgotten',
    title: 'Memory',
  },
  {
    name: 'chats',
    text: 'Everyone sees it all. Lab answers to @Lab',
    title: 'Shared chats',
  },
];

export function Week() {
  const [chosen, setChosen] = useState<keyof typeof previews>('apps');

  const Preview = previews[chosen];

  return (
    <div className='flex flex-col gap-6 bench:flex-row bench:gap-14'>
      <div className='shrink-0 bench:w-80'>
        <Choices
          chosen={chosen}
          legend='Examples'
          onChoose={setChosen}
          options={choices}
        />
      </div>
      <div className='min-h-104 min-w-0 flex-1 rounded-card border bg-card p-3.5 md:p-6'>
        <div className='mx-auto max-w-130'>
          <Preview />
        </div>
      </div>
    </div>
  );
}
