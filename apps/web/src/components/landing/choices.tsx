import { Button } from '@/components/ui/button';

export type Choice<Name extends string> = {
  name: Name;
  text: string;
  title: string;
};

export function Choices<Name extends string>({
  chosen,
  legend,
  onChoose,
  options,
}: {
  chosen: Name;
  legend: string;
  onChoose: (name: Name) => void;
  options: readonly Choice<Name>[];
}) {
  return (
    <fieldset className='flex flex-col gap-1'>
      <legend className='mb-2 text-sm font-medium'>{legend}</legend>
      {options.map(({ name, text, title }) => (
        <Button
          key={name}
          aria-pressed={name === chosen}
          className='h-auto flex-col items-start gap-0 px-3 py-2.5 text-left text-base/6 whitespace-normal aria-pressed:bg-muted md:-mx-3'
          onClick={() => onChoose(name)}
          variant='ghost'
        >
          {title}
          <span className='text-sm/5 font-normal text-muted-foreground'>
            {text}
          </span>
        </Button>
      ))}
    </fieldset>
  );
}
