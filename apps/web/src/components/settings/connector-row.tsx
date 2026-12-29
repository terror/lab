import { ListRow } from '@/components/ui/list-row';
import type { Connector } from '@/lib/data/connectors';
import { Link } from '@tanstack/react-router';
import { ChevronRight } from 'lucide-react';

import { Identity } from './connector-identity';
import { Remedy } from './connector-remedy';
import { ConnectorSwitch } from './connector-switch';

export function ConnectorRow({ connector }: { connector: Connector }) {
  return (
    <ListRow className='pr-1.5'>
      <div className='flex min-w-0 flex-1 items-start gap-3'>
        <div className='flex min-w-0 flex-1 flex-col gap-2 sm:flex-row sm:items-center sm:gap-3'>
          <Link
            className='flex min-w-0 flex-1 items-center gap-3 rounded-control'
            search={{ connector: connector.id, section: 'connectors' }}
            state={(state) => ({ ...state, opened: (state.opened ?? 0) + 1 })}
            to='/settings'
          >
            <Identity connector={connector}>
              <ChevronRight
                aria-hidden='true'
                className='size-3.5 text-muted-foreground'
              />
            </Identity>
          </Link>
          <Remedy
            className='max-sm:ml-12 max-sm:self-start'
            connector={connector}
          />
        </div>
        <div className='flex h-10 items-center'>
          <ConnectorSwitch connector={connector} />
        </div>
      </div>
    </ListRow>
  );
}
