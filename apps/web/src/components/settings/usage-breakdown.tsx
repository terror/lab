import { ProviderLogo } from '@/components/shared/provider-logo';
import { ListRow } from '@/components/ui/list-row';
import { SectionHeading } from '@/components/ui/section-heading';
import type { Usage } from '@/lib/data/usage';
import { formatCompact, formatSpend } from '@/lib/format';
import { conversationTitle } from '@lab/protocol/chats';
import { Link } from '@tanstack/react-router';

export function Models({ models }: { models: Usage['models'] }) {
  return (
    <section className='flex flex-col gap-2'>
      <SectionHeading>By model</SectionHeading>
      <table className='w-full text-sm'>
        <thead className='text-xs text-muted-foreground'>
          <tr>
            <th className='py-2 text-left font-normal'>Model</th>
            <th className='py-2 text-right font-normal max-md:pl-3'>
              Responses
            </th>
            <th className='py-2 text-right font-normal max-md:pl-3'>Tokens</th>
            <th className='py-2 text-right font-normal max-md:pl-3'>Spend</th>
          </tr>
        </thead>
        <tbody className='tabular-nums'>
          {models.map((model) => (
            <tr key={`${model.provider}:${model.model}`} className='border-t'>
              <td className='py-2 max-md:w-full max-md:max-w-0 md:pr-4'>
                <span className='flex items-center gap-2'>
                  <ProviderLogo id={model.maker} name={model.maker} size='sm' />
                  <span className='min-w-0 truncate'>{model.name}</span>
                </span>
              </td>
              <td className='py-2 text-right max-md:pl-3'>{model.responses}</td>
              <td className='py-2 text-right max-md:pl-3'>
                {formatCompact(model.input + model.output)}
              </td>
              <td className='py-2 text-right max-md:pl-3'>
                {formatSpend(model.cost)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

export function Chats({
  conversations,
}: {
  conversations: Usage['conversations'];
}) {
  return (
    <section className='flex flex-col gap-2'>
      <SectionHeading>Most expensive chats</SectionHeading>
      <ul className='flex flex-col gap-0.5'>
        {conversations.map(({ cost, id, title }) => (
          <ListRow key={id} asChild className='pr-1.5'>
            <Link params={{ id }} to='/c/$id'>
              <span className='min-w-0 flex-1 truncate'>
                {conversationTitle(title)}
              </span>
              <span className='shrink-0 text-muted-foreground tabular-nums'>
                {formatSpend(cost)}
              </span>
            </Link>
          </ListRow>
        ))}
      </ul>
    </section>
  );
}
