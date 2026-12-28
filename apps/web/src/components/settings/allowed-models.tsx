import { SettingRow } from '@/components/settings/setting-row';
import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import { ProviderLogo } from '@/components/shared/provider-logo';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from '@/components/ui/input-group';
import { ListRow } from '@/components/ui/list-row';
import { Pills } from '@/components/ui/pills';
import {
  type ModelChoices,
  type OfferedModel,
  modelChoicesQueryOptions,
  useSetAllowedModels,
} from '@/lib/data/allowed-models';
import { searchModels } from '@/lib/data/model-search';
import {
  type ModelKey,
  modelsQueryOptions,
  sameModel,
} from '@/lib/data/models';
import { formatCompact, plural } from '@/lib/format';
import { useQuery } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import { useState } from 'react';

const SHOWN = 50;

const NAMED = 2;

const scopes = [
  { label: 'All models', value: 'all' },
  { label: 'Only chosen', value: 'chosen' },
] as const;

type Scope = (typeof scopes)[number]['value'];

const list = new Intl.ListFormat('en');

const dollars = new Intl.NumberFormat('en-US', {
  currency: 'USD',
  maximumFractionDigits: 3,
  minimumFractionDigits: 2,
  style: 'currency',
  trailingZeroDisplay: 'stripIfInteger',
});

function details({ contextWindow, price, providerName }: OfferedModel) {
  const paid = price.input > 0 || price.output > 0;

  return [
    providerName,
    `${formatCompact(contextWindow)} context`,
    paid &&
      `${dollars.format(price.input)} in, ${dollars.format(price.output)} out`,
  ]
    .filter(Boolean)
    .join(', ');
}

function named(models: readonly OfferedModel[]) {
  const names = models.slice(0, NAMED).map(({ name }) => name);

  const more = models.length - names.length;

  return list.format(more > 0 ? [...names, `${more} more`] : names);
}

function includes(keys: readonly ModelKey[], model: ModelKey) {
  return keys.some((key) => sameModel(key, model));
}

function toKey({ id, provider }: ModelKey) {
  return { id, provider };
}

function ModelList({
  chosen,
  locked,
  models,
  onChange,
}: {
  chosen: ModelKey[];
  locked: ModelKey | undefined;
  models: OfferedModel[];
  onChange: (chosen: ModelKey[]) => void;
}) {
  const [search, setSearch] = useState('');
  const [pinned, setPinned] = useState(chosen);

  const found = search.trim()
    ? searchModels(models, search, (model) => includes(pinned, model))
    : [
        ...models.filter((model) => includes(pinned, model)),
        ...models.filter((model) => !includes(pinned, model)),
      ];

  const shown = found.slice(0, Math.max(SHOWN, pinned.length));

  const rest = found.length - shown.length;

  return (
    <>
      <InputGroup>
        <InputGroupAddon>
          <Search aria-hidden='true' />
        </InputGroupAddon>
        <InputGroupInput
          aria-label='Search models'
          onChange={(event) => {
            setSearch(event.target.value);
            setPinned(chosen);
          }}
          placeholder={`Search ${models.length} models`}
          value={search}
        />
      </InputGroup>
      <ul className='-mx-2 h-96 min-h-0 shrink overflow-y-auto'>
        {shown.map((model) => {
          const fixed = sameModel(model, locked);

          return (
            <ListRow
              key={`${model.provider}:${model.id}`}
              asChild
              className='mx-0'
            >
              <label>
                <Checkbox
                  aria-label={`${model.name} from ${model.providerName}`}
                  checked={includes(chosen, model)}
                  disabled={fixed}
                  onCheckedChange={(checked) =>
                    onChange(
                      checked === true
                        ? [...chosen, toKey(model)]
                        : chosen.filter((key) => !sameModel(key, model))
                    )
                  }
                />
                <ProviderLogo id={model.maker} name={model.maker} size='sm' />
                <span className='flex min-w-0 flex-1 flex-col'>
                  <span className='truncate font-medium'>{model.name}</span>
                  <span className='truncate text-muted-foreground'>
                    {details(model)}
                  </span>
                </span>
                {fixed && (
                  <span className='shrink-0 text-xs text-muted-foreground'>
                    Default
                  </span>
                )}
              </label>
            </ListRow>
          );
        })}
        {found.length === 0 && (
          <li className='py-6 text-center text-muted-foreground'>No matches</li>
        )}
        {rest > 0 && (
          <li className='px-3 py-2 text-muted-foreground'>
            Search to find {rest} more.
          </li>
        )}
      </ul>
    </>
  );
}

