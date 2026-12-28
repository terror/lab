import {
  currentLevel,
  hasLevels,
  levelLabels,
} from '@/components/composer/model-levels';
import type { Picker } from '@/components/composer/model-menu';
import { Notes, SearchField } from '@/components/composer/model-search';
import { ProviderLogo } from '@/components/shared/provider-logo';
import { Button } from '@/components/ui/button';
import { ListRow } from '@/components/ui/list-row';
import { SectionHeading } from '@/components/ui/section-heading';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';
import {
  type Model,
  type ModelChoice,
  type ThinkingLevel,
} from '@/lib/data/models';
import { cn } from '@/lib/utils';
import { Check, ChevronLeft, ChevronRight, Star } from 'lucide-react';
import { useState } from 'react';

function SheetModels({
  menu,
  onPick,
}: {
  menu: Picker['menu'];
  onPick: (model: Model) => void;
}) {
  return (
    <>
      <SheetHeader className='pb-2'>
        <SheetTitle>Model</SheetTitle>
        <SheetDescription className='sr-only'>
          Choose the model that answers
        </SheetDescription>
      </SheetHeader>
      <SearchField className='border-t' menu={menu} />
      <div className='min-h-0 overflow-y-auto px-4 pt-2 pb-4'>
        {menu.sections.map(({ models, title }) => (
          <section key={title}>
            <SectionHeading>{title}</SectionHeading>
            <ul>
              {models.map((model) => (
                <ListRow
                  key={`${model.provider}:${model.id}`}
                  actions={
                    <Button
                      aria-label={`Favorite ${model.name}`}
                      aria-pressed={menu.favorite(model)}
                      onClick={() => menu.toggleFavorite(model)}
                      size='icon-sm'
                      variant='quiet'
                    >
                      <Star
                        aria-hidden='true'
                        className={cn(menu.favorite(model) && 'fill-current')}
                      />
                    </Button>
                  }
                  asChild
                >
                  <button
                    aria-current={model === menu.current ? 'true' : undefined}
                    onClick={() => onPick(model)}
                    type='button'
                  >
                    <ProviderLogo
                      id={model.provider}
                      name={model.providerName}
                      size='sm'
                    />
                    <span className='min-w-0 flex-1 truncate'>
                      {model.name}
                    </span>
                    {model === menu.current && (
                      <Check aria-hidden='true' className='size-4' />
                    )}
                    {hasLevels(model) && (
                      <ChevronRight
                        aria-hidden='true'
                        className='size-4 text-muted-foreground'
                      />
                    )}
                  </button>
                </ListRow>
              ))}
            </ul>
          </section>
        ))}
        <Notes menu={menu} />
      </div>
    </>
  );
}

function SheetLevels({
  current,
  model,
  onBack,
  onChoose,
  value,
}: {
  current: Model | undefined;
  model: Model;
  onBack: () => void;
  onChoose: (level: ThinkingLevel) => void;
  value: ModelChoice | undefined;
}) {
  const selected = model === current ? currentLevel(model, value) : undefined;

  return (
    <>
      <SheetHeader className='flex-row items-center gap-2 pb-2'>
        <Button
          aria-label='Back'
          onClick={onBack}
          size='icon-sm'
          variant='quiet'
        >
          <ChevronLeft aria-hidden='true' />
        </Button>
        <SheetTitle>{model.name}</SheetTitle>
        <SheetDescription className='sr-only'>
          Choose how much {model.name} thinks
        </SheetDescription>
      </SheetHeader>
      <div className='px-4 pb-4'>
        <SectionHeading>Thinking</SectionHeading>
        <ul>
          {model.thinkingLevels.map((level) => (
            <ListRow key={level} asChild>
              <button
                aria-current={level === selected ? 'true' : undefined}
                onClick={() => onChoose(level)}
                type='button'
              >
                <span className='flex-1'>{levelLabels[level]}</span>
                {level === selected && (
                  <Check aria-hidden='true' className='size-4' />
                )}
              </button>
            </ListRow>
          ))}
        </ul>
      </div>
    </>
  );
}

export function ModelSheet({ menu, trigger, value }: Picker) {
  const [open, setOpen] = useState(false);
  const [leveled, setLeveled] = useState<Model>();

  const choose = (choice: ModelChoice) => {
    menu.select(choice);
    setOpen(false);
  };

  const pick = (model: Model) => {
    if (hasLevels(model)) {
      setLeveled(model);
      return;
    }

    choose({ id: model.id, provider: model.provider, thinkingLevel: 'off' });
  };

  return (
    <Sheet
      onOpenChange={(next) => {
        setOpen(next);
        setLeveled(undefined);
        menu.setSearch('');
      }}
      open={open}
    >
      <SheetTrigger asChild>{trigger}</SheetTrigger>
      <SheetContent
        className='max-h-4/5 gap-0 rounded-t-dialog'
        onOpenAutoFocus={(event) => event.preventDefault()}
        showCloseButton={false}
        side='bottom'
      >
        {leveled && (
          <SheetLevels
            current={menu.current}
            model={leveled}
            onBack={() => setLeveled(undefined)}
            onChoose={(thinkingLevel) =>
              choose({
                id: leveled.id,
                provider: leveled.provider,
                thinkingLevel,
              })
            }
            value={value}
          />
        )}
        {!leveled && <SheetModels menu={menu} onPick={pick} />}
      </SheetContent>
    </Sheet>
  );
}
