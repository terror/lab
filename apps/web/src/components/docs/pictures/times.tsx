import { rowsOf } from '../blocks';

const SLOWEST = 110;

const pixels =
  'repeating-linear-gradient(90deg, var(--spark-blue) 0 8px, transparent 8px 12px)';

function Bar({ name, time }: { name: string; time: string }) {
  const seconds = Number(time.match(/\d+/g)?.at(-1));

  return (
    <div className='flex items-center gap-3'>
      <dt className='w-22 shrink-0 text-sm text-muted-foreground'>{name}</dt>
      <dd className='flex min-w-0 flex-1 items-center gap-3 whitespace-nowrap'>
        <span
          aria-hidden
          className='h-3 min-w-2 shrink-0'
          style={{
            background: pixels,
            width: `round(${(seconds / SLOWEST) * 50}%, 12px)`,
          }}
        />
        {time}
      </dd>
    </div>
  );
}

export function TimesPicture({ source }: { source: string }) {
  const [heads = [], , ...models] = rowsOf(source);

  return (
    <ul className='flex flex-col gap-5 py-2'>
      {models.map(([model = '', first = '', later = '', notes = '']) => (
        <li key={model}>
          <div className='flex flex-wrap justify-between gap-x-4'>
            <code className='font-mono text-sm/7 font-medium'>
              {model.replaceAll('`', '')}
            </code>
            <span className='text-muted-foreground'>{notes}</span>
          </div>
          <dl>
            <Bar name={heads[1] ?? ''} time={first} />
            <Bar name={heads[2] ?? ''} time={later} />
          </dl>
        </li>
      ))}
    </ul>
  );
}
