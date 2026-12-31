import { ModelLabel } from '@/components/composer/model-label';
import { hasLevels, levelLabels } from '@/components/composer/model-levels';
import { againLabel, type Picker } from '@/components/composer/model-menu';
import { modelKey } from '@/components/composer/model-option';
import { Notes, SearchField } from '@/components/composer/model-search';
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
import type { Model, ThinkingLevel } from '@/lib/data/models';
import { cn } from '@/lib/utils';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  Star,
} from 'lucide-react';
import { useState } from 'react';

function SheetModels({
  menu,
  onAgain,
  onPick,
}: {
  onAgain?: () => void;
  menu: Picker['menu'];
  onPick: (model: Model) => void;
}) {
  return (
    <>
      <SheetHeader className='pb-2'>
        <SheetTitle>{onAgain ? 'Retry' : 'Model'}</SheetTitle>
        <SheetDescription className='sr-only'>
          Choose the model that answers
        </SheetDescription>
      </SheetHeader>
      {menu.long && <SearchField className='border-t' menu={menu} />}
      <div className='min-h-0 overflow-y-auto px-4 pt-2 pb-4'>
        {onAgain && !menu.searching && (
          <ul className='mb-2 border-b pb-2'>
            <ListRow asChild>
              <button onClick={onAgain} type='button'>
                <RotateCcw aria-hidden='true' className='size-4 shrink-0' />
                <span className='flex-1'>{againLabel(menu)}</span>
              </button>
            </ListRow>
          </ul>
        )}
        {onAgain && !menu.searching && (
          <SectionHeading>Or another model</SectionHeading>
        )}
        {menu.sections.map(({ models, title }) => (
          <section key={title ?? ''}>
            {title && <SectionHeading>{title}</SectionHeading>}
            <ul>
              {models.map((model) => (
                <ListRow
                  key={modelKey(model)}
                  actions={
                    menu.long && (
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
                    )
                  }
                  asChild
                >
                  <button
                    aria-current={model === menu.current ? 'true' : undefined}
                    onClick={() => onPick(model)}
                    type='button'
                  >
                    <ModelLabel menu={menu} model={model} />
                    {model === menu.current && (
                      <Check aria-hidden='true' className='size-4 shrink-0' />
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
  level: selected,
  model,
  onBack,
  onChoose,
}: {
  level: ThinkingLevel;
  model: Model;
  onBack: () => void;
  onChoose: (level: ThinkingLevel) => void;
}) {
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
        <SheetTitle>Thinking</SheetTitle>
        <SheetDescription className='sr-only'>
          Choose how much {model.name} thinks
        </SheetDescription>
      </SheetHeader>
      <ul className='px-4 pb-4'>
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
    </>
  );
}

export function ModelSheet({
  again,
  menu,
  onCloseAutoFocus,
  onOpenChange,
  open,
  thinking,
  trigger,
}: Picker) {
  const [leveling, setLeveling] = useState(false);

  const { current } = menu;

  const choose = (model: Model, level: ThinkingLevel) => {
    menu.pick(model, level);
    onOpenChange(false);
  };

  return (
    <Sheet
      onOpenChange={(next) => {
        onOpenChange(next);
        setLeveling(false);
        menu.setSearch('');
      }}
      open={open}
    >
      {trigger && <SheetTrigger asChild>{trigger}</SheetTrigger>}
      <SheetContent
        className='max-h-4/5 gap-0 rounded-t-dialog'
        onCloseAutoFocus={onCloseAutoFocus}
        onOpenAutoFocus={(event) => event.preventDefault()}
        showCloseButton={false}
        side='bottom'
      >
        {leveling && current && (
          <SheetLevels
            level={menu.levelOf(current)}
            model={current}
            onBack={() => setLeveling(false)}
            onChoose={(level) => choose(current, level)}
          />
        )}
        {!leveling && (
          <SheetModels
            menu={menu}
            onAgain={
              again &&
              (() => {
                again();
                onOpenChange(false);
              })
            }
            onPick={(model) => choose(model, menu.levelOf(model))}
          />
        )}
        {!leveling && thinking && current && hasLevels(current) && (
          <ul className='border-t px-4 py-2'>
            <ListRow asChild>
              <button onClick={() => setLeveling(true)} type='button'>
                <span className='flex-1'>Thinking</span>
                <span className='text-muted-foreground'>
                  {levelLabels[menu.levelOf(current)]}
                </span>
                <ChevronRight
                  aria-hidden='true'
                  className='size-4 text-muted-foreground'
                />
              </button>
            </ListRow>
          </ul>
        )}
      </SheetContent>
    </Sheet>
  );
}
