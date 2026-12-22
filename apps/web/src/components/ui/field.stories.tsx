import preview from '../../../.storybook/preview';
import { themes } from '../../../.storybook/themes';
import { Field, FieldDescription, FieldError, FieldLabel } from './field';
import { Input } from './input';

const meta = preview.meta({
  component: Field,
  decorators: [themes],
  parameters: {
    docs: {
      description: {
        component:
          'A label, its control, and one line under it. The line is help until something is wrong, then it is the error.',
      },
    },
  },
  tags: ['autodocs'],
  title: 'Components/Forms/Field',
});

export const Default = meta.story({
  render: () => (
    <Field>
      <FieldLabel>
        Email
        <Input type='email' />
      </FieldLabel>
      <FieldDescription>
        The Google account they’ll sign in with.
      </FieldDescription>
    </Field>
  ),
});

export const Invalid = meta.story({
  render: () => (
    <Field data-invalid>
      <FieldLabel>
        Email
        <Input aria-invalid defaultValue='foo' type='email' />
      </FieldLabel>
      <FieldError>Enter an email address</FieldError>
    </Field>
  ),
});

export const Disabled = meta.story({
  render: () => (
    <Field data-disabled>
      <FieldLabel>
        Email
        <Input defaultValue='foo@bar.com' disabled type='email' />
      </FieldLabel>
    </Field>
  ),
});
