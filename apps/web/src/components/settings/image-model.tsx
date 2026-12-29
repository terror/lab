import { SettingRow } from '@/components/settings/setting-row';
import { CompactLoadError } from '@/components/shared/load-error';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  imageModelsQueryOptions,
  useSetImageModel,
} from '@/lib/data/image-models';
import { formatPrice } from '@/lib/format';
import { useQuery } from '@tanstack/react-query';
import { ChevronDown } from 'lucide-react';

export function ImageModel() {
  const choices = useQuery(imageModelsQueryOptions);
  const save = useSetImageModel();

  if (choices.isLoadingError) {
    return (
      <li>
        <CompactLoadError
          className='px-3 py-2'
          onRetry={() => choices.refetch()}
          subject='image models'
        />
      </li>
    );
  }

  if (!choices.data || choices.data.models.length === 0) {
    return null;
  }

  const { chosen, models } = choices.data;

  const value = save.isPending ? save.variables : chosen;

  return (
    <SettingRow
      control={
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              className='min-w-0 shrink font-normal'
              type='button'
              variant='quiet'
            >
              <span className='sr-only'>Image model: </span>
              <span className='truncate text-foreground'>
                {models.find(({ id }) => id === value)?.name ?? value}
              </span>
              <ChevronDown
                aria-hidden='true'
                className='max-sm:hidden'
                data-icon='inline-end'
              />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align='end' sideOffset={8}>
            <DropdownMenuRadioGroup
              aria-label='Image model'
              onValueChange={(id) => save.mutate(id)}
              value={value}
            >
              {models.map(({ id, name, price }) => (
                <DropdownMenuRadioItem key={id} value={id}>
                  <span className='flex min-w-0 flex-col'>
                    {name}
                    {price !== undefined && (
                      <span className='text-xs text-muted-foreground'>
                        About {formatPrice(price)} an image
                      </span>
                    )}
                  </span>
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      }
      description='For every image Lab creates or edits.'
      label='Image model'
    />
  );
}
