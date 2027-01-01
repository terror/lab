import { Pills } from '@/components/ui/pills';
import { cn } from '@/lib/utils';

export function Choices<T extends string>({
  className,
  label,
  onValueChange,
  options,
  value,
}: {
  className: string;
  label: string;
  onValueChange: (value: T) => void;
  options: readonly { label: string; says: string; value: T }[];
  value: T;
}) {
  const { says = '' } = options.find((option) => option.value === value) ?? {};

  return (
    <>
      <Pills
        className='mt-4 -ml-3 flex-wrap'
        label={label}
        onValueChange={onValueChange}
        options={options}
        value={value}
      />
      <p aria-live='polite' className={cn('mt-2 text-pretty', className)}>
        {says.endsWith('.') ? says : `${says}.`}
      </p>
    </>
  );
}
