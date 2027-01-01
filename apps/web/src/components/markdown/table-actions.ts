import { download } from '@/lib/download';
import { notifyError } from '@/lib/feel/notify';

const COPIED_MS = 2000;

function written(table: HTMLTableElement, separator: string) {
  return [...table.rows]
    .map((row) =>
      [...row.cells]
        .map(({ innerText }) =>
          ['"', '\n', separator].some((mark) => innerText.includes(mark))
            ? `"${innerText.replaceAll('"', '""')}"`
            : innerText
        )
        .join(separator)
    )
    .join('\n');
}

async function copy(button: Element, table: HTMLTableElement) {
  try {
    await navigator.clipboard.write([
      new ClipboardItem({
        'text/html': table.outerHTML,
        'text/plain': written(table, '\t'),
      }),
    ]);
  } catch {
    notifyError('Couldn’t copy that. Try again.');

    return;
  }

  button.textContent = 'Copied';

  setTimeout(() => {
    button.textContent = 'Copy';
  }, COPIED_MS);
}

export function onTableAction({ target }: Event) {
  const button =
    target instanceof Element
      ? target.closest<HTMLElement>('[data-table-action]')
      : null;

  const table = button?.closest('[data-table]')?.querySelector('table');

  if (!button || !table) {
    return;
  }

  if (button.dataset.tableAction === 'copy') {
    void copy(button, table);
  } else {
    download(
      'table.csv',
      new Blob([written(table, ',')], { type: 'text/csv' })
    );
  }
}
