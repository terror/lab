import {
  approval,
  board,
  bubbles,
  keys,
  phone,
  sofa,
  stairs,
  workbench,
} from '../art/things';
import { Thumb } from '../art/thumb';
import { itemsOf } from '../blocks';
import { Markdown } from '../prose';

type Things = readonly (typeof bubbles)[];

function stripOf(things: Things) {
  return function StripPicture({ source }: { source: string }) {
    return (
      <ol className='grid gap-x-6 gap-y-5 py-2 sm:grid-cols-3'>
        {itemsOf(source).map(({ name, rest }, index) => {
          const thing = things[index];

          return (
            <li key={name} className='flex gap-5 sm:flex-col sm:gap-3'>
              {thing && (
                <>
                  <div className='sm:hidden'>
                    <Thumb thing={thing} />
                  </div>
                  <div className='hidden sm:block'>
                    <Thumb cell={4} thing={thing} />
                  </div>
                </>
              )}
              <div className='min-w-0'>
                <p className='font-medium'>
                  <span className='mr-2 text-muted-foreground'>
                    {index + 1}
                  </span>
                  {name}
                </p>
                <Markdown>{rest}</Markdown>
              </div>
            </li>
          );
        })}
      </ol>
    );
  };
}

export const AppsStrip = stripOf([bubbles, workbench, board]);

export const PeopleStrip = stripOf([keys, stairs, sofa]);

export const SchedulesStrip = stripOf([bubbles, approval, phone]);
