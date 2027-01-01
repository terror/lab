import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { ToolHistory, type ToolRecord } from '@/lib/chat/tool-history';
import { readDetails } from '@lab/protocol/details';
import { samePage } from '@lab/sdk/citations';
import { useContext } from 'react';

type Source = { passage: string | undefined; title: string };

function sourceOf(
  { details, name }: ToolRecord,
  href: string
): Source | undefined {
  if (name === 'web_search') {
    const found = readDetails('web_search', details)?.results.find(({ url }) =>
      samePage(url, href)
    );

    return found && { passage: found.snippet, title: found.title };
  }

  const page =
    name === 'web_fetch' ? readDetails('web_fetch', details) : undefined;

  return page?.url !== undefined && samePage(page.url, href)
    ? { passage: page.passage, title: page.title ?? page.url }
    : undefined;
}

function useSource(href: string) {
  const history = useContext(ToolHistory);

  for (const record of history) {
    const source = sourceOf(record, href);

    if (source) {
      return source;
    }
  }

  return undefined;
}

export function Citation({ href, site }: { href: string; site: string }) {
  const source = useSource(href);

  const link = (
    <a
      className='inline-block max-w-48 truncate rounded-full bg-muted px-1.5 align-text-bottom text-xs/5 font-medium text-muted-foreground no-underline transition-colors hover:bg-accent hover:text-foreground'
      data-slot='citation'
      href={href}
      rel='noreferrer'
      target='_blank'
    >
      {site}
    </a>
  );

  if (!source) {
    return link;
  }

  return (
    <Tooltip>
      <TooltipTrigger asChild>{link}</TooltipTrigger>
      <TooltipContent className='flex-col items-start gap-0.5'>
        <span className='line-clamp-2 font-medium'>{source.title}</span>
        {source.passage && (
          <span className='line-clamp-3 opacity-70'>{source.passage}</span>
        )}
      </TooltipContent>
    </Tooltip>
  );
}
