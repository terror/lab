import { Markdown } from '@/components/markdown/markdown';
import { parseTable, textFormat } from '@/lib/data/text-files';

const MAX_CODE = 100_000;

const MAX_ROWS = 200;

function fenced(text: string, language: string) {
  const longest = Math.max(
    2,
    ...[...text.matchAll(/`+/g)].map(([marks]) => marks.length)
  );

  const fence = '`'.repeat(longest + 1);

  return `${fence}${language}\n${text}\n${fence}`;
}

function Table({ text }: { text: string }) {
  const [head = [], ...rows] = parseTable(text, MAX_ROWS + 2);

  return (
    <div className='max-h-128 overflow-auto rounded-xl bg-muted'>
      <table className='min-w-full text-left text-sm'>
        <thead className='sticky top-0 bg-muted'>
          <tr>
            {head.map((cell, index) => (
              <th
                key={index}
                className='px-3 py-2 font-medium whitespace-nowrap'
                scope='col'
              >
                {cell}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.slice(0, MAX_ROWS).map((row, index) => (
            <tr key={index} className='border-t'>
              {row.map((cell, column) => (
                <td key={column} className='max-w-80 truncate px-3 py-2'>
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {rows.length > MAX_ROWS && (
        <p className='border-t px-3 py-2 text-center text-sm text-muted-foreground'>
          These are the first {MAX_ROWS} rows. Download the file to see the
          rest.
        </p>
      )}
    </div>
  );
}

export function TextFile({ name, text }: { name: string; text: string }) {
  const format = textFormat(name);

  if (format?.kind === 'table') {
    return <Table text={text} />;
  }

  if (format?.kind === 'markdown' && text.length <= MAX_CODE) {
    return (
      <div className='max-h-128 overflow-y-auto rounded-xl bg-muted p-4'>
        <Markdown streaming={false}>{text}</Markdown>
      </div>
    );
  }

  if (format?.kind === 'code' && text.length <= MAX_CODE) {
    return (
      <div className='max-h-128 overflow-y-auto'>
        <Markdown streaming={false}>{fenced(text, format.language)}</Markdown>
      </div>
    );
  }

  return (
    <pre className='max-h-128 min-h-48 overflow-auto rounded-xl bg-muted p-4 font-mono text-xs/relaxed whitespace-pre-wrap'>
      {text}
    </pre>
  );
}
