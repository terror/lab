import {
  bookcase,
  bubbles,
  calendar,
  easel,
  glassRoom,
  globe,
  map,
  microphone,
  modelTank,
  sockets,
  sofa,
  workbench,
} from '../art/things';
import { Thumb } from '../art/thumb';
import { plainOf, rowsOf } from '../blocks';
import { Markdown } from '../prose';

export const shelf: Record<string, typeof bubbles> = {
  'A computer for Lab': glassRoom,
  'Ask a question': bubbles,
  Dictation: microphone,
  'Have it remember': bookcase,
  'Hosted models': sockets,
  'Make an app': workbench,
  'Maps and places': map,
  Pictures: easel,
  'Schedule a task': calendar,
  'Share a chat': sofa,
  'Web search': globe,
  'Your own models': modelTank,
};

export function ShelfPicture({ source }: { source: string }) {
  const [, , ...rows] = rowsOf(source);

  return (
    <ul className='flex flex-col gap-4 py-2'>
      {rows.map(([name = '', text = '']) => {
        const thing = shelf[plainOf(name)];

        return (
          <li key={name} className='flex items-center gap-5'>
            {thing && <Thumb thing={thing} />}
            <div className='min-w-0 flex-1'>
              <div className='font-medium'>
                <Markdown>{name}</Markdown>
              </div>
              <Markdown>{text}</Markdown>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