function AllowedForm({
  choices: { allowed, models, used },
  onClose,
  preset,
}: {
  choices: ModelChoices;
  onClose: () => void;
  preset: OfferedModel | undefined;
}) {
  const save = useSetAllowedModels();
  const [confirming, setConfirming] = useState(false);
  const [scope, setScope] = useState<Scope>(allowed ? 'chosen' : 'all');

  const [chosen, setChosen] = useState<ModelKey[]>(
    () =>
      allowed ??
      models
        .filter((model) => model === preset || includes(used, model))
        .map(toKey)
  );

  const count = models.filter((model) => includes(chosen, model)).length;

  const dropped = models.filter(
    (model) =>
      includes(used, model) &&
      (!allowed || includes(allowed, model)) &&
      !includes(chosen, model)
  );

  const submit = () =>
    save.mutate(scope === 'all' ? null : chosen, { onSuccess: onClose });

  return (
    <>
      <DialogHeader>
        <DialogTitle>Allowed models</DialogTitle>
        <DialogDescription>
          {scope === 'all'
            ? 'Everyone can choose any model from your providers, including new ones.'
            : 'Everyone chooses from this list. New models stay off until you add them.'}
        </DialogDescription>
      </DialogHeader>
      <Pills
        label='Allowed models'
        onValueChange={setScope}
        options={scopes}
        value={scope}
      />
      {scope === 'chosen' && (
        <>
          <ModelList
            chosen={chosen}
            locked={preset}
            models={models}
            onChange={setChosen}
          />
          <p className='text-xs text-muted-foreground'>
            Prices are per million tokens. Lab also uses a small model from the
            same provider for titles and summaries, even if it isn’t on this
            list.
          </p>
        </>
      )}
      <DialogFooter className='items-center'>
        {scope === 'chosen' && (
          <span className='mr-auto text-muted-foreground tabular-nums'>
            {plural(count, 'model')}
          </span>
        )}
        <Button onClick={onClose} variant='ghost'>
          Cancel
        </Button>
        <Button
          disabled={save.isPending || (scope === 'chosen' && count === 0)}
          onClick={() =>
            scope === 'chosen' && dropped.length > 0
              ? setConfirming(true)
              : submit()
          }
        >
          Save
        </Button>
      </DialogFooter>
      <ConfirmDialog
        action='Save'
        description={`Chats and scheduled tasks using ${named(dropped)} will switch to ${preset?.name ?? 'the default model'}.`}
        onConfirm={submit}
        onOpenChange={setConfirming}
        open={confirming}
        title={`Allow only ${plural(count, 'model')}?`}
        variant='default'
      />
    </>
  );
}

export function AllowedModels() {
  const choices = useQuery(modelChoicesQueryOptions);
  const catalog = useQuery(modelsQueryOptions);
  const [open, setOpen] = useState(false);

  const { data } = choices;

  const preset = data?.models.find((model) =>
    sameModel(model, catalog.data?.default ?? undefined)
  );

  if (!data || data.models.length === 0) {
    return null;
  }

  const count = catalog.data?.models.length ?? 0;

  return (
    <SettingRow
      control={
        <>
          <Button onClick={() => setOpen(true)} size='sm' variant='outline'>
            {data.allowed
              ? `${count} of ${data.models.length}`
              : `All ${data.models.length}`}
          </Button>
          <Dialog onOpenChange={setOpen} open={open}>
            <DialogContent className='flex max-h-4/5 flex-col sm:max-w-lg'>
              {open && (
                <AllowedForm
                  choices={data}
                  onClose={() => setOpen(false)}
                  preset={preset}
                />
              )}
            </DialogContent>
          </Dialog>
        </>
      }
      description='What everyone can choose from.'
      label='Allowed models'
    />
  );
}
