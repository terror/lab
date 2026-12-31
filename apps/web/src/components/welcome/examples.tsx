import { NeedsYou } from '@/components/asks/needs-you';
import { Bubble, BubbleContent } from '@/components/ui/bubble';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Chip } from '@/components/ui/chip';
import { LabMark } from '@/components/ui/lab-mark';
import { Mention } from '@/components/ui/mention';
import { PictureFrame } from '@/components/ui/sample-card';
import { pictureFrames } from '@/components/ui/sample-pictures';
import { UserAvatar } from '@/components/ui/user-avatar';
import {
  AppWindow,
  CalendarClock,
  Check,
  Globe,
  type LucideIcon,
  Search,
  UsersRound,
  X,
} from 'lucide-react';
import { type ComponentType, type ReactNode, useState } from 'react';

import { PanelCard } from './shell';

function Asked({ children }: { children: ReactNode }) {
  return (
    <Bubble align='end'>
      <BubbleContent>{children}</BubbleContent>
    </Bubble>
  );
}

function Answer({ children }: { children: ReactNode }) {
  return <p className='text-sm/5.5'>{children}</p>;
}

function Note({ children }: { children: ReactNode }) {
  return (
    <p className='mt-auto border-t pt-3.5 text-xs/4.5 text-muted-foreground'>
      {children}
    </p>
  );
}

function Find() {
  return (
    <>
      <Asked>Can we see Saturn without a telescope?</Asked>
      <p className='flex items-center gap-2 text-xs/4.5 text-muted-foreground'>
        <Search aria-hidden='true' className='size-3.75' />
        Searched the web
      </p>
      <Answer>
        <strong className='font-semibold'>Yes.</strong> It looks like a steady,
        yellowish star. To see the rings, you need a small telescope.
      </Answer>
      <Chip className='h-7 self-start px-2.5 font-normal' tone='neutral'>
        <Globe aria-hidden='true' />
        science.nasa.gov
      </Chip>
      <Note>Lab shows where an answer came from, so you can check it.</Note>
    </>
  );
}

const chores = ['Dishes', 'Bins out', 'Feed the cat'];

function Make() {
  const [done, setDone] = useState<readonly string[]>(['Dishes']);

  const toggle = (chore: string) =>
    setDone((current) =>
      current.includes(chore)
        ? current.filter((other) => other !== chore)
        : [...current, chore]
    );

  return (
    <>
      <Asked>Make a chore chart we can all tick off.</Asked>
      <Card variant='inset'>
        <div className='flex items-center justify-between'>
          <span className='text-sm font-medium'>Chores</span>
          <span className='text-xs/4.5 text-muted-foreground'>App</span>
        </div>
        <div className='flex items-center gap-4'>
          <svg
            aria-label='A pixel monster next to a list'
            className='h-20 w-28 shrink-0'
            role='img'
            shapeRendering='crispEdges'
            viewBox='0 0 28 20'
          >
            <PictureFrame rows={pictureFrames('monster').rest} />
          </svg>
          <div className='flex min-w-0 flex-1 flex-col'>
            {chores.map((chore) => {
              const on = done.includes(chore);

              return (
                <label
                  key={chore}
                  className='flex min-h-9 items-center gap-2.5 rounded-control px-2 text-sm transition-colors hover:bg-foreground/4 pointer-coarse:min-h-11'
                >
                  <Checkbox
                    checked={on}
                    className='size-4.5'
                    onCheckedChange={() => toggle(chore)}
                  />
                  <span className='strike-sweep' data-done={on || undefined}>
                    {chore}
                  </span>
                </label>
              );
            })}
          </div>
        </div>
      </Card>
      <Note>
        Apps remember what you save in them. You can share one without sharing
        the chat.
      </Note>
    </>
  );
}

const outcomes = {
  approved: {
    icon: Check,
    label: 'Approved',
    text: 'Done. The first plan arrives on Sunday.',
  },
  denied: {
    icon: X,
    label: 'Denied',
    text: 'All right. Nothing was scheduled.',
  },
};

type Outcome = keyof typeof outcomes;

function Decided({ outcome }: { outcome: Outcome }) {
  const { icon: Icon, label, text } = outcomes[outcome];

  return (
    <>
      <p className='flex min-h-10 items-center gap-2 rounded-xl bg-foreground/4 px-3.5 text-sm text-muted-foreground'>
        <Icon aria-hidden='true' className='size-4' />
        {label}
      </p>
      <Answer>{text}</Answer>
    </>
  );
}

function Plan() {
  const [outcome, setOutcome] = useState<Outcome>();

  return (
    <>
      <Asked>Every Sunday at 5 PM, plan five dinners.</Asked>
      {outcome ? (
        <Decided outcome={outcome} />
      ) : (
        <NeedsYou active title='Schedule “Five dinners”'>
          <div className='text-sm/5.25 text-muted-foreground'>
            <p>Every Sunday at 5:00 PM</p>
            <p>Plan five dinners for the week.</p>
          </div>
          <div className='flex gap-2'>
            <Button
              className='h-9 px-3.25 max-lg:h-11'
              onClick={() => setOutcome('approved')}
              variant='outline'
            >
              Approve
            </Button>
            <Button
              className='h-9 px-3.25 max-lg:h-11'
              onClick={() => setOutcome('denied')}
              variant='outline'
            >
              Deny
            </Button>
          </div>
        </NeedsYou>
      )}
      <Note>
        Lab asks before it schedules anything. Find your scheduled tasks under
        Scheduled.
      </Note>
    </>
  );
}

function Share() {
  return (
    <>
      <Asked>Beach or hills on Saturday?</Asked>
      <div className='flex items-end gap-2'>
        <span aria-hidden='true'>
          <UserAvatar
            className='size-7 *:data-[slot=avatar-fallback]:text-xs'
            user={{ name: 'Sam Doe' }}
          />
        </span>
        <div className='flex min-w-0 flex-col gap-0.75'>
          <span className='pl-3.5 text-xs text-muted-foreground'>Sam</span>
          <Bubble className='max-w-full'>
            <BubbleContent>
              <Mention>@Lab</Mention> which one stays dry?
            </BubbleContent>
          </Bubble>
        </div>
      </div>
      <div className='flex gap-2.5'>
        <LabMark className='size-5.5' />
        <Answer>The hills. The coast has rain from noon.</Answer>
      </div>
      <Note>
        Everyone in a shared chat can read all of it. Lab answers when someone
        writes @Lab.
      </Note>
    </>
  );
}

export const examples = {
  find: {
    caption: 'It searches the web and shows its sources',
    icon: Search,
    title: 'Find something out',
    view: Find,
  },
  make: {
    caption: 'A chore chart, a trip board, a quiz',
    icon: AppWindow,
    title: 'Make an app',
    view: Make,
  },
  plan: {
    caption: 'Every morning, or every Sunday at 5',
    icon: CalendarClock,
    title: 'Put it on a schedule',
    view: Plan,
  },
  share: {
    caption: 'Share a chat and ask Lab in it',
    icon: UsersRound,
    title: 'Chat together',
    view: Share,
  },
} satisfies Record<
  string,
  { caption: string; icon: LucideIcon; title: string; view: ComponentType }
>;

export type ExampleId = keyof typeof examples;

export function Example({ id }: { id: ExampleId }) {
  const { view: View } = examples[id];

  return (
    <PanelCard aria-live='polite' className='min-h-77 p-4 lg:min-h-96 lg:p-5'>
      <p className='text-xs font-medium text-muted-foreground'>Example</p>
      <View />
    </PanelCard>
  );
}
