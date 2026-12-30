import { Button } from '@/components/ui/button';
import { IconButton } from '@/components/ui/icon-button';
import { Pills } from '@/components/ui/pills';
import { Slider } from '@/components/ui/slider';
import type { Tweak, TweakValues } from '@lab/app-kit/tweaks';
import { assertNever } from '@lab/protocol/assert';

const colors = ['Default', 'Blue', 'Orange', 'Green', 'Purple', 'Gold', 'Pink'];

function Control({
  onChange,
  tweak,
}: {
  onChange: (value: number | string) => void;
  tweak: Tweak;
}) {
  switch (tweak.type) {
    case 'choice':
      return (
        <Pills
          className='flex-wrap'
          label={tweak.label}
          onValueChange={onChange}
          options={tweak.options}
          value={tweak.value}
        />
      );
    case 'color':
      return (
        <fieldset className='flex items-center'>
          <legend className='sr-only'>{tweak.label}</legend>
          {colors.map((color, index) => (
            <IconButton
              key={color}
              aria-pressed={index === tweak.value}
              className='rounded-full aria-pressed:border-foreground'
              label={color}
              onClick={() => onChange(index)}
              size='icon-sm'
            >
              <span
                className='size-4 rounded-full'
                style={{
                  backgroundColor:
                    index === 0 ? 'var(--primary)' : `var(--chart-${index})`,
                }}
              />
            </IconButton>
          ))}
        </fieldset>
      );
    case 'range': {
      const text = `${tweak.value}${tweak.unit ?? ''}`;

      return (
        <>
          <Slider
            className='w-28'
            label={tweak.label}
            max={tweak.max}
            min={tweak.min}
            onValueChange={([value]) => value !== undefined && onChange(value)}
            step={tweak.step ?? 1}
            value={[tweak.value]}
            valueText={text}
          />
          <span className='text-muted-foreground tabular-nums'>{text}</span>
        </>
      );
    }
    default:
      return assertNever(tweak);
  }
}

function withValue(tweak: Tweak, value: number | string | undefined): Tweak {
  if (tweak.type === 'choice') {
    return typeof value === 'string' ? { ...tweak, value } : tweak;
  }

  return typeof value === 'number' ? { ...tweak, value } : tweak;
}

export function AppTweaks({
  onCancel,
  onChange,
  onSave,
  saving,
  tweaks,
  values,
}: {
  onCancel: () => void;
  onChange: (values: TweakValues) => void;
  onSave: () => void;
  saving: boolean;
  tweaks: Tweak[];
  values: TweakValues;
}) {
  return (
    <section
      aria-label='Tweaks'
      className='flex flex-wrap items-center gap-x-6 gap-y-2 px-4 pb-3 text-sm'
    >
      {tweaks.map((tweak) => (
        <div key={tweak.name} className='flex items-center gap-2'>
          <span aria-hidden='true'>{tweak.label}</span>
          <Control
            onChange={(value) => onChange({ ...values, [tweak.name]: value })}
            tweak={withValue(tweak, values[tweak.name])}
          />
        </div>
      ))}
      <div className='ml-auto flex items-center gap-2'>
        <Button onClick={onCancel} size='sm' variant='ghost'>
          Cancel
        </Button>
        <Button
          disabled={saving || Object.keys(values).length === 0}
          onClick={onSave}
          size='sm'
        >
          Save
        </Button>
      </div>
    </section>
  );
}
