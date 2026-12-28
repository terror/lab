import { SettingRow } from '@/components/settings/setting-row';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { FieldError } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { PageHeader } from '@/components/ui/page';
import { Pills } from '@/components/ui/pills';
import { Slider } from '@/components/ui/slider';
import { Switch } from '@/components/ui/switch';
import { usePreference } from '@/lib/data/preferences';
import { fonts, themes } from '@/lib/feel/appearance';
import { hasFont } from '@/lib/feel/fonts';
import { useTheme } from '@/lib/feel/theme';
import { sceneOptions } from '@/scenes/scenes';
import { FONT_SIZE } from '@lab/protocol/preferences';
import { fontSchema } from '@lab/protocol/schemas';
import { ChevronDown } from 'lucide-react';
import { type SubmitEvent, useState } from 'react';

const CUSTOM = 'custom';

function FontName({
  label,
  name,
  onSave,
}: {
  label: string;
  name: string;
  onSave: (name: string) => void;
}) {
  const [draft, setDraft] = useState(name);

  const parsed = fontSchema.safeParse(draft);

  const missing = name !== '' && !hasFont(name);

  const onSubmit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (parsed.success) {
      onSave(parsed.data);
    }
  };

  return (
    <li className='flex flex-col gap-2 pb-2'>
      <form className='flex items-center gap-2' onSubmit={onSubmit}>
        <Input
          aria-label={`${label} name`}
          autoComplete='off'
          data-1p-ignore
          maxLength={64}
          onChange={(event) => setDraft(event.target.value)}
          placeholder='The name of a font on this device'
          spellCheck={false}
          value={draft}
        />
        <Button
          disabled={!parsed.success || parsed.data === name}
          size='sm'
          type='submit'
        >
          Use
        </Button>
      </form>
      {draft.trim() !== '' && !parsed.success && (
        <FieldError>
          Use letters, numbers, spaces, dots, dashes, and underscores.
        </FieldError>
      )}
      {missing && (
        <p className='text-sm text-muted-foreground'>
          Lab can’t find {name} on this device, so it’s using the system font.
        </p>
      )}
    </li>
  );
}

function FontSetting({
  label,
  setting,
}: {
  label: string;
  setting: keyof typeof fonts;
}) {
  const [font, setFont] = usePreference(setting);

  const [naming, setNaming] = useState(false);

  const options = fonts[setting];

  const named = !options.some(({ value }) => value === font);

  const custom = naming || named;

  return (
    <>
      <SettingRow
        control={
          <Pills
            className='flex-wrap sm:justify-end'
            label={label}
            onValueChange={(value) => {
              setNaming(value === CUSTOM);

              if (value !== CUSTOM) {
                setFont(value);
              }
            }}
            options={[...options, { label: 'Custom', value: CUSTOM }]}
            value={custom ? CUSTOM : font}
          />
        }
        label={label}
      />
      {custom && (
        <FontName
          key={font}
          label={label}
          name={named ? font : ''}
          onSave={setFont}
        />
      )}
    </>
  );
}

function FontSizeSetting() {
  const [fontSize, setFontSize] = usePreference('fontSize');

  const [dragged, setDragged] = useState<number>();

  const shown = dragged ?? fontSize;

  return (
    <SettingRow
      control={
        <span className='flex items-center gap-3'>
          {fontSize !== FONT_SIZE.default && (
            <Button
              onClick={() => setFontSize(FONT_SIZE.default)}
              size='sm'
              variant='quiet'
            >
              Reset
            </Button>
          )}
          <Slider
            className='w-24 sm:w-40'
            label='Font size'
            max={FONT_SIZE.max}
            min={FONT_SIZE.min}
            onValueChange={([size]) => setDragged(size)}
            onValueCommit={([size]) => {
              setDragged(undefined);

              if (size !== undefined) {
                setFontSize(size);
              }
            }}
            value={[shown]}
            valueText={`${shown} pixels`}
          />
          <span className='w-10 text-right text-muted-foreground tabular-nums'>
            {shown} px
          </span>
        </span>
      }
      label='Font size'
    />
  );
}

function SceneSetting() {
  const [scene, setScene] = usePreference('scene');

  const chosen =
    sceneOptions.find(({ value }) => value === scene) ?? sceneOptions[0];

  return (
    <SettingRow
      control={
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              aria-label={`Home scene: ${chosen?.label}`}
              size='sm'
              variant='quiet'
            >
              {chosen?.label}
              <ChevronDown aria-hidden='true' />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align='end' className='min-w-44'>
            <DropdownMenuRadioGroup
              onValueChange={setScene}
              value={chosen?.value}
            >
              {sceneOptions.map(({ label, value }) => (
                <DropdownMenuRadioItem key={value} value={value}>
                  {label}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      }
      label='Home scene'
    />
  );
}

export function Appearance() {
  const [theme, setTheme] = useTheme();
  const [lineNumbers, setLineNumbers] = usePreference('lineNumbers');

  return (
    <>
      <PageHeader
        description='Theme, fonts, and code blocks.'
        title='Appearance'
      />
      <ul className='flex flex-col gap-0.5'>
        <SettingRow
          control={
            <Pills
              label='Theme'
              onValueChange={setTheme}
              options={themes}
              value={theme}
            />
          }
          label='Theme'
        />
        <SceneSetting />
        <FontSetting label='Font' setting='font' />
        <FontSizeSetting />
        <FontSetting label='Code font' setting='codeFont' />
        <SettingRow
          control={
            <Switch
              checked={lineNumbers}
              id='line-numbers'
              onCheckedChange={setLineNumbers}
            />
          }
          htmlFor='line-numbers'
          label='Line numbers in code blocks'
        />
      </ul>
    </>
  );
}
