import { ErrorMessage } from '@/components/shared/error-message';
import { Button } from '@/components/ui/button';
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import {
  choosePassword,
  passwordLinkQueryOptions,
  refusal,
  refusalShown,
} from '@/lib/data/sign-in';
import { PASSWORD_MIN_LENGTH, PERSON_NAME_LENGTH } from '@lab/protocol/lengths';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useState } from 'react';

import { PageLoadError } from './page-load-error';
import { StandalonePage } from './standalone-page';

function PasswordForm({
  email,
  known,
  onDone,
  token,
}: {
  email: string;
  known: string | null;
  onDone: () => void;
  token: string;
}) {
  const [name, setName] = useState(known ?? '');
  const [password, setPassword] = useState('');

  const save = useMutation({
    meta: refusalShown,
    mutationFn: choosePassword,
    onSuccess: onDone,
  });

  const ready = Boolean(name.trim()) && password.length >= PASSWORD_MIN_LENGTH;

  return (
    <StandalonePage>
      <div className='space-y-2'>
        <h1 className='text-xl font-semibold tracking-tight'>
          {known === null ? 'Welcome to Lab' : 'Choose a new password'}
        </h1>
        <p className='text-sm text-balance text-muted-foreground'>{email}</p>
      </div>
      <form
        className='w-full text-left'
        onSubmit={(event) => {
          event.preventDefault();
          save.mutate({ name: name.trim(), password, token });
        }}
      >
        <FieldGroup>
          <input
            autoComplete='username'
            hidden
            readOnly
            type='email'
            value={email}
          />
          {known === null && (
            <Field>
              <FieldLabel htmlFor='new-name'>Name</FieldLabel>
              <Input
                autoComplete='name'
                id='new-name'
                maxLength={PERSON_NAME_LENGTH}
                onChange={(event) => setName(event.target.value)}
                value={name}
              />
            </Field>
          )}
          <Field>
            <FieldLabel htmlFor='new-password'>Password</FieldLabel>
            <Input
              autoComplete='new-password'
              id='new-password'
              onChange={(event) => setPassword(event.target.value)}
              type='password'
              value={password}
            />
            <FieldDescription>
              At least {PASSWORD_MIN_LENGTH} characters.
            </FieldDescription>
            <FieldError>{refusal(save.error)}</FieldError>
          </Field>
          <Button
            className='h-11 w-full rounded-xl'
            disabled={!ready || save.isPending}
            type='submit'
          >
            Continue
          </Button>
        </FieldGroup>
      </form>
    </StandalonePage>
  );
}

export function SetPassword({
  onDone,
  token,
}: {
  onDone: () => void;
  token: string;
}) {
  const link = useQuery(passwordLinkQueryOptions(token));

  if (link.data) {
    const { email, name } = link.data;

    return (
      <PasswordForm email={email} known={name} onDone={onDone} token={token} />
    );
  }

  const refused = refusal(link.error);

  if (refused) {
    return (
      <StandalonePage>
        <ErrorMessage>{refused}</ErrorMessage>
      </StandalonePage>
    );
  }

  return link.isError ? <PageLoadError onRetry={() => link.refetch()} /> : null;
}
