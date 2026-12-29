import { IconButton } from '@/components/ui/icon-button';
import { quotePreview } from '@/lib/chat/quotes';
import { TextQuote, X } from 'lucide-react';

export function ComposerQuotes({
  onQuotesChange,
  quotes,
}: {
  onQuotesChange: (quotes: string[]) => void;
  quotes: string[];
}) {
  if (quotes.length === 0) {
    return null;
  }

  return (
    <ul aria-label='Quotes' className='flex flex-col gap-2 px-4 pt-4'>
      {quotes.map((quote, index) => (
        <li
          key={`${quote}-${index}`}
          className='flex items-start gap-2 rounded-xl border py-2 pr-2 pl-3 text-sm text-muted-foreground'
        >
          <TextQuote aria-hidden='true' className='mt-0.5 size-4 shrink-0' />
          <span className='line-clamp-2 min-w-0 flex-1 wrap-break-word'>
            {quotePreview(quote)}
          </span>
          <IconButton
            label='Remove quote'
            onClick={({ currentTarget }) => {
              if (document.activeElement === currentTarget) {
                currentTarget.form?.querySelector('textarea')?.focus();
              }

              onQuotesChange(quotes.filter((_, other) => other !== index));
            }}
            size='icon-xs'
          >
            <X aria-hidden='true' />
          </IconButton>
        </li>
      ))}
    </ul>
  );
}
